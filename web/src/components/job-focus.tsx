"use client";

import { useState } from "react";
import { Icon, type IconName } from "@/components/icons";

export type JobFocus = "contact" | "all";

const OPTIONS: { id: JobFocus; label: string; badge?: string; icon: IconName; text: string }[] = [
  {
    id: "contact", label: "Only jobs with an HR contact", badge: "Recommended", icon: "mail",
    text: "Jobs and LinkedIn posts that give an HR email or phone number, so you can write to HR or WhatsApp them directly. Jobs without one are hidden.",
  },
  {
    id: "all", label: "All jobs", icon: "briefcase",
    text: "Every match, including jobs you can only apply to on the job site.",
  },
];

/** "What should the bot find?": only jobs with an HR contact, or all. Sends `name` with the form. */
export function JobFocusPicker({ name = "jobFocus", defaultValue, onChange }: {
  name?: string;
  defaultValue: JobFocus;
  onChange?: (v: JobFocus) => void;
}) {
  const [value, setValue] = useState<JobFocus>(defaultValue);
  return (
    <div role="radiogroup" aria-label="Which jobs to find" className="grid gap-3 sm:grid-cols-2">
      {OPTIONS.map((o) => {
        const on = value === o.id;
        return (
          <label key={o.id}
            className={`flex cursor-pointer gap-3 rounded-lg border p-4 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
              on ? "border-accent bg-surface-2" : "border-border hover:border-border-strong"
            }`}>
            <input type="radio" name={name} value={o.id} checked={on} className="sr-only"
              onChange={() => { setValue(o.id); onChange?.(o.id); }} />
            <Icon name={on ? "checkCircle" : o.icon} className={`mt-0.5 h-4 w-4 shrink-0 ${on ? "text-accent" : "text-muted"}`} />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {o.label}
                {o.badge && <span className="rounded-full bg-good-soft px-2 py-0.5 text-xs font-medium text-good">{o.badge}</span>}
              </span>
              <span className="mt-1 block text-sm leading-relaxed text-muted">{o.text}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
