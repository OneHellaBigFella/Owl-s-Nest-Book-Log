"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BookOpen, Mail } from "lucide-react";
import { Button, Input } from "@/components/ui/button";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { supabaseConfigured } from "@/lib/supabase/env";

const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [err, setErr] = useState(params.get("error") === "link" ? "That sign-in link didn't work or has expired. Please try again." : "");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const configured = supabaseConfigured();
  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function google() {
    setBusy(true);
    setErr("");
    const { error } = await createBrowserSupabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) {
      setErr(error.message);
      setBusy(false);
    }
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const { error } = await createBrowserSupabase().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo() } });
    setBusy(false);
    if (error) setErr(error.message);
    else setSent(true);
  }

  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-sm space-y-6 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-accent-soft text-accent">
          <BookOpen className="size-8" />
        </div>
        <div>
          <h1 className="text-4xl font-semibold">Shelf</h1>
          <p className="mt-2 text-muted">Your reading, quietly kept.</p>
        </div>

        {!configured ? (
          <div className="space-y-3 rounded-2xl bg-surface-2 p-4 text-left text-sm">
            <p>Supabase isn’t configured, so this is running in local development mode with a built-in test user.</p>
            <Button asChild size="lg" className="w-full"><Link href="/">Continue</Link></Button>
          </div>
        ) : sent ? (
          <div role="status" className="space-y-2 rounded-2xl bg-surface-2 p-5">
            <Mail className="mx-auto size-6 text-accent" />
            <p className="font-medium">Check your email</p>
            <p className="text-sm text-muted">We sent a sign-in link to {email}. Open it in this same browser.</p>
          </div>
        ) : (
          <div className="space-y-4 text-left">
            <Button type="button" variant="outline" size="lg" className="w-full" onClick={google} disabled={busy}>
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
                <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" />
                <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" />
                <path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14z" />
                <path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10c.8-2.3 3-4.1 5.6-4.1z" />
              </svg>
              Continue with Google
            </Button>
            <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
            <form onSubmit={magicLink} className="space-y-3">
              <label htmlFor="email" className="sr-only">Email address</label>
              <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!err} />
              <Button type="submit" size="lg" className="w-full" disabled={busy || !email.includes("@")}>{busy ? "Sending…" : "Email me a sign-in link"}</Button>
            </form>
            {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          </div>
        )}
        <p className="text-xs text-muted">
          New here? Signing in creates your account. <Link href="/privacy" className="underline">Privacy</Link>
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
