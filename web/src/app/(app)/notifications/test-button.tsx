"use client";

import { useActionState } from "react";
import { sendTest, type TestState } from "./actions";

export function TestButton() {
  const [state, action, pending] = useActionState<TestState>(sendTest, {});
  return (
    <form action={action} className="flex items-center gap-2">
      <button disabled={pending} className="btn-primary">{pending ? "Sending…" : "Send test notification"}</button>
      {state.ok && <span className="text-sm text-good">Sent — check your phone</span>}
      {state.error && <span className="text-sm text-bad">{state.error}</span>}
    </form>
  );
}
