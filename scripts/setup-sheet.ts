import { createBackend } from "../src/lib/sheets";
import { setupSheet } from "../src/lib/sheets/setup";

async function main() {
  const backend = createBackend();
  console.log(`Setting up the ${backend.kind === "google" ? "Google Sheet " + process.env.SHEET_ID : "local sheet file"}…`);
  const r = await setupSheet(backend);
  console.log(r.created.length ? `Created tabs: ${r.created.join(", ")}` : "All tabs already exist.");
  for (const [tab, cols] of Object.entries(r.addedColumns)) console.log(`Added columns to ${tab}: ${cols.join(", ")}`);
  for (const [tab, cols] of Object.entries(r.extraColumns))
    console.log(`Note: ${tab} has extra columns the app ignores (kept as-is): ${cols.join(", ")}`);
  if (r.seededSettings.length) console.log(`Seeded settings: ${r.seededSettings.join(", ")}`);
  console.log(backend.kind === "google" ? "Done. Tip: you can delete the default empty 'Sheet1' tab by hand." : "Done.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
