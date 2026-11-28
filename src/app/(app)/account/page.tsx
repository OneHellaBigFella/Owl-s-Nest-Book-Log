"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, LogOut, Trash2 } from "lucide-react";
import { Button, Input } from "@/components/ui/button";
import { useData } from "@/lib/client/data";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { supabaseConfigured } from "@/lib/supabase/env";

export default function AccountPage() {
  const { user, data } = useData();
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const configured = supabaseConfigured();

  async function signOut() {
    if (configured) await createBrowserSupabase().auth.signOut();
    router.replace("/login");
  }

  async function deleteAccount() {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm }) });
    if (res.ok) {
      await createBrowserSupabase().auth.signOut().catch(() => undefined);
      router.replace("/login");
      return;
    }
    setErr((await res.json().catch(() => ({}))).error ?? "Couldn't delete the account.");
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-xl space-y-10">
      <header>
        <h1 className="text-4xl font-semibold">Account</h1>
        <p className="mt-2 text-muted">{user?.email || "Signed in"}{data ? ` · ${data.books.length} books` : ""}</p>
      </header>

      <section className="space-y-3">
        <h2 className="text-2xl font-semibold">Your data</h2>
        <p className="text-muted">Everything you’ve entered is yours. Download it any time.</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="outline"><a href="/api/export?format=csv" download><Download className="size-4" />Books (CSV)</a></Button>
          <Button asChild variant="outline"><a href="/api/export" download><Download className="size-4" />Everything (JSON)</a></Button>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl font-semibold">Sign out</h2>
        <Button variant="outline" onClick={signOut}><LogOut className="size-4" />Sign out</Button>
      </section>

      {configured && (
        <section className="space-y-3 rounded-2xl border border-danger/40 p-5">
          <h2 className="text-2xl font-semibold">Delete account</h2>
          <p className="text-muted">Permanently deletes your account, books, reading history and notes. This can’t be undone. Download your data first if you want a copy.</p>
          <label htmlFor="confirm" className="text-sm">Type <b>delete</b> to confirm</label>
          <Input id="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <Button variant="danger" disabled={busy || confirm !== "delete"} onClick={deleteAccount}><Trash2 className="size-4" />{busy ? "Deleting…" : "Delete my account"}</Button>
        </section>
      )}
    </div>
  );
}
