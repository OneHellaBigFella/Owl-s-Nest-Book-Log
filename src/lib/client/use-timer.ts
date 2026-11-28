"use client";
import { useEffect, useMemo, useState } from "react";
import { elapsedMs, timerFromSettings } from "../domain/timer";
import { useData } from "./data";

/** Current timer (from Settings) with a live elapsed value that ticks while running. */
export function useTimer() {
  const { data } = useData();
  const state = useMemo(() => (data ? timerFromSettings(data.settings) : null), [data]);
  const [now, setNow] = useState(() => Date.now());
  const running = !!state && !state.pausedAt;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    const vis = () => document.visibilityState === "visible" && setNow(Date.now());
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [running]);
  const elapsed = state ? elapsedMs(state, new Date(running ? now : Date.now())) : 0;
  return { state, elapsed, running, paused: !!state?.pausedAt };
}
