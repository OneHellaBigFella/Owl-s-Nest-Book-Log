// NEXT_PUBLIC_* must be referenced literally so Next can inline them for the browser.
export const supabaseUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseKey = () =>
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseConfigured = () => Boolean(supabaseUrl() && supabaseKey());

/** Local development without a Supabase project: one built-in user, data in .data/dev-db.json. */
export const devMode = () => !supabaseConfigured() && process.env.NODE_ENV !== "production";
