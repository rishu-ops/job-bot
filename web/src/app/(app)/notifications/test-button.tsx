"use client";

import { useActionState } from "react";
import { Icon } from "@/components/icons";
import { sendTest, type TestState } from "./actions";

export function TestButton() {
  const [state, action, pending] = useActionState<TestState>(sendTest, {});
  return (
    <form action={action} className="flex items-center gap-2">
      <button disabled={pending} className="btn-primary">
        <Icon name={pending ? "loader" : "bell"} className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} />
        {pending ? "Sending…" : "Send test notification"}
      </button>
      {state.ok && (
        <span className="inline-flex items-center gap-1.5 text-sm text-good">
          <Icon name="checkCircle" className="h-4 w-4" /> Sent, check your phone
        </span>
      )}
      {state.error && <span className="text-sm text-bad">{state.error}</span>}
    </form>
  );
}
