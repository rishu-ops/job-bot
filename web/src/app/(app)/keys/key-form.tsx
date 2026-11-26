"use client";

import { useActionState, useState } from "react";
import { BrandLogo, type LogoName } from "@/components/brand-logos";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { saveKey, type AiKeyState, type KeyState } from "./actions";

export type ProviderInfo = {
  id: string;
  name: string;
  tag: string;
  /** a free plan: its tag is green */
  free?: boolean;
  signup: string;
  note: string;
  steps: string[];
  placeholder?: string;
  logo?: LogoName;
};

/** Choose a provider, follow its steps, paste the key. The key is checked with one real search before it's saved. */
export function KeySetup({ providers, initial, onCancel, save = saveKey, providerInfo, withLabel }: {
  providers: ProviderInfo[];
  /** ask for an optional name, to tell several keys apart */
  withLabel?: boolean;
  initial?: ProviderInfo["id"];
  /** shown as a Cancel button when replacing a saved key */
  onCancel?: () => void;
  /** the server action that tests and saves the key (default: the LinkedIn search key) */
  save?: (prev: AiKeyState, form: FormData) => Promise<AiKeyState>;
  providerInfo?: string;
}) {
  const [state, action, pending] = useActionState<AiKeyState, FormData>(save, {} as KeyState);
  const [id, setId] = useState(initial ?? providers[0].id);
  const p = providers.find((x) => x.id === id)!;

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="provider" value={p.id} />
      <div>
        <p className="label flex items-center">Provider
          <InfoTip side="left">{providerInfo ?? "Both work the same way. Tavily is free with no card, so start there. You only need one key."}</InfoTip>
        </p>
        <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-bg p-1">
          {providers.map((x) => (
            <button key={x.id} type="button" aria-pressed={id === x.id} onClick={() => setId(x.id)}
              className={`inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium transition ${
                id === x.id ? "bg-surface-2 text-text" : "text-muted hover:text-text"
              }`}>
              {x.logo && <BrandLogo name={x.logo} className="h-4 w-4 shrink-0" />}
              {x.name}
              <span className={`rounded-full px-1.5 text-[11px] font-normal ${x.free ? "bg-good-soft text-good" : "text-muted"}`}>{x.tag}</span>
            </button>
          ))}
        </div>
        <p className="hint">{p.note}</p>
      </div>

      <ol className="space-y-2.5 rounded-lg border border-border bg-bg p-4 text-sm">
        {p.steps.map((step, i) => (
          <li key={step} className="flex gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-medium">{i + 1}</span>
            <span className="text-muted">{step}</span>
          </li>
        ))}
        <li className="pl-8">
          <a href={p.signup} target="_blank" rel="noreferrer" className="btn-ghost h-8 px-3 text-xs">
            Open {p.name}<Icon name="external" className="h-3.5 w-3.5" />
          </a>
        </li>
      </ol>

      {withLabel && (
        <div className="sm:w-72">
          <label htmlFor="label" className="label">Name <span className="font-normal text-muted">(optional)</span></label>
          <input id="label" name="label" maxLength={40} placeholder={`e.g. ${p.name} – work account`} className="input" />
        </div>
      )}

      <div>
        <div className="label flex items-center"><label htmlFor="key">Paste your key</label>
          <InfoTip side="left">An API key is like a password that lets Job Radar run searches on your {p.name} account. We test it with one search, then save it encrypted. It&apos;s never shown again, only its last 4 characters.</InfoTip>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id="key" name="key" type="password" autoComplete="off" required spellCheck={false}
            placeholder={p.placeholder ?? `Your ${p.name} key`} className="input flex-1 font-mono" />
          <button disabled={pending} className="btn-primary">
            {pending && <Icon name="loader" className="h-4 w-4 animate-spin" />}
            {pending ? "Checking key…" : "Save key"}
          </button>
          {onCancel && <button type="button" onClick={onCancel} className="btn-ghost">Cancel</button>}
        </div>
        {state.error && <p className="mt-2 text-sm text-bad">{state.error}</p>}
        {state.ok && !pending && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-good"><Icon name="checkCircle" className="h-4 w-4" />
            The key works and is saved{state.model && <> · using {state.model}</>}</p>
        )}
      </div>
    </form>
  );
}

/** A saved key, with Replace (opens the setup again) and Remove. */
export function SavedKey({ providers, saved, removeAction, save, providerInfo }: {
  providers: ProviderInfo[];
  saved: { provider: ProviderInfo["id"]; last4: string; added: string; lastUsed: string | null; model?: string | null };
  removeAction: (form: FormData) => Promise<void>;
  save?: (prev: AiKeyState, form: FormData) => Promise<AiKeyState>;
  providerInfo?: string;
}) {
  const [replacing, setReplacing] = useState(false);
  const p = providers.find((x) => x.id === saved.provider)!;
  if (replacing) return <KeySetup providers={providers} initial={saved.provider} save={save} providerInfo={providerInfo} onCancel={() => setReplacing(false)} />;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-border bg-bg p-4">
      {p.logo ? <BrandLogo name={p.logo} className="h-5 w-5 shrink-0" /> : <Icon name="key" className="h-5 w-5 shrink-0 text-muted" />}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {p.name}
          <span className="font-mono text-muted">••••{saved.last4}</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-normal text-good"><span className="h-1.5 w-1.5 rounded-full bg-good" />Working</span>
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {saved.model && <>Model {saved.model} · </>}Added {saved.added} · {saved.lastUsed ? `last used ${saved.lastUsed}` : "not used yet"}
        </p>
      </div>
      <button type="button" onClick={() => setReplacing(true)} className="btn-ghost h-8 px-3 text-xs">Replace</button>
      <form action={removeAction}>
        <input type="hidden" name="provider" value={saved.provider} />
        <button className="h-8 rounded-md px-3 text-xs font-medium text-muted transition hover:bg-bad-soft hover:text-bad">Remove</button>
      </form>
    </div>
  );
}
