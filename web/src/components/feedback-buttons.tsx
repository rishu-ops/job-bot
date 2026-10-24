"use client";

import { useState, useTransition } from "react";
import { setJobFeedback } from "@/app/(app)/jobs/actions";
import { FEEDBACK_REASONS } from "@/lib/types";
import { Icon } from "./icons";

/** Thumbs up / down on a match. A thumbs down asks why in one tap; the bot learns from both. */
export function FeedbackButtons({ id, feedback, reason, size = "sm" }: {
  id: number;
  feedback: string | null;
  reason: string | null;
  /** "lg" in the job details, with words next to the icons */
  size?: "sm" | "lg";
}) {
  const [value, setValue] = useState(feedback);
  const [why, setWhy] = useState(reason);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();

  const save = (next: "up" | "down" | null, r: string | null = null) => {
    setValue(next);
    setWhy(r);
    setAsking(false);
    start(() => setJobFeedback(id, next, r));
  };
  const btn = size === "lg"
    ? "inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition"
    : "flex h-7 w-7 items-center justify-center rounded-md transition";

  return (
    <span className="relative inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <button type="button" disabled={pending} aria-pressed={value === "up"} title="Good match"
        aria-label="Good match" onClick={() => save(value === "up" ? null : "up")}
        className={`${btn} ${value === "up" ? "border-good/40 bg-good-soft text-good" : "border-border text-muted hover:bg-surface-2 hover:text-text"}`}>
        <Icon name="thumbsUp" className="h-3.5 w-3.5" />{size === "lg" && "Good match"}
      </button>
      <button type="button" disabled={pending} aria-pressed={value === "down"} title="Not for me"
        aria-label="Not for me" aria-expanded={asking}
        onClick={() => (value === "down" ? save(null) : setAsking((a) => !a))}
        className={`${btn} ${value === "down" ? "border-bad/40 bg-bad-soft text-bad" : "border-border text-muted hover:bg-surface-2 hover:text-text"}`}>
        <Icon name="thumbsDown" className="h-3.5 w-3.5" />{size === "lg" && (value === "down" ? FEEDBACK_REASONS.find((r) => r.value === why)?.label ?? "Not for me" : "Not for me")}
      </button>
      {asking && (
        <span role="menu" className="absolute right-0 top-full z-30 mt-1.5 w-48 rounded-lg border border-border-strong bg-surface-2 p-1 shadow-2xl shadow-black">
          <span className="block px-2.5 pb-1 pt-1.5 text-xs text-muted">Why not?</span>
          {FEEDBACK_REASONS.map((r) => (
            <button key={r.value} type="button" role="menuitem" onClick={() => save("down", r.value)}
              className="block w-full rounded-md px-2.5 py-1.5 text-left text-sm transition hover:bg-border">
              {r.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
