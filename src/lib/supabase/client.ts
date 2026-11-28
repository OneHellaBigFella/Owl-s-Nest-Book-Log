"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseKey, supabaseUrl } from "./env";

let client: SupabaseClient | null = null;

/** The one browser Supabase client (session kept in localStorage, PKCE sign-in, auto-refreshing tokens). */
export function getSupabase(): SupabaseClient {
  return (client ??= createClient(supabaseUrl(), supabaseKey(), {
    auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  }));
}
