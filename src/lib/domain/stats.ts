/** Pure stats calculations. Day boundaries always use the user's timezone. */
import type { Book, Read, Session } from "../models";
import { readsForBook } from "./books";
import { minutesByDay } from "./timer";
import { addDays, dayKey, daysBetween } from "../time";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Consecutive days with any reading. Today doesn't break a streak until it ends:
 * if you haven't read yet today, the streak counts back from yesterday. */
export function streaks(minutes: Map<string, number>, today: string) {
  const read = (d: string) => (minutes.get(d) ?? 0) > 0;
  let current = 0;
  let d = read(today) ? today : addDays(today, -1);
  while (read(d)) {
    current++;
    d = addDays(d, -1);
  }
  const days = [...minutes.entries()].filter(([, v]) => v > 0).map(([k]) => k).sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const k of days) {
    run = prev && daysBetween(prev, k) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = k;
  }
  return { current, longest, readToday: read(today) };
}

export interface FinishedRead { bookId: string; date: string }

/** Every completed read-through (re-reads count each time). Falls back to the Books row when no Reads rows exist. */
export function finishedReads(books: Book[], reads: Read[]): FinishedRead[] {
  const out: FinishedRead[] = [];
  for (const b of books) {
    for (const r of readsForBook(b, reads)) {
      if (r.status === "Read" && r.date_finished) out.push({ bookId: b.id, date: r.date_finished });
    }
  }
  return out;
}

export function finishedInYear(fr: FinishedRead[], year: number) {
  return fr.filter((f) => f.date.startsWith(String(year)));
}

/** Books-per-year pace: finished so far scaled to the whole year (only meaningful mid-year). */
export function pace(finished: number, year: number, today: string): number | null {
  if (!today.startsWith(String(year))) return null;
  const start = `${year}-01-01`;
  const day = daysBetween(start, today) + 1;
  if (day < 21) return null;
  const len = daysBetween(start, `${year + 1}-01-01`);
  return Math.round((finished / day) * len);
}

export interface MonthRow { month: number; books: number; minutes: number; pages: number }

export function monthly(data: { books: Book[]; reads: Read[]; sessions: Session[] }, year: number | null, tz: string): MonthRow[] {
  const rows: MonthRow[] = MONTHS.map((_, month) => ({ month, books: 0, minutes: 0, pages: 0 }));
  const y = year === null ? null : String(year);
  for (const f of finishedReads(data.books, data.reads)) {
    if (y && !f.date.startsWith(y)) continue;
    rows[Number(f.date.slice(5, 7)) - 1].books++;
  }
  for (const [day, m] of minutesByDay(data.sessions, tz)) {
    if (y && !day.startsWith(y)) continue;
    rows[Number(day.slice(5, 7)) - 1].minutes += m;
  }
  for (const s of data.sessions) {
    if (!s.started_at || !s.pages_read) continue;
    const day = dayKey(new Date(s.started_at), tz);
    if (y && !day.startsWith(y)) continue;
    rows[Number(day.slice(5, 7)) - 1].pages += s.pages_read;
  }
  for (const r of rows) r.minutes = Math.round(r.minutes);
  return rows;
}

/** Pages per hour per month ("2026-03"), only from sessions that have both minutes and pages. */
export function pagesPerHourTrend(sessions: Session[], tz: string) {
  const m = new Map<string, { pages: number; min: number }>();
  for (const s of sessions) {
    if (!s.started_at || !s.pages_read || !s.duration_minutes) continue;
    const key = dayKey(new Date(s.started_at), tz).slice(0, 7);
    const e = m.get(key) ?? { pages: 0, min: 0 };
    e.pages += s.pages_read;
    e.min += s.duration_minutes;
    m.set(key, e);
  }
  return [...m.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([month, v]) => ({ month, pph: Math.round((v.pages / v.min) * 60 * 10) / 10, sessions: v.min }));
}

/** Tags of finished books, most common first. `year` null = all time. */
export function topTags(books: Book[], reads: Read[], year: number | null, limit = 8) {
  const finishedIds = new Map<string, number>();
  for (const f of finishedReads(books, reads)) {
    if (year !== null && !f.date.startsWith(String(year))) continue;
    finishedIds.set(f.bookId, (finishedIds.get(f.bookId) ?? 0) + 1);
  }
  const counts = new Map<string, { name: string; n: number }>();
  for (const b of books) {
    const times = finishedIds.get(b.id);
    if (!times) continue;
    for (const t of b.tags) {
      const k = t.toLowerCase();
      const e = counts.get(k) ?? { name: t, n: 0 };
      e.n += times;
      counts.set(k, e);
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, limit);
}

export interface HeatCell { day: string; minutes: number; level: 0 | 1 | 2 | 3 | 4 }
export interface HeatWeek { cells: (HeatCell | null)[] }

/** Level thresholds relative to the daily goal so "dark" always means "hit your goal". */
export function heatLevel(minutes: number, goal: number): HeatCell["level"] {
  if (minutes <= 0) return 0;
  const g = goal > 0 ? goal : 30;
  return minutes >= g * 2 ? 4 : minutes >= g ? 3 : minutes >= g / 2 ? 2 : 1;
}

/** 53 week-columns (Mon–Sun) ending with the current week; cells after today are null. */
export function heatmap(minutes: Map<string, number>, today: string, goal: number): HeatWeek[] {
  const dow = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Monday = 0
  };
  const thisMonday = addDays(today, -dow(today));
  const first = addDays(thisMonday, -52 * 7);
  const weeks: HeatWeek[] = [];
  for (let w = 0; w < 53; w++) {
    const cells: (HeatCell | null)[] = [];
    for (let d = 0; d < 7; d++) {
      const day = addDays(first, w * 7 + d);
      if (day > today) cells.push(null);
      else {
        const m = Math.round(minutes.get(day) ?? 0);
        cells.push({ day, minutes: m, level: heatLevel(m, goal) });
      }
    }
    weeks.push({ cells });
  }
  return weeks;
}

/** Minutes in imported-total sessions (no start time, so not on the heatmap). */
export function undatedMinutes(sessions: Session[]) {
  const undated = sessions.filter((s) => !s.started_at && (s.duration_minutes ?? 0) > 0);
  return { minutes: undated.reduce((a, s) => a + (s.duration_minutes ?? 0), 0), books: new Set(undated.map((s) => s.book_id)).size };
}
