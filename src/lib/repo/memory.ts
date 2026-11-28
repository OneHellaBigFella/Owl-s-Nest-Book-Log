import type { RecordTab } from "../models";
import type { Driver, RawDb } from "./types";

const KEY = { Books: "books", Reads: "reads", Sessions: "sessions" } as const;
const clone = <T>(v: T): T => structuredClone(v);
const empty = (): RawDb => ({ books: [], reads: [], sessions: [], settings: {} });

export interface Persistence {
  load(): RawDb | null;
  save(db: RawDb): void;
}

/** In-memory driver. Used by tests, and (with localStorage persistence) for local development without Supabase. */
export class MemoryDriver implements Driver {
  private db: RawDb = empty();

  constructor(private persist?: Persistence) {
    const saved = persist?.load();
    if (saved) this.db = { ...empty(), ...saved };
  }

  private save() {
    this.persist?.save(this.db);
  }

  async readAll() {
    return clone(this.db);
  }
  async insert(tab: RecordTab, rows: Record<string, unknown>[]) {
    (this.db[KEY[tab]] as unknown as Record<string, unknown>[]).push(...clone(rows));
    this.save();
  }
  async update(tab: RecordTab, id: string, patch: Record<string, unknown>) {
    const row = (this.db[KEY[tab]] as { id: string }[]).find((r) => r.id === id);
    if (row) Object.assign(row, clone(patch));
    this.save();
  }
  async remove(tab: RecordTab, ids: string[]) {
    const set = new Set(ids);
    (this.db as unknown as Record<string, { id: string }[]>)[KEY[tab]] = (this.db[KEY[tab]] as { id: string }[]).filter((r) => !set.has(r.id));
    // Like the database's ON DELETE CASCADE.
    if (tab === "Books") {
      this.db.reads = this.db.reads.filter((r) => !set.has(r.book_id));
      this.db.sessions = this.db.sessions.filter((r) => !set.has(r.book_id));
    }
    this.save();
  }
  async wipe() {
    this.db = empty();
    this.save();
  }
  async upsertSettings(values: Record<string, string>) {
    Object.assign(this.db.settings, values);
    this.save();
  }
}

/** Persists to localStorage (browser only; errors are ignored, e.g. private mode). */
export const localStoragePersistence = (key = "shelf-local-db"): Persistence => ({
  load() {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as RawDb) : null;
    } catch {
      return null;
    }
  },
  save(db) {
    try {
      localStorage.setItem(key, JSON.stringify(db));
    } catch {
      /* ignore */
    }
  },
});
