/**
 * Bookmory .xlsx export → Shelf records.
 *
 * Layout: row 1 = merged section titles, row 2 = column names, data from row 3.
 * Columns are found by NAME (parenthetical hints like "(YYYY/MM/DD)" are ignored), so extra,
 * reordered or missing columns don't break the import. Extra "Reading log N" groups
 * (re-reads) are supported: each becomes a row in Reads.
 */
import type { Book, Read } from "../models";
import { cellText, parseDate, parseInt0, parseMinutes, parseRating, parseStatus, parseYear } from "../parse";
import type { Status } from "../schema";
import { lastNameToken, norm, stableId, type Flag } from "./common";

export interface Table {
  headers: string[];
  rows: { rowNumber: number; values: string[] }[];
}

const normHeader = (h: string) => h.replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim().toLowerCase();

export async function readBookmoryXlsx(path: string): Promise<Table> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("The workbook has no sheets.");
  const text = (v: unknown): string => {
    if (v == null) return "";
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v === "object") {
      const o = v as { richText?: { text: string }[]; text?: unknown; result?: unknown };
      if (o.richText) return o.richText.map((t) => t.text).join("");
      if (o.text !== undefined) return String(o.text);
      if (o.result !== undefined) return String(o.result);
    }
    return String(v);
  };
  // The header row is the first of the first few rows that has a "Title" cell.
  let headerRow = 0;
  for (let r = 1; r <= 4 && !headerRow; r++) {
    ws.getRow(r).eachCell((c) => { if (normHeader(text(c.value)) === "title") headerRow = r; });
  }
  if (!headerRow) throw new Error('Couldn\'t find a header row with a "Title" column in the first 4 rows. Is this a Bookmory export?');
  const width = ws.getRow(headerRow).cellCount;
  const headers = Array.from({ length: width }, (_, i) => text(ws.getRow(headerRow).getCell(i + 1).value).trim());
  const rows: Table["rows"] = [];
  ws.eachRow((row, n) => {
    if (n <= headerRow) return;
    const values = headers.map((_, i) => text(row.getCell(i + 1).value));
    if (values.some((v) => v.trim())) rows.push({ rowNumber: n, values });
  });
  return { headers, rows };
}

export interface ParsedRead extends Omit<Read, "id" | "book_id"> {
  /** Cells whose original text must be kept because it couldn't be parsed. */
  raw: Record<string, string>;
}

export interface ParsedBook {
  /** Natural key; the Sheet row id is derived from it. */
  key: string;
  id: string;
  rowNumber: number;
  rawTitle: string;
  truncated: boolean;
  /** Title without the trailing "…" marker (what to match against Open Library). */
  titlePrefix: string;
  book: Partial<Book> & { title: string };
  /** Original text for cells that couldn't be parsed (ISBNs are kept as written; other values are left blank). */
  raw: Record<string, string>;
  reads: ParsedRead[];
  importedMinutes: number | null;
  flags: Flag[];
  /** Books that only appear as leaked CSV fragments inside notes. */
  leaked: { title: string; author: string; tags: string }[];
  /** Columns with data that Shelf has no place for. */
  ignored: string[];
}

const TRUNC = /\s*(\.{3}|…)\s*$/;
export const isTruncated = (title: string) => TRUNC.test(title);
export const stripTruncation = (title: string) => title.replace(TRUNC, "").trim();

/** Removes leaked spreadsheet rows ("TITLE,Author,,,,,Tags") that ended up inside a comment. */
export function cleanComment(text: string) {
  const leaked: { title: string; author: string; tags: string }[] = [];
  const kept: string[] = [];
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    if (/,{4,}/.test(line)) {
      const [title = "", author = "", ...rest] = line.split(",");
      leaked.push({ title: title.trim(), author: author.trim(), tags: rest.filter((x) => x.trim()).join(",").trim() });
    } else kept.push(line);
  }
  return { text: kept.join("\n").trim(), leaked };
}

/** "#Fiction #Self Help" → ["Fiction", "Self Help"]; plain comma lists work too. */
export function parseBookmoryTags(raw: string): string[] {
  const s = raw.trim();
  if (!s) return [];
  const parts = s.includes("#") ? s.split("#") : s.split(",");
  return [...new Set(parts.map((p) => p.trim()).filter(Boolean))];
}

const FORMAT: Record<string, { format: Book["format"]; binding: string }> = {
  hardcover: { format: "Book", binding: "Hardcover" },
  paperback: { format: "Book", binding: "Paperback" },
  ebook: { format: "Ebook", binding: "" },
  audiobook: { format: "Audiobook", binding: "" },
};

export function parseBookmory(table: Table): ParsedBook[] {
  const names = table.headers.map(normHeader);
  const firstLog = names.indexOf("read status");
  const bookCols = firstLog === -1 ? names.length : firstLog;
  const col = (name: string, from = 0, to = names.length) => {
    for (let i = from; i < to; i++) if (names[i] === name) return i;
    return -1;
  };
  // Log groups: each "read status" starts one; a group ends at the next one or at the purchases section.
  const logStarts = names.map((n, i) => (n === "read status" ? i : -1)).filter((i) => i >= 0);
  const purchaseStart = col("purchased day");
  const logs = logStarts.map((start, k) => {
    const end = Math.min(logStarts[k + 1] ?? names.length, purchaseStart > start ? purchaseStart : names.length);
    return {
      status: start,
      period: col("read period", start, end),
      rating: col("star ratings", start, end),
      comment: col("comment", start, end),
      time: col("read time", start, end),
    };
  });
  const idx = {
    title: col("title", 0, bookCols), authors: col("authors", 0, bookCols), publisher: col("publisher", 0, bookCols),
    pubdate: col("publication date", 0, bookCols), language: col("language", 0, bookCols), isbn: col("isbn", 0, bookCols),
    type: col("book type", 0, bookCols), pages: col("total pages", 0, bookCols), tags: col("tags in use", 0, bookCols),
    collections: col("collections", 0, bookCols), wishlist: col("wishlist", 0, bookCols), again: col("plan to read again", 0, bookCols),
    memo: col("memo"), translators: col("translators"), illustrators: col("illustrators"), narrators: col("narrators"),
    purchasedFrom: col("purchased from"), price: col("price"), purchasedDay: col("purchased day"),
  };
  if (idx.title < 0) throw new Error('No "Title" column found.');

  const out: ParsedBook[] = [];
  for (const { rowNumber, values } of table.rows) {
    const get = (i: number) => (i < 0 ? "" : cellText(values[i]));
    const rawTitle = get(idx.title).replace(/\s+/g, " ");
    if (!rawTitle) continue;
    const flags: Flag[] = [];
    const raw: Record<string, string> = {};
    const ignored: string[] = [];
    const authors = [...new Set(get(idx.authors).split(",").map((a) => a.replace(/\s+/g, " ").trim()).filter(Boolean))];
    const key = `bookmory|${norm(rawTitle)}|${norm(authors[0] ?? "")}`;
    const truncated = isTruncated(rawTitle);
    if (truncated) flags.push({ code: "truncated_title", detail: "Bookmory cut this title short" });

    const book: ParsedBook["book"] = { title: rawTitle, authors, source: "import" };
    book.publisher = get(idx.publisher);
    book.language = get(idx.language);

    const isbn = get(idx.isbn).replace(/[-\s]/g, "");
    if (isbn) {
      if (/^\d{13}$/.test(isbn)) book.isbn13 = isbn;
      else if (/^\d{9}[\dXx]$/.test(isbn)) book.isbn10 = isbn.toUpperCase();
      else { raw.isbn13 = isbn; flags.push({ code: "bad_isbn", detail: `ISBN “${isbn}” isn't 10 or 13 digits; kept as written` }); }
    }

    const type = norm(get(idx.type));
    if (type) {
      const f = FORMAT[type];
      if (f) { book.format = f.format; if (f.binding) book.binding = f.binding; }
      else flags.push({ code: "bad_format", detail: `Unknown book type “${get(idx.type)}”` });
    }

    const pagesRaw = get(idx.pages);
    if (pagesRaw) {
      const p = parseInt0(pagesRaw);
      if (p.ok) book.pages = p.value;
      else { raw.pages = pagesRaw; flags.push({ code: "pages_text", detail: `Pages “${pagesRaw}” isn't a page count, so pages was left blank; add it by hand` }); }
    }

    const year = parseYear(get(idx.pubdate));
    if (year.ok) book.publish_year = year.value;
    else flags.push({ code: "bad_pubdate", detail: `Publication date “${get(idx.pubdate)}” not understood` });

    book.tags = parseBookmoryTags(get(idx.tags));
    book.lists = parseBookmoryTags(get(idx.collections));

    // Reading logs → Reads rows. Rating/comment come from the latest log that has them.
    const reads: ParsedRead[] = [];
    let status: Status | null = null;
    let rating: number | null = null;
    let comment = "";
    let minutes = 0;
    let anyMinutes = false;
    const leaked: ParsedBook["leaked"] = [];
    logs.forEach((log, n) => {
      const label = logs.length > 1 ? ` (log ${n + 1})` : "";
      const st = get(log.status);
      if (st) {
        const s = parseStatus(st);
        if (!s.ok || !s.value) flags.push({ code: "bad_status", detail: `Read status “${st}” not understood${label}` });
        else status = s.value;
        const readStatus = s.ok ? s.value : null;
        const period = get(log.period);
        const [a = "", b = ""] = period.split("~").map((x) => x.trim());
        const start = parseDate(a);
        const end = parseDate(b);
        const read: ParsedRead = { date_started: null, date_finished: null, status: null, raw: {} };
        if (start.ok) read.date_started = start.value;
        else { read.raw.date_started = a; flags.push({ code: "bad_date", detail: `Start date “${a}” not understood${label}` }); }
        if (end.ok) read.date_finished = end.value;
        else { read.raw.date_finished = b; flags.push({ code: "bad_date", detail: `End date “${b}” not understood${label}` }); }
        if (readStatus && readStatus !== "Want to Read") read.status = readStatus;
        // A read-through only exists if there is a status that implies reading, or any date.
        if (read.status || read.date_started || read.date_finished) {
          if (!read.status) read.status = read.date_finished ? "Read" : "Currently Reading";
          reads.push(read);
        }
      }
      const r = parseRating(get(log.rating));
      if (r.ok) { if (r.value !== null) rating = r.value; }
      else flags.push({ code: "bad_rating", detail: `Rating “${get(log.rating)}” not understood${label}` });
      const c = cleanComment(get(log.comment));
      leaked.push(...c.leaked);
      if (c.text) comment = c.text;
      const t = get(log.time);
      if (t) {
        const m = parseMinutes(t);
        if (m.ok && m.value) { minutes += m.value; anyMinutes = true; }
        else if (!m.ok) flags.push({ code: "bad_time", detail: `Read time “${t}” not understood${label}` });
      }
    });
    if (leaked.length) flags.push({ code: "leaked_fragment", detail: `Removed ${leaked.length} spreadsheet fragment(s) from the comment` });

    if (!status && get(idx.wishlist).toLowerCase().startsWith("y")) status = "Want to Read";
    book.status = status;
    book.rating = rating;
    if (comment) book.review = comment;
    const memo = get(idx.memo);
    if (memo) book.private_notes = memo;

    const latest = reads[reads.length - 1];
    if (latest) {
      book.date_started = latest.date_started;
      book.date_finished = latest.date_finished;
    }

    if (get(idx.translators) || get(idx.illustrators) || get(idx.narrators)) ignored.push("translators/illustrators/narrators");
    if (get(idx.purchasedFrom) || get(idx.price) || get(idx.purchasedDay)) ignored.push("purchase details");
    if (get(idx.again).toLowerCase().startsWith("y")) ignored.push("plan to read again");

    out.push({
      key, id: stableId(key), rowNumber, rawTitle, truncated, titlePrefix: stripTruncation(rawTitle),
      book, raw, reads, importedMinutes: anyMinutes ? Math.round(minutes) : null, flags, leaked, ignored,
    });
  }
  return out;
}

export { lastNameToken };
