# Deploying Shelf

This takes Shelf from "code in a repo" to "an icon on your phone that works when your computer is off". It costs
nothing: the Google Sheets API, a Google Cloud service account and Vercel's free (Hobby) plan are all free for a
single-user app like this.

**Time:** about 30 minutes, most of it clicking through Google Cloud once.

**What you'll end up with**

- A private Google Sheet that holds all your data (and that you can open any time).
- A Google "service account", a robot identity that the Sheet is shared with. Shelf uses it to read and write the Sheet.
- Shelf running on Vercel at an address like `https://your-name.vercel.app`, protected by your password.
- Shelf installed on your phone's home screen.

**You'll need:** a Google account, a Vercel account (sign up free with your GitHub login), and Node 22.9+ on your
computer (`node -v`) for the setup commands.

> The app never sends your Google credentials to the browser; they only exist in Vercel's settings and your own
> `.env.local` file. Treat the private key like a password.

---

## 1. Create the Google Sheet

1. Go to <https://sheets.google.com> and create a **Blank** spreadsheet. Name it anything, e.g. `Shelf data`.
2. Copy its **ID** from the address bar. In
   `https://docs.google.com/spreadsheets/d/`**`1AbC...xyz`**`/edit` the bold part is the ID. This becomes `SHEET_ID`.

Leave it empty. A later step creates the tabs and headers for you.

## 2. Create the service account in Google Cloud

1. Open <https://console.cloud.google.com> and sign in with the same Google account.
2. Click the project picker at the top, then **New project**. Name it `shelf`. **Create**, then make sure it's selected.
3. **Enable the Sheets API:** menu **APIs & Services → Library**, search **Google Sheets API**, open it, click **Enable**.
   (You do *not* need the Drive API.)
4. **Create the service account:** **IAM & Admin → Service Accounts → Create service account**.
   - Name: `shelf`. Click **Create and continue**.
   - **Skip** the role and the user-access steps (it needs no project roles). Click **Done**.
5. **Create its key:** click the new service account, open the **Keys** tab, **Add key → Create new key → JSON → Create**.
   A `.json` file downloads. Keep it somewhere safe and **never commit it to git**.
6. Open that file in a text editor. You need two values from it:

   | JSON field | Becomes |
   |---|---|
   | `client_email` (looks like `shelf@shelf-123456.iam.gserviceaccount.com`) | `GOOGLE_SERVICE_ACCOUNT_EMAIL` |
   | `private_key` (starts `-----BEGIN PRIVATE KEY-----`) | `GOOGLE_PRIVATE_KEY` |

> **"Service account key creation is disabled"?** That's an organisation policy, common on work/school Google
> Workspace accounts. Use a personal Google account for this project, or ask your admin to allow key creation.

## 3. Share the Sheet with the service account

This is the step people forget. A service account can only see what's been shared with it.

1. Open your Sheet and click **Share**.
2. Paste the `client_email` from step 2.6.
3. Set the role to **Editor**. Untick "Notify people" if you like. **Share**.

Do **not** make the Sheet public ("anyone with the link"). It should be shared only with you and this robot.

## 4. Set up on your computer and check the connection

```bash
git clone https://github.com/OneHellaBigFella/Owl-s-Nest-Book-Log
cd Owl-s-Nest-Book-Log
npm install
```

The code is on the branch `claude/ecstatic-clarke-ubtwn0`. Check it out for now (you'll merge it in step 6):

```bash
git checkout claude/ecstatic-clarke-ubtwn0
```

Make your password and signing secret:

```bash
npm run hash-password
```

It asks for a password (8+ characters; use a long one), then prints two lines: `APP_PASSWORD_HASH=...` and
`SESSION_SECRET=...`.

Create your settings file:

```bash
cp .env.example .env.local
```

Open `.env.local` and fill it in:

```
APP_PASSWORD_HASH=scrypt.16384.8.1....        # from hash-password
SESSION_SECRET=...                            # from hash-password
SHEET_ID=1AbC...xyz                           # step 1
GOOGLE_SERVICE_ACCOUNT_EMAIL=shelf@...        # step 2.6
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"
```

For the private key: keep the double quotes and paste the whole value from the JSON file as it appears there (with its
`\n` characters). Real line breaks inside the quotes also work.

Create the tabs and headers (Books, Reads, Sessions, Settings):

```bash
npm run setup-sheet
```

Now prove that reading and writing really work against your Sheet. **This is the first time the Google connection runs,
so don't skip it:**

```bash
npm run check-sheet -- --write
```

You want every line to start with ✓ and end with "All good." It adds one scratch book, edits it, checks that an
outside edit is noticed, and deletes it again. If something fails, see [Troubleshooting](#troubleshooting).

Finally, open your Sheet, go to the **Settings** tab, and set the value next to `timezone` to your timezone, for example
`America/New_York` or `Europe/London`. Day boundaries for streaks and the heatmap depend on it. You can also delete the
empty default `Sheet1` tab.

Optional: try it locally with `npm run dev` and open <http://localhost:3000> (sign in with the password you chose).

## 5. (Optional) Import your Bookmory data

Do this now, before you deploy, so you can look the result over in the Sheet. First a dry run that changes nothing:

```bash
npm run import -- path/to/Bookmory.xlsx --hardcover path/to/hardcover.csv --dry-run
```

Read the summary (rows imported, skipped, flagged). If it looks right, run it for real, adding `--covers` if you want
covers looked up for books that have none (about a minute and a half for ~160 books):

```bash
npm run import -- path/to/Bookmory.xlsx --hardcover path/to/hardcover.csv --covers
```

It prints `Target: Google Sheet <your id>` at the top. If it says "local sheet file" instead, your `.env.local` isn't
being read. It's safe to re-run later; see the README.

## 6. Deploy to Vercel

1. **Get the code onto your main branch.** Vercel deploys whatever branch you tell it is "production". Either:
   - open a pull request from `claude/ecstatic-clarke-ubtwn0` into `main` on GitHub and merge it (simplest), **or**
   - leave it, and later set that branch as the *Production Branch* in Vercel (Project → Settings → Git).
2. Go to <https://vercel.com/new> and sign in with GitHub. **Import** the `Owl-s-Nest-Book-Log` repository.
3. Framework is detected as **Next.js**. Leave the build settings alone.
4. Open **Environment Variables** and add these five. Names must match exactly.

   | Name | Value |
   |---|---|
   | `APP_PASSWORD_HASH` | the whole `scrypt.…` line from step 4 |
   | `SESSION_SECRET` | the secret from step 4 |
   | `SHEET_ID` | from step 1 |
   | `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `client_email` from step 2.6 |
   | `GOOGLE_PRIVATE_KEY` | `private_key` from the JSON file |

   Paste each value *without* surrounding quotes in Vercel's box. For the private key you can paste the key with real
   line breaks, or the single line with `\n` in it; both work.

   Optional: `DEFAULT_TIMEZONE` (a fallback until the Settings tab is filled in).
5. Click **Deploy** and wait for the build to finish. Vercel gives you an address like `https://shelf-abc123.vercel.app`.
   (Under **Settings → Domains** you can pick a nicer name, or attach your own domain.)

> If you set variables *after* the first deploy, redeploy (Deployments → ⋯ → Redeploy). Variables only apply to new
> deployments.

## 7. Check it, then put it on your phone

1. Open your Vercel address. You should land on the sign-in page. Sign in with your password.
2. You should see Home with your books (or an empty shelf). If you see "Can't reach your Sheet", see
   [Troubleshooting](#troubleshooting).
3. Try it end to end: add a book, tap **Start reading**, wait a few seconds, **Stop**, enter a page. Open the Sheet in
   another tab and watch the rows appear.

**Install on your phone**

- **iPhone (Safari):** open your address, tap **Share → Add to Home Screen → Add**. It has to be Safari.
- **Android (Chrome):** open your address, tap the **⋮** menu → **Install app** (or **Add to Home screen**).

It then opens full screen like a native app. Everything is served over HTTPS by Vercel, which installing requires.

---

## Day-to-day

- **Update the app:** merge changes into your production branch; Vercel redeploys automatically.
- **Change your password:** run `npm run hash-password`, replace `APP_PASSWORD_HASH` in Vercel, redeploy. Every device is
  signed out.
- **Rotate the Google key:** create a new key in Google Cloud (step 2.5), update `GOOGLE_PRIVATE_KEY` in Vercel, redeploy,
  then delete the old key in Google Cloud.
- **Back up:** your data *is* the Sheet. Google keeps **File → Version history**; for a belt-and-braces copy use
  **File → Download → Microsoft Excel (.xlsx)** now and then.
- **Edit the Sheet directly:** fine, any time. Read "Editing the Sheet directly" in the [README](./README.md) first for the
  few rules (don't rename or reorder headers; don't change ids).
- **Quota:** Shelf makes about one or two Sheets read requests a minute while the app is open, and a handful per action.
  Google's limits are far higher, so a single user won't notice them.

## Troubleshooting

Run `npm run check-sheet` locally first; it tells you most of what's wrong in plain words.

| What you see | Likely cause and fix |
|---|---|
| **"Can't open the Sheet. Make sure SHEET_ID is right and the Sheet is shared with…"** (HTTP 403/404) | Step 3 wasn't done, or `SHEET_ID` is wrong. Share the Sheet with the service account email as **Editor**, and re-check the ID. |
| **403 "Google Sheets API has not been used in project…"** | Step 2.3: enable the **Google Sheets API** in the same Cloud project the service account belongs to. Wait a minute and retry. |
| **`DECODER routines::unsupported`** or "invalid PEM / private key" | `GOOGLE_PRIVATE_KEY` is damaged. Paste it again, whole, from the JSON `private_key` field, including the BEGIN and END lines. |
| **"The "Books" tab is missing…"** banner in the app | The tabs haven't been created. Run `npm run setup-sheet` with `.env.local` pointing at your Sheet. |
| **"APP_PASSWORD_HASH and SESSION_SECRET must be set"** (or sign-in returns 500) | Missing or empty in Vercel, or you added them after deploying: redeploy. `SESSION_SECRET` must be at least 32 characters. |
| **"That's not the password"** | Hash a new one with `npm run hash-password`, update Vercel, redeploy. Quote the value in `.env.local` only if it contains `#` or spaces. |
| **"Too many attempts"** | Ten wrong passwords in 15 minutes. Wait. |
| **429 "rate-limiting us"** | Google's per-minute quota. Wait a minute. If it keeps happening, something else is hammering the same Sheet. |
| **A timer seems stuck** | In the Settings tab, blank the five `active_*` cells. |
| **Changes made in the Sheet don't show instantly** | The server caches reads for up to 15 seconds, and the app refreshes when you return to it. Pull down or switch tabs and back. |
| **Rows show a "couldn't be read" notice** | A cell holds something Shelf can't parse (for example `pages = about 300`). It's preserved as written; edit it in the app or the Sheet. |
| **Covers are blank tiles** | The book has no cover URL, or the image can't load. The tile is the intended fallback; paste an image link on the book page, or run the importer with `--covers`. |
| **"Add to Home Screen" is missing on iPhone** | Use Safari (not Chrome or an in-app browser), and the page must be loaded over `https://`. |
| **The deployed site shows my old code** | Vercel only deploys the Production Branch. Check Settings → Git, and that your changes were merged. |

## Security checklist

- [ ] `.env.local` and the Google JSON key are **not** committed to git (`.env*` is already git-ignored).
- [ ] The Sheet is shared only with you and the service account, not "anyone with the link".
- [ ] Your password is long, and not reused anywhere else.
- [ ] The Vercel project's environment variables are set for **Production**.
