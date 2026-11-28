# Shelf

A calm reading tracker that anyone can sign up for. Each person gets their own private library: books, read-throughs,
a reading timer that survives closing the tab, a log for past reading, and stats.

- **Next.js** (App Router, static export) · TypeScript (strict) · Tailwind · Framer Motion · installable PWA
- **Supabase** for sign-in (Google, GitHub or an email link) and storage (Postgres with Row Level Security)
- **Cloudflare** serves it as static files; there is **no server code**
- **Open Library** for book search and covers, with a manual add path that always works

It follows the same pattern as the other sites in this account: a static site, the browser talking straight to one shared
Supabase project, tables prefixed per app (`shelf_`), and a `wrangler.jsonc` pointing Cloudflare at the build output.

## Quick start (no Supabase needed)

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. With no Supabase variables set, `npm run dev` runs in **local mode**: one built-in test user
and no sign-in, with data kept in this browser's localStorage. A production build without Supabase variables refuses to run
and shows a "not configured" screen.

To use the real thing, follow [DEPLOY.md](./DEPLOY.md) (about 15 minutes).

## Environment variables

| Name | Needed for | What it is |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | build | Project URL. Public by design |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | build | Publishable (anon) key. Public by design; Row Level Security is what protects data |
| `SUPABASE_SERVICE_ROLE_KEY` | `npm run import` only | Secret key. Only ever in your own `.env.local`; never deployed |
| `DEFAULT_TIMEZONE` | no | Fallback timezone. Each person's browser timezone is saved automatically on first visit |

`NEXT_PUBLIC_*` values are baked into the files at **build** time, so on Cloudflare they must be build variables, and
changing them needs a new build.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server (local mode if Supabase isn't configured) |
| `npm run build` | Static build into `out/` |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm run import -- <Bookmory.xlsx> --user <email>` | Import a Bookmory export into an account (see below) |

## Database

One file: [`supabase/shelf.sql`](./supabase/shelf.sql). Run it once in the Supabase SQL editor; safe to run again.

| Table | One row per | Notable columns |
|---|---|---|
| `shelf_books` | book on someone's shelf | title, subtitle, authors[], isbn13/10, cover_url, format, pages, tags[], lists[], status, rating (0.5 steps), dates, review, private_notes |
| `shelf_reads` | read-through (so re-reads work) | book_id, date_started, date_finished, status |
| `shelf_sessions` | reading session | book_id, started_at, ended_at, duration_minutes, start/end/pages_read, location, note |
| `shelf_settings` | setting per user | key, value (goals, theme, timezone, and the running timer's `active_*` keys) |

Every table has `user_id` (default `auth.uid()`), a primary key of `(user_id, id)`, and a policy allowing only
`user_id = auth.uid()`. The signed-out `anon` role has no access. Deleting a book cascades to its reads and sessions.
Column names and allowed values are defined once in `src/lib/schema.ts` and mirrored in the SQL.

## How it works

- **No server.** The browser holds the Supabase session (localStorage, PKCE sign-in) and reads and writes the tables
  directly. **Row Level Security is the only thing standing between users**, which is why every table has it and why the
  SQL was checked on a real Postgres.
- **Operations.** Every action is a zod-validated op (`src/lib/ops.ts`). `planOp` turns an op plus current data into row
  changes. The screen applies them instantly (optimistic), then saves them by re-planning against freshly read data.
  Deletes return an undo op.
- **Data layer.** `src/lib/repo/repo.ts` reads all of one person's rows, lets an action queue changes, checks for conflicting
  edits from another device (field by field, using the values this screen last saw), then writes only what changed.
  Drivers: `supabase.ts` (production) and `memory.ts` (tests, and localStorage in local mode).
- **Sign-in gate.** `src/app/(app)/layout.tsx` sends signed-out visitors to `/login`. This is a convenience, not
  security: the database refuses signed-out and cross-user access regardless.
- **Pages.** Fully static. The book page is `/book?id=…` because a static export can't know book ids in advance.
- **Timer.** Stored in `shelf_settings` (`active_*`), so it survives closing the tab and works across devices.
- **Timezone.** Saved from the browser on a person's first visit; streaks and the heatmap use their day boundaries.
- **Service worker.** `public/sw.js` caches the app shell and covers only, never data.

## Account, privacy and your data

- **Account page** (`/account`): download everything (CSV of books, JSON of all data), sign out, and **Delete my Shelf data**,
  which removes everything in the `shelf_` tables for that person. Their sign-in account itself is left alone because the
  Supabase project is shared with other apps.
- **Privacy page** (`/privacy`): a plain-English summary. Review and edit it to match how you run the site.
- Searches go from the browser to Open Library; covers load from Open Library/archive.org.

## Importing a Bookmory (and Hardcover) export

Sign in to the site once with the email you want to import into, put `NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, then:

```bash
npm run import -- Bookmory.xlsx --user you@example.com --hardcover hardcover.csv --dry-run
npm run import -- Bookmory.xlsx --user you@example.com --hardcover hardcover.csv --covers
```

Safe to re-run: rows get deterministic ids, existing books are never overwritten, only blank metadata is completed, and
hand-added duplicates are skipped. Reading times become one "imported total" session per book (not on the heatmap);
Bookmory `0.0` stars mean unrated. It reports rather than guesses: cut-off titles it couldn't recover, a non-numeric page
count (left blank), books that only appear as leftover text in notes, and data Shelf has no place for.

## Security

- Row Level Security on every table; verified against a real Postgres (see Tests).
- The browser only ever holds the publishable key. The service-role key is used only by the import command on your computer.
- Open sign-ups mean anyone can create an account in your Supabase project (which your other apps share). Supabase's
  default email sender is heavily rate-limited, so for email links configure your own SMTP; Google/GitHub sign-in avoid this.
- No server means no server-side rate limiting; rely on Supabase's own limits. CAPTCHA is not built.

## Tests and checks

`npm test` runs 80 tests: parsing, models, timer maths, read-through rules, stats, ops (client and server agree), the
repository layer (conflicts, undo, cascade, ordering, wipe), the Supabase driver's per-user scoping and `shelf_` table names,
export, and the importer. Also done by hand, not committed as tests:

- The SQL and its policies were run against PostgreSQL 16 with a stand-in `auth` schema (before the `shelf_` rename, which
  only changed names): a second user sees nothing, cannot insert or update as another user, signed-out access is denied,
  and deletes cascade.
- The built static site was served with Cloudflare-style clean URLs and driven in headless Chromium against a stand-in for
  Supabase's data API, through the real `supabase-js` client: signed-out redirect, sign-in gate, first-visit timezone, adding a
  book, reload, timer survival, CSV export and "Delete my data".

## What's stubbed, skipped, or untested

- **Never run against a real Supabase project, real Google/GitHub sign-in, or a real Cloudflare deploy.** The pieces were tested
  separately (see above), but the live sign-in round trip and the deploy have not been seen. Run through DEPLOY.md and
  report what breaks.
- **Writes are not one database transaction.** Supabase's client can't run multi-statement transactions, so an action that
  changes several rows writes them in sequence after all checks pass. A crash halfway could leave a partial change (for
  example, a session saved but the book not updated). Fixing it properly means moving ops into Postgres functions.
- **Email sign-in links must be opened in the same browser** that asked for them (PKCE).
- **No server-side rate limiting, CAPTCHA or admin tools.**
- **Not built:** offline mode, a settings screen (the theme is remembered per device), editing a session (you can add and
  delete), an MCP server for AI tools, importing from the browser (the importer is a command).
- **Untested on real hardware:** the barcode scanner, installing to a home screen, keeping the screen awake while reading,
  and real cover images (the sandbox can't load them).
- No committed browser (end-to-end) tests.
- `src/lib/models.ts` and `src/lib/parse.ts` still contain the lenient cell parsers from the Google Sheet version; the
  repository no longer uses most of them, and they could be trimmed.
