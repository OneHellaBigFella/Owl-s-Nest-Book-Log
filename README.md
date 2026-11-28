# Shelf

A calm, fast reading tracker for your phone and desktop. **A Google Sheet is the only database**: Shelf is a
friendly screen on top of it, so you (and tools like Claude's Google Sheets connector) can read and edit the same
data directly, at any time.

- Log books, change status, rate in half-stars, and time your reading with a timer that survives closing the tab.
- Find books on [Open Library](https://openlibrary.org), by title, author, ISBN or barcode scan, or add any book by hand
  (self-published ebooks included).
- Library with grid/list, filters and search. Stats with a goal meter, streak, heatmap, monthly breakdown and top tags.
- Installable on your phone's home screen. Light and warm dark theme.

Deploying? Go to **[DEPLOY.md](./DEPLOY.md)**. The rest of this file is for running it locally and for anything (or
anyone) that edits the Sheet directly.

---

## Contents

1. [Quick start (no Google account needed)](#quick-start-no-google-account-needed)
2. [Environment variables](#environment-variables)
3. [Commands](#commands)
4. [How the Sheet schema works](#how-the-sheet-schema-works) · [editing the Sheet directly](#editing-the-sheet-directly-humans-and-other-tools)
5. [How it works](#how-it-works)
6. [Importing your data](#importing-your-data)
7. [Security](#security)
8. [Tests and checks](#tests-and-checks)
9. [What's stubbed, skipped, or untested](#whats-stubbed-skipped-or-untested)

---

## Quick start (no Google account needed)

Needs **Node 22.9 or newer** (`node -v`).

```bash
git clone https://github.com/OneHellaBigFella/Owl-s-Nest-Book-Log
cd Owl-s-Nest-Book-Log
npm install
```

```bash
npm run setup-sheet
```

```bash
npm run dev
```

Open <http://localhost:3000>. With no Google credentials set, Shelf keeps its "sheet" in a local file
(`.data/local-sheet.json`) so you can try everything. In development only, the password is **`shelf`**.
In production there is no default: the app refuses to start without a real password hash.

To use your real Google Sheet, follow [DEPLOY.md](./DEPLOY.md) steps 1 to 4, then run `npm run check-sheet`.

## Environment variables

Copy [`.env.example`](./.env.example) to `.env.local` (Next.js and the `npm run` scripts both read it). On Vercel you
set the same names in the project settings.

| Variable | Required | What it is |
|---|---|---|
| `APP_PASSWORD_HASH` | in production | scrypt hash of your password. Create with `npm run hash-password`. |
| `SESSION_SECRET` | in production | At least 32 random characters; signs the login cookie. `npm run hash-password` prints one. |
| `SHEET_ID` | for Google | The long id in the Sheet's URL (`/spreadsheets/d/<SHEET_ID>/edit`). |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | for Google | `client_email` from the service account's JSON key. |
| `GOOGLE_PRIVATE_KEY` | for Google | `private_key` from that JSON. Whole key, with the BEGIN/END lines. A literal `\n` is fine. |
| `DEFAULT_TIMEZONE` | no | IANA name used until you fill in `timezone` in the Settings tab (default `UTC`). |
| `SHEET_BACKEND` | no | `google` or `local`. Default: `google` if the three Google variables are set, otherwise `local`. |
| `LOCAL_SHEET_FILE` | no | Where the local backend keeps its file (default `.data/local-sheet.json`). |

The Google credentials are only ever read on the server (route handlers and scripts). Nothing reaches the browser.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js dev server / production build / run the build. |
| `npm run setup-sheet` | Creates the four tabs and header rows in an empty Sheet. Safe to re-run: it only adds what's missing, on the right. |
| `npm run check-sheet` | Checks the connection, tabs, headers and unreadable cells. Add `-- --write` for a write round trip. |
| `npm run import -- <file.xlsx>` | One-time import of a Bookmory export. See [Importing](#importing-your-data). |
| `npm run hash-password` | Makes `APP_PASSWORD_HASH` and `SESSION_SECRET`. Give it the password as an argument or type it when asked. |
| `npm test` · `npm run typecheck` · `npm run lint` | Tests (Vitest), TypeScript strict check, ESLint. |

Keyboard shortcuts in the app: `/` jumps to library search, `n` starts adding a book.

---

## How the Sheet schema works

Four tabs. The column **order is fixed**: once data exists, never reorder or rename columns. New columns are only ever
added to the right. Shelf finds columns by header *name*, so extra columns you add are ignored and kept.

Conventions: IDs are UUIDs. Dates are `YYYY-MM-DD`. Timestamps are ISO with an offset
(`2026-11-28T16:14:05-05:00`). Lists are comma-separated text. `setup-sheet` formats the id, ISBN and date columns as
plain text so Google Sheets doesn't turn `9780316037709` into `9.78E+12` or reformat a date.

### `Books`

| Column | Format |
|---|---|
| `id` | UUID. Leave blank on a row you add by hand and Shelf assigns one next time it loads. |
| `title` | Text (required). |
| `subtitle`, `publisher`, `binding` | Text. `binding` is free text such as `Hardcover` or `Paperback`. |
| `authors` | Comma-separated, e.g. `Frank Herbert, Brian Herbert`. |
| `isbn13`, `isbn10` | Digits only, stored as text. |
| `openlibrary_work_key`, `openlibrary_edition_key` | e.g. `/works/OL893415W`, `OL7353617M`. |
| `cover_url` | An image URL. Blank gives a typographic tile made from the title. |
| `format` | `Book`, `Ebook` or `Audiobook`. |
| `pages`, `publish_year` | Whole numbers. |
| `language` | Free text (`en`, `English`). |
| `tags`, `lists` | Comma-separated. |
| `status` | `Want to Read`, `Currently Reading`, `Paused`, `Read` or `Did Not Finish`. |
| `rating` | `0.5` to `5` in steps of `0.5`. **Blank means unrated** (`0` is also read as unrated). |
| `date_added`, `date_started`, `date_finished` | `YYYY-MM-DD`. |
| `review`, `private_notes` | Free text, line breaks allowed. |
| `source` | `openlibrary`, `custom` or `import`. |
| `updated_at` | ISO timestamp. Shelf sets it whenever it edits a row. |

### `Reads` (one row per read-through, so re-reads work)

`id, book_id, date_started, date_finished, status`. `book_id` is a `Books.id`. `status` is `Currently Reading`,
`Paused`, `Read` or `Did Not Finish`. The `Books` row **mirrors the latest read-through** (the one with the most recent
start date): its `status`, `date_started` and `date_finished`. A book with dates in `Books` but no rows here still
works: Shelf treats it as one read-through.

### `Sessions` (the reading-time log)

`id, book_id, started_at, ended_at, duration_minutes, start_page, end_page, pages_read, location, note`.
`duration_minutes` is the time actually read (pauses excluded). `pages_read` is `end_page - start_page`. A timestamp
without an offset (`2026-11-28 16:14`) is read in the Settings timezone. A row with no `started_at` (for example
`note = imported total`) counts toward totals but can't appear on a calendar heatmap.

### `Settings` (key / value rows)

| Key | Meaning |
|---|---|
| `yearly_book_goal`, `daily_minutes_goal` | Goals. Also editable inline on the Stats page. |
| `timezone` | IANA name, e.g. `America/New_York`. **Set this**: day boundaries (streaks, heatmap) use it. |
| `theme` | Reserved. Currently the theme is remembered per device, not here. |
| `active_book_id`, `active_started_at`, `active_paused_at`, `active_paused_ms`, `active_start_page` | **The running timer.** All blank = no timer. See below. |

Other keys you add are preserved.

---

## Editing the Sheet directly (humans and other tools)

Shelf is built to coexist with edits made in Google Sheets, by hand, or by a tool such as Claude through the Google
Sheets connector.

### Safe

- Editing any cell, sorting, filtering, inserting or deleting rows. Shelf finds every row by `id`, never by row number.
- Adding **new columns to the right** (they're ignored and preserved).
- Adding a row without an `id`: Shelf gives it one on its next load. (Better: generate a UUID yourself.)
- Messy values. `reading`, `DNF`, `6/8/2025`, `June 8, 2025`, `4,5`, `#Fiction #Philosophy` are all understood. Anything
  Shelf can't understand is kept exactly as written and shown as a notice on that book; it's only replaced if you edit
  that field in the app.
- Editing while the app is open. Each change you make in the app is checked against what it last saw: if you or a
  tool changed **the same cell** meanwhile you get "changed in the Sheet", with the latest value shown, rather than
  being overwritten. Edits to *other* cells merge cleanly.

### Don't

- Don't rename, reorder or delete header cells.
- Don't change an existing row's `id`, and don't create two rows with the same `id` (the first wins and a banner warns you).
- Don't put formulas in data cells. Shelf reads the displayed value and writes plain values, so it would replace a formula the first time it edits that cell.
- Deleting a book? Also delete its rows in `Reads` and `Sessions` (match on `book_id`). Orphaned sessions still count toward time totals.

### Tips for a tool writing rows

- Include a fresh UUID in `id`, and set `updated_at` to the current ISO timestamp. (Shelf's "recently updated" sort only knows about changes made through the app.)
- If you change a book's `status` or dates, also update (or add) the matching row in `Reads`, so the latest read-through agrees with the `Books` row.
- Use the exact status and format words above. Use `YYYY-MM-DD` for dates.

### A stuck timer

The timer lives in five `Settings` cells (`active_*`). To clear a timer that's stuck, blank all five. To see what it
is: `active_book_id` is the book and `active_started_at` is when it began; `active_paused_at` is set while paused and
`active_paused_ms` is the total time paused earlier.

---

## How it works

```
 phone / desktop                          server (Vercel)                       Google
 ┌───────────────────┐   /api/data     ┌─────────────────────────┐          ┌─────────────┐
 │ Next.js UI        │ ───────────────▶│ proxy.ts: signed cookie │          │ Your Sheet  │
 │ in-memory copy of │   /api/mutate   │ route handlers          │ Sheets   │ Books Reads │
 │ the data; actions │ ───────────────▶│ Store: cache, re-read,  │ API      │ Sessions    │
 │ applied instantly │ ◀───────────────│ find by id, batch write │ ────────▶│ Settings    │
 └───────────────────┘   fresh data    └─────────────────────────┘          └─────────────┘
```

- **Every action is an "op"** (`src/lib/ops.ts`), for example `setStatus`, `timerStop` or `logSession`. The same pure
  function turns an op into row changes on both sides: the browser applies them instantly (optimistic UI) and the
  server applies them to the Sheet against freshly read data. A test checks both give identical results.
- **Writes** re-read the Sheet first, locate each row by `id`, check for conflicting edits, and then write only the
  cells that changed: one batched write per tab. Writes from one server instance are serialised.
- **Reads** are one batched request for all four tabs, cached for 15 seconds on the server. The app refreshes when you
  return to the tab and about once a minute while it's open, so it normally makes only a couple of Sheets API calls
  a minute, far below Google's limits.
- **The timer** stores a start instant plus total paused time, never a ticking counter, so it keeps "running" while
  your phone is locked or the tab is closed. Stopping freezes the clock first, then asks for the end page.
- **Auth** is one password (scrypt-hashed) and an HttpOnly, signed cookie, checked for every page and API route in
  `src/proxy.ts`.

```
src/proxy.ts                 auth gate for every route
src/app/(app)/               screens: home, library, book/[id], add, timer, log, stats
src/app/api/                 login, logout, data, mutate, openlibrary/search
src/lib/schema.ts            tab names and column order (single source of truth)
src/lib/parse.ts models.ts   lenient cell parsing and row <-> object mapping
src/lib/sheets/              Google + local backends, the Store (read/write rules), setup
src/lib/ops.ts               every user action as data
src/lib/domain/              timer math, read-through rules, stats calculations
src/lib/import/              Bookmory / Hardcover importer
scripts/                     setup-sheet, check-sheet, import, hash-password
test/                        Vitest suites
```

## Importing your data

```bash
npm run import -- Bookmory.xlsx --hardcover hardcover.csv --dry-run
```

Drop `--dry-run` to write. Other flags: `--covers` (look up covers for books that have none), `--no-lookup` (don't call
Open Library). `--hardcover` is optional.

- Bookmory is the base. Columns are found by name. Read time becomes one `imported total` session per book. A star
  rating of `0.0` stays unrated. A second "Reading log" group becomes a second read-through.
- Titles Bookmory cut short (ending `...`) are flagged and completed from Open Library **only on a clear match**,
  keeping your own wording. Anything unclear stays as it is.
- The Hardcover export only fills blanks (ISBN, binding, publisher, year, topic tags). It never overrides Bookmory.
- Stray spreadsheet fragments pasted into notes are removed and the books they name are listed for you.
- **Safe to re-run.** Rows get deterministic ids, so nothing is duplicated. A re-run only completes missing metadata (cut-off titles, covers,
  ISBN, binding, publisher, year, language). It never touches your rating, review, status, dates or tags, and it skips books
  you added by hand. Use `--dry-run` first on a real Sheet.
- It prints a summary: rows imported, skipped and flagged.

## Security

- Every page and API route needs the signed cookie. Without a valid one, pages redirect to `/login` and APIs return 401.
  The login page and static icons are the only exceptions.
- The password is stored only as a scrypt hash. The login endpoint slows down repeated failures and locks out after 10
  failures in 15 minutes (per server instance; see limits below). Use a long password.
- Changing the password hash or `SESSION_SECRET` signs out every device.
- Google credentials stay on the server. The service account can only open Sheets that you share with it. **Keep the
  Sheet private**: share it only with the service account (and yourself), never "anyone with the link".
- Don't commit `.env.local` (it's git-ignored).
- Pages are marked `noindex`.

## Tests and checks

```bash
npm test
```

81 tests cover cell parsing and row serialization, the Store's by-id and conflict rules, timer math (across midnight,
pause/resume, stopping while paused), read-through rules, the optimistic-equals-server guarantee, stats
calculations, sign-in (password hashing, tokens, private-key formats), and the Bookmory/Hardcover importer including re-runs. `npm run typecheck` runs TypeScript in strict
mode; `npm run lint` is clean. Inputs to the API and every Sheet row are validated with zod.

---

## What's stubbed, skipped, or untested

Being straight about the edges:

**Not yet proven against the real thing**
- **The Google Sheets calls have never run against a real Google Sheet** (this was built without credentials). All the
  logic runs identically against a local stand-in, and the Google code is a thin layer over the official client. What
  *was* checked: a real private key in each accepted format signs correctly and reaches Google's sign-in server. What
  wasn't: the Sheets read/write/format/delete requests themselves, so your first deploy is their first real test. Run **`npm run check-sheet -- --write`**; it tests reading, writing,
  editing by id, conflict detection and deleting.
- **The barcode scanner** has never touched a real camera. Typing an ISBN works regardless.
- **Installing to a home screen, wake lock (screen stays on while reading), and the real-phone feel** are untested on
  actual devices. Visual checks were done in headless Chromium at phone and desktop sizes, in light and dark mode,
  not in Safari or Firefox.
- **Real cover images** couldn't be loaded in the build environment, so only the fallback tiles were seen.
- **Accessibility** was designed in (labels, focus rings, contrast-aware colours, reduced motion, keyboard-navigable
  heatmap, table views of charts) but not audited with a screen reader or a contrast tool.

**Not built**
- **No MCP server.** Other tools reach your data through the Sheet itself (Claude's Google Sheets connector, etc.). A
  Shelf MCP server exposing actions like "log a session" is a sensible add-on, but wasn't part of this build.
- **No offline mode.** The service worker makes the app installable and keeps the shell and covers cached, but data
  needs a connection; there are no offline writes.
- **No settings screen.** Goals are editable on the Stats page; `timezone` is edited in the Sheet. The `theme` setting is
  reserved: the theme is remembered per device.
- **Sessions can be added and deleted in the app but not edited** (edit them in the Sheet).
- **Single user only.** There are no accounts.
- **The login lock-out counter is per server instance.** On serverless hosting it is a speed bump, not a hard limit, so
  use a strong password.
- **Shortcuts:** only `/` and `n`.
- **No end-to-end browser tests are committed.** I drove the app with throwaway Playwright scripts while building;
  the committed tests are unit and integration tests.
- **UI components** are hand-written in the shadcn/ui style (Radix + class-variance-authority + Tailwind), not generated by
  the shadcn CLI, whose registry wasn't reachable.

**Known behaviours**
- Imported totals (no dates) count toward all-time time read but not the heatmap or monthly hours.
- A session crossing midnight is split between the two days by clock time; pauses are assumed to be spread evenly.
- Only one timer can run at a time.
- Open Library lookups are best-effort. On the real export I tested with, 4 of the 9 titles Bookmory had cut short
  couldn't be completed, because Open Library has no matching data; they stay flagged for you to fix by hand.

## Credits

Book data and covers from [Open Library](https://openlibrary.org) (requests carry a descriptive User-Agent). Fonts
Fraunces and Inter (Google Fonts, bundled at build time by Next.js).
