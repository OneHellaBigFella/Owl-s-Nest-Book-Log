"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pause, Play, Square, Trash2 } from "lucide-react";
import { useData } from "@/lib/client/data";
import { useTimer } from "@/lib/client/use-timer";
import { nowIso, uid } from "@/lib/client/utils";
import { currentPage, progress } from "@/lib/domain/books";
import { formatClock, minutesByDay, pagesRead } from "@/lib/domain/timer";
import { dayKey, safeTimeZone } from "@/lib/time";
import { Button, Input } from "@/components/ui/button";
import { Cover } from "@/components/cover";
import { Empty, ProgressBar } from "@/components/book-bits";

/** Keep the screen on while reading, where the browser allows it. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const get = () => navigator.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {});
    void get();
    const vis = () => document.visibilityState === "visible" && void get();
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); void lock?.release().catch(() => {}); };
  }, [on]);
}

export default function TimerPage() {
  const { data, loading, run } = useData();
  const { state, elapsed, running, paused } = useTimer();
  const router = useRouter();
  const [stopping, setStopping] = useState(false);
  const [endPage, setEndPage] = useState("");
  const [startPageIn, setStartPageIn] = useState("");
  const [note, setNote] = useState("");
  const [finish, setFinish] = useState(false);
  const [saving, setSaving] = useState(false);
  useWakeLock(running);

  const book = state && data?.books.find((b) => b.id === state.bookId);
  const tz = safeTimeZone(data?.settings.timezone);
  const goal = Number(data?.settings.daily_minutes_goal) || 0;
  const prefill = useMemo(() => (data && state ? currentPage(state.bookId, data.sessions) ?? state.startPage : null), [data, state]);
  const todayMin = useMemo(() => {
    if (!data) return 0;
    const m = minutesByDay(data.sessions, tz).get(dayKey(new Date(), tz)) ?? 0;
    return m + elapsed / 60000;
  }, [data, tz, elapsed]);

  if (loading || !data) return <div className="animate-pulse mx-auto h-96 max-w-md rounded-card bg-surface-2" />;
  if (!state || !book)
    return (
      <div className="mx-auto max-w-md pt-10">
        <Empty title="No reading session running">
          <p>Start one from a book you’re reading.</p>
          <Button asChild><Link href="/">Go home</Link></Button>
        </Empty>
      </div>
    );

  const beginStop = () => {
    // Freeze the clock now so time spent entering the page isn't counted.
    if (running) void run({ op: "timerPause", at: nowIso() }, { silent: true });
    setEndPage(prefill != null ? String(prefill) : "");
    setStopping(true);
  };
  const cancelStop = () => {
    setStopping(false);
    void run({ op: "timerResume", at: nowIso() }, { silent: true });
  };
  const save = async () => {
    setSaving(true);
    const ep = endPage.trim() === "" ? null : Math.max(0, Math.round(Number(endPage)));
    const ok = await run(
      { op: "timerStop", at: nowIso(), sessionId: uid(), endPage: Number.isFinite(ep as number) ? ep : null, startPage: state.startPage == null && startPageIn !== "" ? Number(startPageIn) : undefined, note: note.trim(), finish, readId: uid() },
      { toast: finish ? `Finished “${book.title}”` : "Session saved" },
    );
    setSaving(false);
    if (ok) router.push(`/book?id=${book.id}`);
  };

  const sp = state.startPage ?? (startPageIn === "" ? null : Number(startPageIn));
  const epNum = endPage.trim() === "" ? null : Number(endPage);
  const pr = pagesRead(sp, epNum);
  const prog = progress(book, data.sessions);

  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center gap-8 pt-2 text-center md:pt-8">
      <Link href={`/book?id=${book.id}`} className="flex flex-col items-center gap-4">
        <Cover book={book} className={stopping ? "hidden w-32 md:block md:w-40" : "w-32 md:w-40"} priority />
        <div>
          <h1 className="font-serif text-2xl font-semibold leading-tight">{book.title}</h1>
          <p className="text-muted">{book.authors.join(", ")}</p>
        </div>
      </Link>

      <div>
        <p className="tabular font-serif text-7xl font-light tracking-tight md:text-8xl" aria-live="off" aria-label={`Elapsed ${formatClock(elapsed)}`}>{formatClock(elapsed)}</p>
        <p className="mt-2 text-sm text-muted" role="status">{stopping ? "Stopped. Where did you get to?" : paused ? "Paused" : "Reading…"}</p>
      </div>

      {!stopping ? (
        <>
          <div className="flex items-center gap-5">
            <Button size="icon" variant="outline" className="size-16 rounded-full" onClick={() => void run({ op: paused ? "timerResume" : "timerPause", at: nowIso() }, { silent: true })} aria-label={paused ? "Resume" : "Pause"}>
              {paused ? <Play className="size-7" /> : <Pause className="size-7" />}
            </Button>
            <Button size="lg" className="h-20 rounded-full px-10 text-lg" onClick={beginStop}><Square className="size-5 fill-current" />Stop</Button>
          </div>
          <div className="w-full space-y-3">
            {goal > 0 && <div><ProgressBar value={Math.min(1, todayMin / goal)} label="Today's goal" /><p className="mt-1.5 text-xs text-muted">Today: {Math.floor(todayMin)} of {goal} min</p></div>}
            {prog !== null && <p className="text-xs text-muted">{Math.round(prog * 100)}% through the book</p>}
            <Button variant="ghost" size="sm" className="text-muted" onClick={() => { router.push("/"); void run({ op: "timerDiscard" }); }}><Trash2 className="size-4" />Discard this session</Button>
          </div>
        </>
      ) : (
        <div className="w-full space-y-4 rounded-card border border-line bg-surface p-5 text-left shadow-soft">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-muted">I stopped on page{book.pages ? ` (of ${book.pages})` : ""}</span>
            <Input autoFocus inputMode="numeric" value={endPage} onChange={(e) => setEndPage(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => e.key === "Enter" && void save()} className="h-16 text-center font-serif text-3xl" aria-label="End page" />
          </label>
          {state.startPage == null && (
            <label className="flex items-center gap-3 text-sm"><span className="text-muted">I started on page</span><Input inputMode="numeric" value={startPageIn} onChange={(e) => setStartPageIn(e.target.value.replace(/\D/g, ""))} className="h-10 w-24 text-center" aria-label="Start page" placeholder="optional" /></label>
          )}
          {sp != null && <p className="text-center text-sm text-muted">Started on page {sp}{pr != null ? ` · ${pr} pages read` : epNum != null && epNum < sp ? " · end page is before the start, so pages won’t be counted" : ""}</p>}
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note (optional)" aria-label="Note" />
          {book.status !== "Read" && <label className="flex h-11 items-center gap-3"><input type="checkbox" checked={finish} onChange={(e) => setFinish(e.target.checked)} className="size-5 accent-[var(--accent)]" />I finished this book</label>}
          <div className="flex gap-3">
            <Button size="lg" className="flex-1" onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save session"}</Button>
            <Button size="lg" variant="outline" onClick={cancelStop}>Keep reading</Button>
          </div>
        </div>
      )}
    </div>
  );
}
