"use client";
import Link from "next/link";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Play, Plus, Trash2 } from "lucide-react";
import { useData } from "@/lib/client/data";
import { useTimer } from "@/lib/client/use-timer";
import { nowIso, uid } from "@/lib/client/utils";
import { bookStats, currentPage, progress, readsForBook, displayStatus } from "@/lib/domain/books";
import { formatMinutes } from "@/lib/domain/timer";
import { sessionsFor } from "@/lib/client/selectors";
import { FORMATS, READ_STATUSES } from "@/lib/schema";
import type { Book } from "@/lib/models";
import type { BookInput } from "@/lib/ops";
import { dayKey, safeTimeZone } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Cover } from "@/components/cover";
import { Empty, ProgressBar, StatusPicker, Stars } from "@/components/book-bits";
import { EditableList, EditableNumber, EditableSelect, EditableText } from "@/components/editable";

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[7rem_1fr] items-start gap-2 border-b border-line/60 py-1.5 text-[0.95rem] last:border-0">
    <dt className="pt-1.5 text-sm text-muted">{label}</dt>
    <dd className="min-w-0">{children}</dd>
  </div>
);

export default function BookPage() {
  return (
    <Suspense fallback={<div className="animate-pulse space-y-4"><div className="h-64 rounded-card bg-surface-2" /></div>}>
      <BookView />
    </Suspense>
  );
}

function BookView() {
  const id = useSearchParams().get("id") ?? "";
  const { data, loading, run } = useData();
  const timer = useTimer();
  const router = useRouter();
  if (loading || !data) return <div className="animate-pulse space-y-4"><div className="h-64 rounded-card bg-surface-2" /></div>;
  const book = data.books.find((b) => b.id === id);
  if (!book)
    return <Empty title="Book not found"><p>It may have been deleted on another device.</p><Button asChild><Link href="/library">Back to library</Link></Button></Empty>;

  const tz = safeTimeZone(data.settings.timezone);
  const today = dayKey(new Date(), tz);
  const sessions = sessionsFor(data, book.id);
  const reads = readsForBook(book, data.reads);
  const stats = bookStats(book.id, data.sessions);
  const prog = progress(book, data.sessions);
  const page = currentPage(book.id, data.sessions);
  const status = displayStatus(book);

  /** Save one field; `base` lets the server detect a conflicting edit made on another device. */
  const save = <K extends keyof BookInput>(k: K, v: BookInput[K]) =>
    run({ op: "updateBook", id: book.id, patch: { [k]: v }, base: { [k]: book[k as keyof Book] } } as never, { silent: true });

  const start = async () => {
    router.push("/timer");
    await run({ op: "timerStart", bookId: book.id, at: nowIso(), readId: uid() }, { silent: true });
  };
  const timerElsewhere = !!timer.state && timer.state.bookId !== book.id;

  return (
    <article className="mx-auto max-w-5xl">
      <Link href="/library" className="mb-4 inline-flex h-10 items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" />Library</Link>
      <div className="grid gap-8 md:grid-cols-[16rem_1fr] md:gap-12">
        <div className="mx-auto w-44 md:mx-0 md:w-full">
          <Cover book={book} className="w-full shadow-soft" priority />
        </div>

        <div className="min-w-0 space-y-6">
          <header className="space-y-1">
            <EditableText label="title" value={book.title} display="font-serif text-3xl font-semibold leading-tight md:text-4xl" onSave={(v) => v && save("title", v)} />
            <div><EditableText label="subtitle" value={book.subtitle} placeholder="Add subtitle" display="text-lg text-muted" onSave={(v) => save("subtitle", v)} /></div>
            <div><EditableList label="authors" value={book.authors} placeholder="Add author" display="text-lg" onSave={(v) => save("authors", v)} /></div>
          </header>

          <StatusPicker value={status} onChange={(s) => run({ op: "setStatus", id: book.id, status: s, readId: uid() }, { toast: `Marked “${s}”` })} />

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Stars size="lg" value={book.rating} onChange={(v) => save("rating", v)} />
            {timerElsewhere ? null : <Button onClick={() => void start()} size="lg"><Play className="size-5 fill-current" />{timer.state?.bookId === book.id ? "Open timer" : "Start reading"}</Button>}
          </div>

          {(prog !== null || stats.sessions > 0) && (
            <section aria-label="Progress" className="space-y-3 rounded-card border border-line bg-surface p-4">
              {prog !== null && <div><ProgressBar value={prog} /><p className="mt-2 text-sm text-muted">{status === "Read" ? "Finished" : <>Page {page}{book.pages ? ` of ${book.pages}` : ""} · {Math.round(prog * 100)}%</>}</p></div>}
              <dl className="grid grid-cols-3 gap-3 text-center">
                {[[formatMinutes(stats.minutes), "total time"], [String(stats.sessions), stats.sessions === 1 ? "session" : "sessions"], [stats.pagesPerHour ? Math.round(stats.pagesPerHour).toString() : "—", "pages / hour"]].map(([v, l]) => (
                  <div key={l}><dd className="font-serif text-2xl font-semibold tabular">{v}</dd><dt className="text-xs text-muted">{l}</dt></div>
                ))}
              </dl>
            </section>
          )}

          <section aria-labelledby="details">
            <h2 id="details" className="mb-2 text-xl font-semibold">Details</h2>
            <dl>
              <Field label="Format"><EditableSelect label="format" value={book.format} options={FORMATS} onSave={(v) => save("format", v)} /></Field>
              <Field label="Pages"><EditableNumber label="pages" value={book.pages} onSave={(v) => save("pages", v)} /></Field>
              <Field label="Binding"><EditableText label="binding" value={book.binding} onSave={(v) => save("binding", v)} /></Field>
              <Field label="Publisher"><EditableText label="publisher" value={book.publisher} onSave={(v) => save("publisher", v)} /></Field>
              <Field label="Year"><EditableNumber label="publish year" value={book.publish_year} onSave={(v) => save("publish_year", v)} /></Field>
              <Field label="Language"><EditableText label="language" value={book.language} onSave={(v) => save("language", v)} /></Field>
              <Field label="ISBN-13"><EditableText label="ISBN-13" value={book.isbn13} onSave={(v) => save("isbn13", v.replace(/[-\s]/g, ""))} /></Field>
              <Field label="Tags"><EditableList label="tags" value={book.tags} onSave={(v) => save("tags", v)} /></Field>
              <Field label="Lists"><EditableList label="lists" value={book.lists} onSave={(v) => save("lists", v)} /></Field>
              <Field label="Cover URL"><EditableText label="cover URL" value={book.cover_url} placeholder="Paste an image link" onSave={(v) => save("cover_url", v)} /></Field>
            </dl>
            {Object.keys(book._issues).length > 0 && (
              <p className="mt-3 rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent">Some imported values couldn’t be read ({Object.entries(book._issues).map(([k, v]) => `${k}: “${v}”`).join(", ")}). Edit them here to fix them.</p>
            )}
          </section>

          <section aria-labelledby="reads">
            <div className="mb-2 flex items-center justify-between">
              <h2 id="reads" className="text-xl font-semibold">Read-throughs</h2>
              <Button size="sm" variant="soft" onClick={() => run({ op: "addRead", id: uid(), bookId: book.id, read: { date_started: today, date_finished: null, status: "Currently Reading" } }, { toast: "Started a new read-through" })}><Plus className="size-4" />Re-read</Button>
            </div>
            {reads.length === 0 ? <p className="text-sm text-muted">No dates yet. Starting or finishing the book records one.</p> : (
              <ul className="space-y-2">
                {reads.map((r, i) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-2.5 text-sm">
                    <span className="w-6 text-center text-muted">{reads.length - i}</span>
                    {r.synthetic ? <span className="text-muted">{r.date_started ?? "?"} → {r.date_finished ?? "…"}</span> : (
                      <>
                        <input type="date" aria-label="Started" defaultValue={r.date_started ?? ""} onBlur={(e) => (e.target.value || null) !== r.date_started && run({ op: "updateRead", id: r.id, patch: { date_started: e.target.value || null }, base: { date_started: r.date_started } }, { silent: true })} className="h-9 rounded-lg border border-line bg-bg px-2" />
                        <span aria-hidden>→</span>
                        <input type="date" aria-label="Finished" defaultValue={r.date_finished ?? ""} onBlur={(e) => (e.target.value || null) !== r.date_finished && run({ op: "updateRead", id: r.id, patch: { date_finished: e.target.value || null }, base: { date_finished: r.date_finished } }, { silent: true })} className="h-9 rounded-lg border border-line bg-bg px-2" />
                        <select aria-label="Read status" value={r.status ?? ""} onChange={(e) => run({ op: "updateRead", id: r.id, patch: { status: (e.target.value || null) as never }, base: { status: r.status } }, { silent: true })} className="h-9 rounded-lg border border-line bg-bg px-2"><option value="">—</option>{READ_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
                        <button onClick={() => run({ op: "deleteRead", id: r.id })} aria-label="Delete read-through" className="ml-auto grid size-9 place-items-center rounded-full text-muted hover:text-danger"><Trash2 className="size-4" /></button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="sessions">
            <div className="mb-2 flex items-center justify-between">
              <h2 id="sessions" className="text-xl font-semibold">Sessions</h2>
              <Button asChild size="sm" variant="soft"><Link href={`/log?book=${book.id}`}><Plus className="size-4" />Log past reading</Link></Button>
            </div>
            {sessions.length === 0 ? <p className="text-sm text-muted">No reading time logged yet.</p> : (
              <ul className="divide-y divide-line/60 rounded-2xl border border-line bg-surface">
                {sessions.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{s.started_at ? new Date(s.started_at).toLocaleDateString(undefined, { timeZone: tz, weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "Total"}{s.note ? <span className="font-normal text-muted"> · {s.note}</span> : null}</p>
                      <p className="text-muted">{s.duration_minutes != null ? formatMinutes(s.duration_minutes) : "—"}{s.pages_read ? ` · ${s.pages_read} pages` : ""}{s.end_page != null ? ` · to p. ${s.end_page}` : ""}</p>
                    </div>
                    <button onClick={() => run({ op: "deleteSession", id: s.id })} aria-label="Delete session" className="grid size-9 place-items-center rounded-full text-muted hover:text-danger"><Trash2 className="size-4" /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="review"><h2 id="review" className="mb-1 text-xl font-semibold">Review</h2><EditableText multiline label="review" value={book.review} placeholder="What did you think?" className="w-full" onSave={(v) => save("review", v)} /></section>
          <section aria-labelledby="notes"><h2 id="notes" className="mb-1 text-xl font-semibold">Private notes</h2><EditableText multiline label="private notes" value={book.private_notes} placeholder="Only you see these." className="w-full" onSave={(v) => save("private_notes", v)} /></section>

          <div className="pt-4">
            <Button variant="ghost" className="text-danger" onClick={async () => { router.push("/library"); await run({ op: "deleteBook", id: book.id }); }}><Trash2 className="size-4" />Delete book</Button>
          </div>
        </div>
      </div>
    </article>
  );
}
