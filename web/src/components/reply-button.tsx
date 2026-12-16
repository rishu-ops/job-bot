"use client";

import { useState, useTransition } from "react";
import { setReplied } from "@/app/(app)/email/actions";
import { Icon } from "./icons";

/** "Got a reply": the user marks that a company answered, to see which sources work (Email to HR, Sent tab). */
export function ReplyButton({ kind, id, replied }: { kind: "job" | "startup"; id: number; replied: boolean }) {
  const [on, setOn] = useState(replied);
  const [pending, start] = useTransition();
  return (
    <button type="button" aria-pressed={on} disabled={pending}
      onClick={() => { setOn(!on); start(() => setReplied(kind, id, !on)); }}
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs transition ${
        on ? "border-transparent bg-good-soft font-medium text-good" : "border-border text-muted hover:border-border-strong hover:text-text"}`}>
      <Icon name={on ? "check" : "inbox"} className="h-3.5 w-3.5" />{on ? "Replied" : "Got a reply?"}
    </button>
  );
}
