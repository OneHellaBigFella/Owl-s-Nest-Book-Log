"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Play, Plus, TimerReset } from "lucide-react";
import { useData } from "@/lib/client/data";
import { useTimer } from "@/lib/client/use-timer";
import { nowIso, uid } from "@/lib/client/utils";
import { bookStats, currentPage, lastSessionBook, progress } from "@/lib/domain/books";
import { formatClock, formatMinutes } from "@/lib/domain/timer";
import { Button } from "@/components/ui/button";
import { Cover } from "@/components/cover";
import { Empty, ProgressBar } from "@/components/book-bits";
import { BookTile } from "@/components/book-card";
import type { Book, Row } from "@/lib/models";

export default function HomePage() {
  const { data, loading, run } = useData();
  const timer = useTimer();
  const router = useRouter();
  if (loading || !data) return <HomeSkeleton />;

  const reading = data.books.filter((b) => b.status === "Currently Reading");
  const resume = lastSessionBook(data.books, data.sessions);
  const paused = data.books.filter((b) => b.status === "Paused");
  const wantNext = data.books.filter((b) => b.status === "Want to Read").slice(0, 8);
  const timerBook = timer.state && data.books.find((b) => b.id === timer.state!.bookId);

  const start = async (b: Row<Book>) => {
    router.push("/timer");
    await run({ op: "timerStart", bookId: b.id, at: nowIso(), readId: uid() }, { silent: true });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-10">
      {/* The very first thing: pick up where you left off. */}
      {timerBook ? (
        <Button asChild size="lg" className="h-16 w-full justify-start gap-4 px-5 text-lg md:w-auto md:min-w-96">
          <Link href="/timer"><TimerReset className="size-6" /><span className="truncate">Back to {timerBook.title}</span><span className="tabular ml-auto opacity-80">{formatClock(timer.elapsed)}</span></Link>
        </Button>
      ) : resume ? (
        <Button size="lg" onClick={() => void start(resume)} className="h-16 w-full justify-start gap-4 px-5 text-lg md:w-auto md:min-w-96">
          <Play className="size-6 fill-current" />
          <span className="truncate">Resume {resume.title}</span>
        </Button>
      ) : null}

      <section aria-labelledby="now">
        <h1 id="now" className="mb-4 text-3xl font-semibold md:text-4xl">Now reading</h1>
        {reading.length === 0 ? (
          <Empty title="Nothing on the go">
            <p>Pick a book to start, or add one you’re about to read.</p>
            <Button asChild><Link href="/add"><Plus className="size-5" />Add a book</Link></Button>
          </Empty>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {reading.map((b) => {
              const p = progress(b, data.sessions);
              const page = currentPage(b.id, data.sessions);
              const st = bookStats(b.id, data.sessions);
              return (
                <li key={b.id} className="flex gap-4 rounded-card border border-line bg-surface p-4 shadow-soft">
                  <Link href={`/book?id=${b.id}`} aria-label={`Open ${b.title}`}><Cover book={b} className="w-24 shrink-0 sm:w-28" priority /></Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Link href={`/book?id=${b.id}`} className="font-serif text-xl font-semibold leading-tight line-clamp-2">{b.title}</Link>
                    <p className="mt-0.5 truncate text-sm text-muted">{b.authors.join(", ")}</p>
                    <div className="mt-auto space-y-3 pt-4">
                      {p !== null && (
                        <div>
                          <ProgressBar value={p} />
                          <p className="mt-1.5 text-xs text-muted">Page {page}{b.pages ? ` of ${b.pages}` : ""} · {Math.round(p * 100)}%{st.minutes ? ` · ${formatMinutes(st.minutes)} read` : ""}</p>
                        </div>
                      )}
                      <Button onClick={() => void start(b)} disabled={!!timer.state && timer.state.bookId !== b.id} className="w-full">
                        <Play className="size-4 fill-current" />{timer.state?.bookId === b.id ? "Open timer" : "Start reading"}
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {paused.length > 0 && (
        <section aria-labelledby="paused">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 id="paused" className="text-2xl font-semibold">Paused <span className="text-lg text-muted">{paused.length}</span></h2>
            <Link href="/library?status=Paused" className="text-sm text-accent">See all</Link>
          </div>
          <ul className="no-scrollbar -mx-5 flex gap-4 overflow-x-auto px-5 md:mx-0 md:px-0">
            {paused.map((b) => <li key={b.id} className="w-28 shrink-0 sm:w-32"><BookTile book={b} /></li>)}
          </ul>
        </section>
      )}

      {wantNext.length > 0 && (
        <section aria-labelledby="next">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 id="next" className="text-2xl font-semibold">Up next</h2>
            <Link href="/library?status=Want+to+Read" className="text-sm text-accent">See all</Link>
          </div>
          <ul className="no-scrollbar -mx-5 flex gap-4 overflow-x-auto px-5 md:mx-0 md:px-0">
            {wantNext.map((b) => <li key={b.id} className="w-28 shrink-0 sm:w-32"><BookTile book={b} /></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-5xl animate-pulse space-y-8" aria-busy="true" aria-label="Loading">
      <div className="h-16 rounded-2xl bg-surface-2 md:w-96" />
      <div className="h-9 w-48 rounded-xl bg-surface-2" />
      <div className="grid gap-4 sm:grid-cols-2">{[0, 1].map((i) => <div key={i} className="h-48 rounded-card bg-surface-2" />)}</div>
    </div>
  );
}
