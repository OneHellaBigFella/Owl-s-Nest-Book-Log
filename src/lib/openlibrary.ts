/**
 * Open Library search (https://openlibrary.org/developers/api). Free, no key.
 * Called straight from the browser (search, scanner) and from the importer, with a short timeout,
 * so a slow Open Library never blocks the app. Node callers also send a descriptive User-Agent
 * (browsers can't, and setting one would trigger a CORS preflight).
 */
import { z } from "zod";
import type { BookInput } from "./ops";

export const OL_USER_AGENT = "Shelf/1.0 (personal reading tracker; +https://github.com/OneHellaBigFella/Owl-s-Nest-Book-Log)";
/** Only Node (the importer) sets a User-Agent. */
const olHeaders = (): Record<string, string> => (typeof window === "undefined" ? { "User-Agent": OL_USER_AGENT, Accept: "application/json" } : { Accept: "application/json" });
const FIELDS = [
  "key", "title", "subtitle", "author_name", "first_publish_year", "isbn", "cover_i", "number_of_pages_median",
  "publisher", "language", "cover_edition_key", "edition_count",
].join(",");

const docSchema = z.object({
  key: z.string(),
  title: z.string().default(""),
  subtitle: z.string().optional(),
  author_name: z.array(z.string()).optional(),
  first_publish_year: z.number().optional(),
  isbn: z.array(z.string()).optional(),
  cover_i: z.number().optional(),
  number_of_pages_median: z.number().optional(),
  publisher: z.array(z.string()).optional(),
  language: z.array(z.string()).optional(),
  cover_edition_key: z.string().optional(),
  edition_count: z.number().optional(),
});
const resSchema = z.object({ numFound: z.number().optional(), docs: z.array(z.unknown()).default([]) });
export type OLDoc = z.infer<typeof docSchema>;

export interface OLResult {
  key: string;
  title: string;
  subtitle: string;
  authors: string[];
  year: number | null;
  coverId: number | null;
  pages: number | null;
  isbn13: string;
  isbn10: string;
  publisher: string;
  language: string;
  editionKey: string;
  editions: number;
}

export const coverUrl = (coverId: number | null | undefined, size: "S" | "M" | "L" = "M") =>
  coverId ? `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg` : "";

export function normalizeIsbn(s: string): string {
  return s.replace(/[^0-9Xx]/g, "").toUpperCase();
}
export function looksLikeIsbn(s: string): boolean {
  const n = normalizeIsbn(s);
  return (n.length === 10 || n.length === 13) && /^[0-9]+X?$/.test(n) && s.replace(/[\d\sXx-]/g, "") === "";
}

export function isbn10to13(isbn10: string): string {
  const core = "978" + isbn10.slice(0, 9);
  const sum = core.split("").reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
  return core + ((10 - (sum % 10)) % 10);
}

function toResult(d: OLDoc, wantedIsbn?: string): OLResult {
  const isbns = d.isbn ?? [];
  const w = wantedIsbn ? normalizeIsbn(wantedIsbn) : "";
  const i13 = w.length === 13 ? w : w.length === 10 ? isbn10to13(w) : isbns.find((x) => x.length === 13) ?? "";
  const i10 = w.length === 10 ? w : isbns.find((x) => x.length === 10) ?? "";
  return {
    key: d.key,
    title: d.title,
    subtitle: d.subtitle ?? "",
    authors: d.author_name ?? [],
    year: d.first_publish_year ?? null,
    coverId: d.cover_i ?? null,
    pages: d.number_of_pages_median ?? null,
    isbn13: i13,
    isbn10: i10,
    publisher: d.publisher?.[0] ?? "",
    language: d.language?.[0] ?? "",
    editionKey: d.cover_edition_key ?? "",
    editions: d.edition_count ?? 0,
  };
}

export class OpenLibraryError extends Error {}

export async function searchOpenLibrary(
  params: { q?: string; title?: string; author?: string; isbn?: string; limit?: number },
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<OLResult[]> {
  const url = new URL("https://openlibrary.org/search.json");
  if (params.isbn) url.searchParams.set("isbn", normalizeIsbn(params.isbn));
  if (params.q) url.searchParams.set("q", params.q);
  if (params.title) url.searchParams.set("title", params.title);
  if (params.author) url.searchParams.set("author", params.author);
  url.searchParams.set("fields", FIELDS);
  url.searchParams.set("limit", String(params.limit ?? 12));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 6000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(url, {
      headers: olHeaders(),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new OpenLibraryError(`Open Library returned ${res.status}`);
    const body = resSchema.parse(await res.json());
    return body.docs
      .map((d) => docSchema.safeParse(d))
      .filter((r) => r.success)
      .map((r) => toResult(r.data, params.isbn));
  } catch (e) {
    if (e instanceof OpenLibraryError) throw e;
    throw new OpenLibraryError(ctrl.signal.aborted ? "Open Library is taking too long to respond" : "Couldn't reach Open Library");
  } finally {
    clearTimeout(timer);
  }
}

/** Pre-fill values for the add-book form from a search result. */
export function resultToBook(r: OLResult): Partial<BookInput> {
  return {
    title: r.title,
    subtitle: r.subtitle,
    authors: r.authors.slice(0, 5),
    isbn13: r.isbn13,
    isbn10: r.isbn10,
    openlibrary_work_key: r.key,
    openlibrary_edition_key: r.editionKey,
    cover_url: coverUrl(r.coverId, "L"),
    pages: r.pages,
    publish_year: r.year,
    publisher: r.publisher,
    language: r.language,
    source: "openlibrary",
  };
}

const editionSchema = z.object({ title: z.string().default(""), subtitle: z.string().optional() });

/** Edition record (title + subtitle). Search results omit subtitles; edition records have them. */
export async function fetchEdition(
  ref: { isbn?: string; editionKey?: string },
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<{ title: string; subtitle: string } | null> {
  const url = ref.isbn
    ? `https://openlibrary.org/isbn/${normalizeIsbn(ref.isbn)}.json`
    : ref.editionKey
      ? `https://openlibrary.org/books/${encodeURIComponent(ref.editionKey)}.json`
      : null;
  if (!url) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 6000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(url, { headers: olHeaders(), signal: ctrl.signal, redirect: "follow" });
    if (!res.ok) return null;
    const e = editionSchema.parse(await res.json());
    const clean = (x: string) => x.replace(/\s+/g, " ").trim();
    return { title: clean(e.title), subtitle: clean(e.subtitle ?? "") };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
