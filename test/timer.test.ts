import { describe, expect, it } from "vitest";
import {
  elapsedMs, finishTimer, formatClock, minutesByDay, pauseTimer, resumeTimer, startTimer, timerFromSettings, timerToSettings,
} from "@/lib/domain/timer";

const at = (s: string) => new Date(s);

describe("timer math", () => {
  it("measures across midnight", () => {
    const t = startTimer("b", at("2026-11-28T23:50:00-05:00"));
    expect(elapsedMs(t, at("2026-11-29T00:20:00-05:00"))).toBe(30 * 60_000);
  });

  it("excludes paused time and survives a round-trip through Settings", () => {
    let t = startTimer("b", at("2026-11-28T10:00:00Z"), 12);
    t = pauseTimer(t, at("2026-11-28T10:10:00Z"));
    // Tab closed while paused: state comes back from the Sheet.
    t = timerFromSettings(timerToSettings(t))!;
    expect(elapsedMs(t, at("2026-11-28T11:00:00Z"))).toBe(10 * 60_000); // frozen while paused
    t = resumeTimer(t, at("2026-11-28T10:40:00Z"));
    t = pauseTimer(t, at("2026-11-28T10:50:00Z"));
    t = resumeTimer(t, at("2026-11-28T10:55:00Z"));
    expect(elapsedMs(t, at("2026-11-28T11:00:00Z"))).toBe(25 * 60_000);
    const s = finishTimer(t, at("2026-11-28T11:00:00Z"), 40);
    expect(s).toMatchObject({ duration_minutes: 25, start_page: 12, end_page: 40, pages_read: 28 });
  });

  it("pause/resume are idempotent; stopping while paused ends at the pause", () => {
    let t = startTimer("b", at("2026-11-28T10:00:00Z"));
    t = pauseTimer(pauseTimer(t, at("2026-11-28T10:05:00Z")), at("2026-11-28T10:09:00Z"));
    expect(resumeTimer(resumeTimer(t, at("2026-11-28T10:10:00Z")), at("2026-11-28T10:20:00Z")).pausedMs).toBe(5 * 60_000);
    expect(finishTimer(t, at("2026-11-28T12:00:00Z"), null).ended_at).toBe("2026-11-28T10:05:00.000Z");
  });

  it("never goes negative with clock skew and formats", () => {
    const t = startTimer("b", at("2026-11-28T10:00:00Z"));
    expect(elapsedMs(t, at("2026-11-28T09:59:00Z"))).toBe(0);
    expect(formatClock(65_000)).toBe("1:05");
    expect(formatClock(3_725_000)).toBe("1:02:05");
  });

  it("splits a session over midnight between the two days in the user's timezone", () => {
    const m = minutesByDay(
      [{ started_at: "2026-11-29T04:30:00Z", ended_at: "2026-11-29T05:30:00Z", duration_minutes: 60 }],
      "America/New_York",
    );
    expect(Object.fromEntries(m)).toEqual({ "2026-11-28": 30, "2026-11-29": 30 });
  });

  it("ignores sessions without a start (imported totals) and handles missing end", () => {
    const m = minutesByDay(
      [
        { started_at: null, ended_at: null, duration_minutes: 117 },
        { started_at: "2026-11-28T15:00:00Z", ended_at: null, duration_minutes: 20 },
      ],
      "UTC",
    );
    expect(Object.fromEntries(m)).toEqual({ "2026-11-28": 20 });
  });

  it("ignores a corrupt timer in Settings", () => {
    expect(timerFromSettings({ active_book_id: "b", active_started_at: "garbage" })).toBeNull();
    expect(timerFromSettings({ active_book_id: "", active_started_at: "" })).toBeNull();
  });
});
