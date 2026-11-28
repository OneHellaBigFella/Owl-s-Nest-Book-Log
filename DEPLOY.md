# Deploying Shelf

This takes Shelf from "code in a repo" to a public website anyone can sign up for, with installable apps on phones. It
costs nothing to start: Supabase and Vercel both have free tiers that suit a small community.

**Time:** about 30 minutes.

**You'll need:** a [Supabase](https://supabase.com) account, a [Vercel](https://vercel.com) account (sign up with
GitHub), and, for Google sign-in, a Google Cloud account. Node 22.9+ is only needed if you run it or the importer on your computer.

---

## 1. Create the Supabase project

1. Go to <https://supabase.com/dashboard> → **New project**. Pick a name, a strong database password (save it), and the
   region nearest your users.
2. When it's ready, open **SQL Editor → New query**, paste the whole of
   [`supabase/migrations/0001_shelf.sql`](./supabase/migrations/0001_shelf.sql), and click **Run**. You should see "Success".
3. Check it: **Table Editor** shows `books`, `reads`, `sessions`, `settings`, each marked with Row Level Security enabled.
4. Open **Project Settings → API** (or **API Keys**) and keep this tab handy. You need:
   - **Project URL**
   - **Publishable key** (older projects call it the *anon* key)
   - **Service role / secret key** (keep this one private)

## 2. Turn on sign-in

**Email link** is on by default. **Google sign-in** is optional but friendlier:

1. In Supabase: **Authentication → Providers → Google**. Copy the **Callback URL** it shows
   (`https://<project>.supabase.co/auth/v1/callback`).
2. In <https://console.cloud.google.com>: **APIs & Services → OAuth consent screen** (set it up as *External*, add your app
   name and email), then **Credentials → Create credentials → OAuth client ID → Web application**. Under *Authorized
   redirect URIs* paste the Callback URL. Create it.
3. Paste the **Client ID** and **Client secret** into Supabase's Google provider and **Save**.
4. While the consent screen is in *Testing*, only listed test users can sign in. For everyone, click **Publish app**
   (Google may ask for verification if you request more than basic profile; Shelf only needs email and profile).

## 3. Set up email for real use

Supabase's built-in email sender is for trying things out. It allows only a few emails an hour, so magic links will
stop arriving once more than a handful of people sign up. Before you invite people, go to
**Authentication → Emails → SMTP Settings** and connect a sender such as Resend, Postmark or SendGrid.

Also check **Authentication → Sign In / Providers → Allow new users to sign up** is on (it is by default) since this is an open platform.

## 4. Deploy to Vercel

1. Go to <https://vercel.com/new>, sign in with GitHub, and **Import** `Owl-s-Nest-Book-Log`. The Production Branch is `main`.
2. Framework is detected as **Next.js**. Leave the build settings alone.
3. Add these **Environment Variables** (Production):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL from step 1.4 |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable (anon) key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Service role / secret key (used only to delete accounts and by the importer) |

   Optional: `DEFAULT_TIMEZONE`.
4. **Deploy.** Vercel gives you an address like `https://shelf-abc123.vercel.app`.

> Variables only apply to new deployments. If you add or change one later, redeploy (Deployments → ⋯ → Redeploy).

## 5. Tell Supabase where your site lives

Without this, sign-in redirects fail. In Supabase: **Authentication → URL Configuration**:

- **Site URL:** your Vercel address, e.g. `https://shelf-abc123.vercel.app`
- **Redirect URLs:** add `https://shelf-abc123.vercel.app/auth/callback` and, for local testing,
  `http://localhost:3000/auth/callback`. If you attach your own domain later, add that too.

## 6. Try it

1. Open your address. You should land on the sign-in page.
2. Sign in with Google, or enter an email and open the link **in the same browser**.
3. You should see an empty Home. Add a book, tap **Start reading**, wait a few seconds, **Stop**.
4. Check **Supabase → Table Editor → books**: your row is there with your `user_id`.
5. Sign in as a second person (another Google account or email) and confirm they see an empty shelf, not yours.

**Install on a phone:** iPhone (Safari): Share → Add to Home Screen. Android (Chrome): ⋮ → Install app.

## 7. (Optional) Import your Bookmory data

Sign in to the site once with the email you want to import into. Then on your computer, in the cloned repo, create
`.env.local` with the three Supabase values from step 4.3 and run:

```bash
npm install
npm run import -- path/to/Bookmory.xlsx --user you@example.com --hardcover path/to/hardcover.csv --dry-run
```

Read the summary. If it looks right, run it again without `--dry-run`, adding `--covers` to look up missing covers
(about a minute and a half for ~160 books). It prints `Target: Supabase account you@example.com` at the top. If it says
"local development database" instead, your `.env.local` isn't being read. Re-running is safe.

---

## Day-to-day

- **Update the app:** merge into `main`; Vercel redeploys.
- **Change the database:** add a new numbered file in `supabase/migrations/` and run it in the SQL editor. Never edit an old one after people have data.
- **Back up:** Supabase → Database → Backups (daily on paid plans; on the free plan, export from the SQL editor or Table Editor now and then). Each user can also download their own data from the Account page.
- **See who signed up:** Supabase → Authentication → Users. Deleting a user there deletes all their data.
- **Cost watch:** the free tier pauses projects after a week of inactivity and has database and bandwidth limits. Check usage in the Supabase dashboard if the community grows.

## Troubleshooting

| What you see | Likely cause and fix |
|---|---|
| "Shelf isn't configured…" (503) | The two `NEXT_PUBLIC_SUPABASE_*` variables are missing in Vercel, or you added them after deploying. Redeploy. |
| Sign-in with Google bounces to an error page | Step 5 (Redirect URLs) or the Google redirect URI in step 2.2 doesn't match exactly. |
| "That sign-in link didn't work or has expired" | Opened in a different browser or device than where it was requested, already used, or older than the link's lifetime. Request a new one and open it in the same browser. |
| Email link never arrives | Check spam. If several people signed up recently you've hit Supabase's default email limit: set up SMTP (step 3). |
| "The database tables are missing" | Step 1.2 wasn't run in this project. |
| Everything loads empty after signing in | Normal for a new account. If you expected data: you may have signed in with a different email or provider than before. |
| "Not available" / delete account fails | `SUPABASE_SERVICE_ROLE_KEY` is missing or wrong in Vercel. |
| "Import: No account found for …" | Sign in to the site once with that email first. |
| A timer seems stuck | In Supabase → Table Editor → `settings`, clear the value of your five `active_*` rows. |
| Covers are blank tiles | The book has no cover URL or the image can't load. That's the intended fallback. |

## Security checklist

- [ ] The **service role key** is only in Vercel's environment variables and your own `.env.local`, never in the repo or a `NEXT_PUBLIC_` variable.
- [ ] Row Level Security shows as enabled on all four tables.
- [ ] Redirect URLs list only your own addresses.
- [ ] SMTP is set up before you share the link widely.
- [ ] You've read `/privacy` on your site and edited it to match how you run it.
