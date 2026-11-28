/**
 * Open Library lookups for the importer.
 *  - recoverTitle: complete a title Bookmory cut short, only on a clear match.
 *  - findCover: attach a cover + Open Library keys to a book that has none.
 * Both are conservative: ambiguity means "no match", never a guess.
 */
import { coverUrl, type OLResult } from "../openlibrary";
import { lastNameToken, norm } from "./common";

/** The two Open Library calls the importer needs (injectable so tests don't hit the network). */
export interface OLClient {
  search(p: { q?: string; title?: string; author?: string; isbn?: string; limit?: number }): Promise<OLResult[]>;
  edition(ref: { isbn?: string; editionKey?: string }): Promise<{ title: string; subtitle: string } | null>;
}

export interface Lookup {
  isbn13?: string;
  isbn10?: string;
  title: string;
  authors: string[];
}

export type Recovery =
  | { ok: true; title: string; result: OLResult }
  | { ok: false; reason: "no_match" | "ambiguous" | "offline"; detail: string };

const joinTitle = (title: string, subtitle: string) =>
  (subtitle && !norm(title).includes(norm(subtitle)) ? `${title}: ${subtitle}` : title).replace(/\s+/g, " ").trim();

const authorOverlaps = (r: OLResult, authors: string[]) => {
  const ours = authors.map(lastNameToken).filter(Boolean);
  if (!ours.length) return true;
  const theirs = r.authors.map(lastNameToken);
  return ours.some((o) => theirs.includes(o));
};

const SMALL = new Set(["a", "an", "the", "of", "in", "on", "and", "or", "to", "for", "with", "from", "at", "by", "as", "vs"]);

/** If the user's own text is Title Case, make the appended words Title Case too. */
function matchCase(prefix: string, rest: string): string {
  const words = prefix.split(/\s+/).filter((w) => w.length > 3 && /[a-z]/i.test(w));
  const caps = words.filter((w) => /^[A-Z]/.test(w)).length;
  if (!words.length || caps / words.length < 0.6) return rest;
  // The first chunk continues a cut-off word ("Healin" + "g"), so only later words are adjusted.
  return rest.replace(/(\s+)([a-z])(\w*)/g, (m, sp: string, c: string, tail: string) => (SMALL.has((c + tail).toLowerCase()) ? m : sp + c.toUpperCase() + tail));
}

/** Keep the user's own text; append only what Open Library has beyond it (so their casing and
 * punctuation survive). Aligns on letters/digits, since spacing and punctuation differ between sources. */
export function completeTitle(prefix: string, full: string): string | null {
  const want = norm(prefix).length;
  let seen = 0;
  let i = 0;
  for (; i < full.length && seen < want; i++) if (norm(full[i]).length) seen++;
  if (seen < want) return null;
  let rest = full.slice(i);
  // The cut may have ended on punctuation ("1773-") that the remainder repeats ("-1783").
  const trail = /[^A-Za-z0-9]*$/.exec(prefix)![0];
  if (/[^\s]/.test(trail)) rest = rest.slice(/^[^A-Za-z0-9]*/.exec(rest)![0].length);
  return (prefix + matchCase(prefix, rest)).replace(/\s+/g, " ").trim();
}

async function candidates(l: Lookup, c: OLClient): Promise<{ results: OLResult[]; byIsbn: boolean }> {
  const isbn = l.isbn13 || l.isbn10;
  if (isbn) {
    const r = await c.search({ isbn, limit: 5 });
    if (r.length) return { results: r, byIsbn: true };
  }
  return { results: await c.search({ title: l.title, author: l.authors[0], limit: 10 }), byIsbn: false };
}

export async function recoverTitle(l: Lookup, c: OLClient): Promise<Recovery> {
  const p = norm(l.title);
  let found;
  try { found = await candidates(l, c); } catch (e) {
    return { ok: false, reason: "offline", detail: e instanceof Error ? e.message : "Open Library unavailable" };
  }
  const trusted = found.results.filter((r) => found.byIsbn || authorOverlaps(r, l.authors));
  const longer = new Map<string, { full: string; r: OLResult }>();
  let fetches = 0;
  for (const r of trusted) {
    let full = joinTitle(r.title, r.subtitle);
    const n = norm(full);
    // Search results leave out subtitles. If this result's title is a (shorter) match for ours,
    // the edition record may hold the rest.
    if (n.length <= p.length && p.startsWith(n) && fetches < 3) {
      fetches++;
      const ed = await c.edition({ isbn: found.byIsbn ? l.isbn13 || l.isbn10 : undefined, editionKey: r.editionKey });
      if (ed) full = joinTitle(ed.title, ed.subtitle);
    }
    const nf = norm(full);
    if (nf.length > p.length && nf.startsWith(p)) longer.set(nf, { full, r });
  }
  if (longer.size === 0) return { ok: false, reason: "no_match", detail: "No Open Library title continues this text" };
  if (longer.size > 1) return { ok: false, reason: "ambiguous", detail: `${longer.size} different titles match` };
  const { full, r } = [...longer.values()][0];
  const title = completeTitle(l.title, full);
  return title ? { ok: true, title, result: r } : { ok: false, reason: "no_match", detail: "Couldn't align the titles" };
}

export interface CoverMatch { coverUrl: string; workKey: string; editionKey: string }

export async function findCover(l: Lookup, c: OLClient): Promise<CoverMatch | null> {
  let found;
  try { found = await candidates(l, c); } catch { return null; }
  const t = norm(l.title);
  const ok = found.results.filter((r) => r.coverId && (found.byIsbn || ((norm(joinTitle(r.title, r.subtitle)) === t || norm(r.title) === t) && authorOverlaps(r, l.authors))));
  const works = new Map(ok.map((r) => [r.key, r]));
  if (works.size !== 1) return null;
  const r = [...works.values()][0];
  return { coverUrl: coverUrl(r.coverId, "L"), workKey: r.key, editionKey: r.editionKey };
}
