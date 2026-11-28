import { describe, expect, it } from "vitest";
import { LocalBackend } from "@/lib/sheets/local";
import { Store } from "@/lib/sheets/store";
import { setupSheet } from "@/lib/sheets/setup";
import { applyChanges, opSchema, planOp, OpError, type OpInput } from "@/lib/ops";
import type { Data } from "@/lib/models";
import { applyToTx } from "@/lib/server/store.apply";

const NOW = new Date("2026-11-28T15:00:00Z");

async function fresh() {
  const backend = new LocalBackend(null);
  await setupSheet(backend);
  const store = new Store(backend, { cacheMs: 0, now: () => NOW });
  /** Server-side apply, like /api/mutate. */
  const server = (op: OpInput, now: Date = NOW) =>
    store.mutate((tx) => {
      const plan = planOp(tx.data, opSchema.parse(op), now);
      applyToTx(tx, plan.changes);
      return plan;
    });
  return { store, server };
}

const strip = (d: Data) => ({
  books: d.books.map(({ _row, _issues, updated_at, ...r }) => (void _row, void _issues, void updated_at, r)),
  reads: d.reads.map(({ _row, _issues, ...r }) => (void _row, void _issues, r)),
  sessions: d.sessions.map(({ _row, _issues, ...r }) => (void _row, void _issues, r)),
});

describe("ops: client optimistic result matches what the server saves", () => {
  it("create → start timer → stop → finish", async () => {
    const { store, server } = await fresh();
    const ops: OpInput[] = [
      { op: "createBook", id: "b1", readId: "r0", book: { title: "Dune", authors: ["Frank Herbert"], pages: 400, status: "Currently Reading" } },
      { op: "timerStart", bookId: "b1", at: NOW.toISOString(), readId: "r1" },
      { op: "timerStop", at: new Date(NOW.getTime() + 30 * 60_000).toISOString(), sessionId: "s1", endPage: 40, readId: "r2" },
      { op: "setStatus", id: "b1", status: "Read", readId: "r3" },
      { op: "updateBook", id: "b1", patch: { rating: 4.5 } },
    ];
    let client = await store.load({ fresh: true });
    for (const op of ops) {
      // The server clock is fixed at NOW, so timer ops use client `at` within the trust window.
      client = applyChanges(client, planOp(client, opSchema.parse(op), NOW).changes, NOW);
      await server(op);
    }
    const serverData = await store.load({ fresh: true });
    expect(strip(client)).toEqual(strip(serverData));
    expect(serverData.books[0]).toMatchObject({ status: "Read", rating: 4.5, date_finished: "2026-11-28" });
    expect(serverData.reads).toHaveLength(1); // one read-through, closed, not duplicated
    expect(serverData.settings.active_book_id).toBe("");
  });

  it("deleting a book can be undone with exactly the same rows", async () => {
    const { store, server } = await fresh();
    await server({ op: "createBook", id: "b1", readId: "r0", book: { title: "A", status: "Read" } });
    await server({ op: "logSession", sessionId: "s1", bookId: "b1", date: "2026-11-01", minutes: 30, startPage: 1, endPage: 20 });
    const before = strip(await store.load({ fresh: true }));
    const { result } = await server({ op: "deleteBook", id: "b1" });
    expect((await store.load({ fresh: true })).books).toHaveLength(0);
    await server(result.undo!);
    expect(strip(await store.load({ fresh: true }))).toEqual(before);
  });

  it("refuses a second timer, and unknown books", async () => {
    const { server } = await fresh();
    await server({ op: "createBook", id: "a", readId: "r1", book: { title: "A" } });
    await server({ op: "createBook", id: "b", readId: "r2", book: { title: "B" } });
    await server({ op: "timerStart", bookId: "a", at: NOW.toISOString(), readId: "r3" });
    await expect(server({ op: "timerStart", bookId: "b", at: NOW.toISOString(), readId: "r4" })).rejects.toBeInstanceOf(OpError);
    await expect(server({ op: "updateBook", id: "nope", patch: { title: "x" } })).rejects.toBeInstanceOf(OpError);
  });

  it("validates input: bad rating, blank title", () => {
    expect(opSchema.safeParse({ op: "updateBook", id: "a", patch: { rating: 4.3 } }).success).toBe(false);
    expect(opSchema.safeParse({ op: "createBook", id: "a", readId: "r", book: { title: "  " } }).success).toBe(false);
  });
});

describe("timer stop", () => {
  it("lets you supply the start page when none was known, and counts pages from it", async () => {
    const { store, server } = await fresh();
    await server({ op: "createBook", id: "b", readId: "r0", book: { title: "A", status: "Currently Reading" } });
    await server({ op: "timerStart", bookId: "b", at: NOW.toISOString(), readId: "r1" });
    const later = new Date(NOW.getTime() + 20 * 60_000);
    await server({ op: "timerStop", at: later.toISOString(), sessionId: "s1", startPage: 100, endPage: 130, readId: "r2" }, later);
    const s = (await store.load({ fresh: true })).sessions[0];
    expect(s).toMatchObject({ start_page: 100, end_page: 130, pages_read: 30, duration_minutes: 20 });
  });
  it("a session saved while paused ends at the pause and ignores the wait", async () => {
    const { store, server } = await fresh();
    await server({ op: "createBook", id: "b", readId: "r0", book: { title: "A", status: "Currently Reading" } });
    await server({ op: "timerStart", bookId: "b", at: NOW.toISOString(), readId: "r1" });
    const paused = new Date(NOW.getTime() + 10 * 60_000);
    const stopped = new Date(NOW.getTime() + 55 * 60_000);
    await server({ op: "timerPause", at: paused.toISOString() }, paused);
    await server({ op: "timerStop", at: stopped.toISOString(), sessionId: "s1", endPage: 12, readId: "r2" }, stopped);
    expect((await store.load({ fresh: true })).sessions[0]).toMatchObject({ duration_minutes: 10, ended_at: "2026-11-28T15:10:00.000Z" });
  });
});
