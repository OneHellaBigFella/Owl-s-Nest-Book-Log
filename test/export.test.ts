import { describe, expect, it } from "vitest";
import { booksCsv, everythingJson } from "@/lib/export";
import { toData } from "@/lib/repo/repo";
import type { Book } from "@/lib/models";
import { BOOK_COLUMNS } from "@/lib/schema";

const book = (over: Partial<Book>): Book => ({
  id: "b1", title: "Dune", subtitle: "", authors: ["Frank Herbert"], isbn13: "", isbn10: "", openlibrary_work_key: "", openlibrary_edition_key: "",
  cover_url: "", format: null, binding: "", pages: 400, publish_year: null, publisher: "", language: "", tags: ["SciFi", "Classic"], lists: [],
  status: "Read", rating: 4.5, date_added: null, date_started: null, date_finished: null, review: 'Loved it, "truly"\nsecond line', private_notes: "", source: null, updated_at: null,
  ...over,
});
const data = (books: Book[]) => toData({ books, reads: [], sessions: [], settings: {} });

describe("export", () => {
  it("writes a header plus one CSV row per book, quoting commas, quotes and newlines", () => {
    const csv = booksCsv(data([book({})]));
    expect(csv.startsWith(BOOK_COLUMNS.join(","))).toBe(true);
    expect(csv).toContain('"SciFi, Classic"');
    expect(csv).toContain('"Loved it, ""truly""\nsecond line"');
  });
  it("exports everything as JSON without internal row metadata", () => {
    const j = JSON.parse(everythingJson(data([book({})]), new Date("2026-11-28T00:00:00Z")));
    expect(j.exportedAt).toBe("2026-11-28T00:00:00.000Z");
    expect(j.books[0]).toMatchObject({ title: "Dune", rating: 4.5 });
    expect(j.books[0]._row).toBeUndefined();
  });
});
