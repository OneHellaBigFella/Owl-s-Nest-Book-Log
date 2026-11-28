"use client";
import { useState } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/cn";
import { STATUSES, type Status } from "@/lib/schema";

/** Half-star rating. Tap a half to set it; tap the current rating again to clear. */
export function Stars({ value, onChange, size = "md", readOnly }: { value: number | null; onChange?: (v: number | null) => void; size?: "sm" | "md" | "lg"; readOnly?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  const px = size === "lg" ? "size-9" : size === "sm" ? "size-4" : "size-7";
  const cell = size === "lg" ? "size-11" : size === "sm" ? "size-4" : "size-9";
  return (
    <div role={readOnly ? "img" : "radiogroup"} aria-label={value ? `Rated ${value} out of 5` : "Not rated"} className="inline-flex" onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = shown >= i ? 1 : shown >= i - 0.5 ? 0.5 : 0;
        return (
          <span key={i} className={cn("relative inline-grid place-items-center", cell)}>
            <Star className={cn(px, "text-line")} strokeWidth={1.75} />
            <span className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden" style={{ clipPath: `inset(0 ${100 - fill * 100}% 0 0)` }}>
              <Star className={cn(px, "fill-accent text-accent")} strokeWidth={1.75} />
            </span>
            {!readOnly && [i - 0.5, i].map((v, k) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={value === v}
                aria-label={`${v} star${v === 1 ? "" : "s"}`}
                onMouseEnter={() => setHover(v)}
                onClick={() => onChange?.(value === v ? null : v)}
                className={cn("absolute inset-y-0 w-1/2", k === 0 ? "left-0" : "right-0")}
              />
            ))}
          </span>
        );
      })}
    </div>
  );
}

const STATUS_TONE: Record<Status, string> = {
  "Want to Read": "bg-surface-2 text-muted",
  "Currently Reading": "bg-accent-soft text-accent",
  Paused: "bg-surface-2 text-fg",
  Read: "bg-good/15 text-good",
  "Did Not Finish": "bg-danger/10 text-danger",
};
export const StatusPill = ({ status, className }: { status: Status; className?: string }) => (
  <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", STATUS_TONE[status], className)}>{status}</span>
);

/** One-tap status change: a row of chips that scrolls on small screens. */
export function StatusPicker({ value, onChange }: { value: Status; onChange: (s: Status) => void }) {
  return (
    <div role="radiogroup" aria-label="Reading status" className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0">
      {STATUSES.map((s) => (
        <button
          key={s}
          role="radio"
          aria-checked={value === s}
          onClick={() => value !== s && onChange(s)}
          className={cn(
            "h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors active:scale-95",
            value === s ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface hover:bg-surface-2",
          )}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, className, label }: { value: number | null; className?: string; label?: string }) {
  const pct = Math.round((value ?? 0) * 100);
  return (
    <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? "Reading progress"} className={cn("h-1.5 overflow-hidden rounded-full bg-surface-2", className)}>
      <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

export const Chip = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <span className={cn("inline-flex items-center rounded-full bg-surface-2 px-2.5 py-0.5 text-xs text-muted", className)}>{children}</span>
);

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-sm rounded-card border border-dashed border-line px-6 py-12 text-center">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-2 space-y-4 text-muted">{children}</div>
    </div>
  );
}
