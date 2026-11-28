"use client";
/** Small, dependency-free charts. One series each, one axis, thin marks, recessive grid.
 * Marks carry the data colour; text uses text tokens. Every chart has a hover/focus tooltip
 * and (via <DataTable>) a table view, so nothing depends on colour or on hovering. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { MONTHS, type HeatWeek } from "@/lib/domain/stats";

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** 1 / 2 / 5 × 10^k at or above `max`, for clean axis ticks. */
export function niceMax(max: number) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  const f = max / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

export function Tip({ label, value, x, y, flip }: { label: string; value: string; x: number; y: number; flip?: boolean }) {
  return (
    <div role="presentation" className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-xl border border-line bg-surface px-3 py-2 shadow-soft"
      style={{ left: x, top: y, transform: `translate(-50%, ${flip ? "8px" : "calc(-100% - 8px)"})` }}>
      <p className="tabular text-base font-semibold leading-tight">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

export function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="inline-flex h-9 cursor-pointer items-center text-muted hover:text-fg">View as table</summary>
      <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-line">
        <table className="w-full text-left">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-surface-2 text-muted"><tr>{head.map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line/60">{r.map((c, j) => <td key={j} className="tabular px-3 py-1.5">{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

// ------------------------------------------------------------------ meter

export function Meter({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <div role="meter" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-2.5 overflow-hidden rounded-full bg-accent-soft">
      <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${pct * 100}%` }} />
    </div>
  );
}

// ------------------------------------------------------------------ heatmap

const fmtDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtMin = (m: number) => (m <= 0 ? "No reading" : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + "m" : ""}`.trim() : `${m} min`);

export function Heatmap({ weeks }: { weeks: HeatWeek[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<[number, number] | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; label: string; value: string } | null>(null);
  useEffect(() => { scroller.current?.scrollTo({ left: scroller.current.scrollWidth }); }, []);

  const show = (w: number, d: number, el: HTMLElement) => {
    const c = weeks[w]?.cells[d];
    if (!c) return;
    setActive([w, d]);
    setTip({ x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop, label: fmtDay(c.day), value: fmtMin(c.minutes) });
  };
  const onKey = (e: React.KeyboardEvent) => {
    const [w, d] = active ?? [weeks.length - 1, weeks[weeks.length - 1].cells.findIndex((c) => !c) - 1];
    const next: Record<string, [number, number]> = { ArrowLeft: [w - 1, d], ArrowRight: [w + 1, d], ArrowUp: [w, d - 1], ArrowDown: [w, d + 1] };
    const n = next[e.key];
    if (!n) return;
    e.preventDefault();
    if (n[0] < 0 || n[0] >= weeks.length || n[1] < 0 || n[1] > 6 || !weeks[n[0]].cells[n[1]]) return;
    const el = scroller.current?.querySelector<HTMLElement>(`[data-cell="${n[0]}-${n[1]}"]`);
    if (el) { show(n[0], n[1], el); el.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  };

  // Month labels at the first week that starts a new month.
  const raw = weeks.map((w, i) => {
    const first = w.cells.find(Boolean);
    const m = first ? Number(first.day.slice(5, 7)) - 1 : -1;
    const prev = i > 0 ? weeks[i - 1].cells.find(Boolean) : null;
    return !prev || Number(prev.day.slice(5, 7)) - 1 !== m ? MONTHS[m] : "";
  });
  // A partial first month would collide with the next label, so drop any label with another within 3 columns.
  const labels = raw.map((l, i) => (l && raw.slice(i + 1, i + 4).some(Boolean) ? "" : l));

  return (
    <div>
      <div ref={scroller} className="no-scrollbar overflow-x-auto pb-1">
        <div className="relative inline-block min-w-full" onPointerLeave={() => { setTip(null); }}>
          <div className="mb-1 grid h-4 gap-[3px] text-[0.65rem] text-muted" style={{ gridTemplateColumns: `repeat(${weeks.length}, 12px)` }} aria-hidden>
            {labels.map((l, i) => <span key={i} className="overflow-visible whitespace-nowrap">{l}</span>)}
          </div>
          <div tabIndex={0} role="group" aria-label="Reading minutes per day, last 12 months. Use the arrow keys to move between days." onKeyDown={onKey} onBlur={() => { setTip(null); setActive(null); }}
            className="grid grid-flow-col grid-rows-7 gap-[3px] rounded-md" style={{ gridTemplateColumns: `repeat(${weeks.length}, 12px)`, gridTemplateRows: "repeat(7, 12px)" }}>
            {weeks.map((w, wi) => w.cells.map((c, di) => c ? (
              <div key={`${wi}-${di}`} data-cell={`${wi}-${di}`} onPointerEnter={(e) => show(wi, di, e.currentTarget)}
                className={cn("size-3 rounded-[3px]", active?.[0] === wi && active?.[1] === di && "outline outline-2 outline-offset-1 outline-fg")}
                style={{ background: `var(--heat-${c.level})`, gridColumn: wi + 1, gridRow: di + 1 }} />
            ) : <div key={`${wi}-${di}`} style={{ gridColumn: wi + 1, gridRow: di + 1 }} />))}
          </div>
          {tip && <Tip {...tip} />}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-xs text-muted" aria-hidden>
        Less {[0, 1, 2, 3, 4].map((l) => <span key={l} className="size-3 rounded-[3px]" style={{ background: `var(--heat-${l})` }} />)} More
      </div>
      <p className="sr-only" aria-live="polite">{tip ? `${tip.label}: ${tip.value}` : ""}</p>
    </div>
  );
}

// ------------------------------------------------------------------ columns

export function Columns({ data, unit, format, integer }: { data: { label: string; value: number }[]; unit: string; format?: (v: number) => string; integer?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const fmt = format ?? ((v: number) => String(v));
  let top = niceMax(Math.max(...data.map((d) => d.value), 0));
  if (integer && top % 2 === 1) top += 1; // whole-number ticks for counts
  const ticks = [top, top / 2, 0];
  const hasData = data.some((d) => d.value > 0);
  return (
    <div className="relative">
      <div className="grid grid-cols-[2rem_1fr] gap-2">
        <div className="relative h-44 text-right text-xs text-muted" aria-hidden>
          {ticks.map((t) => <span key={t} className="tabular absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t / top) * 100}%` }}>{fmt(t)}</span>)}
        </div>
        <div className="relative h-44">
          {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-line/70" style={{ top: `${(1 - t / top) * 100}%` }} aria-hidden />)}
          <div className="absolute inset-0 flex">
            {data.map((d, i) => (
              <button key={d.label} type="button" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                aria-label={`${d.label}: ${fmt(d.value)} ${unit}`} className="group relative flex h-full flex-1 items-end justify-center rounded-md focus-visible:outline-offset-0">
                <span className={cn("block w-[calc(100%-4px)] max-w-6 rounded-t-[4px] bg-accent transition-opacity", hover !== null && hover !== i && "opacity-45")} style={{ height: `${(d.value / top) * 100}%`, minHeight: d.value > 0 ? 3 : 0 }} />
                {hover === i && <span className="pointer-events-none absolute -translate-x-1/2" style={{ left: "50%", bottom: `calc(${(d.value / top) * 100}% + 8px)` }}>
                  <span className="block whitespace-nowrap rounded-xl border border-line bg-surface px-3 py-1.5 shadow-soft"><span className="tabular block text-base font-semibold leading-tight">{fmt(d.value)}</span><span className="block text-xs text-muted">{d.label} · {unit}</span></span>
                </span>}
              </button>
            ))}
          </div>
        </div>
        <div />
        <div className="flex text-xs text-muted" aria-hidden>{data.map((d) => <span key={d.label} className="flex-1 text-center">{d.label[0]}</span>)}</div>
      </div>
      {!hasData && <p className="absolute inset-x-0 top-16 text-center text-sm text-muted">Nothing yet for this period</p>}
    </div>
  );
}

// ------------------------------------------------------------------ ranked bars

export function RankedBars({ rows, unit }: { rows: { name: string; n: number }[]; unit: string }) {
  const max = Math.max(...rows.map((r) => r.n), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name} className="grid grid-cols-[minmax(5rem,9rem)_1fr_2rem] items-center gap-3 text-sm" title={`${r.name}: ${r.n} ${unit}`}>
          <span className="truncate">{r.name}</span>
          <span className="h-2.5 rounded-r-[4px] rounded-l-none bg-accent" style={{ width: `${(r.n / max) * 100}%`, minWidth: 6 }} role="img" aria-label={`${r.n} ${unit}`} />
          <span className="tabular text-right font-medium">{r.n}</span>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ line

export function LineChart({ points, unit }: { points: { label: string; value: number }[]; unit: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = 190, L = 34, R = 30, T = 14, B = 26;
  const top = niceMax(Math.max(...points.map((p) => p.value), 1) * 1.1);
  const iw = Math.max(0, width - L - R);
  const x = (i: number) => L + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const nearest = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
    return best;
  };
  const every = Math.ceil(points.length / Math.max(2, Math.floor(iw / 56)));
  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`${unit} by month: ${points.map((p) => `${p.label} ${p.value}`).join(", ")}`}
          onPointerMove={(e) => setHover(nearest(e.clientX, e.currentTarget.getBoundingClientRect()))} onPointerLeave={() => setHover(null)}>
          {[top, top / 2, 0].map((t) => (
            <g key={t}>
              <line x1={L} x2={width - R} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
              <text x={L - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="tabular fill-muted text-[11px]">{Math.round(t)}</text>
            </g>
          ))}
          {points.map((p, i) => i % every === 0 && <text key={p.label} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted text-[11px]">{p.label}</text>)}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--muted)" strokeWidth={1} />}
          {points.length > 1 && <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
          {points.map((p, i) => (i === points.length - 1 || hover === i || points.length === 1) && <circle key={i} cx={x(i)} cy={y(p.value)} r={5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />)}
          {hover === null && points.length > 0 && (
            <text x={Math.min(x(points.length - 1), width - R - 4)} y={y(points[points.length - 1].value) - 12} textAnchor="end" className="tabular fill-fg text-[12px] font-semibold">{points[points.length - 1].value}</text>
          )}
        </svg>
      )}
      {hover !== null && width > 0 && <Tip x={Math.max(60, Math.min(width - 60, x(hover)))} y={y(points[hover].value) - 4} value={`${points[hover].value} ${unit}`} label={points[hover].label} />}
    </div>
  );
}
