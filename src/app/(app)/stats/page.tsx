"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Flame, Check } from "lucide-react";
import { useData } from "@/lib/client/data";
import { cn } from "@/lib/cn";
import { MONTHS, finishedInYear, finishedReads, heatmap, monthly, pace, pagesPerHourTrend, streaks, topTags, undatedMinutes } from "@/lib/domain/stats";
import { formatMinutes, minutesByDay } from "@/lib/domain/timer";
import { dayKey, safeTimeZone } from "@/lib/time";
import { Empty } from "@/components/book-bits";
import { Button } from "@/components/ui/button";
import { Columns, DataTable, Heatmap, LineChart, Meter, RankedBars } from "@/components/charts";
import { EditableNumber } from "@/components/editable";

type Metric = "books" | "hours" | "pages";
const METRICS: { key: Metric; label: string; unit: string }[] = [
  { key: "books", label: "Books", unit: "books" },
  { key: "hours", label: "Hours", unit: "hours" },
  { key: "pages", label: "Pages", unit: "pages" },
];

const Card = ({ title, sub, children, className }: { title: string; sub?: string; children: React.ReactNode; className?: string }) => (
  <section aria-label={title} className={cn("rounded-card border border-line bg-surface p-5 shadow-soft", className)}>
    <h2 className="text-xl font-semibold">{title}</h2>
    {sub && <p className="mb-4 text-sm text-muted">{sub}</p>}
    {!sub && <div className="mb-4" />}
    {children}
  </section>
);

export default function StatsPage() {
  const { data, loading, run } = useData();
  const tz = safeTimeZone(data?.settings.timezone);
  const today = dayKey(new Date(), tz);
  const [yearSel, setYearSel] = useState<number | null>(null);
  const [metric, setMetric] = useState<Metric>("books");
  const year = yearSel ?? Number(today.slice(0, 4));

  const calc = useMemo(() => {
    if (!data) return null;
    const goal = Number(data.settings.yearly_book_goal) || 0;
    const dailyGoal = Number(data.settings.daily_minutes_goal) || 0;
    const fr = finishedReads(data.books, data.reads);
    const years = [...new Set([Number(today.slice(0, 4)), ...fr.map((f) => Number(f.date.slice(0, 4)))])].sort((a, b) => b - a);
    const finished = finishedInYear(fr, year).length;
    const minutes = minutesByDay(data.sessions, tz);
    const months = monthly(data, year, tz);
    const both = data.sessions.filter((s) => s.pages_read && s.duration_minutes);
    const pMin = both.reduce((a, s) => a + s.duration_minutes!, 0);
    const pph = pMin > 0 ? Math.round((both.reduce((a, s) => a + s.pages_read!, 0) / pMin) * 60) : null;
    const yearMinutes = months.reduce((a, m) => a + m.minutes, 0);
    const trend = pagesPerHourTrend(data.sessions, tz).slice(-12).map((t) => ({ label: `${MONTHS[Number(t.month.slice(5)) - 1]} ’${t.month.slice(2, 4)}`, value: t.pph }));
    return {
      goal, dailyGoal, years, finished, months, pph, yearMinutes, trend,
      streak: streaks(minutes, today), heat: heatmap(minutes, today, dailyGoal), pace: pace(finished, year, today),
      tags: topTags(data.books, data.reads, year), undated: undatedMinutes(data.sessions),
      totalMinutesAll: data.sessions.reduce((a, s) => a + (s.duration_minutes ?? 0), 0),
      heatRows: [...minutes.entries()].filter(([, v]) => v > 0).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 60).map(([d, v]) => [d, Math.round(v)] as [string, number]),
    };
  }, [data, tz, today, year]);

  if (loading || !data || !calc) return <div className="animate-pulse space-y-4"><div className="h-10 w-40 rounded-xl bg-surface-2" /><div className="grid gap-4 sm:grid-cols-2"><div className="h-44 rounded-card bg-surface-2" /><div className="h-44 rounded-card bg-surface-2" /></div></div>;
  if (data.books.length === 0) return <Empty title="No stats yet"><p>Add a book and log some reading to see your numbers.</p><Button asChild><Link href="/add">Add a book</Link></Button></Empty>;

  const { goal, dailyGoal, streak, finished } = calc;
  const setSetting = (key: string, v: number | null, toast: string) => v !== null && run({ op: "setSettings", values: { [key]: String(v) } }, { toast });
  const colData = calc.months.map((m, i) => ({
    label: MONTHS[i],
    value: metric === "books" ? m.books : metric === "hours" ? Math.round((m.minutes / 60) * 10) / 10 : m.pages,
  }));
  const metricInfo = METRICS.find((m) => m.key === metric)!;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold md:text-4xl">Stats</h1>
        <select aria-label="Year" value={year} onChange={(e) => setYearSel(Number(e.target.value))} className="h-11 rounded-2xl border border-line bg-surface px-4 text-base">
          {calc.years.map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <section aria-label={`Books finished in ${year}`} className="rounded-card border border-line bg-surface p-5 shadow-soft sm:col-span-2">
          <p className="text-sm text-muted">Books finished in {year}</p>
          <p className="mt-1 flex items-baseline gap-3"><span className="font-serif text-6xl font-semibold tabular leading-none">{finished}</span>
            <span className="flex items-baseline gap-1 text-lg text-muted">of <EditableNumber label="yearly book goal" value={goal || null} placeholder="set a goal" display="text-lg" className="min-w-10" onSave={(v) => setSetting("yearly_book_goal", v, "Goal updated")} /></span></p>
          {goal > 0 && <div className="mt-4 space-y-2"><Meter value={finished / goal} label={`${finished} of ${goal} books`} />
            <p className="text-sm text-muted">{finished >= goal ? "Goal reached 🎉" : `${goal - finished} to go`}{calc.pace !== null && finished < goal ? ` · on pace for ${calc.pace}` : ""}</p></div>}
        </section>

        <section aria-label="Current streak" className="rounded-card border border-line bg-surface p-5 shadow-soft">
          <p className="text-sm text-muted">Current streak</p>
          <p className="mt-1 flex items-baseline gap-2"><span className="font-serif text-6xl font-semibold tabular leading-none">{streak.current}</span><span className="text-lg text-muted">{streak.current === 1 ? "day" : "days"}</span></p>
          <p className="mt-4 flex items-center gap-1.5 text-sm text-muted">{streak.readToday ? <><Check className="size-4 text-good" />Read today</> : <><Flame className="size-4" />{streak.current > 0 ? "Read today to keep it" : "Read today to start one"}</>}</p>
          <p className="text-sm text-muted">Longest: {streak.longest} {streak.longest === 1 ? "day" : "days"}</p>
        </section>

        <section aria-label="Time read" className="rounded-card border border-line bg-surface p-5 shadow-soft">
          <p className="text-sm text-muted">Time read in {year}</p>
          <p className="mt-1 flex items-baseline gap-2"><span className="font-serif text-6xl font-semibold tabular leading-none">{calc.yearMinutes >= 600 ? Math.round(calc.yearMinutes / 60) : calc.yearMinutes >= 60 ? (calc.yearMinutes / 60).toFixed(1) : Math.round(calc.yearMinutes)}</span><span className="text-lg text-muted">{calc.yearMinutes >= 60 ? "hours" : "min"}</span></p>
          <p className="mt-4 text-sm text-muted">{calc.pph ? `${calc.pph} pages / hour` : "No pages logged yet"}</p>
          <p className="text-sm text-muted">All time: {formatMinutes(calc.totalMinutesAll)}</p>
        </section>
      </div>

      <Card title="Minutes per day" sub="Last 12 months. A stronger colour means more reading; the top two steps are your daily goal and double it.">
        <Heatmap weeks={calc.heat} />
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <span className="flex items-baseline gap-1">Daily goal: <EditableNumber label="daily minutes goal" value={dailyGoal || null} placeholder="set" className="-mx-1 min-w-0 px-1" onSave={(v) => setSetting("daily_minutes_goal", v, "Daily goal updated")} /> min</span>
          {calc.undated.minutes > 0 && <span>Not shown: {formatMinutes(calc.undated.minutes)} of imported totals ({calc.undated.books} {calc.undated.books === 1 ? "book" : "books"}) have no dates.</span>}
        </div>
        <DataTable caption="Minutes read per day (most recent 60 days with reading)" head={["Day", "Minutes"]} rows={calc.heatRows.length ? calc.heatRows : [["No reading logged yet", "—"]]} />
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`By month, ${year}`} className="lg:col-span-2">
          <div role="radiogroup" aria-label="Measure" className="mb-4 inline-flex rounded-2xl border border-line p-1">
            {METRICS.map((m) => <button key={m.key} role="radio" aria-checked={metric === m.key} onClick={() => setMetric(m.key)} className={cn("h-9 rounded-xl px-4 text-sm font-medium", metric === m.key ? "bg-accent text-accent-fg" : "text-muted")}>{m.label}</button>)}
          </div>
          <Columns data={colData} unit={metricInfo.unit} integer={metric !== "hours"} />
          <DataTable caption={`${metricInfo.label} per month, ${year}`} head={["Month", "Books", "Hours", "Pages"]} rows={calc.months.map((m, i) => [MONTHS[i], m.books, Math.round((m.minutes / 60) * 10) / 10, m.pages])} />
        </Card>

        <Card title="Pages per hour" sub="Monthly average, from sessions that have both minutes and pages.">
          {calc.trend.length >= 2 ? <LineChart points={calc.trend} unit="pages/hour" /> : <p className="py-8 text-center text-sm text-muted">Log sessions with page numbers for a couple of months to see a trend{calc.trend.length === 1 ? ` (so far: ${calc.trend[0].value} pages/hour)` : ""}.</p>}
          {calc.trend.length > 0 && <DataTable caption="Pages per hour by month" head={["Month", "Pages / hour"]} rows={calc.trend.map((t) => [t.label, t.value])} />}
        </Card>

        <Card title={`Top tags, ${year}`} sub="From the books you finished.">
          {calc.tags.length ? <RankedBars rows={calc.tags} unit="books" /> : <p className="py-8 text-center text-sm text-muted">No finished books with tags in {year} yet.</p>}
          {calc.tags.length > 0 && <DataTable caption={`Top tags ${year}`} head={["Tag", "Books"]} rows={calc.tags.map((t) => [t.name, t.n])} />}
        </Card>
      </div>
    </div>
  );
}
