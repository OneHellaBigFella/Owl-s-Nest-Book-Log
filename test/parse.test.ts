import { describe, expect, it } from "vitest";
import {
  parseDate, parseFormat, parseInt0, parseList, parseMinutes, parseRating, parseStatus, parseTimestamp, parseYear,
} from "@/lib/parse";

const v = <T>(r: { ok: true; value: T } | { ok: false }) => (r.ok ? r.value : "FAIL");

describe("lenient cell parsers", () => {
  it("lists", () => {
    expect(v(parseList("Non-Fiction, philosophy"))).toEqual(["Non-Fiction", "philosophy"]);
    expect(v(parseList("#Fiction #Philosophy"))).toEqual(["Fiction", "Philosophy"]);
    expect(v(parseList(" a ;b\nA, ,c "))).toEqual(["a", "b", "c"]);
    expect(v(parseList(""))).toEqual([]);
  });
  it("pages", () => {
    expect(v(parseInt0("246"))).toBe(246);
    expect(v(parseInt0("p. 246"))).toBe(246);
    expect(v(parseInt0("1,234 pages"))).toBe(1234);
    expect(v(parseInt0("246.0"))).toBe(246);
    expect(v(parseInt0(""))).toBe(null);
    expect(v(parseInt0("63%"))).toBe("FAIL");
    expect(v(parseInt0("about 300"))).toBe("FAIL");
  });
  it("years", () => {
    expect(v(parseYear("2013-02-14"))).toBe(2013);
    expect(v(parseYear("Feb 14, 2013"))).toBe(2013);
    expect(v(parseYear("1999"))).toBe(1999);
    expect(v(parseYear("1999 / 2004"))).toBe("FAIL");
  });
  it("ratings", () => {
    expect(v(parseRating("4.5"))).toBe(4.5);
    expect(v(parseRating("4,5"))).toBe(4.5);
    expect(v(parseRating("3/5"))).toBe(3);
    expect(v(parseRating("★★★★½"))).toBe(4.5);
    expect(v(parseRating("0.0"))).toBe(null);
    expect(v(parseRating("3.7"))).toBe("FAIL");
    expect(v(parseRating("7"))).toBe("FAIL");
    expect(v(parseRating("great"))).toBe("FAIL");
  });
  it("dates", () => {
    expect(v(parseDate("2025-06-08"))).toBe("2025-06-08");
    expect(v(parseDate("2025/6/8"))).toBe("2025-06-08");
    expect(v(parseDate("6/8/2025"))).toBe("2025-06-08");
    expect(v(parseDate("28/11/2026"))).toBe("2026-11-28");
    expect(v(parseDate("June 8, 2025"))).toBe("2025-06-08");
    expect(v(parseDate("8 Jun 2025"))).toBe("2025-06-08");
    expect(v(parseDate("2025-06-08T21:00:00Z"))).toBe("2025-06-08");
    expect(v(parseDate("45816"))).toBe("2025-06-08");
    expect(v(parseDate("2025-02-30"))).toBe("FAIL");
    expect(v(parseDate("last summer"))).toBe("FAIL");
  });
  it("timestamps", () => {
    const iso = (r: ReturnType<typeof parseTimestamp>) => (r.ok && r.value ? r.value.toISOString() : r.ok ? null : "FAIL");
    expect(iso(parseTimestamp("2026-11-28T16:14:05-05:00", "UTC"))).toBe("2026-11-28T21:14:05.000Z");
    expect(iso(parseTimestamp("2026-11-28 16:14", "America/New_York"))).toBe("2026-11-28T21:14:00.000Z");
    expect(iso(parseTimestamp("11/28/2026 4:14 PM", "America/New_York"))).toBe("2026-11-28T21:14:00.000Z");
    expect(iso(parseTimestamp("2026-07-01", "America/New_York"))).toBe("2026-07-01T04:00:00.000Z");
    expect(iso(parseTimestamp("", "UTC"))).toBe(null);
    expect(iso(parseTimestamp("yesterday", "UTC"))).toBe("FAIL");
  });
  it("minutes", () => {
    expect(v(parseMinutes("45"))).toBe(45);
    expect(v(parseMinutes("1h 57m"))).toBe(117);
    expect(v(parseMinutes("2h"))).toBe(120);
    expect(v(parseMinutes("1:30"))).toBe(90);
    expect(v(parseMinutes("90 min"))).toBe(90);
    expect(v(parseMinutes("0h 5m"))).toBe(5);
    expect(v(parseMinutes("a while"))).toBe("FAIL");
  });
  it("enums", () => {
    expect(v(parseStatus("reading"))).toBe("Currently Reading");
    expect(v(parseStatus("I've read it all!"))).toBe("Read");
    expect(v(parseStatus("Gave up"))).toBe("Did Not Finish");
    expect(v(parseStatus("DNF"))).toBe("Did Not Finish");
    expect(v(parseStatus("To read"))).toBe("Want to Read");
    expect(v(parseStatus("maybe"))).toBe("FAIL");
    expect(v(parseFormat("E-book"))).toBe("Ebook");
    expect(v(parseFormat("Audio book"))).toBe("Audiobook");
    expect(v(parseFormat("Hardcover"))).toBe("Book");
  });
});
