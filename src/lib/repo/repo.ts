/**
 * The repository layer over a per-user Driver.
 *
 * Reads: all of one user's rows, in parallel.
 * Writes: `mutate()` reads fresh, lets the caller queue changes on a Tx,
 * checks for conflicting edits made on another device (field by field, using
 * the `base` values the client last saw), then writes only what changed.
 */
import {
  BOOK_SPEC,
  READ_SPEC,
  SESSION_SPEC,
  emptyRecord,
  type Book,
  type Data,
  type Read,
  type RecordOf,
  type RecordTab,
  type Row,
  type Session,
} from "../models";
import { DEFAULT_SETTINGS } from "../schema";
import { safeTimeZone } from "../time";
import { ConflictError, NotFoundError } from "./errors";
import type { Driver, RawDb } from "./types";

export { ConflictError, NotFoundError };

const SPEC = { Books: BOOK_SPEC, Reads: READ_SPEC, Sessions: SESSION_SPEC } as const;
const newId = () => crypto.randomUUID();
type Patch<T> = Partial<Omit<T, "id">>;

const withMeta = <T extends object>(r: T): Row<T> => ({ ...r, _row: 0, _issues: {} });

/** Pure: raw records -> the Data the app works with. */
export function toData(raw: RawDb, now = new Date()): Data {
  const settings: Record<string, string> = { ...DEFAULT_SETTINGS, ...raw.settings };
  const stored = (raw.settings.timezone ?? "").trim();
  settings.timezone = safeTimeZone(stored || process.env.DEFAULT_TIMEZONE || "UTC");
  // Lets the client fill in the browser's timezone the first time a person opens the app.
  if (!stored) settings.timezone_unset = "1";
  return {
    books: raw.books.map(withMeta),
    reads: raw.reads.map(withMeta),
    sessions: raw.sessions.map(withMeta),
    settings,
    warnings: [],
    fetchedAt: now.toISOString(),
  };
}

/** Comparable form of a value, for conflict detection. */
const norm = (v: unknown): string => {
  if (v === undefined || v === null || v === "") return "";
  if (Array.isArray(v)) return v.join("\u0001");
  return String(v);
};

interface PendingUpdate {
  tab: RecordTab;
  id: string;
  patch: Record<string, unknown>;
  base?: Record<string, unknown>;
}

/** Collected operations for one write. */
export class Tx {
  readonly updates: PendingUpdate[] = [];
  readonly inserts: { tab: RecordTab; rec: Record<string, unknown> & { id: string } }[] = [];
  readonly deletes: { tab: RecordTab; ids: string[] }[] = [];
  readonly settings: Record<string, string> = {};
  readonly tz: string;

  constructor(
    /** Fresh data, read just now. */
    readonly data: Data,
    readonly now: Date,
  ) {
    this.tz = data.settings.timezone || "UTC";
  }

  /** Update fields of an existing row. If `base` is given and the stored value of
   * a patched field differs from it (and from the new value), a ConflictError is thrown. */
  update<T extends RecordTab>(tab: T, id: string, patch: Patch<RecordOf<T>>, base?: Patch<RecordOf<T>>) {
    const p = { ...patch } as Record<string, unknown>;
    delete p.id;
    this.updates.push({ tab, id, patch: p, base: base as Record<string, unknown> | undefined });
  }

  insert<T extends RecordTab>(tab: T, rec: Partial<RecordOf<T>>): string {
    const id = (rec as { id?: string }).id || newId();
    const full = { ...emptyRecord(SPEC[tab] as never), ...rec, id } as Record<string, unknown> & { id: string };
    this.inserts.push({ tab, rec: full });
    return id;
  }

  delete(tab: RecordTab, ids: string[]) {
    if (ids.length) this.deletes.push({ tab, ids });
  }

  setSetting(key: string, value: string) {
    this.settings[key] = value;
  }

  get empty() {
    return !this.updates.length && !this.inserts.length && !this.deletes.length && !Object.keys(this.settings).length;
  }
}

const KEY = { Books: "books", Reads: "reads", Sessions: "sessions" } as const;

export class Repo {
  private queue: Promise<unknown> = Promise.resolve();
  private now: () => Date;

  constructor(
    readonly driver: Driver,
    opts: { now?: () => Date } = {},
  ) {
    this.now = opts.now ?? (() => new Date());
  }

  async load(): Promise<Data> {
    return toData(await this.driver.readAll(), this.now());
  }

  /** Run `fn` against freshly read data and commit what it queued. Writes from one
   * Repo instance are serialised. Returns the updated data (re-read after writing). */
  mutate<R>(fn: (tx: Tx) => R | Promise<R>): Promise<{ data: Data; result: R }> {
    const run = async () => {
      const raw = await this.driver.readAll();
      const data = toData(raw, this.now());
      const tx = new Tx(data, this.now());
      const result = await fn(tx);
      if (!tx.empty) {
        await this.commit(raw, tx);
        return { data: await this.load(), result };
      }
      return { data, result };
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async commit(raw: RawDb, tx: Tx) {
    const find = (tab: RecordTab, id: string) => (raw[KEY[tab]] as { id: string }[]).find((r) => r.id === id);

    // 1. Checks first, so nothing is written if any fail.
    for (const u of tx.updates) {
      const cur = find(u.tab, u.id) as Record<string, unknown> | undefined;
      if (!cur) throw new NotFoundError(u.tab, u.id);
      if (!u.base) continue;
      const conflicts: string[] = [];
      for (const [col, baseVal] of Object.entries(u.base)) {
        if (!(col in u.patch)) continue;
        const now = norm(cur[col]);
        if (now !== norm(baseVal) && now !== norm(u.patch[col])) conflicts.push(col);
      }
      if (conflicts.length) throw new ConflictError(u.tab, u.id, conflicts);
    }

    // 2. Inserts: parents before children; an id that already exists is skipped (idempotent undo).
    for (const tab of ["Books", "Reads", "Sessions"] as const) {
      const rows = tx.inserts
        .filter((i) => i.tab === tab && !find(tab, i.rec.id))
        .map((i) => ({ ...i.rec, ...(tab === "Books" ? { updated_at: tx.now.toISOString() } : {}) }));
      const seen = new Set<string>();
      const unique = rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
      if (unique.length) await this.driver.insert(tab, unique);
    }

    // 3. Updates: only fields whose stored value really changes.
    for (const u of tx.updates) {
      const cur = find(u.tab, u.id) as Record<string, unknown>;
      const changed = Object.fromEntries(Object.entries(u.patch).filter(([col, v]) => col !== "updated_at" && norm(cur[col]) !== norm(v)));
      if (!Object.keys(changed).length) continue;
      if (u.tab === "Books") changed.updated_at = tx.now.toISOString();
      await this.driver.update(u.tab, u.id, changed);
    }

    // 4. Settings.
    if (Object.keys(tx.settings).length) await this.driver.upsertSettings(tx.settings);

    // 5. Deletes: children before parents.
    for (const tab of ["Sessions", "Reads", "Books"] as const) {
      const ids = [...new Set(tx.deletes.filter((d) => d.tab === tab).flatMap((d) => d.ids))].filter((id) => find(tab, id));
      if (ids.length) await this.driver.remove(tab, ids);
    }
  }
}

export type { Book, Read, Session };
