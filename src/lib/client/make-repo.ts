import { devMode } from "../supabase/env";
import { getSupabase } from "../supabase/client";
import { MemoryDriver, localStoragePersistence } from "../repo/memory";
import { Repo } from "../repo/repo";
import { SupabaseDriver } from "../repo/supabase";
import type { AppUser } from "./auth";

/** The Repo for a signed-in person: their rows in Supabase (protected by Row Level Security),
 * or this browser's localStorage in local development mode. */
export function makeRepo(user: AppUser): Repo {
  return new Repo(devMode() ? new MemoryDriver(localStoragePersistence()) : new SupabaseDriver(getSupabase(), user.id));
}
