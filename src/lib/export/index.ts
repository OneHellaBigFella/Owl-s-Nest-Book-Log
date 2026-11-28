import { BOOK_COLUMNS } from "../schema";
import type { Data } from "../models";

const csvCell = (v: unknown) => {
  const s = Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const strip = <T extends object>(r: T) => {
  const { _row, _issues, ...rest } = r as T & { _row?: number; _issues?: unknown };
  void _row;
  void _issues;
  return rest;
};

/** All of a person's books as CSV (one row per book, columns in schema order). */
export function booksCsv(data: Pick<Data, "books">): string {
  return [BOOK_COLUMNS.join(","), ...data.books.map((b) => BOOK_COLUMNS.map((c) => csvCell((b as unknown as Record<string, unknown>)[c])).join(","))].join("\n");
}

/** Everything a person has, as JSON. */
export function everythingJson(data: Data, now = new Date()): string {
  return JSON.stringify(
    { exportedAt: now.toISOString(), books: data.books.map(strip), reads: data.reads.map(strip), sessions: data.sessions.map(strip), settings: data.settings },
    null,
    2,
  );
}

/** Trigger a browser download of text content. */
export function downloadText(filename: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
