/**
 * Reading-timer math. The timer is never a ticking counter: its state is a
 * start instant plus accumulated pause time, persisted in the Settings tab,
 * so it survives closed tabs, locked phones and server restarts.
 */
import { SETTING_KEYS } from "../schema";
import type { Session, Settings } from "../models";
import { addDays, dayKey, startOfDay } from "../time";

export interface TimerState {
  bookId: string;
  /** UTC ISO instant the session started. */
  startedAt: string;
  /** UTC ISO instant the timer was paused, or null while running. */
  pausedAt: string | null;
  /** Total paused time before the current pause (ms). */
  pausedMs: number;
  startPage: number | null;
}

const ms = (iso: string) => new Date(iso).getTime();

export function timerFromSettings(s: Settings): TimerState | null {
  const bookId = s[SETTING_KEYS.activeBookId]?.trim();
  const startedAt = s[SETTING_KEYS.activeStartedAt]?.trim();
  if (!bookId || !startedAt || isNaN(ms(startedAt))) return null;
  const pausedAt = s[SETTING_KEYS.activePausedAt]?.trim() || null;
  const pausedMs = Number(s[SETTING_KEYS.activePausedMs] || 0);
  const sp = s[SETTING_KEYS.activeStartPage]?.trim();
  return {
    bookId,
    startedAt: new Date(startedAt).toISOString(),
    pausedAt: pausedAt && !isNaN(ms(pausedAt)) ? new Date(pausedAt).toISOString() : null,
    pausedMs: Number.isFinite(pausedMs) && pausedMs > 0 ? pausedMs : 0,
    startPage: sp && /^\d+$/.test(sp) ? Number(sp) : null,
  };
}

/** Settings cells representing `state` (all blank when the timer is off). */
export function timerToSettings(state: TimerState | null): Record<string, string> {
  return {
    [SETTING_KEYS.activeBookId]: state?.bookId ?? "",
    [SETTING_KEYS.activeStartedAt]: state?.startedAt ?? "",
    [SETTING_KEYS.activePausedAt]: state?.pausedAt ?? "",
    [SETTING_KEYS.activePausedMs]: state && state.pausedMs ? String(Math.round(state.pausedMs)) : "",
    [SETTING_KEYS.activeStartPage]: state?.startPage != null ? String(state.startPage) : "",
  };
}

export function startTimer(bookId: string, now: Date, startPage: number | null = null): TimerState {
  return { bookId, startedAt: now.toISOString(), pausedAt: null, pausedMs: 0, startPage };
}

/** Reading time so far (excludes pauses). Never negative. */
export function elapsedMs(t: TimerState, now: Date): number {
  const end = t.pausedAt ? ms(t.pausedAt) : now.getTime();
  return Math.max(0, end - ms(t.startedAt) - t.pausedMs);
}

export function pauseTimer(t: TimerState, now: Date): TimerState {
  if (t.pausedAt) return t;
  return { ...t, pausedAt: now.toISOString() };
}

export function resumeTimer(t: TimerState, now: Date): TimerState {
  if (!t.pausedAt) return t;
  return { ...t, pausedMs: t.pausedMs + Math.max(0, now.getTime() - ms(t.pausedAt)), pausedAt: null };
}

/** Whole minutes for the Sheet. Anything from 30s rounds up to at least 1. */
export function toMinutes(elapsed: number): number {
  if (elapsed < 30_000) return 0;
  return Math.max(1, Math.round(elapsed / 60_000));
}

/** The session row produced by stopping the timer. */
export function finishTimer(
  t: TimerState,
  now: Date,
  endPage: number | null,
): Pick<Session, "book_id" | "started_at" | "ended_at" | "duration_minutes" | "start_page" | "end_page" | "pages_read"> {
  const ended = t.pausedAt ? new Date(t.pausedAt) : now;
  return {
    book_id: t.bookId,
    started_at: t.startedAt,
    ended_at: ended.toISOString(),
    duration_minutes: toMinutes(elapsedMs(t, now)),
    start_page: t.startPage,
    end_page: endPage,
    pages_read: pagesRead(t.startPage, endPage),
  };
}

export function pagesRead(start: number | null, end: number | null): number | null {
  if (start == null || end == null) return null;
  return end >= start ? end - start : null;
}

/** "1:05:09" / "12:04" for the big timer display. */
export function formatClock(elapsed: number): string {
  const total = Math.floor(elapsed / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  return h ? `${h}:${mm}:${String(s).padStart(2, "0")}` : `${mm}:${String(s).padStart(2, "0")}`;
}

/** "1h 57m" / "45m". */
export function formatMinutes(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

/**
 * Minutes read per calendar day in `tz`. A session that crosses midnight is
 * split across both days in proportion to its wall-clock span (pauses are
 * spread evenly, since we don't store when they happened). Sessions without
 * a start time (e.g. "imported total") are skipped.
 */
export function minutesByDay(sessions: Pick<Session, "started_at" | "ended_at" | "duration_minutes">[], tz: string) {
  const out = new Map<string, number>();
  const add = (k: string, v: number) => out.set(k, (out.get(k) ?? 0) + v);
  for (const s of sessions) {
    const dur = s.duration_minutes ?? 0;
    if (!s.started_at || dur <= 0) continue;
    const start = ms(s.started_at);
    let end = s.ended_at ? ms(s.ended_at) : start + dur * 60_000;
    if (!(end > start)) end = start + dur * 60_000;
    const span = end - start;
    let key = dayKey(new Date(start), tz);
    let cursor = start;
    // Guard against absurd spans (e.g. a typo'd end date years later).
    for (let i = 0; i < 400 && cursor < end; i++) {
      const next = Math.min(end, startOfDay(addDays(key, 1), tz).getTime());
      add(key, (dur * (next - cursor)) / span);
      cursor = next;
      key = addDays(key, 1);
    }
  }
  for (const [k, v] of out) out.set(k, Math.round(v * 100) / 100);
  return out;
}
