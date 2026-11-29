"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, LogOut, Trash2 } from "lucide-react";
import { Button, Input } from "@/components/ui/button";
import { useAuth } from "@/lib/client/auth";
import { useData } from "@/lib/client/data";
import { downloadText, booksCsv, everythingJson } from "@/lib/export";
import { friendlyError } from "@/lib/repo/errors";

export default function AccountPage() {
  const { signOut } = useAuth();
  const { user, data, repo } = useData();
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function out() {
    await signOut();
    router.replace("/login");
  }

  async function wipe() {
    setBusy(true);
    setErr("");
    try {
      await repo.driver.wipe();
      await signOut();
      router.replace("/login");
    } catch (e) {
      setErr(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-10">
      <header>
        <h1 className="text-4xl font-semibold">Account</h1>
        <p className="mt-2 text-muted">{user.email || "Signed in"}{data ? ` · ${data.books.length} books` : ""}</p>
      </header>

      <section className="space-y-3">
        <h2 className="text-2xl font-semibold">Your data</h2>
        <p className="text-muted">Everything you’ve entered is yours. Download it any time.</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" disabled={!data} onClick={() => data && downloadText("shelf-books.csv", "text/csv", booksCsv(data))}><Download className="size-4" />Books (CSV)</Button>
          <Button variant="outline" disabled={!data} onClick={() => data && downloadText("shelf-export.json", "application/json", everythingJson(data))}><Download className="size-4" />Everything (JSON)</Button>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl font-semibold">Sign out</h2>
        <Button variant="outline" onClick={out}><LogOut className="size-4" />Sign out</Button>
      </section>

      <section className="space-y-3 rounded-2xl border border-danger/40 p-5">
        <h2 className="text-2xl font-semibold">Delete my Shelf data</h2>
        <p className="text-muted">Permanently deletes all your books, reading history, notes and settings from Shelf, then signs you out. Your sign-in account itself stays (it may be used by other apps). This can’t be undone, so download your data first if you want a copy.</p>
        <label htmlFor="confirm" className="text-sm">Type <b>delete</b> to confirm</label>
        <Input id="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button variant="danger" disabled={busy || confirm !== "delete"} onClick={wipe}><Trash2 className="size-4" />{busy ? "Deleting…" : "Delete my data"}</Button>
      </section>
    </div>
  );
}
