# Shelf

A calm reading tracker that anyone can sign up for. Each person gets their own private library: books, read-throughs,
a reading timer that survives closing the tab, a log for past reading, and stats.

- **Next.js** (App Router) · TypeScript (strict) · Tailwind · Framer Motion · installable PWA
- **Supabase** for sign-in (Google or an email link) and storage (Postgres with Row Level Security)
- **Open Library** for book search and covers, with a manual add path that always works

> Shelf started life as a single-user app on a Google Sheet. It's now multi-user, so the Sheet is gone: every table
> row belongs to a user and Postgres itself stops anyone seeing anyone else's data.

## Quick start (no Supabase needed)

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. With no Supabase variables set, Shelf runs in **local development mode**: one built-in
test user, no sign-in, data in `~/.shelf-dev/dev-db.json` (outside the project on purpose; see "How it works"). Production
refuses to run this way.

To try the real thing, follow [DEPLOY.md](./DEPLOY.md) (about 30 minutes, free tier).

## Environment variables

| Name | Required | What it is |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | for real use | Project URL from Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | for real use | The publishable (anon) key. Safe for browsers; Row Level Security is what protects data |
| `SUPABASE_SERVICE_ROLE_KEY` | for Delete account and the importer | Secret key that bypasses Row Level Security. **Server only**; never expose it |
| `DEFAULT_TIMEZONE` | no | Fallback timezone. Each person's browser timezone is saved automatically on first visit |
| `DEV_DB_FILE` | no | Local development only: path of the test database file |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm run import -- <Bookmory.xlsx> --user <email>` | Import a Bookmory export into an account. See "Importing" |

## Database

One migration: [`supabase/migrations/0001_shelf.sql`](./supabase/migrations/0001_shelf.sql). Run it once in the
Supabase SQL editor. It's safe to run again.

| Table | One row per | Notable columns |
|---|---|---|
| `books` | book on someone's shelf | title, subtitle, authors[], isbn13/10, cover_url, format, pages, tags[], lists[], status, rating (0.5 steps), dates, review, private_notes |
| `reads` | read-through (so re-reads work) | book_id, date_started, date_finished, status |
| `sessions` | reading session | book_id, started_at, ended_at, duration_minutes, start/end/pages_read, location, note |
| `settings` | setting per user | key, value (goals, theme, timezone, and the running timer's `active_*` keys) |

Every table has `user_id` (default `auth.uid()`), a primary key of `(user_id, id)`, and the policy
`user_id = auth.uid()` for all operations. The signed-out `anon` role has no access at all. Deleting a book cascades to its
reads and sessions; deleting an account cascades to everything.

Column names and the status/format values are defined once in `src/lib/schema.ts` and mirrored in the migration.

## How it works

- **Operations.** Every action is a zod-validated op (`src/lib/ops.ts`). `planOp` turns an op plus current data into row
  changes. The browser applies them instantly (optimistic) and the server applies the same changes to the database. A test
  proves both give identical results. Deletes return an undo op.
- **Data layer.** `src/lib/repo/repo.ts` reads all of one user's rows, lets a request queue changes, checks for conflicting
  edits made on another device (field by field, using the values the client last saw), then writes only what changed.
  Drivers: `supabase.ts` (production) and `memory.ts` (tests and local development).
- **Auth.** Supabase Auth (Google or email link). `src/proxy.ts` refreshes the session and sends signed-out visitors to
  `/login` (API calls get 401). `/auth/callback` finishes sign-in.
- **Safety belts.** The user's own Supabase client is used for all data access, so Row Level Security applies; the driver also
  filters every query by `user_id`, and a test checks that. The service-role key is only used to delete an account.
- **Timer.** Stored in `settings` (`active_*`), so it survives closing the tab and works across devices.
- **Timezone.** Saved from the browser on a person's first visit; streaks and the heatmap use their day boundaries.
- **Why the dev database is outside the project.** Next's dev server reloads the page whenever a file inside the project
  changes, so a database file in the project folder would reload the page on every save.

## Account, privacy and your data

- **Account page** (`/account`): download everything (CSV of books, JSON of all data), sign out, and delete the account
  with everything in it.
- **Privacy page** (`/privacy`): a plain-English summary. Review it and edit it to match how you run the site.
- Searches go to Open Library; covers load from Open Library/archive.org.

## Importing a Bookmory (and Hardcover) export

Sign in to the app once with the email you want to import into, then:

```bash
npm run import -- Bookmory.xlsx --user you@example.com --hardcover hardcover.csv --dry-run
npm run import -- Bookmory.xlsx --user you@example.com --hardcover hardcover.csv --covers
```

This needs `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. Without Supabase variables it imports
into the local development database. It's safe to re-run: rows get deterministic ids, existing books are never overwritten,
only blank metadata is completed, and hand-added duplicates are skipped. Reading times become one "imported total" session
per book (not on the heatmap); Bookmory `0.0` stars mean unrated.

Things the importer reports rather than guesses: cut-off titles it couldn't recover, a non-numeric page count (left blank),
books that only appear as leftover text in notes, and data Shelf has no place for.

## Security

- Row Level Security on every table, verified against a real Postgres (see Tests).
- Service-role key is server-only, used for account deletion and the importer.
- Every API route requires a signed-in user; mutations are rate-limited per user (in memory, per server instance).
- Open sign-ups mean anyone can create an account. Supabase's default email sender is heavily rate-limited, so configure
  your own SMTP before inviting many people (see DEPLOY.md). Bot protection (CAPTCHA) is not built.

## Tests and checks

`npm test` runs 76 tests: parsing, models, timer maths, read-through rules, stats, ops (client and server agree),
the repository layer (conflicts, undo, cascade, ordering), the Supabase driver's per-user scoping, and the importer.
The SQL and its Row Level Security policies were also run by hand against PostgreSQL 16 with a stand-in `auth` schema: a
second user sees nothing, cannot insert or update as another user, signed-out access is denied, and deletes cascade.

## What's stubbed, skipped, or untested

- **Never run against a real Supabase project or real Google sign-in.** The pieces were tested separately (the database
  rules on real Postgres, the sign-in gate with a fake Supabase URL), but the live login round trip has not been seen.
  Run through DEPLOY.md and tell me what breaks.
- **Writes are not one database transaction.** Supabase's client can't do multi-statement transactions, so an op that
  changes several rows writes them in sequence, after all checks pass. A crash halfway could leave a partial change
  (for example, a session saved but the book not updated). Fixing this properly means moving ops into a Postgres function.
- **Email sign-in links must be opened in the same browser** that asked for them (PKCE).
- **No CAPTCHA, email verification beyond the link itself, or admin tools.**
- **Not built:** offline mode, a settings screen (the theme is remembered per device), editing a session (you can add and
  delete), an MCP server for AI tools, importing from the browser (the importer is a command).
- **Untested on real hardware:** the barcode scanner, installing to a home screen, keeping the screen awake while reading,
  and real cover images (the sandbox can't load them).
- No committed browser (end-to-end) tests; the screens were driven by hand in headless Chromium.
- `src/lib/models.ts` and `src/lib/parse.ts` still contain the lenient cell parsers from the Google Sheet version; the
  repository no longer uses most of them, and they could be trimmed.
