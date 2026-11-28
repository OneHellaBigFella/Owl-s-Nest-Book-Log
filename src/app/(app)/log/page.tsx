"use client";
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check } from "lucide-react";
import { useData } from "@/lib/client/data";
import { uid } from "@/lib/client/utils";
import { currentPage } from "@/lib/domain/books";
import { formatMinutes, pagesRead } from "@/lib/domain/timer";
import { dayKey, safeTimeZone } from "@/lib/time";
import { Button, Input } from "@/components/ui/button";
import { Empty } from "@/components/book-bits";

const sel = "h-12 w-full rounded-2xl border border-line bg-surface px-3 text-base focus-visible:border-accent";
const digits = (s: string) => s.replace(/\D/g, "");

function LogForm() {
  const { data, loading, run } = useData();
  const params = useSearchParams();
  const tz = safeTimeZone(data?.settings.timezone);
  const [bookPick, setBookPick] = useState(params.get("book") ?? "");
  const [datePick, setDatePick] = useState("");
  const [time, setTime] = useState("");
  const [minutes, setMinutes] = useState("");
  // null = "not edited": show the default derived from the data (where you last stopped).
  const [startEdit, setStartEdit] = useState<string | null>(null);
  const [endPage, setEndPage] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const books = useMemo(() => (data?.books ?? []).filter((b) => b.status !== "Want to Read" || b.id === bookPick).sort((a, b) => (a.status === "Currently Reading" ? -1 : 0) - (b.status === "Currently Reading" ? -1 : 0) || a.title.localeCompare(b.title)), [data, bookPick]);
  const bookId = bookPick || books[0]?.id || "";
  const date = datePick || dayKey(new Date(), tz);
  const lastPage = data && bookId ? currentPage(bookId, data.sessions) : null;
  const startPage = startEdit ?? (lastPage != null ? String(lastPage) : "");
  const setBookId = (id: string) => { setBookPick(id); setStartEdit(null); setEndPage(""); };
  const setDate = setDatePick;
  const setStartPage = setStartEdit;

  if (loading || !data) return <div className="animate-pulse mx-auto h-96 max-w-lg rounded-card bg-surface-2" />;
  if (data.books.length === 0) return <Empty title="Add a book first"><Button asChild><Link href="/add">Add a book</Link></Button></Empty>;

  const mins = Number(minutes);
  const sp = startPage === "" ? null : Number(startPage);
  const ep = endPage === "" ? null : Number(endPage);
  const valid = !!bookId && !!date && mins >= 1 && mins <= 1440;
  const future = date > dayKey(new Date(), tz);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    const b = data.books.find((x) => x.id === bookId)!;
    const ok = await run({ op: "logSession", sessionId: uid(), bookId, date, time: time || undefined, minutes: mins, startPage: sp, endPage: ep, note: note.trim() }, { toast: `Logged ${formatMinutes(mins)} on “${b.title}”` });
    setSaving(false);
    if (ok) { setDone(b.id); setMinutes(""); setNote(""); setTime(""); }
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-lg space-y-5">
      <div><h1 className="text-3xl font-semibold md:text-4xl">Log past reading</h1><p className="mt-1 text-muted">Forgot to start the timer? Add it here.</p></div>
      <label className="block space-y-1.5"><span className="text-sm font-medium text-muted">Book</span>
        <select className={sel} value={bookId} onChange={(e) => { setBookId(e.target.value); setDone(null); }}>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5"><span className="text-sm font-medium text-muted">Date</span><Input type="date" value={date} max={dayKey(new Date(), tz)} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="block space-y-1.5"><span className="text-sm font-medium text-muted">Started at <span className="font-normal">(optional)</span></span><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      <label className="block space-y-1.5"><span className="text-sm font-medium text-muted">Minutes read</span>
        <Input autoFocus inputMode="numeric" value={minutes} onChange={(e) => setMinutes(digits(e.target.value))} className="h-16 text-center font-serif text-3xl" placeholder="30" />
        <div className="flex gap-2 pt-1">{[15, 30, 45, 60].map((m) => <button key={m} type="button" onClick={() => setMinutes(String(m))} className="h-10 flex-1 rounded-xl border border-line bg-surface text-sm font-medium hover:bg-surface-2 active:scale-95">{m}</button>)}</div></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5"><span className="text-sm font-medium text-muted">From page</span><Input inputMode="numeric" value={startPage} onChange={(e) => setStartPage(digits(e.target.value))} /></label>
        <label className="block space-y-1.5"><span className="text-sm font-medium text-muted">To page</span><Input inputMode="numeric" value={endPage} onChange={(e) => setEndPage(digits(e.target.value))} /></label>
      </div>
      {pagesRead(sp, ep) != null && <p className="text-sm text-muted">{pagesRead(sp, ep)} pages</p>}
      {sp != null && ep != null && ep < sp && <p className="text-sm text-danger">“To” is before “from”, so pages won’t be counted.</p>}
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" />
      {future && <p className="text-sm text-danger">That date is in the future.</p>}
      <Button type="submit" size="lg" className="w-full" disabled={!valid || saving || future}>{saving ? "Saving…" : "Log session"}</Button>
      {done && <p role="status" className="flex items-center gap-2 text-sm text-good"><Check className="size-4" />Saved. <Link href={`/book?id=${done}`} className="underline">View book</Link></p>}
    </form>
  );
}

export default function LogPage() {
  return <Suspense><LogForm /></Suspense>;
}
