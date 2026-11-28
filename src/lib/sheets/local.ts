import fs from "node:fs";
import path from "node:path";
import type { CellValue } from "../models";
import type { CellWrite, SheetBackend } from "./backend";

type Grid = Record<string, CellValue[][]>;

/** File-backed (or purely in-memory when `file` is null) spreadsheet stand-in. */
export class LocalBackend implements SheetBackend {
  readonly kind = "local" as const;
  private grid: Grid;
  /** Counts calls, so tests can assert we batch. */
  readonly calls = { read: 0, write: 0, append: 0, delete: 0 };

  constructor(private file: string | null, initial?: Grid) {
    this.grid = initial ? structuredClone(initial) : this.load();
  }

  private load(): Grid {
    if (!this.file || !fs.existsSync(this.file)) return {};
    return JSON.parse(fs.readFileSync(this.file, "utf8")) as Grid;
  }

  private save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.grid, null, 1));
    fs.renameSync(tmp, this.file);
  }

  /** Reload from disk so concurrent edits to the JSON file are seen. */
  private sync() {
    if (this.file) this.grid = this.load();
  }

  snapshot(): Grid {
    return structuredClone(this.grid);
  }

  async readTabs(tabs: string[]) {
    this.calls.read++;
    this.sync();
    const out: Record<string, string[][]> = {};
    for (const t of tabs) {
      const rows = this.grid[t] ?? [];
      // Mimic the Sheets API: trailing empty cells/rows are trimmed, values are strings.
      const strRows = rows.map((r) => {
        const s = r.map((c) => (c === null || c === undefined ? "" : String(c)));
        while (s.length && s[s.length - 1] === "") s.pop();
        return s;
      });
      while (strRows.length && strRows[strRows.length - 1].length === 0) strRows.pop();
      out[t] = strRows;
    }
    return out;
  }

  async writeCells(writes: CellWrite[]) {
    if (!writes.length) return;
    this.calls.write++;
    this.sync();
    for (const w of writes) {
      const rows = (this.grid[w.tab] ??= []);
      while (rows.length < w.row) rows.push([]);
      const r = rows[w.row - 1];
      while (r.length <= w.col) r.push("");
      r[w.col] = w.value;
    }
    this.save();
  }

  async appendRows(tab: string, rows: CellValue[][]) {
    if (!rows.length) return;
    this.calls.append++;
    this.sync();
    const t = (this.grid[tab] ??= []);
    // Like values.append: write after the last non-empty row.
    let last = t.length;
    while (last > 0 && t[last - 1].every((c) => c === "" || c === null || c === undefined)) last--;
    t.length = last;
    t.push(...rows.map((r) => [...r]));
    this.save();
  }

  async deleteRows(tab: string, rows: number[]) {
    if (!rows.length) return;
    this.calls.delete++;
    this.sync();
    const t = this.grid[tab] ?? [];
    for (const r of [...new Set(rows)].sort((a, b) => b - a)) t.splice(r - 1, 1);
    this.save();
  }

  async listTabs() {
    this.sync();
    return Object.keys(this.grid);
  }

  async createTab(name: string) {
    this.sync();
    this.grid[name] ??= [];
    this.save();
  }

  async setTextColumns() {}
  async styleHeader() {}
}
