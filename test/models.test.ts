import { describe, expect, it } from "vitest";
import { BOOK_SPEC, SESSION_SPEC, parseRecord, serializeRecord } from "@/lib/models";

const ctx = { tz: "America/New_York" };

describe("row parsing and serialization", () => {
  it("parses a messy hand-edited Books row and keeps unparsable text as issues", () => {
    const b = parseRecord(
      BOOK_SPEC,
      { id: "b1", title: "  Dune ", authors: "Frank Herbert", pages: "p. 412", rating: "five", status: "reading",
        tags: "#SciFi #Classic", isbn13: "978-0-441-17271-9", date_started: "6/8/2025", format: "kindle" },
      7,
      ctx,
    );
    expect(b).toMatchObject({
      id: "b1", title: "Dune", authors: ["Frank Herbert"], pages: 412, rating: null, status: "Currently Reading",
      tags: ["SciFi", "Classic"], isbn13: "9780441172719", date_started: "2025-06-08", format: "Ebook", _row: 7,
    });
    expect(b._issues).toEqual({ rating: "five" });
  });

  it("serializes to canonical, human-readable cells", () => {
    expect(
      serializeRecord(BOOK_SPEC, { authors: ["A", "B"], rating: 4.5, pages: null, status: "Read", date_finished: "2025-06-29" }, ctx),
    ).toEqual({ authors: "A, B", rating: 4.5, pages: "", status: "Read", date_finished: "2025-06-29" });
    expect(serializeRecord(SESSION_SPEC, { started_at: "2026-11-28T21:14:05.000Z" }, ctx)).toEqual({
      started_at: "2026-11-28T16:14:05-05:00",
    });
  });

  it("round-trips", () => {
    const cells = { id: "s1", book_id: "b1", started_at: "2026-11-28T16:14:05-05:00", ended_at: "2026-11-28T17:00:00-05:00",
      duration_minutes: "46", start_page: "10", end_page: "40", pages_read: "30", location: "Couch", note: "" };
    const s = parseRecord(SESSION_SPEC, cells, 2, ctx);
    const back = serializeRecord(SESSION_SPEC, s, ctx);
    expect(Object.fromEntries(Object.entries(back).map(([k, x]) => [k, String(x)]))).toEqual(cells);
  });
});
