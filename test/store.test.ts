import { describe, expect, it } from "vitest";
import { LocalBackend } from "@/lib/sheets/local";
import { ConflictError, Store } from "@/lib/sheets/store";
import { setupSheet } from "@/lib/sheets/setup";
import { BOOK_COLUMNS } from "@/lib/schema";

async function fresh() {
  const backend = new LocalBackend(null);
  await setupSheet(backend);
  return { backend, store: new Store(backend, { cacheMs: 0, now: () => new Date("2026-11-28T12:00:00Z") }) };
}

const bookRow = (over: Record<string, string>) => BOOK_COLUMNS.map((c) => over[c] ?? "");

describe("Store", () => {
  it("setup is idempotent and appends missing columns to the right without reordering", async () => {
    const backend = new LocalBackend(null, { Books: [["id", "title", "my_column"]] });
    await setupSheet(backend);
    await setupSheet(backend);
    const header = backend.snapshot().Books[0];
    expect(header.slice(0, 3)).toEqual(["id", "title", "my_column"]);
    expect(header).toHaveLength(BOOK_COLUMNS.length + 1);
    expect(backend.snapshot().Settings.filter((r) => r[0] === "yearly_book_goal")).toHaveLength(1);
  });

  it("finds rows by id even after rows are inserted or sorted by hand", async () => {
    const { backend, store } = await fresh();
    await store.mutate((tx) => {
      tx.insert("Books", { id: "a", title: "A" });
      tx.insert("Books", { id: "b", title: "B" });
    });
    // A human inserts a row at the top and sorts.
    const grid = backend.snapshot();
    const [h, ...rows] = grid.Books;
    await backend.deleteRows("Books", [2, 3]);
    await backend.appendRows("Books", [bookRow({ id: "z", title: "Z" }), ...rows.reverse()]);
    await store.mutate((tx) => tx.update("Books", "a", { title: "A2" }));
    const data = await store.load({ fresh: true });
    expect(data.books.map((b) => [b.id, b.title])).toEqual([["z", "Z"], ["b", "B"], ["a", "A2"]]);
    expect(h[0]).toBe("id");
  });

  it("writes only changed cells and never touches messy cells it didn't change", async () => {
    const { backend, store } = await fresh();
    await backend.appendRows("Books", [bookRow({ id: "a", title: "A", pages: "about 300", rating: "5" })]);
    await store.mutate((tx) => tx.update("Books", "a", { rating: 4 }));
    const row = backend.snapshot().Books[1];
    expect(row[BOOK_COLUMNS.indexOf("pages")]).toBe("about 300");
    expect(row[BOOK_COLUMNS.indexOf("rating")]).toBe(4);
    expect(row[BOOK_COLUMNS.indexOf("updated_at")]).toMatch(/^2026-11-28T/);
  });

  it("detects a conflicting edit made in the Sheet since the client loaded", async () => {
    const { backend, store } = await fresh();
    await backend.appendRows("Books", [bookRow({ id: "a", title: "Old" })]);
    await backend.writeCells([{ tab: "Books", row: 2, col: 1, value: "Edited by Claude" }]);
    await expect(store.mutate((tx) => tx.update("Books", "a", { title: "Mine" }, { title: "Old" }))).rejects.toBeInstanceOf(
      ConflictError,
    );
    // Same edit on a different field is fine (field-level merge).
    await store.mutate((tx) => tx.update("Books", "a", { rating: 3 }, { rating: null }));
    const d = await store.load({ fresh: true });
    expect(d.books[0]).toMatchObject({ title: "Edited by Claude", rating: 3 });
  });

  it("adopts hand-added rows without ids and preserves extra columns", async () => {
    const backend = new LocalBackend(null, { Books: [[...BOOK_COLUMNS, "notes2"]] });
    await setupSheet(backend);
    await backend.appendRows("Books", [[...bookRow({ title: "Hand added" }), "keep me"]]);
    const store = new Store(backend, { cacheMs: 0 });
    const d = await store.load();
    expect(d.books).toHaveLength(1);
    expect(d.books[0].id).toMatch(/[0-9a-f-]{36}/);
    expect(backend.snapshot().Books[1][BOOK_COLUMNS.length]).toBe("keep me");
  });

  it("batches: one read and at most one write/append/delete per tab per mutation", async () => {
    const { backend, store } = await fresh();
    await store.mutate((tx) => {
      for (let i = 0; i < 5; i++) tx.insert("Sessions", { book_id: "a", duration_minutes: i });
      tx.setSetting("theme", "dark");
      tx.setSetting("brand_new_key", "x");
    });
    expect(backend.calls.read).toBe(2); // setup + mutate
    const d = await store.load({ fresh: true });
    expect(d.sessions).toHaveLength(5);
    expect(d.settings.theme).toBe("dark");
    expect(d.settings.brand_new_key).toBe("x");
  });

  it("deletes by id and restore is idempotent", async () => {
    const { store } = await fresh();
    await store.mutate((tx) => ["a", "b", "c"].forEach((id) => tx.insert("Books", { id, title: id })));
    const { data } = await store.mutate((tx) => tx.delete("Books", ["b", "a"]));
    expect(data.books.map((b) => b.id)).toEqual(["c"]);
    await store.mutate((tx) => tx.insert("Books", { id: "c", title: "dup" }));
    expect((await store.load({ fresh: true })).books).toHaveLength(1);
  });
});
