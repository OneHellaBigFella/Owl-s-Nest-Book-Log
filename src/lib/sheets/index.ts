import path from "node:path";
import type { SheetBackend } from "./backend";
import { GoogleBackend } from "./google";
import { LocalBackend } from "./local";

export function googleConfigured(): boolean {
  return Boolean(process.env.SHEET_ID && process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY);
}

/** Env vars often store the PEM key with literal "\n"; also strip wrapping quotes. */
export function normalizePrivateKey(key: string): string {
  let k = key.trim();
  if ((k.startsWith('"') && k.endsWith('"')) || (k.startsWith("'") && k.endsWith("'"))) k = k.slice(1, -1);
  return k.replace(/\\n/g, "\n").trim();
}

/**
 * SHEET_BACKEND=google (default when credentials are set) or local.
 * Local mode stores the "sheet" in LOCAL_SHEET_FILE (default .data/local-sheet.json).
 */
export function createBackend(): SheetBackend {
  const mode = process.env.SHEET_BACKEND ?? (googleConfigured() ? "google" : "local");
  if (mode === "google") {
    if (!googleConfigured())
      throw new Error("SHEET_BACKEND=google but SHEET_ID / GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY are not all set.");
    return new GoogleBackend(
      process.env.SHEET_ID!,
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!,
      normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY!),
    );
  }
  if (process.env.VERCEL)
    throw new Error("Google Sheets credentials are missing. Set SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY.");
  const file = process.env.LOCAL_SHEET_FILE ?? path.join(process.cwd(), ".data", "local-sheet.json");
  return new LocalBackend(file);
}
