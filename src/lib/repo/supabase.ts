import type { SupabaseClient } from "@supabase/supabase-js";
import type { Book, Read, RecordTab, Session } from "../models";
import { DbError } from "./errors";
import { SETTINGS_TABLE, TABLE_OF, type Driver, type RawDb } from "./types";

const PAGE = 1000;
const CHUNK = 500;

/** Columns that must be NULL rather than "" when empty. */
const NULLABLE: Record<RecordTab, readonly string[]> = {
  Books: ["format", "pages", "publish_year", "status", "rating", "date_added", "date_started", "date_finished", "source", "updated_at"],
  Reads: ["date_started", "date_finished", "status"],
  Sessions: ["started_at", "ended_at", "duration_minutes", "start_page", "end_page", "pages_read"],
};

const iso = (v: unknown) => (typeof v === "string" && v ? new Date(v).toISOString() : null);

/** Database row -> the record shape the app uses. */
export function fromDb(tab: RecordTab, r: Record<string, unknown>): never {
  const { user_id: _u, created_at: _c, ...rest } = r;
  void _u;
  void _c;
  if (tab === "Books") {
    const b = rest as Record<string, unknown>;
    return { ...b, authors: b.authors ?? [], tags: b.tags ?? [], lists: b.lists ?? [], updated_at: iso(b.updated_at) } as never;
  }
  if (tab === "Sessions") return { ...rest, started_at: iso(rest.started_at), ended_at: iso(rest.ended_at) } as never;
  return rest as never;
}

/** App record -> database row (without user_id). */
export function toDb(tab: RecordTab, r: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...r };
  delete out._row;
  delete out._issues;
  for (const col of NULLABLE[tab]) if (col in out && (out[col] === "" || out[col] === undefined)) out[col] = null;
  return out;
}

const check = (error: { message: string; code?: string } | null) => {
  if (error) throw new DbError(error.message, error.code);
};

/**
 * One user's rows in Supabase. With a signed-in user's client, Row Level Security
 * enforces ownership; every query also filters on user_id as a second guard (and
 * so the same driver is safe with the service-role client used by the importer).
 */
export class SupabaseDriver implements Driver {
  constructor(
    private sb: SupabaseClient,
    private userId: string,
  ) {}

  private async all<T>(tab: RecordTab): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.sb
        .from(TABLE_OF[tab])
        .select("*")
        .eq("user_id", this.userId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      check(error);
      out.push(...(data ?? []).map((r) => fromDb(tab, r) as T));
      if ((data?.length ?? 0) < PAGE) return out;
    }
  }

  async readAll(): Promise<RawDb> {
    const [books, reads, sessions, settings] = await Promise.all([
      this.all<Book>("Books"),
      this.all<Read>("Reads"),
      this.all<Session>("Sessions"),
      this.sb.from(SETTINGS_TABLE).select("key,value").eq("user_id", this.userId),
    ]);
    check(settings.error);
    return { books, reads, sessions, settings: Object.fromEntries((settings.data ?? []).map((s) => [s.key, s.value ?? ""])) };
  }

  async insert(tab: RecordTab, rows: Record<string, unknown>[]) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK).map((r) => ({ ...toDb(tab, r), user_id: this.userId }));
      check((await this.sb.from(TABLE_OF[tab]).insert(chunk)).error);
    }
  }

  async update(tab: RecordTab, id: string, patch: Record<string, unknown>) {
    check((await this.sb.from(TABLE_OF[tab]).update(toDb(tab, patch)).eq("user_id", this.userId).eq("id", id)).error);
  }

  async remove(tab: RecordTab, ids: string[]) {
    for (let i = 0; i < ids.length; i += CHUNK)
      check((await this.sb.from(TABLE_OF[tab]).delete().eq("user_id", this.userId).in("id", ids.slice(i, i + CHUNK))).error);
  }

  /** Delete everything this user has in Shelf (books cascade to reads and sessions). Their account stays. */
  async wipe() {
    check((await this.sb.from(TABLE_OF.Books).delete().eq("user_id", this.userId)).error);
    check((await this.sb.from(SETTINGS_TABLE).delete().eq("user_id", this.userId)).error);
  }

  async upsertSettings(values: Record<string, string>) {
    const rows = Object.entries(values).map(([key, value]) => ({ user_id: this.userId, key, value }));
    check((await this.sb.from(SETTINGS_TABLE).upsert(rows, { onConflict: "user_id,key" })).error);
  }
}
