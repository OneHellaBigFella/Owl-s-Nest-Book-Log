import { DEFAULT_SETTINGS, TABS, TAB_NAMES, TEXT_FORMAT_COLUMNS } from "../schema";
import type { SheetBackend } from "./backend";

export interface SetupReport {
  created: string[];
  addedColumns: Record<string, string[]>;
  extraColumns: Record<string, string[]>;
  seededSettings: string[];
}

/**
 * Idempotent: creates missing tabs, writes header rows into empty tabs, and
 * appends any missing columns to the RIGHT of existing ones. Never reorders,
 * renames or deletes anything.
 */
export async function setupSheet(backend: SheetBackend): Promise<SetupReport> {
  const report: SetupReport = { created: [], addedColumns: {}, extraColumns: {}, seededSettings: [] };
  const existing = new Set(await backend.listTabs());
  for (const tab of TAB_NAMES) {
    if (!existing.has(tab)) {
      await backend.createTab(tab);
      report.created.push(tab);
    }
  }
  const values = await backend.readTabs(TAB_NAMES);
  for (const tab of TAB_NAMES) {
    const header = (values[tab]?.[0] ?? []).map((h) => h.trim());
    const have = new Set(header.map((h) => h.toLowerCase()));
    const missing = TABS[tab].filter((c) => !have.has(c));
    const known = new Set<string>(TABS[tab]);
    const extra = header.filter((h) => h && !known.has(h.toLowerCase()));
    if (extra.length) report.extraColumns[tab] = extra;
    if (missing.length) {
      // Trim trailing blanks so new columns go right after the last real header.
      let end = header.length;
      while (end > 0 && !header[end - 1]) end--;
      await backend.writeCells(missing.map((c, i) => ({ tab, row: 1, col: end + i, value: c })));
      report.addedColumns[tab] = missing;
      header.splice(end, header.length - end, ...missing);
    }
    const textCols = TEXT_FORMAT_COLUMNS[tab]
      .map((c) => header.findIndex((h) => h.toLowerCase() === c))
      .filter((i) => i >= 0);
    await backend.setTextColumns(tab, textCols);
    await backend.styleHeader(tab);
  }
  // Seed Settings keys that don't exist yet (never overwrite).
  const settingsRows = values.Settings?.slice(1) ?? [];
  const keys = new Set(settingsRows.map((r) => (r[0] ?? "").trim()));
  const seed = Object.entries(DEFAULT_SETTINGS).filter(([k]) => !keys.has(k));
  if (seed.length) {
    await backend.appendRows("Settings", seed.map(([k, v]) => [k, v]));
    report.seededSettings = seed.map(([k]) => k);
  }
  return report;
}
