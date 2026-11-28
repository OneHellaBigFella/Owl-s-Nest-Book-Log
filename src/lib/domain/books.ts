/**
 * Book / read-through rules shared by the server (authoritative) and the
 * client (optimistic updates). Pure functions only.
 *
 * The Books row always mirrors the LATEST read-through (status, date_started,
 * date_finished). The Reads tab keeps every read-through.
 */
import type { Book, Read, Row, Session } from "../models";
import type { ReadStatus, Status } from "../schema";

export type ReadLike = Read & { synthetic?: boolean };

const cmpDesc = (a: string | null, b: string | null) => {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a < b ? 1 : -1;
};

/** Read-throughs of a book, newest first. Books with dates but no Reads rows
 * (e.g. edited by hand) get one synthetic read built from the Books row. */
export function readsForBook(book: Book, reads: Read[]): ReadLike[] {
  const mine = reads.filter((r) => r.book_id === book.id);
  if (!mine.length) {
    if (!book.date_started && !book.date_finished) return [];
    const st = book.status;
    const status: ReadStatus | null =
      st === "Read" || st === "Did Not Finish" || st === "Paused" || st === "Currently Reading" ? st : null;
    return [
      {
        id: `book:${book.id}`,
        book_id: book.id,
        date_started: book.date_started,
        date_finished: book.date_finished,
        status,
        synthetic: true,
      },
    ];
  }
  // Keep sheet order as the tiebreaker (later rows are newer).
  return mine
    .map((r, i) => ({ r, i }))
    .sort((a, b) => cmpDesc(a.r.date_started ?? a.r.date_finished, b.r.date_started ?? b.r.date_finished) || b.i - a.i)
    .map((x) => x.r);
}

export const isOpenRead = (r: Read | undefined) =>
  !!r && !r.date_finished && (r.status === "Currently Reading" || r.status === "Paused" || r.status === null);

export interface StatusPlan {
  bookPatch: Partial<Book>;
  readInsert?: Omit<Read, "id">;
  readUpdate?: { id: string; patch: Partial<Read> };
}

/** What changes when a book's status is set to `next` on `today`. */
export function planStatusChange(book: Book, reads: Read[], next: Status, today: string): StatusPlan {
  const all = readsForBook(book, reads);
  const latest = all[0];
  const realLatest = latest && !latest.synthetic ? latest : undefined;
  const open = isOpenRead(latest) ? latest : undefined;
  const plan: StatusPlan = { bookPatch: { status: next } };

  const openReal = open && !open.synthetic ? open : undefined;
  if (next === "Want to Read") return plan;

  if (next === "Currently Reading" || next === "Paused") {
    if (open) {
      if (openReal) plan.readUpdate = { id: openReal.id, patch: { status: next } };
      else plan.readInsert = { book_id: book.id, date_started: open.date_started ?? today, date_finished: null, status: next };
      if (!book.date_started) plan.bookPatch.date_started = open.date_started ?? today;
      return plan;
    }
    // Start a new read-through (first read or a re-read).
    plan.readInsert = { book_id: book.id, date_started: today, date_finished: null, status: next };
    plan.bookPatch.date_started = today;
    plan.bookPatch.date_finished = null;
    return plan;
  }

  // Read / Did Not Finish: close the open read-through, or record one.
  const finished = next as ReadStatus;
  if (openReal) {
    plan.readUpdate = { id: openReal.id, patch: { status: finished, date_finished: today } };
    plan.bookPatch.date_started = openReal.date_started;
  } else if (open?.synthetic) {
    plan.readInsert = { book_id: book.id, date_started: open.date_started, date_finished: today, status: finished };
    plan.bookPatch.date_started = open.date_started;
  } else if (realLatest && realLatest.status === finished && realLatest.date_finished) {
    return plan; // already recorded
  } else {
    plan.readInsert = { book_id: book.id, date_started: null, date_finished: today, status: finished };
    plan.bookPatch.date_started = null;
  }
  plan.bookPatch.date_finished = today;
  return plan;
}

/** Book fields that should mirror the latest read after reads change. */
export function bookFieldsFromLatestRead(book: Book, reads: Read[]): Partial<Book> {
  const latest = readsForBook(book, reads)[0];
  if (!latest || latest.synthetic) return {};
  const patch: Partial<Book> = {};
  if (latest.date_started !== book.date_started) patch.date_started = latest.date_started;
  if (latest.date_finished !== book.date_finished) patch.date_finished = latest.date_finished;
  if (latest.status && latest.status !== book.status) patch.status = latest.status;
  return patch;
}

export function displayStatus(b: Book): Status {
  return b.status ?? "Want to Read";
}

/** Highest page reached, from the latest session with an end page. */
export function currentPage(bookId: string, sessions: Session[]): number | null {
  let best: { t: string; p: number } | null = null;
  for (const s of sessions) {
    if (s.book_id !== bookId || s.end_page == null) continue;
    const t = s.ended_at ?? s.started_at ?? "";
    if (!best || t >= best.t) best = { t, p: s.end_page };
  }
  return best?.p ?? null;
}

export function progress(book: Book, sessions: Session[]): number | null {
  if (book.status === "Read") return 1;
  const p = currentPage(book.id, sessions);
  if (p == null || !book.pages) return null;
  return Math.max(0, Math.min(1, p / book.pages));
}

export function bookStats(bookId: string, sessions: Session[]) {
  const mine = sessions.filter((s) => s.book_id === bookId);
  const minutes = mine.reduce((a, s) => a + (s.duration_minutes ?? 0), 0);
  // Pages/hour only from sessions that have both minutes and pages.
  let pMin = 0;
  let pages = 0;
  for (const s of mine) {
    const pr = s.pages_read ?? (s.start_page != null && s.end_page != null ? s.end_page - s.start_page : null);
    if (pr != null && pr > 0 && (s.duration_minutes ?? 0) > 0) {
      pages += pr;
      pMin += s.duration_minutes!;
    }
  }
  return { sessions: mine.length, minutes, pagesPerHour: pMin > 0 ? (pages / pMin) * 60 : null };
}

export function authorsText(b: Pick<Book, "authors">) {
  return b.authors.join(", ");
}

/** Most recent session's book, for the "Resume" button. */
export function lastSessionBook(books: Row<Book>[], sessions: Session[]): Row<Book> | null {
  let best: Session | null = null;
  for (const s of sessions) {
    if (!s.started_at) continue;
    if (!best || s.started_at > best.started_at!) best = s;
  }
  if (best) {
    const b = books.find((x) => x.id === best!.book_id);
    if (b) return b;
  }
  return books.find((b) => b.status === "Currently Reading") ?? null;
}
