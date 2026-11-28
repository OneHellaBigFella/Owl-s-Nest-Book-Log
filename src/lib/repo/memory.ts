import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { RecordTab } from "../models";
import type { Driver, RawDb } from "./types";

const KEY = { Books: "books", Reads: "reads", Sessions: "sessions" } as const;
const clone = <T>(v: T): T => structuredClone(v);

/** Where local development keeps its data. Deliberately OUTSIDE the project folder:
 * inside it, the dev server would see every write as a source change and reload the page forever. */
export const devDbFile = () => process.env.DEV_DB_FILE ?? path.join(os.homedir(), ".shelf-dev", "dev-db.json");

/** In-memory driver (tests) with optional JSON-file persistence (local development without Supabase). */
export class MemoryDriver implements Driver {
  private db: RawDb = { books: [], reads: [], sessions: [], settings: {} };

  constructor(private file?: string) {
    if (file && fs.existsSync(file)) {
      try {
        this.db = { ...this.db, ...JSON.parse(fs.readFileSync(file, "utf8")) };
      } catch {
        /* start empty */
      }
    }
  }

  private save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.db, null, 1));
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
  async upsertSettings(values: Record<string, string>) {
    Object.assign(this.db.settings, values);
    this.save();
  }
}
