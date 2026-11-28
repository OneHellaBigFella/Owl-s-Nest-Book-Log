import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { cleanComment, isTruncated, parseBookmory, parseBookmoryTags, readBookmoryXlsx } from "@/lib/import/bookmory";
import { findHardcover, hardcoverTags, mergeHardcover, parseHardcoverCsv } from "@/lib/import/hardcover";
import { completeTitle, findCover, recoverTitle, type OLClient } from "@/lib/import/recover";
import { applyPlan, planImport, type LookupResult } from "@/lib/import/plan";
import { stableId } from "@/lib/import/common";
import { LocalBackend } from "@/lib/sheets/local";
import { Store } from "@/lib/sheets/store";
import { setupSheet } from "@/lib/sheets/setup";
import type { OLResult } from "@/lib/openlibrary";

// ---------------------------------------------------------------- fixture

const HEADERS = [
  "Title", "Authors", "Translators", "Illustrators", "Narrators", "Publisher", "Publication date (YYYY/MM/DD)", "Language", "ISBN",
  "Book type (Hardcover/Paperback/E-book/Audio book)", "Total pages", "Tags in use", "Collections", "Wishlist", "Plan to read again",
  "Read status", "Read period", "Star ratings", "Comment", "Read time",
  "Read status", "Read period", "Star ratings", "Comment", "Read time",
  "Purchased day", "Purchased from", "Price", "Memo",
];
type Row = Partial<Record<string, string>> & { Title: string };
const COLS = ["Title", "Authors", "Translators", "Illustrators", "Narrators", "Publisher", "Publication date", "Language", "ISBN", "Book type", "Total pages", "Tags", "Collections", "Wishlist", "Again",
  "Status", "Period", "Rating", "Comment", "Time", "Status2", "Period2", "Rating2", "Comment2", "Time2", "PurchasedDay", "PurchasedFrom", "Price", "Memo"];

async function workbook(rows: Row[]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Book list");
  ws.addRow(["Book information", ...Array(15).fill(""), "Reading log 1", ...Array(3).fill(""), "Reading log 2", ...Array(3).fill(""), "Purchase records #1", ...Array(3).fill("")]);
  ws.mergeCells(1, 1, 1, 16);
  ws.addRow(HEADERS);
  for (const r of rows) ws.addRow(COLS.map((c) => r[c] ?? ""));
  const file = path.join(os.tmpdir(), `bm-${Math.random().toString(36).slice(2)}.xlsx`);
  await wb.xlsx.writeFile(file);
  return file;
}
const parse = async (rows: Row[]) => {
  const file = await workbook(rows);
  try { return parseBookmory(await readBookmoryXlsx(file)); } finally { fs.unlinkSync(file); }
};

const ROWS: Row[] = [
  { Title: "All about Love", Authors: "Bell Hooks", "Book type": "E-book", "Total pages": "p. 246", Tags: "#Non-Fiction #Self Help", Status: "I've read it all!", Period: "6/8/2025 ~ 6/29/2025", Rating: "2.0", Time: "1h 57m", PurchasedFrom: "Store", Price: "$9" },
  { Title: "The Big One", Authors: "A. Writer,B. Writer", "Book type": "Hardcover", "Total pages": "p. 1,680", Status: "Pause", Period: "7/13/2026 ~ ", Rating: "0.0", ISBN: "9780375703768" },
  { Title: "Unfinished", Authors: "C. Quitter", Status: "Gave up", Period: "11/27/2025 ~ 11/28/2025" },
  { Title: "Wishful", Authors: "D. Hopeful", Status: "To read" },
  { Title: "Psychology: A Concise Introduction", Authors: "Richard A. Griggs", "Book type": "Paperback", "Total pages": "100%", Status: "I've read it all!", Period: "8/21/2025 ~ 12/2/2025", Rating: "4.5" },
  { Title: "The Case Against the Sexual Revolution: A New Guide to Sex in...", Authors: "Louise Perry", ISBN: "9781509549993", Status: "To read" },
  { Title: "Life 3.0", Authors: "Max Tegmark", Status: "I've read it all!", Period: "12/13/2022 ~ 12/29/2022", Comment: "Kinda uncreative.\nBASED ON A TRUE STORY,Norm Macdonald,,,,,Non-Fiction, Autobiography" },
  { Title: "Dune", Authors: "Frank Herbert", Status: "I've read it all!", Period: "1/1/2020 ~ 1/20/2020", Rating: "5.0", Time: "10h", Status2: "Reading", Period2: "3/1/2026 ~ ", Time2: "30m" },
  { Title: "Garbled Dates", Authors: "E. Messy", Status: "Reading", Period: "someday ~ later" },
];

// ---------------------------------------------------------------- parsing

describe("Bookmory parsing", () => {
  it("finds columns by name (ignoring parenthetical hints) and skips blank rows", async () => {
    const p = await parse([...ROWS, { Title: "" }]);
    expect(p).toHaveLength(ROWS.length);
  });

  it("maps statuses, dates, ratings, pages, format and tags", async () => {
    const p = Object.fromEntries((await parse(ROWS)).map((x) => [x.rawTitle, x]));
    expect(p["All about Love"].book).toMatchObject({ status: "Read", date_started: "2025-06-08", date_finished: "2025-06-29", rating: 2, pages: 246, format: "Ebook", source: "import", tags: ["Non-Fiction", "Self Help"] });
    expect(p["The Big One"].book).toMatchObject({ status: "Paused", date_started: "2026-07-13", date_finished: null, rating: null, pages: 1680, format: "Book", binding: "Hardcover", authors: ["A. Writer", "B. Writer"], isbn13: "9780375703768" });
    expect(p["Unfinished"].book).toMatchObject({ status: "Did Not Finish", date_finished: "2025-11-28" });
    expect(p["Wishful"].book.status).toBe("Want to Read");
    expect(p["Wishful"].reads).toHaveLength(0);
    expect(p["The Big One"].reads).toEqual([expect.objectContaining({ status: "Paused", date_started: "2026-07-13", date_finished: null })]);
  });

  it("keeps the original text when a value can't be parsed, and flags it", async () => {
    const p = Object.fromEntries((await parse(ROWS)).map((x) => [x.rawTitle, x]));
    const pct = p["Psychology: A Concise Introduction"];
    expect(pct.book.pages).toBeUndefined();
    expect(pct.raw.pages).toBe("100%");
    expect(pct.flags.map((f) => f.code)).toContain("pages_text");
    const messy = p["Garbled Dates"];
    expect(messy.reads[0].raw).toEqual({ date_started: "someday", date_finished: "later" });
    expect(messy.flags.filter((f) => f.code === "bad_date")).toHaveLength(2);
  });

  it("stores read time as ONE summary session per book (summed across logs)", async () => {
    const p = Object.fromEntries((await parse(ROWS)).map((x) => [x.rawTitle, x]));
    expect(p["All about Love"].importedMinutes).toBe(117);
    expect(p["Dune"].importedMinutes).toBe(630);
    expect(p["Wishful"].importedMinutes).toBeNull();
  });

  it("turns a second reading log into a second read-through; the book mirrors the latest", async () => {
    const dune = (await parse(ROWS)).find((x) => x.rawTitle === "Dune")!;
    expect(dune.reads.map((r) => r.status)).toEqual(["Read", "Currently Reading"]);
    expect(dune.book).toMatchObject({ status: "Currently Reading", date_started: "2026-03-01", date_finished: null, rating: 5 });
  });

  it("flags cut-off titles and keeps the title as given", async () => {
    const p = (await parse(ROWS)).find((x) => x.truncated)!;
    expect(p.book.title).toMatch(/Sex in\.\.\.$/);
    expect(p.titlePrefix).toBe("The Case Against the Sexual Revolution: A New Guide to Sex in");
    expect(p.flags.map((f) => f.code)).toContain("truncated_title");
    expect(isTruncated("A fine title")).toBe(false);
    expect(isTruncated("Cut off…")).toBe(true);
  });

  it("removes leaked spreadsheet fragments from comments and reports the books they name", async () => {
    const p = (await parse(ROWS)).find((x) => x.rawTitle === "Life 3.0")!;
    expect(p.book.review).toBe("Kinda uncreative.");
    expect(p.leaked).toEqual([{ title: "BASED ON A TRUE STORY", author: "Norm Macdonald", tags: "Non-Fiction, Autobiography" }]);
    expect(cleanComment("Fine, with commas, and prose.\nstill fine")).toEqual({ text: "Fine, with commas, and prose.\nstill fine", leaked: [] });
  });

  it("reports data that has no place in Shelf", async () => {
    const p = (await parse(ROWS)).find((x) => x.rawTitle === "All about Love")!;
    expect(p.ignored).toContain("purchase details");
  });

  it("splits tags on '#', so tags with spaces survive", () => {
    expect(parseBookmoryTags("#Fiction #Self Help #Fiction")).toEqual(["Fiction", "Self Help"]);
    expect(parseBookmoryTags("a, b")).toEqual(["a", "b"]);
  });

  it("rejects a file that isn't a Bookmory export", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("x").addRow(["nope"]);
    const f = path.join(os.tmpdir(), "bad.xlsx");
    await wb.xlsx.writeFile(f);
    await expect(readBookmoryXlsx(f)).rejects.toThrow(/Bookmory/);
  });
});

// ---------------------------------------------------------------- Hardcover

const HC = `"Title","Author","ISBN 10","ISBN 13","Binding","Pages","Publish Date","Publisher","Language Code","Tags","Lists","Rating","Private Notes","Date Started","Date Finished"
"The Case Against the Sexual Revolution: A New Guide to Sex in","Louise Perry","","9781509549993","Paperback","200","2022-04-28","Polity Books","en","Nonfiction, Feminism, Paused, Audiobook","","","","",""
"All about Love","Bell Hooks","","","","999","","Other House","","Philosophy","","","","2025-06-09","2025-06-30"
`;

describe("Hardcover enrichment", () => {
  it("matches a cut-off title to Hardcover's, fills blanks, drops status/format tags", async () => {
    const [p] = (await parse([ROWS[5]]));
    const hc = findHardcover(p, parseHardcoverCsv(HC))!;
    expect(hc).toBeTruthy();
    mergeHardcover(p, hc);
    expect(p.book).toMatchObject({ isbn13: "9781509549993", binding: "Paperback", publisher: "Polity Books", pages: 200, publish_year: 2022, language: "en", tags: ["Nonfiction", "Feminism"] });
    expect(hardcoverTags("Paused, audiobook, Horror")).toEqual(["Horror"]);
  });
  it("never overrides Bookmory's own values, and flags date disagreements", async () => {
    const [p] = await parse([{ ...ROWS[0], Publisher: "My Publisher" }]);
    const hc = findHardcover(p, parseHardcoverCsv(HC))!;
    const flags = mergeHardcover(p, hc);
    expect(p.book.publisher).toBe("My Publisher");
    expect(p.book.pages).toBe(246);
    expect(flags.map((f) => f.code)).toEqual(["date_conflict", "date_conflict"]);
    expect(p.book.date_finished).toBe("2025-06-29");
  });
  it("won't guess between two candidates or two different authors", async () => {
    const [p] = await parse([{ Title: "Dune", Authors: "Frank Herbert" }]);
    const two = parseHardcoverCsv(`"Title","Author"\n"Dune","Frank Herbert"\n"Dune","Frank Herbert"\n`);
    expect(findHardcover(p, two)).toBeNull();
    expect(findHardcover(p, parseHardcoverCsv(`"Title","Author"\n"Dune","Someone Else"\n`))).toBeNull();
  });
});

// ---------------------------------------------------------------- Open Library recovery

const ol = (o: Partial<OLResult>): OLResult => ({ key: "/works/OL1W", title: "", subtitle: "", authors: [], year: null, coverId: 1, pages: null, isbn13: "", isbn10: "", publisher: "", language: "", editionKey: "OL1M", editions: 1, ...o });
const client = (over: Partial<OLClient>): OLClient => ({ search: async () => [], edition: async () => null, ...over });

describe("title recovery", () => {
  it("completes a title, keeping the user's wording and fixing doubled punctuation and case", () => {
    expect(completeTitle("The Body Keeps the Score: Brain, Mind, and Body in the Healin", "The body keeps the score : brain, mind, and body in the healing of trauma"))
      .toBe("The Body Keeps the Score: Brain, Mind, and Body in the Healing Of Trauma".replace("Of", "of"));
    expect(completeTitle("The Cause: The American Revolution and its Discontents, 1773-", "The Cause: The American Revolution and its Discontents, 1773-1783")).toMatch(/1773-1783$/);
    expect(completeTitle("Ghost in the Wires: My Adventures as the World's Most Wanted", "Ghost in the wires: my adventures as the world's most wanted hacker")).toMatch(/Wanted Hacker$/);
    expect(completeTitle("ADHD 2.0: New Science and Essential Strategies for Thriving w", "ADHD 2. 0: New Science and Essential Strategies for Thriving with Distraction")).toMatch(/Thriving with Distraction$/);
    expect(completeTitle("something else entirely", "short")).toBeNull();
  });

  it("uses the edition record when search results lack the subtitle", async () => {
    const r = await recoverTitle(
      { title: "The Case Against the Sexual Revolution: A New Guide to Sex in", authors: ["Louise Perry"], isbn13: "9781509549993" },
      client({
        search: async () => [ol({ title: "The Case Against the Sexual Revolution", authors: ["Louise Perry"] })],
        edition: async () => ({ title: "The Case Against the Sexual Revolution", subtitle: "A New Guide to Sex in the 21st Century" }),
      }),
    );
    expect(r).toMatchObject({ ok: true, title: "The Case Against the Sexual Revolution: A New Guide to Sex in the 21st Century" });
  });

  it("refuses when nothing, or several different titles, match", async () => {
    const l = { title: "A Long Title That Was Cut Of", authors: ["Zed Author"] };
    expect(await recoverTitle(l, client({}))).toMatchObject({ ok: false, reason: "no_match" });
    const two = client({ search: async () => [ol({ title: "A Long Title That Was Cut Off Early", authors: ["Zed Author"] }), ol({ title: "A Long Title That Was Cut Of Course", authors: ["Zed Author"] })] });
    expect(await recoverTitle(l, two)).toMatchObject({ ok: false, reason: "ambiguous" });
  });

  it("won't accept a match by a different author, and survives Open Library being down", async () => {
    const l = { title: "A Long Title That Was Cut Of", authors: ["Zed Author"] };
    expect(await recoverTitle(l, client({ search: async () => [ol({ title: "A Long Title That Was Cut Off Early", authors: ["Someone Else"] })] }))).toMatchObject({ ok: false });
    expect(await recoverTitle(l, client({ search: async () => { throw new Error("down"); } }))).toMatchObject({ ok: false, reason: "offline" });
  });

  it("covers: needs exactly one matching work with a cover", async () => {
    const l = { title: "Dune", authors: ["Frank Herbert"] };
    expect(await findCover(l, client({ search: async () => [ol({ title: "Dune", authors: ["Frank Herbert"], coverId: 5 })] }))).toMatchObject({ coverUrl: expect.stringContaining("5-L.jpg") });
    expect(await findCover(l, client({ search: async () => [ol({ key: "/works/A", title: "Dune", authors: ["Frank Herbert"] }), ol({ key: "/works/B", title: "Dune", authors: ["Frank Herbert"] })] }))).toBeNull();
    expect(await findCover(l, client({ search: async () => [ol({ title: "Dune Messiah", authors: ["Frank Herbert"] })] }))).toBeNull();
  });
});

// ---------------------------------------------------------------- plan + store

async function sheet() {
  const backend = new LocalBackend(null);
  await setupSheet(backend);
  return { backend, store: new Store(backend, { cacheMs: 0 }) };
}
const importOnce = async (store: Store, rows: Row[], lookups = new Map<string, LookupResult>()) => {
  const parsed = await parse(rows);
  const data = await store.load({ fresh: true });
  const plan = planImport(parsed, data, lookups);
  if (plan.inserts.length || plan.updates.length) await store.mutate((tx) => applyPlan(tx, plan));
  return plan;
};

describe("import into the Sheet", () => {
  it("imports books, read-throughs and one summary session per book", async () => {
    const { store } = await sheet();
    const plan = await importOnce(store, ROWS);
    expect(plan.inserts).toHaveLength(ROWS.length);
    const d = await store.load({ fresh: true });
    expect(d.books).toHaveLength(ROWS.length);
    expect(d.reads).toHaveLength(8); // 9 rows − 1 "To read"... + 1 re-read − 1 more "To read"
    expect(d.sessions.map((s) => [s.duration_minutes, s.note, s.started_at])).toEqual(expect.arrayContaining([[117, "imported total", null], [630, "imported total", null]]));
    expect(d.sessions).toHaveLength(2);
    const unrated = d.books.find((b) => b.title === "The Big One")!;
    expect(unrated.rating).toBeNull();
  });

  it("keeps unparsable text in the cell: the app sees it as an issue and shows no value", async () => {
    const { store } = await sheet();
    await importOnce(store, ROWS);
    const b = (await store.load({ fresh: true })).books.find((x) => x.title.startsWith("Psychology"))!;
    expect(b.pages).toBeNull();
    expect(b._issues.pages).toBe("100%");
  });

  it("is safe to re-run: no duplicates, nothing changes", async () => {
    const { store, backend } = await sheet();
    await importOnce(store, ROWS);
    const before = JSON.stringify(backend.snapshot());
    const plan = await importOnce(store, ROWS);
    expect(plan.inserts).toHaveLength(0);
    expect(plan.updates).toHaveLength(0);
    expect(plan.skipped).toHaveLength(ROWS.length);
    expect(JSON.stringify(backend.snapshot())).toBe(before);
  });

  it("never overwrites your own edits on a re-run", async () => {
    const { store } = await sheet();
    await importOnce(store, ROWS);
    const id = stableId("bookmory|allaboutlove|bellhooks");
    await store.mutate((tx) => tx.update("Books", id, { rating: 5, review: "My new thoughts", status: "Want to Read", title: "All About Love (renamed)", tags: [] }));
    const hc = parseHardcoverCsv(HC);
    const parsed = await parse(ROWS);
    for (const p of parsed) { const h = findHardcover(p, hc); if (h) mergeHardcover(p, h); }
    const plan = planImport(parsed, await store.load({ fresh: true }), new Map());
    if (plan.updates.length) await store.mutate((tx) => applyPlan(tx, plan));
    const b = (await store.load({ fresh: true })).books.find((x) => x.id === id)!;
    expect(b).toMatchObject({ rating: 5, review: "My new thoughts", status: "Want to Read", title: "All About Love (renamed)", tags: [] });
    // Metadata (not user content) may be completed from Hardcover: publisher was blank, so it is now filled.
    expect(b.publisher).toBe("Other House");
  });

  it("a re-run completes a cut-off title, but only while the title is still the imported one", async () => {
    const { store } = await sheet();
    await importOnce(store, ROWS);
    const cut = (await parse(ROWS)).filter((p) => p.truncated)[0];
    const recovered = new Map<string, LookupResult>([[cut.id, { recovery: { ok: true, title: "The Case Against the Sexual Revolution: A New Guide to Sex in the 21st Century", result: ol({ key: "/works/OL9W", coverId: 7 }) } }]]);
    const plan = await importOnce(store, ROWS, recovered);
    expect(plan.updates).toHaveLength(1);
    let b = (await store.load({ fresh: true })).books.find((x) => x.id === cut.id)!;
    expect(b.title).toMatch(/21st Century$/);
    expect(b.cover_url).toContain("7-L.jpg");

    // Second book: user renamed it before the re-run → leave the title alone.
    const other = (await parse(ROWS)).find((p) => p.rawTitle === "Dune")!;
    await store.mutate((tx) => tx.update("Books", other.id, { title: "Dune (my copy)" }));
    const map = new Map<string, LookupResult>([[other.id, { recovery: { ok: true, title: "Dune: Something Else", result: ol({}) } }]]);
    await importOnce(store, ROWS, map);
    b = (await store.load({ fresh: true })).books.find((x) => x.id === other.id)!;
    expect(b.title).toBe("Dune (my copy)");
  });

  it("skips a book you already added by hand (same ISBN, or same title and author)", async () => {
    const { store } = await sheet();
    await store.mutate((tx) => {
      tx.insert("Books", { id: "hand-1", title: "All About Love", authors: ["Bell Hooks"], source: "custom" });
      tx.insert("Books", { id: "hand-2", title: "Something", authors: ["X"], isbn13: "9781509549993" });
    });
    const plan = await importOnce(store, ROWS);
    expect(plan.skipped.map((s) => s.reason).filter((r) => r.startsWith("already in your Sheet"))).toHaveLength(2);
    expect((await store.load({ fresh: true })).books).toHaveLength(ROWS.length); // 2 added by hand + 7 imported (2 were skipped as duplicates)
  });

  it("flags duplicates inside the file and lists books known only from leaked notes", async () => {
    const { store } = await sheet();
    const plan = await importOnce(store, [...ROWS, ROWS[0]]);
    expect(plan.skipped).toContainEqual({ title: "All about Love", reason: "duplicate row in the file" });
    expect(plan.possiblyMissing).toEqual([{ title: "BASED ON A TRUE STORY", author: "Norm Macdonald" }]);
  });

  it("keeps reporting a title that is still cut short on later runs", async () => {
    const { store } = await sheet();
    await importOnce(store, ROWS);
    const plan = await importOnce(store, ROWS);
    expect(plan.flagged.map((f) => f.flags[0].code)).toEqual(["truncated_title"]);
  });
});
