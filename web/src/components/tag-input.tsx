"use client";

import { useEffect, useState, type KeyboardEvent } from "react";

/** Chips input. Submits its values as a JSON array in a hidden input called `name`. */
export function TagInput({
  name,
  defaultValue = [],
  placeholder,
  shortLabels = false,
  onChange,
}: {
  name: string;
  defaultValue?: string[];
  placeholder?: string;
  /** show "react|reactjs" as "react" (other spellings still count) */
  shortLabels?: boolean;
  onChange?: (tags: string[]) => void;
}) {
  const [tags, setTags] = useState<string[]>(defaultValue);
  const [draft, setDraft] = useState("");
  // onChange should be stable (a state setter): it runs whenever the value changes
  useEffect(() => onChange?.(tags), [tags, onChange]);

  function add(raw: string) {
    const parts = raw.split(",").map((t) => t.trim()).filter(Boolean);
    if (parts.length) setTags((prev) => [...prev, ...parts.filter((p) => !prev.includes(p))]);
    setDraft("");
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && tags.length) {
      setTags((prev) => prev.slice(0, -1));
    }
  }

  return (
    <div className="input flex min-h-10 flex-wrap items-center gap-1.5 py-1.5">
      <input type="hidden" name={name} value={JSON.stringify(tags)} />
      {tags.map((t) => (
        <span key={t} title={t.replaceAll("|", " / ")}
          className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs">
          {shortLabels ? t.split("|")[0] : t}
          <button
            type="button"
            aria-label={`Remove ${t}`}
            onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
            className="text-muted hover:text-bad"
          >
            ×
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => draft && add(draft)}
        placeholder={tags.length ? "" : placeholder}
        className="min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
      />
    </div>
  );
}
