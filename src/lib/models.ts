/**
 * Row <-> object mapping for every tab. Parsing is lenient (see parse.ts);
 * serialization always produces the canonical, human-readable form.
 */
import {
  BOOK_COLUMNS,
  READ_COLUMNS,
  SESSION_COLUMNS,
  type Format,
  type ReadStatus,
  type Source,
  type Status,
  type TabName,
} from "./schema";
import {
  cellText,
  parseDate,
  parseFormat,
  parseInt0,
  parseList,
  parseMinutes,
  parseRating,
  parseReadStatus,
  parseSource,
  parseStatus,
  parseText,
  parseTimestamp,
  parseYear,
  type Parsed,
} from "./parse";
import { toLocalIso } from "./time";

export type CellValue = string | number;

export interface Book {
  id: string;
  title: string;
  subtitle: string;
  authors: string[];
  isbn13: string;
  isbn10: string;
  openlibrary_work_key: string;
  openlibrary_edition_key: string;
  cover_url: string;
  format: Format | null;
  binding: string;
  pages: number | null;
  publish_year: number | null;
  publisher: string;
  language: string;
  tags: string[];
  lists: string[];
  status: Status | null;
  rating: number | null;
  date_added: string | null;
  date_started: string | null;
  date_finished: string | null;
  review: string;
  private_notes: string;
  source: Source | null;
  updated_at: string | null;
}

export interface Read {
  id: string;
  book_id: string;
  date_started: string | null;
  date_finished: string | null;
  status: ReadStatus | null;
}

export interface Session {
  id: string;
  book_id: string;
  /** Normalised instant (UTC ISO) or null. */
  started_at: string | null;
  ended_at: string | null;
  duration_minutes: number | null;
  start_page: number | null;
  end_page: number | null;
  pages_read: number | null;
  location: string;
  note: string;
}

/** Row metadata attached to every parsed record. */
export interface RowMeta {
  /** 1-based Sheet row at read time. Informational only: never used to write. */
  _row: number;
  /** Columns whose text couldn't be parsed: column -> original text. */
  _issues: Record<string, string>;
}

export type Row<T> = T & RowMeta;

type Ctx = { tz: string };
interface FieldSpec<V> {
  parse: (raw: unknown, ctx: Ctx) => Parsed<V>;
  serialize: (v: V, ctx: Ctx) => CellValue;
  empty: V;
}

const text: FieldSpec<string> = { parse: parseText, serialize: (v) => v ?? "", empty: "" };
const list: FieldSpec<string[]> = { parse: parseList, serialize: (v) => (v ?? []).join(", "), empty: [] };
const num = (p: (raw: unknown) => Parsed<number | null>): FieldSpec<number | null> => ({
  parse: p,
  serialize: (v) => (v === null || v === undefined ? "" : v),
  empty: null,
});
const nullable = <V>(p: (raw: unknown) => Parsed<V | null>): FieldSpec<V | null> => ({
  parse: p,
  serialize: (v) => (v === null || v === undefined ? "" : String(v)),
  empty: null,
});
const timestamp: FieldSpec<string | null> = {
  parse: (raw, ctx) => {
    const r = parseTimestamp(raw, ctx.tz);
    return r.ok ? { ok: true, value: r.value ? r.value.toISOString() : null } : r;
  },
  serialize: (v, ctx) => (v ? toLocalIso(new Date(v), ctx.tz) : ""),
  empty: null,
};

type Spec<T> = { [K in keyof T]: FieldSpec<T[K]> };

export const BOOK_SPEC: Spec<Book> = {
  id: text,
  title: text,
  subtitle: text,
  authors: list,
  isbn13: { ...text, parse: (raw) => ({ ok: true, value: cellText(raw).replace(/[-\s]/g, "") }) },
  isbn10: { ...text, parse: (raw) => ({ ok: true, value: cellText(raw).replace(/[-\s]/g, "") }) },
  openlibrary_work_key: text,
  openlibrary_edition_key: text,
  cover_url: text,
  format: nullable(parseFormat),
  binding: text,
  pages: num(parseInt0),
  publish_year: num(parseYear),
  publisher: text,
  language: text,
  tags: list,
  lists: list,
  status: nullable(parseStatus),
  rating: num(parseRating),
  date_added: nullable(parseDate),
  date_started: nullable(parseDate),
  date_finished: nullable(parseDate),
  review: text,
  private_notes: text,
  source: nullable(parseSource),
  updated_at: timestamp,
};

export const READ_SPEC: Spec<Read> = {
  id: text,
  book_id: text,
  date_started: nullable(parseDate),
  date_finished: nullable(parseDate),
  status: nullable(parseReadStatus),
};

export const SESSION_SPEC: Spec<Session> = {
  id: text,
  book_id: text,
  started_at: timestamp,
  ended_at: timestamp,
  duration_minutes: num(parseMinutes),
  start_page: num(parseInt0),
  end_page: num(parseInt0),
  pages_read: num(parseInt0),
  location: text,
  note: text,
};

export const SPECS = { Books: BOOK_SPEC, Reads: READ_SPEC, Sessions: SESSION_SPEC } as const;
export const COLUMNS = { Books: BOOK_COLUMNS, Reads: READ_COLUMNS, Sessions: SESSION_COLUMNS } as const;
export type RecordTab = keyof typeof SPECS;
export type RecordOf<T extends RecordTab> = T extends "Books" ? Book : T extends "Reads" ? Read : Session;

/** Parse one row given as { header: cellText }. Missing columns parse as blank. */
export function parseRecord<T extends object>(
  spec: Spec<T>,
  cells: Record<string, string>,
  rowNumber: number,
  ctx: Ctx,
): Row<T> {
  const out = { _row: rowNumber, _issues: {} as Record<string, string> } as Row<T>;
  for (const key of Object.keys(spec) as (keyof T & string)[]) {
    const field = spec[key];
    const raw = cells[key] ?? "";
    const r = field.parse(raw, ctx);
    if (r.ok) {
      (out as T)[key] = r.value;
    } else {
      (out as T)[key] = field.empty;
      out._issues[key] = cellText(raw);
    }
  }
  return out;
}

/** Serialize a (partial) record into canonical cell values, keyed by column. */
export function serializeRecord<T extends object>(
  spec: Spec<T>,
  rec: Partial<T>,
  ctx: Ctx,
): Record<string, CellValue> {
  const out: Record<string, CellValue> = {};
  for (const key of Object.keys(rec) as (keyof T & string)[]) {
    if (!(key in spec)) continue;
    const v = rec[key];
    out[key] = spec[key].serialize(v as T[typeof key], ctx);
  }
  return out;
}

/** A blank record with every field empty. */
export function emptyRecord<T extends object>(spec: Spec<T>): T {
  const out = {} as T;
  for (const key of Object.keys(spec) as (keyof T)[]) {
    const e = spec[key].empty;
    (out as Record<keyof T, unknown>)[key] = Array.isArray(e) ? [] : e;
  }
  return out;
}

/** Comparable canonical string for a cell, used for conflict detection. */
export function canonicalCell(tab: TabName, col: string, raw: unknown, ctx: Ctx): string {
  if (tab === "Settings") return cellText(raw);
  const spec = SPECS[tab] as Record<string, FieldSpec<unknown>>;
  const field = spec[col];
  if (!field) return cellText(raw);
  const r = field.parse(raw, ctx);
  return r.ok ? String(field.serialize(r.value, ctx)) : cellText(raw);
}

export interface Settings {
  [key: string]: string;
}

export interface Data {
  books: Row<Book>[];
  reads: Row<Read>[];
  sessions: Row<Session>[];
  settings: Settings;
  /** Problems worth surfacing (missing columns, duplicate ids, unparsable cells). */
  warnings: string[];
  fetchedAt: string;
}
