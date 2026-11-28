/**
 * The Google Sheet schema. This file is the single source of truth for tab
 * names and column headers.
 *
 * RULES (see README "Sheet schema"):
 *  - Never reorder or rename columns once data exists. New columns are only
 *    ever appended to the right.
 *  - The app maps columns by header name, so extra columns added by hand are
 *    preserved and ignored.
 *  - Rows are addressed by `id`, never by row number.
 */

export const BOOK_COLUMNS = [
  "id",
  "title",
  "subtitle",
  "authors",
  "isbn13",
  "isbn10",
  "openlibrary_work_key",
  "openlibrary_edition_key",
  "cover_url",
  "format",
  "binding",
  "pages",
  "publish_year",
  "publisher",
  "language",
  "tags",
  "lists",
  "status",
  "rating",
  "date_added",
  "date_started",
  "date_finished",
  "review",
  "private_notes",
  "source",
  "updated_at",
] as const;

export const READ_COLUMNS = ["id", "book_id", "date_started", "date_finished", "status"] as const;

export const SESSION_COLUMNS = [
  "id",
  "book_id",
  "started_at",
  "ended_at",
  "duration_minutes",
  "start_page",
  "end_page",
  "pages_read",
  "location",
  "note",
] as const;

export const SETTINGS_COLUMNS = ["key", "value"] as const;

export const TABS = {
  Books: BOOK_COLUMNS,
  Reads: READ_COLUMNS,
  Sessions: SESSION_COLUMNS,
  Settings: SETTINGS_COLUMNS,
} as const;

export type TabName = keyof typeof TABS;
export const TAB_NAMES = Object.keys(TABS) as TabName[];

export type BookColumn = (typeof BOOK_COLUMNS)[number];
export type ReadColumn = (typeof READ_COLUMNS)[number];
export type SessionColumn = (typeof SESSION_COLUMNS)[number];

/** Columns that should be formatted as plain text in the Sheet so Sheets
 * doesn't turn ISBNs into 9.78E+12 or reformat our ISO dates. */
export const TEXT_FORMAT_COLUMNS: Record<TabName, readonly string[]> = {
  Books: ["id", "isbn13", "isbn10", "date_added", "date_started", "date_finished", "updated_at"],
  Reads: ["id", "book_id", "date_started", "date_finished"],
  Sessions: ["id", "book_id", "started_at", "ended_at"],
  Settings: ["key", "value"],
};

export const STATUSES = ["Want to Read", "Currently Reading", "Paused", "Read", "Did Not Finish"] as const;
export type Status = (typeof STATUSES)[number];

export const FORMATS = ["Book", "Ebook", "Audiobook"] as const;
export type Format = (typeof FORMATS)[number];

export const SOURCES = ["openlibrary", "custom", "import"] as const;
export type Source = (typeof SOURCES)[number];

/** Statuses a single read-through can have (Reads tab). */
export const READ_STATUSES = ["Currently Reading", "Paused", "Read", "Did Not Finish"] as const;
export type ReadStatus = (typeof READ_STATUSES)[number];

/** Well-known Settings keys. Any other keys in the tab are preserved. */
export const SETTING_KEYS = {
  yearlyBookGoal: "yearly_book_goal",
  dailyMinutesGoal: "daily_minutes_goal",
  theme: "theme",
  timezone: "timezone",
  activeBookId: "active_book_id",
  activeStartedAt: "active_started_at",
  activePausedAt: "active_paused_at",
  activePausedMs: "active_paused_ms",
  activeStartPage: "active_start_page",
} as const;

export const DEFAULT_SETTINGS: Record<string, string> = {
  yearly_book_goal: "24",
  daily_minutes_goal: "30",
  theme: "system",
  timezone: "",
  active_book_id: "",
  active_started_at: "",
  active_paused_at: "",
  active_paused_ms: "",
  active_start_page: "",
};
