import "server-only";
import { MemoryDriver, devDbFile } from "../repo/memory";
import { Repo } from "../repo/repo";
import { SupabaseDriver } from "../repo/supabase";
import { devMode, supabaseConfigured } from "../supabase/env";
import { createServerSupabase } from "../supabase/server";

export interface SessionUser {
  id: string;
  email: string;
}
export interface Session {
  user: SessionUser;
  repo: Repo;
}

const g = globalThis as unknown as { __shelfDev?: Repo };

/** The signed-in user and a Repo scoped to that user's rows, or null when signed out. */
export async function getSession(): Promise<Session | null> {
  if (devMode()) {
    g.__shelfDev ??= new Repo(new MemoryDriver(devDbFile()));
    return { user: { id: "dev", email: "dev@localhost" }, repo: g.__shelfDev };
  }
  if (!supabaseConfigured()) throw new Error("Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  const sb = await createServerSupabase();
  const { data } = await sb.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { user: { id: claims.sub, email: String(claims.email ?? "") }, repo: new Repo(new SupabaseDriver(sb, claims.sub)) };
}

export { applyToTx } from "./store.apply";
