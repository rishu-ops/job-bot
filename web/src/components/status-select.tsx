"use client";

import { useState, useTransition } from "react";
import { setJobStatus } from "@/app/(app)/jobs/actions";
import { JOB_STATUSES } from "@/lib/types";
import { Icon } from "./icons";

const DOT: Record<string, string> = {
  new: "bg-text",
  notified: "bg-muted",
  applied: "bg-good",
  interview: "bg-good",
  offer: "bg-good",
  not_interested: "bg-border-strong",
  rejected: "bg-border-strong",
};

/** Status shown as a coloured dot + label; the label is a borderless dropdown to change it. */
export function StatusSelect({ id, status }: { id: number; status: string }) {
  const [value, setValue] = useState(status);
  const [pending, start] = useTransition();
  return (
    <span className="group relative inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[value] ?? "bg-muted"}`} aria-hidden />
      <select
        aria-label="Application status"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          start(() => setJobStatus(id, next));
        }}
        className="cursor-pointer appearance-none rounded-md bg-transparent py-0.5 pl-1 pr-5 text-sm field-sizing-content outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-60"
      >
        {JOB_STATUSES.map((s) => (
          <option key={s.value} value={s.value} className="bg-surface">{s.label}</option>
        ))}
      </select>
      <Icon name="chevronDown" className="pointer-events-none absolute right-1 h-3.5 w-3.5 text-muted group-hover:text-text" />
    </span>
  );
}
