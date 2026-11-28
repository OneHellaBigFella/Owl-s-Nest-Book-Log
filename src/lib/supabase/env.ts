// NEXT_PUBLIC_* are inlined at build time. Set them as build variables on your host (see DEPLOY.md).
// They are PUBLIC values by design: Row Level Security is what keeps each person's rows private.
export const supabaseUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseKey = () =>
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseConfigured = () => Boolean(supabaseUrl() && supabaseKey());

/** `npm run dev` without Supabase variables: one built-in test user, data kept in this browser's localStorage.
 * Never true in a production build, which shows a "not configured" screen instead. */
export const devMode = () => !supabaseConfigured() && process.env.NODE_ENV !== "production";
