/**
 * One-time import of a Bookmory .xlsx export (optionally enriched by a Hardcover .csv export).
 *
 *   npm run import -- path/to/Bookmory.xlsx --user you@example.com [--hardcover path/to/hardcover.csv]
 *                     [--dry-run] [--no-lookup] [--covers]
 *
 *  --user        email of the (already signed-up) account to import into. Needs SUPABASE_SERVICE_ROLE_KEY.
 *                Without Supabase configured, imports into the local development database instead.
 *  --dry-run     show exactly what would happen, write nothing
 *  --no-lookup   don't call Open Library (cut-off titles stay as they are)
 *  --covers      also look up covers for books that have none (~0.4s per book)
 *  --hardcover   fill blanks (ISBN, binding, publisher, year, topic tags) from a Hardcover export
 *
 * Safe to re-run: existing books are never overwritten (see src/lib/import/plan.ts).
 */
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { MemoryDriver, devDbFile } from "../src/lib/repo/memory";
import { ConflictError, Repo } from "../src/lib/repo/repo";
import { SupabaseDriver } from "../src/lib/repo/supabase";
import { fetchEdition, searchOpenLibrary } from "../src/lib/openlibrary";
import { parseBookmory, readBookmoryXlsx } from "../src/lib/import/bookmory";
import { findHardcover, mergeHardcover, parseHardcoverCsv } from "../src/lib/import/hardcover";
import { findCover, recoverTitle, type Lookup, type OLClient } from "../src/lib/import/recover";
import { applyPlan, formatSummary, planImport, type LookupResult } from "../src/lib/import/plan";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const value = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--hardcover" && args[i - 1] !== "--user");
const dryRun = flag("--dry-run");
const lookups = !flag("--no-lookup");
const covers = flag("--covers") && lookups;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The Repo for the account to import into. */
async function openTarget(): Promise<Repo> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    const file = devDbFile();
    console.log(`Target: local development database (${file})${dryRun ? "  [dry run]" : ""}`);
    return new Repo(new MemoryDriver(file));
  }
  const email = value("--user")?.trim().toLowerCase();
  if (!email) throw new Error("Pass --user <email>: the account to import into. (Sign up in the app first.)");
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  let userId: string | undefined;
  for (let page = 1; !userId; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
    if (data.users.length < 200) break;
  }
  if (!userId) throw new Error(`No account found for ${email}. Sign in to the app once with that email first.`);
  console.log(`Target: Supabase account ${email}${dryRun ? "  [dry run]" : ""}`);
  return new Repo(new SupabaseDriver(sb, userId));
}

async function main() {
  if (!file || flag("--help")) {
    console.log("Usage: npm run import -- <Bookmory.xlsx> --user <email> [--hardcover <file.csv>] [--dry-run] [--no-lookup] [--covers]");
    process.exit(file ? 0 : 1);
  }
  if (!fs.existsSync(file)) throw new Error(`File not found: ${file}`);

  const store = await openTarget();

  const parsed = parseBookmory(await readBookmoryXlsx(file));
  console.log(`Read ${parsed.length} books from ${file}`);

  const hcPath = value("--hardcover");
  if (hcPath) {
    const rows = parseHardcoverCsv(fs.readFileSync(hcPath, "utf8"));
    let matched = 0;
    for (const p of parsed) {
      const hc = findHardcover(p, rows);
      if (hc) { matched++; p.flags.push(...mergeHardcover(p, hc)); }
    }
    console.log(`Hardcover: ${rows.length} rows, ${matched} matched to Bookmory books`);
  }

  const data = await store.load();
  const existing = new Map(data.books.map((b) => [b.id, b]));

  // Decide which books need an Open Library lookup (only where it can change something).
  const todo: { id: string; l: Lookup; recover: boolean; cover: boolean }[] = [];
  const seen = new Set<string>();
  for (const p of parsed) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const ex = existing.get(p.id);
    const recover = lookups && p.truncated && (!ex || ex.title === p.rawTitle);
    const cover = covers && !p.book.cover_url && (!ex || !ex.cover_url);
    if (recover || cover)
      todo.push({ id: p.id, recover, cover, l: { title: recover ? p.titlePrefix : p.book.title, authors: p.book.authors ?? [], isbn13: p.book.isbn13, isbn10: p.book.isbn10 } });
  }

  const results = new Map<string, LookupResult>();
  if (todo.length) {
    console.log(`Looking up ${todo.length} books on Open Library…`);
    const client: OLClient = { search: (q) => searchOpenLibrary(q, { timeoutMs: 8000 }), edition: (ref) => fetchEdition(ref, { timeoutMs: 8000 }) };
    let offline = 0;
    for (const [i, t] of todo.entries()) {
      if (offline >= 3) { console.log("Open Library isn't responding; skipping the remaining lookups."); break; }
      const r: LookupResult = {};
      if (t.recover) {
        r.recovery = await recoverTitle(t.l, client);
        offline = r.recovery.ok || r.recovery.reason !== "offline" ? 0 : offline + 1;
      }
      if (t.cover && offline < 3) r.cover = await findCover(t.l, client);
      results.set(t.id, r);
      if ((i + 1) % 20 === 0) console.log(`  …${i + 1}/${todo.length}`);
      await sleep(350);
    }
  }

  const plan = planImport(parsed, data, results);
  console.log(formatSummary(plan, { dryRun, lookups }));
  if (dryRun) return;
  if (!plan.inserts.length && !plan.updates.length) return;
  await store.mutate((tx) => applyPlan(tx, plan));
  console.log("\nWritten to the database.");
}

main().catch((e) => {
  if (e instanceof ConflictError) {
    console.error("\nA row changed while the import was running, so NOTHING was written. Just run the same command again.");
    process.exit(1);
  }
  console.error("\nImport failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
