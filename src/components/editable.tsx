"use client";
import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/cn";

interface Common {
  label: string;
  className?: string;
  placeholder?: string;
  /** Visual style of the display text. */
  display?: string;
}

/** Click (or tap) to edit; Enter/blur saves, Escape cancels. Saves only on change. */
export function EditableText({ value, onSave, label, className, placeholder = "Add…", multiline, display, inputMode }: Common & { value: string; onSave: (v: string) => void; multiline?: boolean; inputMode?: "numeric" | "text" }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  useEffect(() => { if (editing) { ref.current?.focus(); ref.current?.select?.(); } }, [editing]);

  const commit = () => {
    setEditing(false);
    const v = draft.trim();
    if (v !== value.trim()) onSave(v);
  };
  if (!editing)
    return (
      <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${label}`}
        className={cn("group -mx-2 inline-flex min-h-9 max-w-full items-start gap-2 rounded-xl px-2 py-1 text-left transition-colors hover:bg-surface-2", className)}>
        <span className={cn("whitespace-pre-wrap break-words", display, !value && "text-muted/70")}>{value || placeholder}</span>
        <Pencil className="mt-1 size-3.5 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
      </button>
    );
  const shared = {
    ref, value: draft, "aria-label": label, inputMode,
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") { setDraft(value); setEditing(false); }
      else if (e.key === "Enter" && (!multiline || e.metaKey || e.ctrlKey)) { e.preventDefault(); commit(); }
    },
    className: cn("w-full rounded-xl border border-accent bg-surface px-3 py-2 text-base", display, className),
  };
  return multiline ? <textarea {...shared} rows={Math.max(3, draft.split("\n").length + 1)} /> : <input {...shared} />;
}

export function EditableList({ value, onSave, label, ...rest }: Common & { value: string[]; onSave: (v: string[]) => void }) {
  return (
    <EditableText {...rest} label={label} value={value.join(", ")} placeholder={rest.placeholder ?? "Add, separated by commas"}
      onSave={(v) => onSave([...new Set(v.split(",").map((s) => s.trim()).filter(Boolean))])} />
  );
}

export function EditableNumber({ value, onSave, label, ...rest }: Common & { value: number | null; onSave: (v: number | null) => void }) {
  return (
    <EditableText {...rest} label={label} inputMode="numeric" value={value == null ? "" : String(value)}
      onSave={(v) => {
        if (!v) return onSave(null);
        const n = Number(v.replace(/,/g, ""));
        if (Number.isFinite(n) && n >= 0) onSave(Math.round(n));
      }} />
  );
}

export function EditableSelect<T extends string>({ value, options, onSave, label, className }: { value: T | null; options: readonly T[]; onSave: (v: T | null) => void; label: string; className?: string }) {
  return (
    <select aria-label={label} value={value ?? ""} onChange={(e) => onSave((e.target.value || null) as T | null)}
      className={cn("-mx-2 h-9 rounded-xl border-0 bg-transparent px-2 text-base hover:bg-surface-2 focus-visible:bg-surface-2", !value && "text-muted/70", className)}>
      <option value="">—</option>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  );
}
