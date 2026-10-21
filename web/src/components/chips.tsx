"use client";

import { useState, type KeyboardEvent } from "react";

/** Controlled chip picker: selected chips, one-tap suggestions, and free typing. */
export function Chips({
  value,
  onChange,
  suggestions = [],
  placeholder = "Type and press Enter",
  label = (v: string) => v,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  /** how to show a value (e.g. "react|reactjs" -> "react") */
  label?: (v: string) => string;
}) {
  const [draft, setDraft] = useState("");
  const lower = new Set(value.map((v) => v.toLowerCase()));
  const add = (raw: string) => {
    const parts = raw.split(",").map((s) => s.trim()).filter((s) => s && !lower.has(s.toLowerCase()));
    if (parts.length) onChange([...value, ...parts]);
    setDraft("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
  };
  const open = suggestions.filter((s) => !lower.has(s.toLowerCase()));

  return (
    <div>
      <div className="input flex min-h-11 flex-wrap items-center gap-1.5 py-1.5">
        {value.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-xs font-medium text-accent">
            {label(v)}
            <button type="button" aria-label={`Remove ${label(v)}`} onClick={() => onChange(value.filter((x) => x !== v))}
              className="opacity-70 hover:opacity-100">×</button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onBlur={() => draft && add(draft)}
          placeholder={value.length ? "" : placeholder}
          className="min-w-28 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
        />
      </div>
      {open.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {open.map((s) => (
            <button key={s} type="button" onClick={() => onChange([...value, s])}
              className="rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted hover:border-accent hover:text-accent">
              + {label(s)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
