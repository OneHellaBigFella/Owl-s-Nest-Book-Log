"use client";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, List, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useData } from "@/lib/client/data";
import { NO_FILTERS, SORTS, allTags, allYears, countByStatus, filterBooks, sortBooks, type Filters, type SortKey } from "@/lib/client/selectors";
import { STATUSES, FORMATS, type Status } from "@/lib/schema";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { BookRow, BookTile } from "@/components/book-card";
import { Empty } from "@/components/book-bits";

const sel = "h-10 rounded-xl border border-line bg-surface px-3 text-sm focus-visible:border-accent";

function Library() {
  const { data, loading } = useData();
  const params = useSearchParams();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState<Filters>(() => ({
    ...NO_FILTERS,
    status: (STATUSES as readonly string[]).includes(params.get("status") ?? "") ? (params.get("status") as Status) : "",
    q: params.get("q") ?? "",
  }));
  const [sort, setSort] = useState<SortKey>("recent");
  // Safe to read localStorage here: nothing view-dependent renders until the data has loaded on the client.
  const [view, setView] = useState<"grid" | "list">(() => {
    try { const v = typeof window === "undefined" ? null : localStorage.getItem("shelf-view"); return v === "list" ? "list" : "grid"; } catch { return "grid"; }
  });
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (params.get("focus")) {
      searchRef.current?.focus();
      router.replace("/library", { scroll: false });
    }
  }, [params, router]);
  const setViewMode = (v: "grid" | "list") => {
    setView(v);
    try { localStorage.setItem("shelf-view", v); } catch {}
  };
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  const books = useMemo(() => data?.books ?? [], [data]);
  const counts = useMemo(() => countByStatus(books), [books]);
  const tags = useMemo(() => allTags(books), [books]);
  const years = useMemo(() => allYears(books), [books]);
  const shown = useMemo(() => sortBooks(filterBooks(books, filters), sort), [books, filters, sort]);
  const active = Object.entries(filters).some(([k, v]) => k !== "q" && v !== NO_FILTERS[k as keyof Filters]);

  if (loading || !data) return <div className="animate-pulse space-y-4"><div className="h-12 rounded-2xl bg-surface-2" /><div className="grid grid-cols-3 gap-4 md:grid-cols-6">{Array.from({ length: 12 }, (_, i) => <div key={i} className="aspect-[2/3] rounded-lg bg-surface-2" />)}</div></div>;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold md:text-4xl">Library <span className="text-xl text-muted">{books.length}</span></h1>
        <Button asChild size="sm" variant="soft"><Link href="/add"><Plus className="size-4" />Add</Link></Button>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
          <input
            ref={searchRef}
            type="search"
            value={filters.q}
            onChange={(e) => set("q", e.target.value)}
            placeholder="Search title, author, tag, ISBN…"
            aria-label="Search library"
            className="h-12 w-full rounded-2xl border border-line bg-surface pl-12 pr-10 text-base focus-visible:border-accent"
          />
          {filters.q && <button onClick={() => set("q", "")} aria-label="Clear search" className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted"><X className="size-4" /></button>}
        </div>
        <Button variant={more || active ? "soft" : "outline"} size="icon" className="size-12" onClick={() => setMore((m) => !m)} aria-expanded={more} aria-label="Filters"><SlidersHorizontal className="size-5" /></Button>
        <div role="group" aria-label="View" className="flex overflow-hidden rounded-2xl border border-line bg-surface">
          {([["grid", LayoutGrid], ["list", List]] as const).map(([v, Icon]) => (
            <button key={v} onClick={() => setViewMode(v)} aria-pressed={view === v} aria-label={`${v} view`} className={cn("grid size-12 place-items-center", view === v ? "bg-accent-soft text-accent" : "text-muted")}><Icon className="size-5" /></button>
          ))}
        </div>
      </div>

      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:px-0">
        {(["", ...STATUSES] as const).map((s) => (
          <button key={s || "all"} onClick={() => set("status", s)} aria-pressed={filters.status === s}
            className={cn("h-10 shrink-0 rounded-full border px-4 text-sm font-medium", filters.status === s ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface")}>
            {s || "All"} <span className="opacity-60">{s ? counts[s] : books.length}</span>
          </button>
        ))}
      </div>

      {more && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3">
          <select aria-label="Tag" className={sel} value={filters.tag} onChange={(e) => set("tag", e.target.value)}><option value="">Any tag</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>
          <select aria-label="Format" className={sel} value={filters.format} onChange={(e) => set("format", e.target.value)}><option value="">Any format</option>{FORMATS.map((f) => <option key={f}>{f}</option>)}</select>
          <select aria-label="Minimum rating" className={sel} value={filters.minRating} onChange={(e) => set("minRating", Number(e.target.value))}><option value={0}>Any rating</option>{[2, 3, 3.5, 4, 4.5, 5].map((r) => <option key={r} value={r}>{r}+ stars</option>)}</select>
          <select aria-label="Year" className={sel} value={filters.year} onChange={(e) => set("year", e.target.value)}><option value="">Any year</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
          <select aria-label="Sort" className={cn(sel, "ml-auto")} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>{SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
          {active && <Button size="sm" variant="ghost" onClick={() => setFilters((f) => ({ ...NO_FILTERS, q: f.q }))}>Clear filters</Button>}
        </div>
      )}

      {books.length === 0 ? (
        <Empty title="Your shelf is empty"><p>Add your first book to get started.</p><Button asChild><Link href="/add"><Plus className="size-5" />Add a book</Link></Button></Empty>
      ) : shown.length === 0 ? (
        <Empty title="No matches"><p>Nothing fits those filters.</p><Button variant="outline" onClick={() => setFilters(NO_FILTERS)}>Clear all</Button></Empty>
      ) : view === "grid" ? (
        <ul className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
          {shown.map((b, i) => <li key={b.id}><BookTile book={b} priority={i < 6} /></li>)}
        </ul>
      ) : (
        <ul className="divide-y divide-line/60">{shown.map((b) => <li key={b.id}><BookRow book={b} /></li>)}</ul>
      )}
      <p className="sr-only" role="status">{shown.length} books shown</p>
    </div>
  );
}

export default function LibraryPage() {
  return <Suspense><Library /></Suspense>;
}
