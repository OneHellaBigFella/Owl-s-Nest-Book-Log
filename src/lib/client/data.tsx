"use client";
/**
 * Client data layer. One in-memory copy of the signed-in user's data; every action is an
 * "op" that is applied optimistically (planOp), then saved to the database with the same
 * planOp against freshly read data, which also catches edits made on another device.
 * Writes are serialised so rapid taps can't race each other.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Data } from "../models";
import type { Repo } from "../repo/repo";
import { applyChanges, opSchema, planOp, type OpInput, type PlanResult } from "../ops";
import { applyToTx } from "../repo/apply";
import { ConflictError, friendlyError } from "../repo/errors";
import { makeRepo } from "./make-repo";
import type { AppUser } from "./auth";

interface Ctx {
  data: Data | null;
  loading: boolean;
  user: AppUser;
  repo: Repo;
  error: string | null;
  refresh: (opts?: { quiet?: boolean }) => Promise<void>;
  /** Run an op optimistically. Resolves true if the server accepted it. */
  run: (op: OpInput, opts?: { toast?: string; silent?: boolean }) => Promise<boolean>;
  pending: number;
}

const DataCtx = createContext<Ctx | null>(null);

export function DataProvider({ user, children }: { user: AppUser; children: React.ReactNode }) {
  const repo = useMemo(() => makeRepo(user), [user]);
  const [data, setDataState] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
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
      const fresh = await repo.load();
      if (pendingRef.current > 0) return;
      setData(fresh);
      setError(null);
      lastLoad.current = Date.now();
    } catch (e) {
      if (!opts?.quiet || !dataRef.current) setError(friendlyError(e));
    }
  }, [repo, setData]);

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
          // Same planOp as above, but against freshly read data, then written to the database.
          const { data: fresh, result } = await repo.mutate((tx): PlanResult => {
            const p = planOp(tx.data, parsed.data, new Date());
            applyToTx(tx, p.changes);
            return p;
          });
          bump(-1);
          if (pendingRef.current === 0) setData(fresh);
          const undo = result.undo;
          const msg = opts?.toast ?? result.message;
          if (!opts?.silent && msg) {
            toast(msg, undo ? { action: { label: "Undo", onClick: () => void runRef.current?.(undo, { toast: "Undone" }) }, duration: 8000 } : {});
          }
          resolve(true);
        } catch (e) {
          bump(-1);
          toast.error(e instanceof ConflictError || e instanceof Error ? friendlyError(e) : "Couldn't save that. Reverted.");
          // Show what the database really holds now.
          try {
            setData(await repo.load());
          } catch {
            void refresh();
          }
          resolve(false);
        }
      });
    });
  }, [repo, refresh, bump, setData]);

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
    () => ({ data, loading: !data && !error, user, error, refresh, run, pending, repo }),
    [data, user, error, refresh, run, pending, repo],
  );
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

export function useData(): Ctx {
  const c = useContext(DataCtx);
  if (!c) throw new Error("useData outside DataProvider");
  return c;
}
