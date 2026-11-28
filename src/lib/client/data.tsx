"use client";
/**
 * Client data layer. One in-memory copy of the signed-in user's data; every action is an
 * "op" that is applied optimistically with the SAME planOp the server runs,
 * then confirmed (or rolled back) by the server. Writes are serialised so
 * rapid taps can't race each other.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Data } from "../models";
import { applyChanges, opSchema, planOp, type OpInput } from "../ops";

interface Ctx {
  data: Data | null;
  loading: boolean;
  user: { id: string; email: string } | null;
  error: string | null;
  refresh: (opts?: { quiet?: boolean }) => Promise<void>;
  /** Run an op optimistically. Resolves true if the server accepted it. */
  run: (op: OpInput, opts?: { toast?: string; silent?: boolean }) => Promise<boolean>;
  pending: number;
}

const DataCtx = createContext<Ctx | null>(null);

async function api<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: T }> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  if (res.status === 401 && typeof window !== "undefined") {
    // A full navigation on purpose: it drops all in-memory state along with the dead session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  }
  return { ok: res.ok, status: res.status, body: (await res.json().catch(() => ({}))) as T };
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [data, setDataState] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [user, setUser] = useState<Ctx["user"]>(null);
  const pendingRef = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const lastLoad = useRef(0);
  /** Always the latest data, updated synchronously so back-to-back taps build on each other. */
  const dataRef = useRef<Data | null>(null);
  const runRef = useRef<Ctx["run"] | null>(null);

  const setData = useCallback((next: Data | null) => {
    dataRef.current = next;
    setDataState(next);
  }, []);
  const bump = useCallback((delta: number) => {
    pendingRef.current += delta;
    setPending(pendingRef.current);
  }, []);

  const refresh = useCallback(async (opts?: { quiet?: boolean }) => {
    if (pendingRef.current > 0) return; // don't clobber optimistic state
    try {
      const r = await api<Data & { error?: string; user?: Ctx["user"] }>("/api/data");
      if (pendingRef.current > 0) return;
      if (r.ok) {
        setData(r.body);
        setUser(r.body.user ?? null);
        setError(null);
        lastLoad.current = Date.now();
      } else if (!opts?.quiet || !dataRef.current) setError(r.body.error ?? "Couldn't load your library.");
    } catch {
      if (!opts?.quiet || !dataRef.current) setError("You appear to be offline.");
    }
  }, [setData]);

  useEffect(() => {
    // Initial load; state is only set after the fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const onFocus = () => Date.now() - lastLoad.current > 15_000 && void refresh({ quiet: true });
    const onVis = () => document.visibilityState === "visible" && onFocus();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(() => document.visibilityState === "visible" && onFocus(), 60_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(t);
    };
  }, [refresh]);

  const run = useCallback<Ctx["run"]>(async (rawOp, opts) => {
    const current = dataRef.current;
    if (!current) return false;
    const parsed = opSchema.safeParse(rawOp);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "That doesn't look right.");
      return false;
    }
    const now = new Date();
    let plan;
    try {
      plan = planOp(current, parsed.data, now);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't do that.");
      return false;
    }
    // Optimistic apply, on top of whatever earlier taps already changed.
    bump(1);
    setData(applyChanges(current, plan.changes, now));

    return new Promise<boolean>((resolve) => {
      queue.current = queue.current.then(async () => {
        try {
          const r = await api<{ data?: Data; error?: string; code?: string; undo?: OpInput | null; message?: string | null }>(
            "/api/mutate",
            { method: "POST", body: JSON.stringify(parsed.data) },
          );
          bump(-1);
          if (r.ok && r.body.data) {
            if (pendingRef.current === 0) setData(r.body.data);
            const undo = r.body.undo;
            const msg = opts?.toast ?? r.body.message;
            if (!opts?.silent && msg) {
              toast(msg, undo ? { action: { label: "Undo", onClick: () => void runRef.current?.(undo, { toast: "Undone" }) }, duration: 8000 } : {});
            }
            resolve(true);
          } else {
            if (r.body.data) setData(r.body.data);
            else if (pendingRef.current === 0) void refresh();
            toast.error(r.body.error ?? "Couldn't save that. Reverted.");
            resolve(false);
          }
        } catch {
          bump(-1);
          toast.error("Couldn't reach the server. Reverted.");
          void refresh();
          resolve(false);
        }
      });
    });
  }, [refresh, bump, setData]);

  useEffect(() => {
    runRef.current = run;
  }, [run]);

  // First visit: remember the person's own timezone so streaks and the heatmap use their days.
  const tzSet = useRef(false);
  useEffect(() => {
    if (!data || tzSet.current || data.settings.timezone_unset !== "1") return;
    tzSet.current = true;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) void runRef.current?.({ op: "setSettings", values: { timezone: tz } }, { silent: true });
  }, [data]);

  const value = useMemo<Ctx>(
    () => ({ data, loading: !data && !error, user, error, refresh, run, pending }),
    [data, user, error, refresh, run, pending],
  );
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

export function useData(): Ctx {
  const c = useContext(DataCtx);
  if (!c) throw new Error("useData outside DataProvider");
  return c;
}
