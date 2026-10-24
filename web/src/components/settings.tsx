"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";

/** A settings section: the title and what it's for first, the controls below, sections split by a rule.
 *  No card around it, so nothing ends up boxed inside a box. */
export function Section({ id, title, info, description, footer, action, children }: {
  id: string;
  title: string;
  /** explanation behind an ⓘ next to the title */
  info?: ReactNode;
  description?: ReactNode;
  /** a tip under the controls */
  footer?: ReactNode;
  /** under the description, e.g. a status or a reset link */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-border py-8 first-of-type:border-t-0 first-of-type:pt-1">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 className="flex items-center text-base font-semibold">{title}{info && <InfoTip side="left">{info}</InfoTip>}</h2>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {action}
      </div>
      <div className="min-w-0">
        {children}
        {footer && <div className="mt-4 text-sm text-muted">{footer}</div>}
      </div>
    </section>
  );
}

/** Number box with its unit inside on the right ("years", "LPA"). */
export function UnitInput({ unit, label, hint, info, ...input }: {
  unit: string;
  label: string;
  info?: ReactNode;
  hint?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <div className="label flex items-center"><label htmlFor={input.id}>{label}</label>{info && <InfoTip>{info}</InfoTip>}</div>
      <div className="relative">
        <input type="number" {...input} className="input pr-16 tabular-nums" />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-subtle">{unit}</span>
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

/** Number box with − / + buttons and its unit, e.g. "− 2 years +". */
export function StepperInput({ id, name, label, unit, defaultValue, min = 0, max = 100, step = 1, hint, info }: {
  id: string;
  name: string;
  label: string;
  unit: string;
  defaultValue: number;
  min?: number;
  max?: number;
  step?: number;
  hint?: ReactNode;
  info?: ReactNode;
}) {
  const [value, setValue] = useState(String(defaultValue));
  const bump = (by: number) => {
    const next = Math.min(max, Math.max(min, (Number(value) || 0) + by));
    setValue(String(Math.round(next * 10) / 10));
  };
  const btn = "flex w-9 items-center justify-center text-muted transition hover:bg-surface-2 hover:text-text disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div>
      <div className="label flex items-center"><label htmlFor={id}>{label}</label>{info && <InfoTip>{info}</InfoTip>}</div>
      <div className="inline-flex h-9 overflow-hidden rounded-md border border-border bg-surface focus-within:border-muted">
        <button type="button" onClick={() => bump(-step)} disabled={Number(value) <= min} aria-label={`Less ${label.toLowerCase()}`} className={`${btn} border-r border-border`}>
          <Icon name="minus" className="h-4 w-4" />
        </button>
        <label htmlFor={id} className="flex w-28 cursor-text items-center justify-center gap-1.5 text-sm">
          <input id={id} name={name} type="number" inputMode="decimal" min={min} max={max} step={step} value={value}
            onChange={(e) => setValue(e.target.value)}
            style={{ width: `${Math.max(1, value.length) + 0.5}ch` }}
            className="bg-transparent text-right font-medium tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
          <span className="text-muted">{unit}</span>
        </label>
        <button type="button" onClick={() => bump(step)} disabled={Number(value) >= max} aria-label={`More ${label.toLowerCase()}`} className={`${btn} border-l border-border`}>
          <Icon name="plus" className="h-4 w-4" />
        </button>
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

/** Everything a form would submit, one entry per field name (files by name). */
function snapshot(form: HTMLFormElement): Map<string, string> {
  const fields = new Map<string, string>();
  for (const [name, value] of new FormData(form)) {
    const v = typeof value === "string" ? value : value.name;
    fields.set(name, fields.has(name) ? `${fields.get(name)}\u0000${v}` : v);
  }
  return fields;
}

/** Counts how many fields of a form differ from their saved values. Spread `formProps` on the <form>.
 *  Changing something back lowers the count again; after a successful save the new values count as saved. */
export function useUnsavedChanges(state: { ok?: boolean }) {
  const ref = useRef<HTMLFormElement>(null);
  const saved = useRef<Map<string, string> | null>(null);
  const submitted = useRef<Map<string, string> | null>(null);
  const [count, setCount] = useState(0);
  // a form that re-mounts after saving starts with the "saved" flash
  const [savedTick, setSavedTick] = useState(() => (state.ok ? 1 : 0));

  // after React has re-rendered (hidden inputs hold JSON of chips etc.), compare with the saved values
  const recount = () =>
    setTimeout(() => {
      const form = ref.current;
      if (!form || !saved.current) return;
      const now = snapshot(form);
      const names = new Set([...saved.current.keys(), ...now.keys()]);
      setCount([...names].filter((n) => saved.current!.get(n) !== now.get(n)).length);
    }, 0);

  useEffect(() => {
    if (ref.current) saved.current = snapshot(ref.current);
  }, []);
  // a save went through: what was submitted is now the saved state
  useEffect(() => {
    if (!state.ok || !submitted.current) return;
    saved.current = submitted.current;
    submitted.current = null;
    setTimeout(() => setSavedTick((t) => t + 1), 0);
    recount();
  }, [state]);

  return {
    count,
    savedTick,
    formProps: {
      ref,
      onChange: recount,
      onInput: recount,
      onClickCapture: recount,
      onSubmit: () => { if (ref.current) submitted.current = snapshot(ref.current); },
    },
  };
}

/** Floating bar at the bottom of a settings form. Shows only while there are unsaved changes ("3 unsaved
 *  changes"), while saving, on an error, and briefly after a save. */
export function SaveBar({ pending, count, savedTick, state }: {
  pending: boolean;
  count: number;
  savedTick: number;
  state: { ok?: boolean; error?: string };
}) {
  const justSaved = state.ok && savedTick > 0 && count === 0 && !pending;
  if (!count && !pending && !state.error && !justSaved) return null;

  return (
    // key: restart the fade-out after every save
    <div key={justSaved ? `saved-${savedTick}` : "bar"} className={`sticky bottom-4 z-10 mt-6 ${justSaved ? "animate-fade-out" : "animate-slide-up"}`}>
      <div className="flex items-center gap-3 rounded-lg border border-border-strong bg-surface-2 px-4 py-3 shadow-2xl shadow-black">
        <p className="min-w-0 flex-1 text-sm" role="status">
          {pending ? (
            <span className="text-muted">Saving…</span>
          ) : state.error && count ? (
            <span className="text-bad">{state.error}</span>
          ) : count ? (
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-warn" />
              <b className="font-semibold tabular-nums">{count}</b> unsaved {count === 1 ? "change" : "changes"}
            </span>
          ) : state.error ? (
            <span className="text-bad">{state.error}</span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-good"><Icon name="checkCircle" className="h-4 w-4" />All changes saved</span>
          )}
        </p>
        {(count > 0 || pending) && (
          <button disabled={pending} className="btn-primary">
            {pending && <Icon name="loader" className="h-4 w-4 animate-spin" />}
            Save {count > 1 ? `${count} changes` : count === 1 ? "change" : ""}
          </button>
        )}
      </div>
    </div>
  );
}
