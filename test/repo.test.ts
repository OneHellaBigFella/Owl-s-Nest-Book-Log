import { describe, expect, it } from "vitest";
import { MemoryDriver } from "@/lib/repo/memory";
import { ConflictError, NotFoundError, Repo, toData } from "@/lib/repo/repo";
import { SupabaseDriver, fromDb, toDb } from "@/lib/repo/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";

const NOW = new Date("2026-11-28T15:00:00Z");
const repo = () => new Repo(new MemoryDriver(), { now: () => NOW });

describe("Repo", () => {
  it("inserts, updates only changed fields, and stamps updated_at on books", async () => {
    const r = repo();
    await r.mutate((tx) => void tx.insert("Books", { id: "b1", title: "Dune", authors: ["Frank Herbert"] }));
    const { data } = await r.mutate((tx) => tx.update("Books", "b1", { rating: 4.5, review: "Great" }));
    expect(data.books[0]).toMatchObject({ id: "b1", title: "Dune", rating: 4.5, review: "Great", updated_at: NOW.toISOString() });
    expect(data.books[0].tags).toEqual([]); // untouched defaults
  });

  it("detects a conflicting edit from another device, field by field", async () => {
    const r = repo();
    await r.mutate((tx) => void tx.insert("Books", { id: "b1", title: "Dune", review: "old" }));
    await r.mutate((tx) => tx.update("Books", "b1", { review: "changed on my phone" }));
    // This client still thinks review is "old".
    await expect(r.mutate((tx) => tx.update("Books", "b1", { review: "from laptop" }, { review: "old" }))).rejects.toBeInstanceOf(ConflictError);
    // A different field is fine; so is writing the value that is already there.
    await expect(r.mutate((tx) => tx.update("Books", "b1", { rating: 3 }, { rating: null }))).resolves.toBeTruthy();
    await expect(r.mutate((tx) => tx.update("Books", "b1", { review: "changed on my phone" }, { review: "old" }))).resolves.toBeTruthy();
    expect((await r.load()).books[0].review).toBe("changed on my phone");
  });

  it("writes nothing when any check fails, and reports missing rows", async () => {
    const r = repo();
    await r.mutate((tx) => void tx.insert("Books", { id: "b1", title: "Dune" }));
    await expect(
      r.mutate((tx) => {
        tx.insert("Books", { id: "b2", title: "Emma" });
        tx.update("Books", "nope", { rating: 1 });
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect((await r.load()).books.map((b) => b.id)).toEqual(["b1"]);
  });

  it("treats re-inserting an existing id as a no-op (undo of a delete is idempotent)", async () => {
    const r = repo();
    await r.mutate((tx) => void tx.insert("Books", { id: "b1", title: "Dune" }));
    await r.mutate((tx) => void tx.insert("Books", { id: "b1", title: "Dune again" }));
    const d = await r.load();
    expect(d.books).toHaveLength(1);
    expect(d.books[0].title).toBe("Dune");
  });

  it("deleting a book removes its read-throughs and sessions", async () => {
    const r = repo();
    await r.mutate((tx) => {
      tx.insert("Books", { id: "b1", title: "Dune" });
      tx.insert("Reads", { id: "r1", book_id: "b1", status: "Read" });
      tx.insert("Sessions", { id: "s1", book_id: "b1", duration_minutes: 30 });
    });
    const { data } = await r.mutate((tx) => tx.delete("Books", ["b1"]));
    expect(data.books).toHaveLength(0);
    expect(data.reads).toHaveLength(0);
    expect(data.sessions).toHaveLength(0);
  });

  it("keeps insertion order and upserts settings", async () => {
    const r = repo();
    await r.mutate((tx) => {
      for (const id of ["z", "a", "m"]) tx.insert("Books", { id, title: id });
      tx.setSetting("yearly_book_goal", "40");
    });
    await r.mutate((tx) => tx.setSetting("yearly_book_goal", "50"));
    const d = await r.load();
    expect(d.books.map((b) => b.id)).toEqual(["z", "a", "m"]);
    expect(d.settings.yearly_book_goal).toBe("50");
  });
});

describe("toData", () => {
  it("flags a missing timezone so the browser can fill it in, and respects a stored one", () => {
    const empty = { books: [], reads: [], sessions: [], settings: {} };
    expect(toData(empty).settings.timezone_unset).toBe("1");
    const set = toData({ ...empty, settings: { timezone: "Europe/London" } });
    expect(set.settings.timezone).toBe("Europe/London");
    expect(set.settings.timezone_unset).toBeUndefined();
  });
});

describe("Supabase mapping", () => {
  it("maps database rows to app records", () => {
    const b = fromDb("Books", { user_id: "u", created_at: "x", id: "b1", title: "Dune", authors: null, tags: ["a"], lists: null, updated_at: "2026-11-28T15:00:00+00:00" }) as unknown as Record<string, unknown>;
    expect(b).toMatchObject({ id: "b1", authors: [], tags: ["a"], lists: [], updated_at: "2026-11-28T15:00:00.000Z" });
    expect(b.user_id).toBeUndefined();
    const s = fromDb("Sessions", { id: "s1", started_at: "2026-11-28T15:00:00+00:00", ended_at: null }) as unknown as Record<string, unknown>;
    expect(s).toMatchObject({ started_at: "2026-11-28T15:00:00.000Z", ended_at: null });
  });
  it("turns blank optional values into NULL for the database", () => {
    expect(toDb("Books", { title: "x", pages: "", date_started: "", status: undefined, _row: 3, _issues: {} })).toEqual({ title: "x", pages: null, date_started: null, status: null });
  });
});

/** Records every call the driver makes, to prove each is scoped to one user. */
function fakeClient() {
  const calls: { table: string; op: string; args: unknown[]; filters: [string, unknown][] }[] = [];
  const from = (table: string) => {
    const call = { table, op: "", args: [] as unknown[], filters: [] as [string, unknown][] };
    calls.push(call);
    const q: Record<string, unknown> = {};
    const chain = (op: string) => (...args: unknown[]) => ((call.op ||= op), call.args.push(...args), q);
    for (const op of ["select", "insert", "update", "delete", "upsert", "order", "range"]) q[op] = chain(op);
    q.eq = (c: string, v: unknown) => (call.filters.push([c, v]), q);
    q.in = (c: string, v: unknown) => (call.filters.push([c, v]), q);
    q.then = (res: (v: unknown) => void) => res({ data: [], error: null });
    return q;
  };
  return { calls, client: { from } as unknown as SupabaseClient };
}

describe("SupabaseDriver scoping", () => {
  it("filters every read, update and delete by user_id and stamps user_id on inserts", async () => {
    const { calls, client } = fakeClient();
    const d = new SupabaseDriver(client, "user-1");
    await d.readAll();
    await d.insert("Books", [{ id: "b1", title: "Dune" }]);
    await d.update("Books", "b1", { rating: 4 });
    await d.remove("Books", ["b1"]);
    await d.upsertSettings({ timezone: "UTC" });
    for (const c of calls.filter((c) => ["select", "update", "delete"].includes(c.op)))
      expect(c.filters, `${c.table} ${c.op}`).toContainEqual(["user_id", "user-1"]);
    const ins = calls.find((c) => c.op === "insert")!;
    expect(ins.args[0]).toEqual([{ id: "b1", title: "Dune", user_id: "user-1" }]);
    const up = calls.find((c) => c.op === "upsert")!;
    expect(up.args[0]).toEqual([{ user_id: "user-1", key: "timezone", value: "UTC" }]);
  });
});

describe("wipe", () => {
  it("deletes everything a person has", async () => {
    const r = repo();
    await r.mutate((tx) => {
      tx.insert("Books", { id: "b1", title: "Dune" });
      tx.insert("Sessions", { id: "s1", book_id: "b1", duration_minutes: 5 });
      tx.setSetting("yearly_book_goal", "40");
    });
    await r.driver.wipe();
    const d = await r.load();
    expect([d.books.length, d.reads.length, d.sessions.length]).toEqual([0, 0, 0]);
    expect(d.settings.yearly_book_goal).toBe("24"); // back to the default
  });
});

describe("Supabase driver table names", () => {
  it("uses the shelf_ prefix so it can share a project with other apps", async () => {
    const { calls, client } = fakeClient();
    await new SupabaseDriver(client, "u").readAll();
    expect(new Set(calls.map((c) => c.table))).toEqual(new Set(["shelf_books", "shelf_reads", "shelf_sessions", "shelf_settings"]));
  });
});
