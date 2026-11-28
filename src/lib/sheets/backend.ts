/**
 * Low-level, values-only access to a spreadsheet. Two implementations:
 *  - GoogleBackend: the real Sheet via the Sheets API (server only).
 *  - LocalBackend: a JSON file or in-memory grid with identical semantics,
 *    used for tests, offline development and dry-run imports.
 *
 * Rows/columns here are physical positions, valid only for the instant they
 * were read. Higher layers always re-resolve positions by `id` right before
 * writing.
 */
import type { CellValue } from "../models";

export interface CellWrite {
  tab: string;
  /** 1-based row number. */
  row: number;
  /** 0-based column index. */
  col: number;
  value: CellValue;
}

export interface SheetBackend {
  readonly kind: "google" | "local";
  /** All values of each tab, header row first. Missing tabs come back as []. */
  readTabs(tabs: string[]): Promise<Record<string, string[][]>>;
  writeCells(writes: CellWrite[]): Promise<void>;
  appendRows(tab: string, rows: CellValue[][]): Promise<void>;
  /** Delete whole rows (1-based). */
  deleteRows(tab: string, rows: number[]): Promise<void>;
  listTabs(): Promise<string[]>;
  /** Create a tab (no-op if it exists). */
  createTab(name: string): Promise<void>;
  /** Format whole columns as plain text (best effort; local is a no-op). */
  setTextColumns(tab: string, cols: number[]): Promise<void>;
  /** Freeze + bold the header row (best effort). */
  styleHeader(tab: string): Promise<void>;
}

export function colLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function quoteTab(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}
