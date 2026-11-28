import { describe, expect, it } from "vitest";
import { planStatusChange, readsForBook } from "@/lib/domain/books";
import { BOOK_SPEC, emptyRecord, type Book, type Read } from "@/lib/models";

const book = (over: Partial<Book>): Book => ({ ...emptyRecord(BOOK_SPEC), id: "b", title: "T", ...over });

describe("status changes and read-throughs", () => {
  it("starting a want-to-read book opens a new read", () => {
    const p = planStatusChange(book({ status: "Want to Read" }), [], "Currently Reading", "2026-11-28");
    expect(p.readInsert).toMatchObject({ date_started: "2026-11-28", status: "Currently Reading" });
    expect(p.bookPatch).toMatchObject({ status: "Currently Reading", date_started: "2026-11-28", date_finished: null });
  });

  it("finishing closes the open read", () => {
    const reads: Read[] = [{ id: "r1", book_id: "b", date_started: "2026-11-01", date_finished: null, status: "Currently Reading" }];
    const p = planStatusChange(book({ status: "Currently Reading", date_started: "2026-11-01" }), reads, "Read", "2026-11-28");
    expect(p.readUpdate).toEqual({ id: "r1", patch: { status: "Read", date_finished: "2026-11-28" } });
    expect(p.bookPatch).toMatchObject({ status: "Read", date_finished: "2026-11-28", date_started: "2026-11-01" });
  });

  it("restarting a finished book is a re-read", () => {
    const reads: Read[] = [{ id: "r1", book_id: "b", date_started: "2025-01-01", date_finished: "2025-02-01", status: "Read" }];
    const p = planStatusChange(book({ status: "Read" }), reads, "Currently Reading", "2026-11-28");
    expect(p.readInsert?.date_started).toBe("2026-11-28");
    expect(p.readUpdate).toBeUndefined();
  });

  it("books edited by hand with dates but no Reads rows get a synthetic read", () => {
    const b = book({ status: "Currently Reading", date_started: "2026-10-01" });
    expect(readsForBook(b, [])[0]).toMatchObject({ synthetic: true, date_started: "2026-10-01" });
    const p = planStatusChange(b, [], "Read", "2026-11-28");
    expect(p.readInsert).toMatchObject({ date_started: "2026-10-01", date_finished: "2026-11-28", status: "Read" });
  });

  it("latest read is by start date, not row order", () => {
    const reads: Read[] = [
      { id: "new", book_id: "b", date_started: "2026-01-01", date_finished: null, status: "Currently Reading" },
      { id: "old", book_id: "b", date_started: "2024-01-01", date_finished: "2024-02-01", status: "Read" },
    ];
    expect(readsForBook(book({}), reads)[0].id).toBe("new");
  });
});
