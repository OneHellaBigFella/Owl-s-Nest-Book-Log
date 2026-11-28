import type { Book, Data, Row, Session } from "../models";
import { STATUSES, type Status } from "../schema";
import { displayStatus } from "../domain/books";

export interface Filters {
  q: string;
  status: Status | "";
  tag: string;
  format: string;
  minRating: number;
  year: string;
}
export const NO_FILTERS: Filters = { q: "", status: "", tag: "", format: "", minRating: 0, year: "" };

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ");

/** Every word in the query must appear somewhere in the book's searchable text. */
export function matchesSearch(b: Book, q: string): boolean {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm([b.title, b.subtitle, b.authors.join(" "), b.tags.join(" "), b.lists.join(" "), b.isbn13, b.isbn10, b.publisher].join(" "));
  return words.every((w) => hay.includes(w));
}

export function filterBooks(books: Row<Book>[], f: Filters): Row<Book>[] {
  return books.filter((b) => {
    if (f.status && displayStatus(b) !== f.status) return false;
    if (f.tag && !b.tags.some((t) => t.toLowerCase() === f.tag.toLowerCase())) return false;
    if (f.format && b.format !== f.format) return false;
    if (f.minRating && (b.rating ?? 0) < f.minRating) return false;
    if (f.year) {
      const y = (b.date_finished ?? b.date_started ?? "").slice(0, 4);
      if (y !== f.year) return false;
    }
    return matchesSearch(b, f.q);
  });
}

export type SortKey = "recent" | "title" | "author" | "rating" | "finished";
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "recent", label: "Recently updated" },
  { key: "finished", label: "Date finished" },
  { key: "title", label: "Title" },
  { key: "author", label: "Author" },
  { key: "rating", label: "Rating" },
];

export function sortBooks(books: Row<Book>[], key: SortKey): Row<Book>[] {
  const arr = [...books];
  const text = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  const desc = (a: string | null, b: string | null) => (a ?? "") < (b ?? "") ? 1 : (a ?? "") > (b ?? "") ? -1 : 0;
  switch (key) {
    case "title": return arr.sort((a, b) => text(a.title, b.title));
    case "author": return arr.sort((a, b) => text(a.authors[0] ?? "~", b.authors[0] ?? "~") || text(a.title, b.title));
    case "rating": return arr.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || text(a.title, b.title));
    case "finished": return arr.sort((a, b) => desc(a.date_finished, b.date_finished) || desc(a.date_started, b.date_started));
    default: return arr.sort((a, b) => desc(a.updated_at ?? a.date_added, b.updated_at ?? b.date_added) || desc(a.date_started, b.date_started));
  }
}

export function allTags(books: Book[]): string[] {
  const m = new Map<string, { name: string; n: number }>();
  for (const b of books) for (const t of b.tags) {
    const k = t.toLowerCase();
    const e = m.get(k);
    if (e) e.n++; else m.set(k, { name: t, n: 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((x) => x.name);
}

export function allYears(books: Book[]): string[] {
  const s = new Set<string>();
  for (const b of books) {
    const y = (b.date_finished ?? b.date_started ?? "").slice(0, 4);
    if (y) s.add(y);
  }
  return [...s].sort().reverse();
}

export const countByStatus = (books: Book[]) => {
  const c = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  for (const b of books) c[displayStatus(b)]++;
  return c;
};

export const sessionsFor = (d: Data, bookId: string): Row<Session>[] =>
  d.sessions.filter((s) => s.book_id === bookId).sort((a, b) => (b.started_at ?? "") < (a.started_at ?? "") ? -1 : 1);
