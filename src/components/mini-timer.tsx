"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Pause, Play } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useData } from "@/lib/client/data";
import { formatClock } from "@/lib/domain/timer";
import { useTimer } from "@/lib/client/use-timer";
import { nowIso } from "@/lib/client/utils";
import { Cover } from "./cover";

/** Always-visible bar while a session is running. */
export function MiniTimer() {
  const { data, run } = useData();
  const { state, elapsed, paused } = useTimer();
  const path = usePathname();
  const book = path !== "/timer" && state && data?.books.find((b) => b.id === state.bookId);
  return (
    <AnimatePresence>
      {state && book && (
        <motion.div
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          className="mx-3 mb-2 flex items-center gap-3 rounded-2xl border border-line bg-surface p-2 pr-3 shadow-soft"
        >
          <Link href="/timer" className="flex min-w-0 flex-1 items-center gap-3" aria-label="Open reading timer">
            <Cover book={book} className="h-12 w-8 shrink-0 rounded-md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{book.title}</p>
              <p className="tabular text-sm text-muted" aria-live="off">{paused ? "Paused · " : ""}{formatClock(elapsed)}</p>
            </div>
          </Link>
          <button
            onClick={() => void run({ op: paused ? "timerResume" : "timerPause", at: nowIso() }, { silent: true })}
            aria-label={paused ? "Resume reading" : "Pause reading"}
            className="grid size-11 place-items-center rounded-full bg-accent text-accent-fg active:scale-95"
          >
            {paused ? <Play className="size-5" /> : <Pause className="size-5" />}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
