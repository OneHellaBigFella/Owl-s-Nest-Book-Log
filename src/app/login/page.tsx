"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BookOpen, Mail } from "lucide-react";
import { Button, Input } from "@/components/ui/button";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/client/auth";
import { getSupabase } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/env";

const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { auth } = useAuth();
  const next = safeNext(params.get("next"));
  // Signed in (including just now, after coming back from Google/GitHub or an email link): go on to the app.
  useEffect(() => {
    if (auth.status === "in") router.replace(next);
  }, [auth.status, next, router]);
  const [email, setEmail] = useState("");
  const [err, setErr] = useState(params.get("error") === "link" ? "That sign-in link didn't work or has expired. Please try again." : "");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const configured = supabaseConfigured();
  const redirectTo = () => `${window.location.origin}/login?next=${encodeURIComponent(next)}`;

  async function oauth(provider: "google" | "github") {
    setBusy(true);
    setErr("");
    const { error } = await getSupabase().auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo() } });
    if (error) {
      setErr(error.message);
      setBusy(false);
    }
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const { error } = await getSupabase().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo() } });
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
            <p>Supabase isn’t configured, so this is running in local development mode: one built-in test user, data kept in this browser only.</p>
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
            <Button type="button" variant="outline" size="lg" className="w-full" onClick={() => oauth("google")} disabled={busy}>
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
                <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" />
                <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" />
                <path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14z" />
                <path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10c.8-2.3 3-4.1 5.6-4.1z" />
              </svg>
              Continue with Google
            </Button>
            <Button type="button" variant="outline" size="lg" className="w-full" onClick={() => oauth("github")} disabled={busy}>
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true"><path fill="currentColor" d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.38 7.86 10.9.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" /></svg>
              Continue with GitHub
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
