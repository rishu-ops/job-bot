"use client";

import { useActionState } from "react";
import { saveKey, type KeyState } from "./actions";

export function KeyForm({ provider, label, hasKey }: { provider: string; label: string; hasKey: boolean }) {
  const [state, action, pending] = useActionState<KeyState, FormData>(saveKey, {});
  return (
    <form action={action} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start">
      <input type="hidden" name="provider" value={provider} />
      <div className="flex-1">
        <input
          name="key"
          type="password"
          autoComplete="off"
          required
          placeholder={hasKey ? "Paste a new key to replace it" : `Paste your ${label} API key`}
          className="input"
        />
        {state.error && <p className="mt-1 text-sm text-bad">{state.error}</p>}
        {state.ok && <p className="mt-1 text-sm text-good">Key works and is saved ✓</p>}
      </div>
      <button disabled={pending} className="btn-primary">{pending ? "Checking…" : "Save key"}</button>
    </form>
  );
}
