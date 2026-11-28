import { describe, expect, it } from "vitest";
import { finishedInYear, finishedReads, heatLevel, heatmap, monthly, pace, pagesPerHourTrend, streaks, topTags, undatedMinutes } from "@/lib/domain/stats";
import { BOOK_SPEC, READ_SPEC, SESSION_SPEC, emptyRecord, type Book, type Read, type Session } from "@/lib/models";

const book = (o: Partial<Book>): Book => ({ ...emptyRecord(BOOK_SPEC), title: "T", ...o });
const read = (o: Partial<Read>): Read => ({ ...emptyRecord(READ_SPEC), ...o });
const sess = (o: Partial<Session>): Session => ({ ...emptyRecord(SESSION_SPEC), ...o });
const mins = (o: Record<string, number>) => new Map(Object.entries(o));

describe("streaks", () => {
  it("counts back from today, or from yesterday if today isn't read yet", () => {
    const m = mins({ "2026-11-26": 5, "2026-11-27": 10, "2026-11-28": 1 });
    expect(streaks(m, "2026-11-28")).toMatchObject({ current: 3, readToday: true });
    expect(streaks(mins({ "2026-11-26": 5, "2026-11-27": 10 }), "2026-11-28")).toMatchObject({ current: 2, readToday: false });
    expect(streaks(mins({ "2026-11-25": 5 }), "2026-11-28").current).toBe(0);
  });
  it("finds the longest run, across month and year boundaries", () => {
    const m = mins({ "2025-12-30": 5, "2025-12-31": 5, "2026-01-01": 5, "2026-01-03": 5 });
    expect(streaks(m, "2026-02-01").longest).toBe(3);
  });
  it("ignores zero-minute days", () => {
    expect(streaks(mins({ "2026-11-28": 0, "2026-11-27": 4 }), "2026-11-28")).toMatchObject({ current: 1, readToday: false });
  });
});

describe("finished books", () => {
  const books = [book({ id: "a", status: "Read", date_finished: "2026-03-10", tags: ["Fiction", "Horror"] }), book({ id: "b", status: "Read", date_finished: "2025-12-01", tags: ["fiction"] }), book({ id: "c", status: "Currently Reading", date_started: "2026-01-01" })];
  const reads = [read({ id: "r1", book_id: "a", date_finished: "2026-03-10", status: "Read" }), read({ id: "r2", book_id: "a", date_finished: "2026-09-01", status: "Read" })];
  it("counts re-reads as separate finishes and falls back to the Books row", () => {
    const f = finishedReads(books, reads);
    expect(finishedInYear(f, 2026)).toHaveLength(2);
    expect(finishedInYear(f, 2025)).toHaveLength(1);
  });
  it("tags merge case-insensitively and respect the year", () => {
    expect(topTags(books, reads, null)[0]).toEqual({ name: "Fiction", n: 3 });
    expect(topTags(books, reads, 2025)).toEqual([{ name: "fiction", n: 1 }]);
  });
  it("monthly breakdown", () => {
    const m = monthly({ books, reads, sessions: [sess({ book_id: "a", started_at: "2026-03-05T12:00:00Z", ended_at: "2026-03-05T12:30:00Z", duration_minutes: 30, pages_read: 20 })] }, 2026, "UTC");
    expect(m[2]).toMatchObject({ books: 1, minutes: 30, pages: 20 });
    expect(m[8].books).toBe(1);
  });
  it("pace needs a few weeks of data and the current year", () => {
    expect(pace(12, 2026, "2026-07-02")).toBe(24);
    expect(pace(1, 2026, "2026-01-05")).toBeNull();
    expect(pace(5, 2025, "2026-07-02")).toBeNull();
  });
});

describe("heatmap and trend", () => {
  it("levels are relative to the goal", () => {
    expect([0, 5, 15, 30, 60, 200].map((m) => heatLevel(m, 30))).toEqual([0, 1, 2, 3, 4, 4]);
  });
  it("is 53 Monday-first weeks, ends today, and leaves the future empty", () => {
    const w = heatmap(mins({ "2026-11-28": 45 }), "2026-11-28", 30); // a Saturday
    expect(w).toHaveLength(53);
    const last = w[52].cells;
    expect(last[5]).toMatchObject({ day: "2026-11-28", minutes: 45, level: 3 });
    expect(last[6]).toBeNull();
    expect(w[0].cells[0]!.day).toBe("2025-11-24");
  });
  it("pages per hour by month, skipping sessions without both numbers", () => {
    const t = pagesPerHourTrend([
      sess({ started_at: "2026-03-01T10:00:00Z", duration_minutes: 60, pages_read: 30 }),
      sess({ started_at: "2026-03-02T10:00:00Z", duration_minutes: 60, pages_read: 50 }),
      sess({ started_at: "2026-04-02T10:00:00Z", duration_minutes: 30, pages_read: 30 }),
      sess({ started_at: "2026-04-03T10:00:00Z", duration_minutes: 30, pages_read: null }),
    ], "UTC");
    expect(t.map((x) => [x.month, x.pph])).toEqual([["2026-03", 40], ["2026-04", 60]]);
  });
  it("reports imported totals that can't be on the heatmap", () => {
    expect(undatedMinutes([sess({ book_id: "a", duration_minutes: 117 }), sess({ book_id: "b", duration_minutes: 29 }), sess({ book_id: "a", started_at: "2026-01-01T00:00:00Z", duration_minutes: 10 })])).toEqual({ minutes: 146, books: 2 });
  });
});
