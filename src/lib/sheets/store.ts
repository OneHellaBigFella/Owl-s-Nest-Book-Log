/**
 * The repository layer over a SheetBackend.
 *
 * Reads: one batched read of all four tabs, parsed and cached briefly.
 * Writes: `mutate()` re-reads every tab fresh, resolves each target row by
 * `id`, checks for conflicting edits made elsewhere, then performs at most one
 * batched cell write, one append per tab and one delete per tab. Only cells
 * that actually change are written, so hand-edited text in other cells is
 * never touched.
 */
import {
  BOOK_SPEC,
  COLUMNS,
  READ_SPEC,
  SESSION_SPEC,
  SPECS,
  canonicalCell,
  parseRecord,
  serializeRecord,
  type Book,
  type CellValue,
  type Data,
  type Read,
  type RecordOf,
  type RecordTab,
  type Row,
  type Session,
} from "../models";
import { DEFAULT_SETTINGS, TAB_NAMES, type TabName } from "../schema";
import { safeTimeZone } from "../time";
import { cellText } from "../parse";
import type { CellWrite, SheetBackend } from "./backend";

export interface RawTab {
  headers: string[];
  /** Data rows (excluding header). Row i is Sheet row i + 2. */
  rows: string[][];
}
export type RawTabs = Record<TabName, RawTab>;

export class ConflictError extends Error {
  constructor(
    public tab: string,
    public id: string,
    public fields: string[],
  ) {
    super(`"${fields.join(", ")}" changed in the Sheet since you loaded it`);
  }
}
export class NotFoundError extends Error {
  constructor(
    public tab: string,
    public id: string,
  ) {
    super(`${tab} row ${id} not found (it may have been deleted in the Sheet)`);
  }
}

const newId = () => crypto.randomUUID();

function toRaw(values: Record<string, string[][]>): RawTabs {
  const out = {} as RawTabs;
  for (const t of TAB_NAMES) {
    const v = values[t] ?? [];
    out[t] = { headers: (v[0] ?? []).map((h) => h.trim()), rows: v.slice(1).map((r) => [...r]) };
  }
  return out;
}

const headerIndex = (headers: string[]) => {
  const m = new Map<string, number>();
  headers.forEach((h, i) => {
    const k = h.trim().toLowerCase();
    if (k && !m.has(k)) m.set(k, i);
  });
  return m;
};

const rowIsBlank = (r: string[]) => r.every((c) => !cellText(c));

function rowToCells(headers: string[], row: string[]): Record<string, string> {
  const cells: Record<string, string> = {};
  headers.forEach((h, i) => {
    const k = h.trim().toLowerCase();
    if (k && !(k in cells)) cells[k] = row[i] ?? "";
  });
  return cells;
}

export function timezoneFrom(raw: RawTabs): string {
  const s = raw.Settings;
  const hi = headerIndex(s.headers);
  const ki = hi.get("key") ?? 0;
  const vi = hi.get("value") ?? 1;
  const row = s.rows.find((r) => cellText(r[ki]) === "timezone");
  return safeTimeZone(cellText(row?.[vi]) || process.env.DEFAULT_TIMEZONE || "UTC");
}

/** Parse raw tabs into typed data. Pure. */
export function parseData(raw: RawTabs): Data {
  const warnings: string[] = [];
  const tz = timezoneFrom(raw);
  const ctx = { tz };

  const parseTab = <T extends RecordTab>(tab: T): Row<RecordOf<T>>[] => {
    const { headers, rows } = raw[tab];
    if (!headers.length) {
      warnings.push(`The "${tab}" tab is missing or has no header row. Run npm run setup-sheet.`);
      return [];
    }
    const hi = headerIndex(headers);
    const missing = COLUMNS[tab].filter((c) => !hi.has(c));
    if (missing.length) warnings.push(`"${tab}" is missing columns: ${missing.join(", ")}`);
    const out: Row<RecordOf<T>>[] = [];
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      if (rowIsBlank(r)) return;
      const rec = parseRecord(SPECS[tab] as never, rowToCells(headers, r), i + 2, ctx) as Row<RecordOf<T>>;
      if (!rec.id) return; // adopted (given an id) on the next load
      if (seen.has(rec.id)) warnings.push(`Duplicate id ${rec.id} in "${tab}" (row ${i + 2}); the first one wins.`);
      seen.add(rec.id);
      out.push(rec);
    });
    return out;
  };

  const books = parseTab("Books");
  const reads = parseTab("Reads");
  const sessions = parseTab("Sessions");

  const settings: Record<string, string> = { ...DEFAULT_SETTINGS };
  const s = raw.Settings;
  const hi = headerIndex(s.headers);
  const ki = hi.get("key") ?? 0;
  const vi = hi.get("value") ?? 1;
  const seenKeys = new Set<string>();
  for (const r of s.rows) {
    const k = cellText(r[ki]);
    if (!k || seenKeys.has(k)) continue;
    seenKeys.add(k);
    settings[k] = cellText(r[vi]);
  }
  settings.timezone = settings.timezone || tz;

  return { books, reads, sessions, settings, warnings, fetchedAt: new Date().toISOString() };
}

type Patch<T> = Partial<Omit<T, "id">>;

interface PendingUpdate {
  tab: RecordTab;
  id: string;
  patch: Record<string, CellValue>;
  base?: Record<string, CellValue>;
}

/** Collected operations for one atomic-ish write. */
export class Tx {
  readonly updates: PendingUpdate[] = [];
  readonly inserts: { tab: RecordTab; cells: Record<string, CellValue>; raw?: Record<string, CellValue> }[] = [];
  readonly deletes: { tab: RecordTab; ids: string[] }[] = [];
  readonly settings: Record<string, string> = {};
  readonly tz: string;

  constructor(
    /** Fresh data, read just now. */
    readonly data: Data,
    private now: Date,
  ) {
    this.tz = data.settings.timezone || "UTC";
  }

  private ser<T extends RecordTab>(tab: T, rec: Partial<RecordOf<T>>) {
    return serializeRecord(SPECS[tab] as never, rec as never, { tz: this.tz });
  }

  /** Update fields of an existing row. `base` = the values the client last
   * saw for those fields; if the Sheet now differs, a ConflictError is thrown. */
  update<T extends RecordTab>(tab: T, id: string, patch: Patch<RecordOf<T>>, base?: Patch<RecordOf<T>>) {
    const p = this.ser(tab, patch as Partial<RecordOf<T>>);
    delete p.id;
    if (tab === "Books") p.updated_at = this.ser("Books", { updated_at: this.now.toISOString() }).updated_at;
    this.updates.push({ tab, id, patch: p, base: base ? this.ser(tab, base as Partial<RecordOf<T>>) : undefined });
  }

  /** `raw` cells are written verbatim after serialization. Used when a value couldn't be parsed
   * (e.g. pages "100%") so the original text is kept in the Sheet instead of being dropped. */
  insert<T extends RecordTab>(tab: T, rec: Partial<RecordOf<T>>, raw?: Record<string, CellValue>): string {
    const id = (rec as { id?: string }).id || newId();
    const full = { ...rec, id } as Partial<RecordOf<T>>;
    if (tab === "Books") {
      const b = full as Partial<Book>;
      b.updated_at = this.now.toISOString();
    }
    this.inserts.push({ tab, cells: { ...this.ser(tab, full), ...raw }, raw });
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

export interface StoreOptions {
  /** How long a read stays cached on the server (ms). */
  cacheMs?: number;
  now?: () => Date;
}

export class Store {
  private cache: { raw: RawTabs; data: Data; at: number } | null = null;
  private cacheMs: number;
  private now: () => Date;
  /** Serialises writes from this server instance. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly backend: SheetBackend,
    opts: StoreOptions = {},
  ) {
    this.cacheMs = opts.cacheMs ?? 15_000;
    this.now = opts.now ?? (() => new Date());
  }

  invalidate() {
    this.cache = null;
  }

  private async readRaw(): Promise<RawTabs> {
    const raw = toRaw(await this.backend.readTabs(TAB_NAMES));
    await this.adoptRowsWithoutIds(raw);
    return raw;
  }

  /** Rows added by hand without an id get a UUID written into their id cell. */
  private async adoptRowsWithoutIds(raw: RawTabs) {
    const writes: CellWrite[] = [];
    for (const tab of ["Books", "Reads", "Sessions"] as const) {
      const { headers, rows } = raw[tab];
      const idCol = headerIndex(headers).get("id");
      if (idCol === undefined) continue;
      rows.forEach((r, i) => {
        if (rowIsBlank(r) || cellText(r[idCol])) return;
        const id = newId();
        while (r.length <= idCol) r.push("");
        r[idCol] = id;
        writes.push({ tab, row: i + 2, col: idCol, value: id });
      });
    }
    if (writes.length) await this.backend.writeCells(writes);
  }

  async load(opts: { fresh?: boolean } = {}): Promise<Data> {
    const t = Date.now();
    if (!opts.fresh && this.cache && t - this.cache.at < this.cacheMs) return this.cache.data;
    const raw = await this.readRaw();
    const data = parseData(raw);
    this.cache = { raw, data, at: Date.now() };
    return data;
  }

  /** Run `fn` against freshly read data and commit what it queued. Returns the
   * updated data (computed locally, without another read). */
  mutate<R>(fn: (tx: Tx) => R | Promise<R>): Promise<{ data: Data; result: R }> {
    const run = async () => {
      const raw = await this.readRaw();
      const data = parseData(raw);
      const tx = new Tx(data, this.now());
      const result = await fn(tx);
      if (!tx.empty) await this.commit(raw, tx);
      const next = parseData(raw);
      this.cache = { raw, data: next, at: Date.now() };
      return { data: next, result };
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async commit(raw: RawTabs, tx: Tx) {
    const tz = tx.tz;
    const writes: CellWrite[] = [];
    const appends: Partial<Record<TabName, CellValue[][]>> = {};
    const deletes: Partial<Record<TabName, number[]>> = {};

    /** Column index for `col`, adding the header to the right if it's missing. */
    const colFor = (tab: TabName, col: string): number => {
      const t = raw[tab];
      const i = headerIndex(t.headers).get(col);
      if (i !== undefined) return i;
      t.headers.push(col);
      const ni = t.headers.length - 1;
      writes.push({ tab, row: 1, col: ni, value: col });
      return ni;
    };
    const ensureHeaders = (tab: TabName, cols: readonly string[]) => {
      if (!raw[tab].headers.length) cols.forEach((c) => colFor(tab, c));
    };

    const findRow = (tab: TabName, id: string): number => {
      const idCol = headerIndex(raw[tab].headers).get("id");
      if (idCol === undefined) return -1;
      return raw[tab].rows.findIndex((r) => cellText(r[idCol]) === id);
    };

    const setCell = (tab: TabName, ri: number, col: number, value: CellValue) => {
      const row = raw[tab].rows[ri];
      while (row.length <= col) row.push("");
      row[col] = String(value);
      writes.push({ tab, row: ri + 2, col, value });
    };

    // 1. Conflict checks first, so nothing is written if any fail.
    for (const u of tx.updates) {
      const ri = findRow(u.tab, u.id);
      if (ri < 0) throw new NotFoundError(u.tab, u.id);
      if (!u.base) continue;
      const hi = headerIndex(raw[u.tab].headers);
      const conflicts: string[] = [];
      for (const [col, baseVal] of Object.entries(u.base)) {
        if (!(col in u.patch)) continue;
        const ci = hi.get(col);
        const current = ci === undefined ? "" : canonicalCell(u.tab, col, raw[u.tab].rows[ri][ci] ?? "", { tz });
        const base = canonicalCell(u.tab, col, baseVal, { tz });
        const next = canonicalCell(u.tab, col, u.patch[col], { tz });
        if (current !== base && current !== next) conflicts.push(col);
      }
      if (conflicts.length) throw new ConflictError(u.tab, u.id, conflicts);
    }

    // 2. Updates: only cells whose value actually changes.
    for (const u of tx.updates) {
      const ri = findRow(u.tab, u.id);
      const hi = headerIndex(raw[u.tab].headers);
      const changed = Object.entries(u.patch).filter(([col, v]) => {
        if (col === "updated_at") return false;
        const ci = hi.get(col);
        const cur = ci === undefined ? "" : (raw[u.tab].rows[ri][ci] ?? "");
        return cellText(cur) !== cellText(v);
      });
      if (!changed.length) continue;
      if ("updated_at" in u.patch) changed.push(["updated_at", u.patch.updated_at]);
      for (const [col, v] of changed) setCell(u.tab, ri, colFor(u.tab, col), v);
    }

    // 3. Settings: update in place or append new key rows.
    if (Object.keys(tx.settings).length) {
      ensureHeaders("Settings", ["key", "value"]);
      const ki = colFor("Settings", "key");
      const vi = colFor("Settings", "value");
      for (const [k, v] of Object.entries(tx.settings)) {
        const ri = raw.Settings.rows.findIndex((r) => cellText(r[ki]) === k);
        if (ri >= 0) {
          if (cellText(raw.Settings.rows[ri][vi]) !== v) setCell("Settings", ri, vi, v);
        } else {
          const row: CellValue[] = [];
          row[ki] = k;
          row[vi] = v;
          (appends.Settings ??= []).push(Array.from(row, (c) => c ?? ""));
        }
      }
    }

    // 4. Inserts (in header order; unknown columns are added to the right).
    for (const ins of tx.inserts) {
      ensureHeaders(ins.tab, COLUMNS[ins.tab]);
      if (findRow(ins.tab, String(ins.cells.id)) >= 0) continue; // idempotent restore
      const row: CellValue[] = [];
      for (const [col, v] of Object.entries(ins.cells)) row[colFor(ins.tab, col)] = v;
      (appends[ins.tab] ??= []).push(Array.from(row, (c) => c ?? ""));
    }

    // 5. Deletes, resolved by id.
    for (const d of tx.deletes) {
      for (const id of d.ids) {
        const ri = findRow(d.tab, id);
        if (ri >= 0) (deletes[d.tab] ??= []).push(ri + 2);
      }
    }

    await this.backend.writeCells(writes);
    for (const [tab, rows] of Object.entries(appends) as [TabName, CellValue[][]][]) {
      await this.backend.appendRows(tab, rows);
      for (const r of rows) {
        // Like the real Sheet, appended rows land after the last non-blank row.
        const t = raw[tab].rows;
        while (t.length && rowIsBlank(t[t.length - 1])) t.pop();
        t.push(r.map((c) => String(c)));
      }
    }
    for (const [tab, rows] of Object.entries(deletes) as [TabName, number[]][]) {
      await this.backend.deleteRows(tab, rows);
      for (const r of [...new Set(rows)].sort((a, b) => b - a)) raw[tab].rows.splice(r - 2, 1);
    }
  }
}

export { BOOK_SPEC, READ_SPEC, SESSION_SPEC };
export type { Book, Read, Session };
