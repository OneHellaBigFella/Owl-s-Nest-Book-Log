import { auth as gauth, sheets, type sheets_v4 } from "@googleapis/sheets";
import type { CellValue } from "../models";
import { colLetter, quoteTab, type CellWrite, type SheetBackend } from "./backend";

/** Real Google Sheet. Values are read as FORMATTED_VALUE (what a human sees)
 * and written RAW, so text like "=foo" or "2025-06-08" is stored verbatim and
 * never interpreted as a formula or reformatted date. */
export class GoogleBackend implements SheetBackend {
  readonly kind = "google" as const;
  private api: sheets_v4.Sheets;
  private sheetIds: Map<string, number> | null = null;

  constructor(
    private spreadsheetId: string,
    clientEmail: string,
    privateKey: string,
  ) {
    const jwt = new gauth.JWT({
      email: clientEmail,
      key: privateKey,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    this.api = sheets({ version: "v4", auth: jwt });
  }

  private async tabIds(refresh = false): Promise<Map<string, number>> {
    if (this.sheetIds && !refresh) return this.sheetIds;
    const res = await this.api.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
      fields: "sheets.properties(sheetId,title)",
    });
    this.sheetIds = new Map(
      (res.data.sheets ?? []).map((s) => [s.properties?.title ?? "", s.properties?.sheetId ?? 0]),
    );
    return this.sheetIds;
  }

  async readTabs(tabs: string[]) {
    const existing = await this.tabIds();
    const present = tabs.filter((t) => existing.has(t));
    const out: Record<string, string[][]> = Object.fromEntries(tabs.map((t) => [t, []]));
    if (!present.length) return out;
    const res = await this.api.spreadsheets.values.batchGet({
      spreadsheetId: this.spreadsheetId,
      ranges: present.map(quoteTab),
      valueRenderOption: "FORMATTED_VALUE",
      majorDimension: "ROWS",
    });
    (res.data.valueRanges ?? []).forEach((vr, i) => {
      out[present[i]] = (vr.values ?? []).map((r) => r.map((c) => (c == null ? "" : String(c))));
    });
    return out;
  }

  async writeCells(writes: CellWrite[]) {
    if (!writes.length) return;
    await this.api.spreadsheets.values.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data: writes.map((w) => ({
          range: `${quoteTab(w.tab)}!${colLetter(w.col)}${w.row}`,
          values: [[w.value]],
        })),
      },
    });
  }

  async appendRows(tab: string, rows: CellValue[][]) {
    if (!rows.length) return;
    await this.api.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${quoteTab(tab)}!A1`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: rows },
    });
  }

  async deleteRows(tab: string, rows: number[]) {
    if (!rows.length) return;
    const sheetId = (await this.tabIds()).get(tab);
    if (sheetId === undefined) return;
    // Descending so earlier deletions don't shift later ones.
    const sorted = [...new Set(rows)].sort((a, b) => b - a);
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        requests: sorted.map((r) => ({
          deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: r - 1, endIndex: r } },
        })),
      },
    });
  }

  async listTabs() {
    return [...(await this.tabIds(true)).keys()];
  }

  async createTab(name: string) {
    if ((await this.tabIds(true)).has(name)) return;
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: name } } }] },
    });
    await this.tabIds(true);
  }

  async setTextColumns(tab: string, cols: number[]) {
    const sheetId = (await this.tabIds()).get(tab);
    if (sheetId === undefined || !cols.length) return;
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        requests: cols.map((c) => ({
          repeatCell: {
            range: { sheetId, startRowIndex: 1, startColumnIndex: c, endColumnIndex: c + 1 },
            cell: { userEnteredFormat: { numberFormat: { type: "TEXT" } } },
            fields: "userEnteredFormat.numberFormat",
          },
        })),
      },
    });
  }

  async styleHeader(tab: string) {
    const sheetId = (await this.tabIds()).get(tab);
    if (sheetId === undefined) return;
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        requests: [
          {
            updateSheetProperties: {
              properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
              fields: "gridProperties.frozenRowCount",
            },
          },
          {
            repeatCell: {
              range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
              cell: { userEnteredFormat: { textFormat: { bold: true } } },
              fields: "userEnteredFormat.textFormat.bold",
            },
          },
        ],
      },
    });
  }
}
