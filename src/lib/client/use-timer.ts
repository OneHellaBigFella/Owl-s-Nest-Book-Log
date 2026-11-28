"use client";
import { useEffect, useMemo, useState } from "react";
import { elapsedMs, timerFromSettings } from "../domain/timer";
import { useData } from "./data";

/** Current timer (from Settings) with a live elapsed value that ticks while running.
 * Elapsed is always computed from the stored start instant, never accumulated. */
export function useTimer() {
  const { data } = useData();
  const state = useMemo(() => (data ? timerFromSettings(data.settings) : null), [data]);
  const [now, setNow] = useState(() => Date.now());
  const running = !!state && !state.pausedAt;
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const t = setInterval(tick, 1000);
    const vis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("focus", tick);
    };
  }, [running]);
  // A paused timer ignores `now` (it ends at the pause), so no clock read is needed while rendering.
  const elapsed = state ? elapsedMs(state, new Date(now)) : 0;
  return { state, elapsed, running, paused: !!state?.pausedAt };
}
