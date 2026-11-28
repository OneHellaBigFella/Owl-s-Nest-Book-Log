"use client";
import { createBrowserClient } from "@supabase/ssr";
import { supabaseKey, supabaseUrl } from "./env";

export const createBrowserSupabase = () => createBrowserClient(supabaseUrl(), supabaseKey());
