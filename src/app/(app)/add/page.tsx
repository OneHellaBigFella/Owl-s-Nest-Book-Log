"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, PenLine, ScanBarcode, Search } from "lucide-react";
import { useData } from "@/lib/client/data";
import { uid } from "@/lib/client/utils";
import { OpenLibraryError, coverUrl, looksLikeIsbn, resultToBook, searchOpenLibrary, type OLResult } from "@/lib/openlibrary";
import { Button } from "@/components/ui/button";
import { BookForm, type Draft } from "@/components/book-form";
import { IsbnScanner } from "@/components/isbn-scanner";

const searchCache = new Map<string, OLResult[]>();

type SearchState = { status: "idle" } | { status: "loading" } | { status: "done"; results: OLResult[] } | { status: "error"; message: string };

export default function AddPage() {
  const { data, run } = useData();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  // Debounced search-as-you-type; stale responses are ignored.
  useEffect(() => {
    const term = q.trim();
    const n = ++seq.current; // also invalidates any in-flight search when the query gets short
    if (term.length < 2) return;
    const t = setTimeout(async () => {
      setState({ status: "loading" });
      try {
        const key = term.toLowerCase();
        let results = searchCache.get(key);
        if (!results) {
          results = await searchOpenLibrary(looksLikeIsbn(term) ? { isbn: term } : { q: term });
          searchCache.set(key, results);
          if (searchCache.size > 100) searchCache.delete(searchCache.keys().next().value!);
        }
        if (n === seq.current) setState({ status: "done", results });
      } catch (e) {
        if (n === seq.current) setState({ status: "error", message: e instanceof OpenLibraryError ? e.message : "Couldn't reach Open Library." });
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const idle = q.trim().length < 2;
  const onScan = useCallback((isbn: string) => { setScanning(false); setQ(isbn); }, []);

  const dupes = useMemo(() => {
    if (!draft || !data) return [];
    const t = draft.title.trim().toLowerCase();
    return data.books.filter((b) => (draft.isbn13 && b.isbn13 === draft.isbn13) || (t && b.title.toLowerCase() === t && b.authors[0]?.toLowerCase() === draft.authors?.[0]?.toLowerCase()));
  }, [draft, data]);

  const add = async (b: Draft) => {
    setBusy(true);
    const id = uid();
    const ok = await run({ op: "createBook", id, readId: uid(), book: b as never }, { toast: `Added “${b.title}”` });
    setBusy(false);
    if (ok) router.push(`/book?id=${id}`);
  };

  if (draft)
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <h1 className="text-3xl font-semibold">{draft.source === "openlibrary" ? "Check the details" : "Add a book"}</h1>
        {dupes.length > 0 && <p role="status" className="rounded-2xl bg-accent-soft px-4 py-3 text-sm text-accent">Looks like you already have this: <Link className="font-medium underline" href={`/book?id=${dupes[0].id}`}>{dupes[0].title}</Link>. You can still add it.</p>}
        <BookForm initial={draft} busy={busy} onSubmit={add} onCancel={() => setDraft(null)} />
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-3xl font-semibold md:text-4xl">Add a book</h1>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
          <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search Open Library" placeholder="Title, author or ISBN" className="h-14 w-full rounded-2xl border border-line bg-surface pl-12 pr-4 text-base focus-visible:border-accent" />
        </div>
        <Button variant="outline" size="icon" className="size-14" onClick={() => setScanning(true)} aria-label="Scan a barcode"><ScanBarcode className="size-6" /></Button>
      </div>

      {/* Always visible, so a missing result never blocks you. */}
      <Button variant="soft" size="lg" className="w-full" onClick={() => setDraft({ title: looksLikeIsbn(q) ? "" : q.trim(), source: "custom" })}>
        <PenLine className="size-5" />Add it manually{q.trim() && !looksLikeIsbn(q) ? ` · “${q.trim().slice(0, 30)}”` : ""}
      </Button>

      <div aria-live="polite">
        {!idle && state.status === "loading" && <p className="flex items-center gap-2 text-muted"><Loader2 className="size-4 animate-spin" />Searching Open Library…</p>}
        {!idle && state.status === "error" && <p role="alert" className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{state.message} You can still add the book manually.</p>}
        {!idle && state.status === "done" && state.results.length === 0 && <p className="text-muted">No results. Try fewer words, or add it manually above.</p>}
        {!idle && state.status === "done" && state.results.length > 0 && (
          <ul className="divide-y divide-line/60 rounded-card border border-line bg-surface">
            {state.results.map((r) => (
              <li key={r.key}>
                <button onClick={() => setDraft({ ...resultToBook(r), title: r.title } as Draft)} className="flex w-full items-center gap-4 p-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-2">
                  {r.coverId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={coverUrl(r.coverId, "S")} alt="" loading="lazy" className="h-20 w-14 shrink-0 rounded-md bg-surface-2 object-cover" />
                  ) : <div className="grid h-20 w-14 shrink-0 place-items-center rounded-md bg-surface-2 text-xs text-muted">No cover</div>}
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-medium">{r.title}</p>
                    <p className="truncate text-sm text-muted">{r.authors.slice(0, 2).join(", ") || "Unknown author"}{r.year ? ` · ${r.year}` : ""}</p>
                    {r.pages ? <p className="text-xs text-muted">{r.pages} pages</p> : null}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {scanning && <IsbnScanner onDetect={onScan} onClose={() => setScanning(false)} />}
    </div>
  );
}
