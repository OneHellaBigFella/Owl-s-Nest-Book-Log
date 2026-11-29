"use client";
/** Who is signed in. The sign-in state lives in the browser (Supabase session in localStorage). */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { devMode, supabaseConfigured } from "../supabase/env";
import { getSupabase } from "../supabase/client";

export interface AppUser {
  id: string;
  email: string;
}
export type AuthState =
  | { status: "loading" }
  | { status: "out" }
  | { status: "misconfigured" }
  | { status: "in"; user: AppUser };

interface Ctx {
  auth: AuthState;
  signOut: () => Promise<void>;
}
const AuthCtx = createContext<Ctx | null>(null);

const LOCAL_USER: AppUser = { id: "local", email: "local@this-browser" };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<AuthState>(() =>
    devMode() ? { status: "in", user: LOCAL_USER } : supabaseConfigured() ? { status: "loading" } : { status: "misconfigured" },
  );

  useEffect(() => {
    if (!supabaseConfigured()) return;
    const sb = getSupabase();
    const apply = (s: { user: { id: string; email?: string } } | null) =>
      setAuth(s ? { status: "in", user: { id: s.user.id, email: s.user.email ?? "" } } : { status: "out" });
    void sb.auth.getSession().then(({ data }) => apply(data.session));
    const { data } = sb.auth.onAuthStateChange((_event, session) => apply(session));
    return () => data.subscription.unsubscribe();
  }, []);

  const signOut = useCallback(async () => {
    if (supabaseConfigured()) await getSupabase().auth.signOut();
    else setAuth({ status: "in", user: LOCAL_USER });
  }, []);

  const value = useMemo(() => ({ auth, signOut }), [auth, signOut]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): Ctx {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
