/**
 * Turns parsed Bookmory rows (+ optional Hardcover/Open Library results) into a plan against the
 * current Sheet contents. Pure: no I/O. Re-running is safe because:
 *  - every imported row has a deterministic id derived from its natural key (so the same book
 *    is always the same row, even if you later rename it in the Sheet);
 *  - a book already present is never overwritten. A re-run only completes missing METADATA
 *    (title cut-off, cover, ISBN, binding, publisher, year, language), never your own
 *    data (rating, review, status, dates);
 *  - a book that matches one you added by hand (same ISBN or title+author) is skipped.
 */
import type { Book, Data, Read, Session } from "../models";
import { stableId, norm, type Flag } from "./common";
import type { ParsedBook, ParsedRead } from "./bookmory";
import type { CoverMatch, Recovery } from "./recover";
import { coverUrl } from "../openlibrary";
import type { Tx } from "../repo/repo";

export interface LookupResult {
  recovery?: Recovery;
  cover?: CoverMatch | null;
}

export interface PlannedBook {
  title: string;
  rowNumber: number;
  id: string;
  record: Partial<Book> & { id: string };
  raw: Record<string, string>;
  reads: { id: string; book_id: string; rec: ParsedRead }[];
  session: Partial<Session> & { id: string } | null;
}
export interface PlannedUpdate {
  id: string;
  title: string;
  patch: Partial<Book>;
  base: Partial<Book>;
  reads: PlannedBook["reads"];
  session: PlannedBook["session"];
}
export interface ImportPlan {
  inserts: PlannedBook[];
  updates: PlannedUpdate[];
  skipped: { title: string; reason: string }[];
  flagged: { title: string; rowNumber: number; flags: Flag[] }[];
  recovered: { from: string; to: string }[];
  /** Books that appear only as leaked fragments inside notes. */
  possiblyMissing: { title: string; author: string }[];
  totals: { rows: number; reads: number; sessions: number; covers: number; ignored: Record<string, number> };
}

const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
const emptyLike = (v: unknown) => (Array.isArray(v) ? [] : typeof v === "number" ? null : "");

/** Metadata that a re-run may complete when blank. Never user-authored fields (rating, review, notes,
 * status, dates, and also tags/lists, which are yours to curate: clearing them must stick). */
const COMPLETABLE = [
  "subtitle", "isbn13", "isbn10", "openlibrary_work_key", "openlibrary_edition_key", "cover_url",
  "format", "binding", "pages", "publish_year", "publisher", "language",
] as const satisfies readonly (keyof Book)[];

export function planImport(parsed: ParsedBook[], data: Pick<Data, "books" | "reads" | "sessions">, lookups: Map<string, LookupResult>): ImportPlan {
  const plan: ImportPlan = {
    inserts: [], updates: [], skipped: [], flagged: [], recovered: [], possiblyMissing: [],
    totals: { rows: parsed.length, reads: 0, sessions: 0, covers: 0, ignored: {} },
  };
  const seen = new Set<string>();
  const booksById = new Map(data.books.map((b) => [b.id, b]));
  const readIds = new Set(data.reads.map((r) => r.id));
  const sessionIds = new Set(data.sessions.map((s) => s.id));
  const hasReads = new Set(data.reads.map((r) => r.book_id));

  for (const p of parsed) {
    for (const i of p.ignored) plan.totals.ignored[i] = (plan.totals.ignored[i] ?? 0) + 1;
    if (seen.has(p.id)) { plan.skipped.push({ title: p.rawTitle, reason: "duplicate row in the file" }); continue; }
    seen.add(p.id);

    // Candidate record = Bookmory (+ Hardcover already merged) + Open Library findings.
    const cand: Partial<Book> & { title: string } = { ...p.book, authors: [...(p.book.authors ?? [])], tags: [...(p.book.tags ?? [])], lists: [...(p.book.lists ?? [])] };
    const flags = [...p.flags];
    const look = lookups.get(p.id);
    if (look?.recovery) {
      const r = look.recovery;
      if (r.ok) {
        plan.recovered.push({ from: p.rawTitle, to: r.title });
        cand.title = r.title;
        const x = r.result;
        if (blank(cand.openlibrary_work_key)) cand.openlibrary_work_key = x.key;
        if (blank(cand.openlibrary_edition_key) && x.editionKey) cand.openlibrary_edition_key = x.editionKey;
        if (blank(cand.cover_url) && x.coverId) cand.cover_url = coverUrl(x.coverId, "L");
        if (blank(cand.isbn13) && x.isbn13 && !p.raw.isbn13) cand.isbn13 = x.isbn13;
        const i = flags.findIndex((f) => f.code === "truncated_title");
        if (i >= 0) flags.splice(i, 1);
      } else {
        const f = flags.find((f) => f.code === "truncated_title");
        if (f) f.detail = `Title still cut short: ${r.reason === "offline" ? "couldn't reach Open Library" : r.detail}. Fix by hand if you like`;
      }
    }
    if (look?.cover) {
      if (blank(cand.cover_url)) { cand.cover_url = look.cover.coverUrl; plan.totals.covers++; }
      if (blank(cand.openlibrary_work_key)) cand.openlibrary_work_key = look.cover.workKey;
      if (blank(cand.openlibrary_edition_key) && look.cover.editionKey) cand.openlibrary_edition_key = look.cover.editionKey;
    }

    const bookId = p.id;
    const reads = p.reads.map((rec, n) => ({ id: stableId(`${p.key}|read|${n}`), book_id: bookId, rec }));
    const sessionId = stableId(`${p.key}|imported-total`);
    const session: PlannedBook["session"] = p.importedMinutes
      ? { id: sessionId, book_id: bookId, started_at: null, ended_at: null, duration_minutes: p.importedMinutes, note: "imported total" }
      : null;

    const existing = booksById.get(p.id);
    if (existing) {
      // Re-run: complete metadata only.
      const patch: Partial<Book> = {};
      const base: Partial<Book> = {};
      for (const k of COMPLETABLE) {
        if (blank(existing[k]) && !blank(cand[k])) {
          (patch as Record<string, unknown>)[k] = cand[k];
          (base as Record<string, unknown>)[k] = emptyLike(cand[k]);
        }
      }
      // A cut-off title is only completed while it is still exactly what we imported.
      if (existing.title === p.rawTitle && cand.title !== p.rawTitle) { patch.title = cand.title; base.title = p.rawTitle; }
      // Keep reporting a title that is still cut short, until it has been fixed.
      const stillCut = p.truncated && patch.title === undefined && existing.title === p.rawTitle;
      const carry = stillCut ? flags.filter((f) => f.code === "truncated_title") : [];
      const newReads = hasReads.has(bookId) ? [] : reads.filter((r) => !readIds.has(r.id));
      const newSession = session && !sessionIds.has(session.id) ? session : null;
      if (Object.keys(patch).length || newReads.length || newSession) {
        plan.updates.push({ id: bookId, title: existing.title, patch, base, reads: newReads, session: newSession });
        plan.totals.reads += newReads.length;
        if (newSession) plan.totals.sessions++;
        if (carry.length) plan.flagged.push({ title: cand.title, rowNumber: p.rowNumber, flags: carry });
      } else {
        plan.skipped.push({ title: existing.title, reason: "already imported, nothing new to add" });
        if (carry.length) plan.flagged.push({ title: existing.title, rowNumber: p.rowNumber, flags: carry });
      }
      continue;
    }

    // Same book added some other way (by hand, or another import)?
    const firstAuthor = norm(cand.authors?.[0] ?? "");
    const dupe = data.books.find((b) =>
      (cand.isbn13 && b.isbn13 === cand.isbn13) ||
      ((norm(b.title) === norm(cand.title) || norm(b.title) === norm(p.titlePrefix)) && norm(b.authors[0] ?? "") === firstAuthor),
    );
    if (dupe) { plan.skipped.push({ title: p.rawTitle, reason: `already in your library as “${dupe.title}”` }); continue; }

    plan.inserts.push({ title: cand.title, rowNumber: p.rowNumber, id: bookId, record: { ...cand, id: bookId }, raw: p.raw, reads, session });
    plan.totals.reads += reads.length;
    if (session) plan.totals.sessions++;
    if (flags.length) plan.flagged.push({ title: cand.title, rowNumber: p.rowNumber, flags });
  }

  // Books that only exist as leaked fragments in notes.
  const known = new Set([...parsed.map((p) => norm(p.titlePrefix)), ...data.books.map((b) => norm(b.title))]);
  const missing = new Map<string, { title: string; author: string }>();
  for (const p of parsed) for (const l of p.leaked) {
    const k = norm(l.title);
    if (k && !known.has(k) && !missing.has(k)) missing.set(k, { title: l.title, author: l.author });
  }
  plan.possiblyMissing = [...missing.values()];
  return plan;
}

/** Queue the plan on a Tx. One batched write per tab. */
export function applyPlan(tx: Tx, plan: ImportPlan) {
  const addReads = (reads: PlannedBook["reads"]) => {
    for (const r of reads) {
      const { raw, ...rec } = r.rec;
      void raw;
      tx.insert("Reads", { ...rec, id: r.id, book_id: r.book_id } as Partial<Read> & { id: string });
    }
  };
  for (const b of plan.inserts) {
    // Text that couldn't be parsed is kept only where the column is text (ISBNs); a non-numeric page count can't be stored.
    const kept: Partial<Book> = {};
    if (b.raw.isbn13) kept.isbn13 = b.raw.isbn13;
    if (b.raw.isbn10) kept.isbn10 = b.raw.isbn10;
    tx.insert("Books", { ...b.record, ...kept });
    addReads(b.reads);
    if (b.session) tx.insert("Sessions", b.session);
  }
  for (const u of plan.updates) {
    if (Object.keys(u.patch).length) tx.update("Books", u.id, u.patch, u.base);
    addReads(u.reads);
    if (u.session) tx.insert("Sessions", u.session);
  }
}

export function formatSummary(plan: ImportPlan, opts: { dryRun: boolean; lookups: boolean }): string {
  const L: string[] = [];
  const verb = opts.dryRun ? "Would import" : "Imported";
  L.push("", opts.dryRun ? "DRY RUN: nothing was written." : "Done.", "");
  L.push(`Rows read:        ${plan.totals.rows}`);
  L.push(`${verb.padEnd(17)} ${plan.inserts.length} new books, ${plan.totals.reads} read-throughs, ${plan.totals.sessions} imported-total sessions`);
  if (plan.updates.length) L.push(`${opts.dryRun ? "Would update" : "Updated"}:         ${plan.updates.length} existing books (filled in missing details only)`);
  L.push(`Skipped:          ${plan.skipped.length}`);
  for (const s of plan.skipped.slice(0, 8)) L.push(`   - ${s.title}: ${s.reason}`);
  if (plan.skipped.length > 8) L.push(`   … and ${plan.skipped.length - 8} more (all “already imported”)`);
  L.push(`Flagged:          ${plan.flagged.length}`);
  for (const f of plan.flagged) {
    L.push(`   - ${f.title} (row ${f.rowNumber})`);
    for (const x of f.flags) L.push(`       · ${x.detail}`);
  }
  if (plan.recovered.length) {
    L.push("", `Recovered ${plan.recovered.length} cut-off titles from Open Library:`);
    for (const r of plan.recovered) L.push(`   - ${r.from}  →  ${r.to}`);
  }
  if (plan.totals.covers) L.push("", `Added ${plan.totals.covers} covers from Open Library.`);
  if (!opts.lookups) L.push("", "Open Library lookups were skipped (--no-lookup), so cut-off titles were left as they are.");
  const ign = Object.entries(plan.totals.ignored);
  if (ign.length) L.push("", `Not stored (no place for it in Shelf): ${ign.map(([k, n]) => `${k} (${n})`).join(", ")}`);
  if (plan.possiblyMissing.length) {
    L.push("", `Possibly missing books. These appeared only as leftover text inside notes, not as rows:`);
    for (const m of plan.possiblyMissing) L.push(`   - ${m.title}${m.author ? ` by ${m.author}` : ""}`);
  }
  return L.join("\n");
}
