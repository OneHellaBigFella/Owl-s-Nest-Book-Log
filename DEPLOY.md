# Deploying Shelf

Shelf is a static site (like your other apps): Cloudflare serves the files and the browser talks straight to Supabase.
It uses the **same Supabase project as your other apps**, so Google and GitHub sign-in are probably already enabled and
there's nothing new to pay for. About 15 minutes.

---

## 1. Create the tables (once)

1. Open your Supabase project → **SQL Editor → New query**.
2. Paste everything from [`supabase/shelf.sql`](./supabase/shelf.sql) and click **Run**. It's safe to run again.
3. Check: **Table Editor** now has `shelf_books`, `shelf_reads`, `shelf_sessions` and `shelf_settings`, each with Row Level
   Security enabled. Your other apps' tables are untouched.

## 2. Get the two public values

Supabase → **Project Settings → API**: copy the **Project URL** and the **Publishable (anon) key**. These are the same two
values your other apps ship in their code (for example the `config.js` of Mind Time). They're public by design.

> Don't use the *service role* key for the website. It's only for the optional import on your own computer (step 6).

## 3. Deploy on Cloudflare

1. Merge `claude/shelf-supabase` into `main` on GitHub (or pick that branch as the production branch in step 3).
2. Cloudflare dashboard → **Workers & Pages → Create → Import a repository** → choose `Owl-s-Nest-Book-Log`.
3. Build settings:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - **Production branch:** `main`
4. Open **Variables and secrets** under *Build* (not just runtime) and add:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL from step 2 |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key from step 2 |

   They must be **build** variables: the values are baked into the site while it builds. If you change them later, trigger a
   new build.
5. **Save and Deploy.** Cloudflare gives you an address like `https://shelf.<your-name>.workers.dev`.

`wrangler.jsonc` already points Cloudflare at the `out/` folder that `npm run build` creates.

## 4. Allow the site's address to sign in

Supabase → **Authentication → URL Configuration → Redirect URLs → Add URL**:

- `https://shelf.<your-name>.workers.dev/**` (your Cloudflare address; add your own domain too if you attach one)
- optional, for testing on your computer: `http://localhost:3000/**`

Leave **Site URL** alone; your other apps use it.

Google and GitHub sign-in are enabled at the project level, so nothing else is needed. If you want email links as well, they
work out of the box but Supabase's default email sender only allows a few emails an hour; add your own SMTP under
**Authentication → Emails → SMTP Settings** before inviting many people.

## 5. Try it

1. Open your address; you should land on the sign-in page. Sign in with Google or GitHub.
2. Add a book, tap **Start reading**, wait a few seconds, **Stop**.
3. Supabase → Table Editor → `shelf_books`: your row is there with your `user_id`.
4. Sign in as someone else (another account) and confirm they see an empty shelf, not yours.

**Install on a phone:** Android (Chrome): ⋮ → Install app. iPhone (Safari): Share → Add to Home Screen.

## 6. (Optional) Import your Bookmory data

Sign in to the site once with the email you want to import into. Then, on your computer in the cloned repo, create
`.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API, the secret one), and run:

```bash
npm install
npm run import -- path/to/Bookmory.xlsx --user you@example.com --hardcover path/to/hardcover.csv --dry-run
```

Read the summary. If it looks right, run it again without `--dry-run`, adding `--covers` to look up missing covers (about a
minute and a half for ~160 books). Re-running is safe. Never commit `.env.local` or put the service-role key on Cloudflare.

---

## Day-to-day

- **Update the app:** merge into `main`; Cloudflare rebuilds and redeploys.
- **Change the database:** add the change to `supabase/shelf.sql` (keep it safe to re-run) and run it in the SQL editor.
- **Back up:** each person can download their own data from the Account page. For the whole database use Supabase's backups
  or export the `shelf_*` tables from the Table Editor.
- **Bump the service worker** (`VERSION`/cache names in `public/sw.js`) when you change the app shell and installed copies
  don't pick it up.
- **See who uses it:** Supabase → Authentication → Users (shared with your other apps).

## Troubleshooting

| What you see | Likely cause and fix |
|---|---|
| "Shelf isn't configured…" | The two `NEXT_PUBLIC_SUPABASE_*` variables are missing, or were added as runtime rather than **build** variables. Fix them and rebuild. |
| Sign-in bounces back with a redirect error | Step 4: your site's address (with `/**`) isn't in Redirect URLs. |
| Signed in, then straight back to the sign-in page | The redirect worked but no session was stored: check you're on the same address you added in step 4 (not a different Cloudflare preview URL). |
| "The database tables are missing" | Step 1 wasn't run in this project. |
| "That sign-in link didn't work" (email) | Opened in a different browser than where it was requested, or already used. Request a new one and open it in the same browser. |
| Email link never arrives | Check spam; you may have hit Supabase's default email limit. Use Google/GitHub or set up SMTP. |
| A page 404s on Cloudflare | Check the build output has `out/` and `wrangler.jsonc` points at `./out`. |
| A timer seems stuck | Supabase → Table Editor → `shelf_settings`: clear the value of your `active_*` rows. |
| Covers are blank tiles | The book has no cover URL or the image can't load. That's the intended fallback. |
| Import: "No account found for …" | Sign in to the site once with that email first. |

## Security checklist

- [ ] Row Level Security shows as enabled on all four `shelf_` tables.
- [ ] The **service-role key** exists only in your own `.env.local`, never on Cloudflare, in git, or in a `NEXT_PUBLIC_` variable.
- [ ] Redirect URLs list only your own addresses.
- [ ] You've read `/privacy` on your site and edited it to match how you run it.
