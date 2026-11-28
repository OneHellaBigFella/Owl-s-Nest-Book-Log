"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppShell } from "@/components/shell";
import { useAuth } from "@/lib/client/auth";

/** Everything under (app) needs a signed-in person. (The database enforces this too; this just sends visitors to sign in.) */
export default function Layout({ children }: { children: React.ReactNode }) {
  const { auth } = useAuth();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (auth.status === "out") router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [auth.status, path, router]);

  if (auth.status === "misconfigured")
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <p className="max-w-sm">Shelf isn’t configured. Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> as build variables and rebuild (see DEPLOY.md).</p>
      </main>
    );
  if (auth.status !== "in") return <div className="min-h-dvh" aria-busy="true" />;
  return <AppShell user={auth.user}>{children}</AppShell>;
}
