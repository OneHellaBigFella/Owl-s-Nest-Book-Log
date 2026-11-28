"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Button, Input } from "@/components/ui/button";

function LoginForm() {
  const params = useSearchParams();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (res.ok) {
      const next = params.get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
      return;
    }
    setErr((await res.json().catch(() => ({}))).error ?? "Couldn't sign in.");
    setBusy(false);
  }

  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-6 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-accent-soft text-accent">
          <BookOpen className="size-8" />
        </div>
        <div>
          <h1 className="text-4xl font-semibold">Shelf</h1>
          <p className="mt-2 text-muted">Your reading, quietly kept.</p>
        </div>
        <div className="space-y-3 text-left">
          <label htmlFor="pw" className="sr-only">Password</label>
          <Input id="pw" type="password" autoFocus autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!err} />
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={busy || !pw}>{busy ? "Opening…" : "Open Shelf"}</Button>
        </div>
      </form>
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
