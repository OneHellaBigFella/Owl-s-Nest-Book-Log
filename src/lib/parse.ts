/**
 * Lenient cell parsers. People (and Claude) edit the Sheet by hand, so every
 * cell is treated as messy input: we normalise what we can and, when a value
 * can't be understood, report an issue and keep the original text untouched
 * (the app never rewrites a cell it didn't change).
 *
 * Each parser returns `{ ok: true, value }` or `{ ok: false }`. Blank cells are
 * always ok (value = null / "" / []).
 */
import { z } from "zod";
import { FORMATS, READ_STATUSES, SOURCES, STATUSES, type Format, type ReadStatus, type Source, type Status } from "./schema";
import { isValidDayKey, zonedToDate } from "./time";

export type Parsed<T> = { ok: true; value: T } | { ok: false };
const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });
const fail = { ok: false } as const;

export const cellText = (raw: unknown): string =>
  raw === null || raw === undefined ? "" : String(raw).replace(/\r\n/g, "\n").trim();

// ---------------------------------------------------------------- primitives

export function parseText(raw: unknown): Parsed<string> {
  return ok(cellText(raw));
}

/** Comma-separated list. Also accepts "#Fiction #Philosophy", semicolons and newlines. */
export function parseList(raw: unknown): Parsed<string[]> {
  const s = cellText(raw);
  if (!s) return ok([]);
  const hashtagOnly = /^(#[^\s#,]+\s*)+$/.test(s);
  const parts = hashtagOnly ? s.split(/\s+/) : s.split(/[,;\n]/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const v = p.trim().replace(/^#/, "").trim();
    if (!v) continue;
    const k = v.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return ok(out);
}

const intSchema = z.number().int().nonnegative();

/** Integers like "246", "p. 246", "1,234 pages", "246.0". */
export function parseInt0(raw: unknown): Parsed<number | null> {
  const s = cellText(raw);
  if (!s) return ok(null);
  const m = /^(?:p\.?|pp\.?|pages?:?)?\s*([\d,]+(?:\.0+)?)\s*(?:p\.?|pp\.?|pages?)?$/i.exec(s);
  if (!m) return fail;
  const r = intSchema.safeParse(Number(m[1].replace(/,/g, "")));
  return r.success ? ok(r.data) : fail;
}

/** 4-digit year, from "2013", "2013-02-14", "Feb 14, 2013", "c1999". */
export function parseYear(raw: unknown): Parsed<number | null> {
  const s = cellText(raw);
  if (!s) return ok(null);
  const all = s.match(/\b(1[0-9]{3}|20[0-9]{2})\b/g);
  if (!all || all.length !== 1) {
    if (all && new Set(all).size === 1) return ok(Number(all[0]));
    if (/^c?\d{4}$/.test(s)) return ok(Number(s.replace("c", "")));
    return fail;
  }
  return ok(Number(all[0]));
}

const ratingSchema = z
  .number()
  .min(0.5)
  .max(5)
  .refine((n) => Number.isInteger(n * 2), "rating must be in steps of 0.5");

/** 0.5–5 in 0.5 steps. "4", "4.5", "4,5", "4/5", "★★★★½". 0 means unrated. */
export function parseRating(raw: unknown): Parsed<number | null> {
  const s = cellText(raw);
  if (!s) return ok(null);
  if (/^[★☆½\s]+$/.test(s)) {
    const n = (s.match(/★/g)?.length ?? 0) + (s.includes("½") ? 0.5 : 0);
    return n === 0 ? ok(null) : ratingSchema.safeParse(n).success ? ok(n) : fail;
  }
  const m = /^(\d+(?:[.,]\d+)?)\s*(?:\/\s*5|stars?)?$/i.exec(s);
  if (!m) return fail;
  const n = Number(m[1].replace(",", "."));
  if (n === 0) return ok(null);
  const r = ratingSchema.safeParse(n);
  return r.success ? ok(r.data) : fail;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const p2 = (n: number) => String(n).padStart(2, "0");

function ymd(y: number, m: number, d: number): Parsed<string> {
  if (y < 100) y += 2000;
  const key = `${y}-${p2(m)}-${p2(d)}`;
  return isValidDayKey(key) ? ok(key) : fail;
}

/** Calendar date → YYYY-MM-DD. Accepts ISO dates/timestamps, 2025/06/08,
 * 6/8/2025 (US month-first unless the first number is > 12), "June 8, 2025",
 * "8 June 2025", and Google Sheets serial numbers. */
export function parseDate(raw: unknown): Parsed<string | null> {
  const s = cellText(raw);
  if (!s) return ok(null);
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (m) {
    const a = +m[1], b = +m[2];
    return a > 12 ? ymd(+m[3], b, a) : ymd(+m[3], a, b);
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(s);
  if (m && MONTHS[m[1].slice(0, m[1].toLowerCase() === "sept" ? 4 : 3).toLowerCase()])
    return ymd(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(s);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return ymd(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  // Sheets serial date (days since 1899-12-30), e.g. when a cell lost its text format.
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  return fail;
}

/** Timestamp → Date. ISO with offset/Z is exact; naive wall-clock values
 * ("2025-06-08 14:30", "6/8/2025 2:30 PM", "2025-06-08") are interpreted in `tz`. */
export function parseTimestamp(raw: unknown, tz: string): Parsed<Date | null> {
  const s = cellText(raw);
  if (!s) return ok(null);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? fail : ok(d);
  }
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?$/.exec(s);
  let y: number, mo: number, d: number, h = 0, mi = 0, sec = 0, ampm: string | undefined;
  if (m) {
    [y, mo, d] = [+m[1], +m[2], +m[3]];
    if (m[4]) [h, mi, sec, ampm] = [+m[4], +m[5], +(m[6] ?? 0), m[7]];
  } else {
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?$/.exec(s);
    if (!m) return fail;
    [mo, d, y] = [+m[1], +m[2], +m[3]];
    if (mo > 12) [mo, d] = [d, mo];
    if (m[4]) [h, mi, sec, ampm] = [+m[4], +m[5], +(m[6] ?? 0), m[7]];
  }
  if (ampm) {
    const pm = ampm.toLowerCase() === "pm";
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (!isValidDayKey(`${y}-${p2(mo)}-${p2(d)}`) || h > 23 || mi > 59 || sec > 59) return fail;
  return ok(zonedToDate(y, mo, d, h, mi, sec, tz));
}

/** Minutes from "45", "45.5", "1h 57m", "1:57", "2h", "90 min". */
export function parseMinutes(raw: unknown): Parsed<number | null> {
  const s = cellText(raw).toLowerCase();
  if (!s) return ok(null);
  let m = /^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutes?)?$/.exec(s);
  if (m) return ok(Math.round(Number(m[1]) * 100) / 100);
  m = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) return ok(+m[1] * 60 + +m[2] + (m[3] ? Math.round((+m[3] / 60) * 100) / 100 : 0));
  m = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\s*(?:(\d+)\s*s(?:ec(?:ond)?s?)?)?$/.exec(s);
  if (m && (m[1] || m[2] || m[3])) {
    const total = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) + Number(m[3] ?? 0) / 60;
    return ok(Math.round(total * 100) / 100);
  }
  return fail;
}

// ---------------------------------------------------------------- enums

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

const STATUS_ALIASES: Record<string, Status> = {
  wanttoread: "Want to Read", toread: "Want to Read", want: "Want to Read", tbr: "Want to Read",
  wishlist: "Want to Read", planned: "Want to Read", plantoread: "Want to Read", unread: "Want to Read",
  currentlyreading: "Currently Reading", reading: "Currently Reading", current: "Currently Reading",
  inprogress: "Currently Reading", started: "Currently Reading",
  paused: "Paused", pause: "Paused", onhold: "Paused", onpause: "Paused",
  read: "Read", finished: "Read", done: "Read", completed: "Read", complete: "Read", ivereaditall: "Read",
  didnotfinish: "Did Not Finish", dnf: "Did Not Finish", gaveup: "Did Not Finish", abandoned: "Did Not Finish",
  dropped: "Did Not Finish",
};

export function parseStatus(raw: unknown): Parsed<Status | null> {
  const s = cellText(raw);
  if (!s) return ok(null);
  const hit = STATUS_ALIASES[norm(s)];
  return hit ? ok(hit) : fail;
}

export function parseReadStatus(raw: unknown): Parsed<ReadStatus | null> {
  const r = parseStatus(raw);
  if (!r.ok || r.value === null) return r as Parsed<null>;
  return (READ_STATUSES as readonly string[]).includes(r.value) ? ok(r.value as ReadStatus) : fail;
}

const FORMAT_ALIASES: Record<string, Format> = {
  book: "Book", physical: "Book", print: "Book", hardcover: "Book", paperback: "Book", hardback: "Book",
  ebook: "Ebook", kindle: "Ebook", digital: "Ebook", epub: "Ebook", pdf: "Ebook",
  audiobook: "Audiobook", audio: "Audiobook", audible: "Audiobook",
};

export function parseFormat(raw: unknown): Parsed<Format | null> {
  const s = cellText(raw);
  if (!s) return ok(null);
  const hit = FORMAT_ALIASES[norm(s)];
  return hit ? ok(hit) : fail;
}

export function parseSource(raw: unknown): Parsed<Source | null> {
  const s = cellText(raw).toLowerCase();
  if (!s) return ok(null);
  return (SOURCES as readonly string[]).includes(s) ? ok(s as Source) : fail;
}

export { FORMATS, STATUSES };
