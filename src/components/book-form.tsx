"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { FORMATS, STATUSES } from "@/lib/schema";
import type { BookInput } from "@/lib/ops";
import { Cover } from "./cover";
import { Button, Input, Textarea } from "./ui/button";

export type Draft = Partial<BookInput> & { title: string };

const split = (s: string) => [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))];
const num = (s: string) => (s.trim() === "" ? null : Number.isFinite(Number(s)) ? Math.max(0, Math.round(Number(s))) : null);

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={`block space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}><span className="text-sm font-medium text-muted">{label}</span>{children}</label>;
}

/** Add-book form. Starts empty (manual) or pre-filled from Open Library; every field is editable. */
export function BookForm({ initial, onSubmit, onCancel, busy }: { initial: Draft; onSubmit: (b: Draft) => void; onCancel: () => void; busy?: boolean }) {
  const [v, setV] = useState({
    title: initial.title ?? "",
    subtitle: initial.subtitle ?? "",
    authors: (initial.authors ?? []).join(", "),
    format: initial.format ?? "",
    status: initial.status ?? "Want to Read",
    pages: initial.pages != null ? String(initial.pages) : "",
    year: initial.publish_year != null ? String(initial.publish_year) : "",
    publisher: initial.publisher ?? "",
    isbn13: initial.isbn13 ?? "",
    isbn10: initial.isbn10 ?? "",
    binding: initial.binding ?? "",
    language: initial.language ?? "",
    tags: (initial.tags ?? []).join(", "),
    lists: (initial.lists ?? []).join(", "),
    cover_url: initial.cover_url ?? "",
  });
  const [more, setMore] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.title.trim()) return;
    onSubmit({
      ...initial,
      title: v.title.trim(),
      subtitle: v.subtitle.trim(),
      authors: split(v.authors),
      format: (v.format || null) as BookInput["format"],
      status: v.status as BookInput["status"],
      pages: num(v.pages),
      publish_year: num(v.year),
      publisher: v.publisher.trim(),
      isbn13: v.isbn13.replace(/[-\s]/g, ""),
      isbn10: v.isbn10.replace(/[-\s]/g, ""),
      binding: v.binding.trim(),
      language: v.language.trim(),
      tags: split(v.tags),
      lists: split(v.lists),
      cover_url: v.cover_url.trim(),
      source: initial.source ?? "custom",
    });
  };

  const preview = { id: "preview", title: v.title || "Untitled", authors: split(v.authors), cover_url: v.cover_url.trim() };
  const sel = "h-11 w-full rounded-2xl border border-line bg-surface px-3 text-base focus-visible:border-accent";
  return (
    <form onSubmit={submit} className="grid gap-6 md:grid-cols-[11rem_1fr]">
      <div className="mx-auto w-36 md:mx-0 md:w-full"><Cover book={preview} className="w-full" /><p className="mt-2 text-center text-xs text-muted">{v.cover_url ? "" : "Placeholder cover from the title"}</p></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title *" wide><Input required autoFocus value={v.title} onChange={set("title")} maxLength={500} /></Field>
        <Field label="Author(s)" wide><Input value={v.authors} onChange={set("authors")} placeholder="Separate several with commas" /></Field>
        <Field label="Format"><select className={sel} value={v.format} onChange={set("format")}><option value="">—</option>{FORMATS.map((f) => <option key={f}>{f}</option>)}</select></Field>
        <Field label="Status"><select className={sel} value={v.status} onChange={set("status")}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Pages"><Input inputMode="numeric" value={v.pages} onChange={set("pages")} /></Field>
        <Field label="Tags"><Input value={v.tags} onChange={set("tags")} placeholder="Fiction, Philosophy" /></Field>
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex h-10 items-center gap-1.5 text-sm font-medium text-accent sm:col-span-2"><ChevronDown className={`size-4 transition-transform ${more ? "rotate-180" : ""}`} />{more ? "Fewer details" : "More details"}</button>
        {more && (
          <>
            <Field label="Subtitle" wide><Input value={v.subtitle} onChange={set("subtitle")} /></Field>
            <Field label="Publisher"><Input value={v.publisher} onChange={set("publisher")} /></Field>
            <Field label="Year"><Input inputMode="numeric" value={v.year} onChange={set("year")} /></Field>
            <Field label="ISBN-13"><Input value={v.isbn13} onChange={set("isbn13")} /></Field>
            <Field label="ISBN-10"><Input value={v.isbn10} onChange={set("isbn10")} /></Field>
            <Field label="Binding"><Input value={v.binding} onChange={set("binding")} placeholder="Hardcover, Paperback…" /></Field>
            <Field label="Language"><Input value={v.language} onChange={set("language")} placeholder="en" /></Field>
            <Field label="Lists"><Input value={v.lists} onChange={set("lists")} /></Field>
            <Field label="Cover image URL" wide><Input type="url" value={v.cover_url} onChange={set("cover_url")} placeholder="https://… (optional)" /></Field>
          </>
        )}
        <div className="flex gap-3 pt-2 sm:col-span-2">
          <Button type="submit" size="lg" className="flex-1" disabled={busy || !v.title.trim()}>{busy ? "Adding…" : "Add to shelf"}</Button>
          <Button type="button" variant="outline" size="lg" onClick={onCancel}>Back</Button>
        </div>
      </div>
    </form>
  );
}
export { Textarea };
