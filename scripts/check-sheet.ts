/**
 * Health check for the Sheet connection. Run this after setting your env vars (and again after
 * deploying changes to the Sheet by hand):
 *
 *   npm run check-sheet            read-only: access, tabs, headers, row problems
 *   npm run check-sheet -- --write also does a write round trip (adds, edits and deletes one
 *                                  scratch book, plus one setting) to prove writes work
 */
import { createBackend } from "../src/lib/sheets";
import { ConflictError, Store, parseData, timezoneFrom, type RawTabs } from "../src/lib/sheets/store";
import { TABS, TAB_NAMES } from "../src/lib/schema";

const write = process.argv.includes("--write");
const ok = (m: string) => console.log(`  ✓ ${m}`);
const bad = (m: string) => { console.log(`  ✗ ${m}`); failed++; };
let failed = 0;

async function main() {
  const backend = createBackend();
  console.log(`Checking ${backend.kind === "google" ? `Google Sheet ${process.env.SHEET_ID}` : "the LOCAL sheet file (no Google credentials set)"}\n`);

  let tabs: string[];
  try { tabs = await backend.listTabs(); ok(`Can open the spreadsheet (tabs: ${tabs.join(", ") || "none"})`); }
  catch (e) {
    const g = e as { code?: number; message?: string };
    console.log(`  ✗ Can't open the spreadsheet: ${g.message ?? e}`);
    if (g.code === 403 || g.code === 404) console.log(`    Check SHEET_ID, and that the Sheet is shared with ${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "the service account"} as Editor.`);
    if (/DECODER|PEM|private key/i.test(g.message ?? "")) console.log("    GOOGLE_PRIVATE_KEY looks malformed: paste the whole key including the BEGIN/END lines.");
    process.exit(1);
  }

  const values = await backend.readTabs(TAB_NAMES);
  for (const t of TAB_NAMES) {
    const header = (values[t]?.[0] ?? []).map((h) => h.trim().toLowerCase());
    if (!tabs.includes(t)) { bad(`Tab “${t}” is missing. Run: npm run setup-sheet`); continue; }
    const missing = TABS[t].filter((c) => !header.includes(c));
    if (missing.length) bad(`“${t}” is missing columns: ${missing.join(", ")}. Run: npm run setup-sheet`);
    else ok(`“${t}” has all ${TABS[t].length} columns${values[t].length > 1 ? ` and ${values[t].length - 1} rows` : ""}`);
  }

  const raw = Object.fromEntries(TAB_NAMES.map((t) => [t, { headers: (values[t]?.[0] ?? []).map((h) => h.trim()), rows: (values[t] ?? []).slice(1) }])) as RawTabs;
  const data = parseData(raw);
  const rowIssues = [...data.books, ...data.reads, ...data.sessions].filter((r) => Object.keys(r._issues).length);
  const tzCell = raw.Settings.rows.find((r) => (r[0] ?? "").trim() === "timezone")?.[1]?.trim();
  console.log(`\n  Timezone: ${timezoneFrom(raw)}${tzCell ? "" : "  ← not set: put your timezone (e.g. America/New_York) in the “timezone” row of the Settings tab"}`);
  for (const w of data.warnings) bad(w);
  if (rowIssues.length) console.log(`  ! ${rowIssues.length} rows have cells the app can't read (they're kept as written). First few:`);
  for (const r of rowIssues.slice(0, 5)) console.log(`      row ${r._row}: ${Object.entries(r._issues).map(([k, v]) => `${k}=“${v}”`).join(", ")}`);

  if (write) {
    console.log("\nWrite round trip:");
    const store = new Store(backend, { cacheMs: 0 });
    const id = `shelf-selftest-${Date.now()}`;
    try {
      await store.mutate((tx) => { tx.insert("Books", { id, title: "Shelf self-test (safe to delete)", authors: ["Shelf"] }); tx.setSetting("selftest", "1"); });
      ok("Added a scratch book and a setting");
      await store.mutate((tx) => tx.update("Books", id, { rating: 4.5, tags: ["a", "b"] }, { rating: null, tags: [] }));
      const b = (await store.load({ fresh: true })).books.find((x) => x.id === id);
      if (b?.rating === 4.5 && b.tags.join() === "a,b") ok("Edited it by id and read it back");
      else bad("Edit didn't read back correctly");
      await backend.writeCells([{ tab: "Books", row: b!._row, col: 1, value: "Edited elsewhere" }]);
      await store.mutate((tx) => tx.update("Books", id, { title: "Mine" }, { title: "Shelf self-test (safe to delete)" })).then(() => bad("Conflict wasn't detected"), (e) => (e instanceof ConflictError ? ok("Detected an edit made outside the app") : bad(`Unexpected error: ${e}`)));
    } catch (e) { bad(`Write failed: ${e instanceof Error ? e.message : e}`); }
    finally {
      await store.mutate((tx) => { tx.delete("Books", [id]); tx.setSetting("selftest", ""); }).catch(() => {});
      const left = (await store.load({ fresh: true })).books.some((x) => x.id === id);
      if (left) bad(`Couldn't remove the scratch book (id ${id}); delete that row by hand`);
      else ok("Deleted the scratch book again");
    }
  }
  console.log(failed ? `\n${failed} problem(s) found.` : "\nAll good.");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
