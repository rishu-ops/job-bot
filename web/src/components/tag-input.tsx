"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { Icon } from "./icons";

/** Chips input. Submits its values as a JSON array in a hidden input called `name`. */
export function TagInput({
  name,
  defaultValue = [],
  placeholder,
  shortLabels = false,
  suggestions = [],
  onChange,
}: {
  name: string;
  defaultValue?: string[];
  placeholder?: string;
  /** show "react|reactjs" as "react" (other spellings still count) */
  shortLabels?: boolean;
  /** shown as "+ name" buttons under the box until added */
  suggestions?: string[];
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

  const short = (t: string) => t.split("|")[0].toLowerCase();
  const have = new Set(tags.map(short));
  const open = suggestions.filter((s) => !have.has(short(s))).slice(0, 10);

  return (
    <div>
    <div className="input flex min-h-10 flex-wrap items-center gap-1.5 py-1.5">
      <input type="hidden" name={name} value={JSON.stringify(tags)} />
      {tags.map((t) => (
        <span key={t} title={t.replaceAll("|", " / ")}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 py-0.5 pl-2.5 pr-1 text-xs">
          {shortLabels ? t.split("|")[0] : t}
          <button
            type="button"
            aria-label={`Remove ${t}`}
            onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
            className="rounded-full p-0.5 text-muted hover:bg-border-strong hover:text-text"
          >
            <Icon name="close" className="h-3 w-3" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => draft && add(draft)}
        placeholder={tags.length ? "" : placeholder}
        className="min-w-20 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle"
      />
    </div>
    {open.length > 0 && (
      <div className="mt-2 flex flex-wrap items-center gap-0.5">
        <span className="mr-1.5 text-xs text-subtle">Add</span>
        {open.map((s) => (
          <button key={s} type="button" onClick={() => setTags((prev) => [...prev, s])}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted transition hover:bg-surface-2 hover:text-text">
            <Icon name="plus" className="h-3 w-3" />{s.split("|")[0]}
          </button>
        ))}
      </div>
    )}
    </div>
  );
}
