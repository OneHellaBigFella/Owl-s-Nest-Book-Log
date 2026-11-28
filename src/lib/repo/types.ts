import type { Book, Read, RecordTab, Session } from "../models";

/** Everything one user owns, as plain typed records (no row metadata). */
export interface RawDb {
  books: Book[];
  reads: Read[];
  sessions: Session[];
  settings: Record<string, string>;
}

/**
 * Where one user's rows live. Implementations: Supabase (production) and an
 * in-memory/JSON-file driver (tests and local development without Supabase).
 * A driver is always bound to ONE user and never returns or touches anyone else's rows.
 */
export interface Driver {
  readAll(): Promise<RawDb>;
  insert(tab: RecordTab, rows: Record<string, unknown>[]): Promise<void>;
  update(tab: RecordTab, id: string, patch: Record<string, unknown>): Promise<void>;
  remove(tab: RecordTab, ids: string[]): Promise<void>;
  upsertSettings(values: Record<string, string>): Promise<void>;
  /** Delete everything this user has. */
  wipe(): Promise<void>;
}

/** Prefixed so Shelf can share a Supabase project with other apps without clashing. */
export const TABLE_OF = { Books: "shelf_books", Reads: "shelf_reads", Sessions: "shelf_sessions" } as const satisfies Record<RecordTab, string>;
export const SETTINGS_TABLE = "shelf_settings";
