/**
 * Hardcover CSV export, used to FILL BLANKS in books that came from Bookmory (ISBNs, binding,
 * publisher, year, genre tags). It never overrides a value Bookmory provided.
 */
import Papa from "papaparse";
import { parseYear } from "../parse";
import type { Book } from "../models";
import { lastNameToken, norm, type Flag } from "./common";
import type { ParsedBook } from "./bookmory";

export interface HardcoverRow {
  title: string;
  author: string;
  isbn13: string;
  isbn10: string;
  binding: string;
  publisher: string;
  language: string;
  pages: string;
  publishDate: string;
  tags: string;
  lists: string;
  rating: string;
  notes: string;
  started: string;
  finished: string;
}

export function parseHardcoverCsv(text: string): HardcoverRow[] {
  const res = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), { header: true, skipEmptyLines: true });
  return res.data.map((r) => ({
    title: (r["Title"] ?? "").trim(), author: (r["Author"] ?? "").trim(),
    isbn13: (r["ISBN 13"] ?? "").trim(), isbn10: (r["ISBN 10"] ?? "").trim(),
    binding: (r["Binding"] ?? "").trim(), publisher: (r["Publisher"] ?? "").trim(),
    language: (r["Language Code"] ?? "").trim(), pages: (r["Pages"] ?? "").trim(),
    publishDate: (r["Publish Date"] ?? "").trim(), tags: (r["Tags"] ?? "").trim(), lists: (r["Lists"] ?? "").trim(),
    rating: (r["Rating"] ?? "").trim(), notes: (r["Private Notes"] ?? "").trim(),
    started: (r["Date Started"] ?? "").trim(), finished: (r["Date Finished"] ?? "").trim(),
  })).filter((r) => r.title);
}

/** Shelf-style tags only: Hardcover mixes in status/format words that aren't topics. */
const NOT_TOPICS = new Set(["paused", "audiobook", "currentlyreading", "wanttoread", "read", "didnotfinish"]);
export const hardcoverTags = (raw: string) =>
  [...new Set(raw.split(",").map((t) => t.trim()).filter((t) => t && !NOT_TOPICS.has(norm(t))))];

/** Same book if titles match exactly, or one is a cut-off start of the other (Hardcover cuts at ~60 chars),
 * and the first author's surname agrees. */
export function findHardcover(p: ParsedBook, rows: HardcoverRow[]): HardcoverRow | null {
  const t = norm(p.titlePrefix);
  const last = lastNameToken(p.book.authors?.[0] ?? "");
  const hits = rows.filter((r) => {
    const h = norm(r.title);
    const titleOk = h === t || (Math.min(h.length, t.length) >= 25 && (h.startsWith(t) || t.startsWith(h)));
    const a = lastNameToken(r.author.split(",")[0] ?? "");
    return titleOk && (!last || !a || a === last);
  });
  return hits.length === 1 ? hits[0] : null;
}

/** Fill blanks in `p.book` from a Hardcover row. Returns flags for disagreements (Bookmory wins). */
export function mergeHardcover(p: ParsedBook, hc: HardcoverRow): Flag[] {
  const b = p.book;
  const flags: Flag[] = [];
  const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
  const fill = <K extends keyof Book>(k: K, v: Book[K]) => { if (blank(b[k]) && !blank(v)) b[k] = v; };

  if (!p.raw.isbn13) {
    if (/^\d{13}$/.test(hc.isbn13)) fill("isbn13", hc.isbn13);
    if (/^\d{9}[\dXx]$/.test(hc.isbn10)) fill("isbn10", hc.isbn10.toUpperCase());
  }
  fill("binding", hc.binding);
  fill("publisher", hc.publisher);
  fill("language", hc.language);
  if (!p.raw.pages && /^\d+$/.test(hc.pages)) fill("pages", Number(hc.pages));
  const y = parseYear(hc.publishDate);
  if (y.ok) fill("publish_year", y.value);
  const tags = hardcoverTags(hc.tags);
  if (tags.length) {
    const have = new Set((b.tags ?? []).map((t) => norm(t)));
    b.tags = [...(b.tags ?? []), ...tags.filter((t) => !have.has(norm(t)))].slice(0, 12);
  }
  if (hc.lists) {
    const have = new Set((b.lists ?? []).map((t) => norm(t)));
    b.lists = [...(b.lists ?? []), ...hc.lists.split(",").map((s) => s.trim()).filter((s) => s && !have.has(norm(s)))];
  }
  const r = Number(hc.rating);
  if (blank(b.rating) && r >= 0.5 && r <= 5 && Number.isInteger(r * 2)) b.rating = r;
  if (blank(b.review) && hc.notes) {
    // Hardcover notes carry the same leaked-row damage; reuse the Bookmory cleaner on them.
    const cleaned = hc.notes.split("\n").filter((l) => !/,{4,}/.test(l)).join("\n").trim();
    if (cleaned) b.review = cleaned;
  }
  if (hc.finished && b.date_finished && hc.finished !== b.date_finished)
    flags.push({ code: "date_conflict", detail: `Finished ${b.date_finished} in Bookmory vs ${hc.finished} in Hardcover; kept Bookmory` });
  if (hc.started && b.date_started && hc.started !== b.date_started)
    flags.push({ code: "date_conflict", detail: `Started ${b.date_started} in Bookmory vs ${hc.started} in Hardcover; kept Bookmory` });
  return flags;
}
