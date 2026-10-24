"use client";

import Link from "next/link";
import { useState } from "react";
import { Chips } from "@/components/chips";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { TagInput } from "@/components/tag-input";
import {
  BUILTIN_VARS, DEFAULT_POST_PHRASES, MAX_VARS, POSTS_DAILY_SEARCHES, VAR_NAME, placeholders, postQueries, postsPlan,
  type PostVars,
} from "@/lib/posts";

const SCHEDULES = [
  { hours: 6, label: "Every run (3 a day)" },
  { hours: 12, label: "Twice a day" },
  { hours: 24, label: "Once a day" },
];

const days = (hours: number) => (hours < 48 ? `${hours} hours` : `${Math.round(hours / 24)} days`);
// "Work Level" -> "work_level": what a placeholder name may contain
const cleanName = (s: string) => s.toLowerCase().replace(/[{}]/g, "").replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").slice(0, 20);

/** LinkedIn post searches: placeholders ({role}, {city} and the user's own), the phrases that use them,
 *  how often they run, and a preview of what that costs in searches. */
export function PostSearches({ phrases: initialPhrases, areas: initialAreas, vars: initialVars, everyHours: initialHours, roles, cities }: {
  phrases: string[];
  areas: string[];
  vars: PostVars;
  everyHours: number;
  /** the job types and cities currently in the form above */
  roles: string[];
  cities: string[];
}) {
  const [phrases, setPhrases] = useState(initialPhrases.length ? initialPhrases : DEFAULT_POST_PHRASES);
  const [areas, setAreas] = useState(initialAreas);
  const [custom, setCustom] = useState(Object.entries(initialVars ?? {}).map(([name, values]) => ({ name, values })));
  const [everyHours, setEveryHours] = useState(initialHours);
  const [focused, setFocused] = useState(0);

  const vars: PostVars = Object.fromEntries(custom.filter((v) => VAR_NAME.test(v.name)).map((v) => [v.name, v.values]));
  const known = new Set([...BUILTIN_VARS, ...Object.keys(vars)]);
  const kept = phrases.map((p) => p.trim()).filter(Boolean);
  const queries = postQueries(kept, roles, areas, cities, vars);
  const plan = postsPlan(queries.length, everyHours);
  const usedPct = Math.min(100, Math.round((plan.perMonth / 1000) * 100));
  const schedules = SCHEDULES.some((s) => s.hours === initialHours)
    ? SCHEDULES
    : [...SCHEDULES, { hours: initialHours, label: `Every ${days(initialHours)}` }];

  const edit = (i: number, value: string) => setPhrases((prev) => prev.map((p, j) => (j === i ? value : p)));
  const insert = (name: string) => {
    const i = Math.min(focused, phrases.length - 1);
    if (i < 0) return setPhrases([`{${name}}`]);
    setPhrases((prev) => prev.map((p, j) => (j === i ? `${p.trimEnd()} {${name}}`.trim() : p)));
  };
  const setVar = (i: number, patch: Partial<{ name: string; values: string[] }>) =>
    setCustom((prev) => prev.map((v, j) => (j === i ? { ...v, ...patch } : v)));

  const builtinValues = { role: roles, city: areas.length ? areas : cities.filter((c) => c.toLowerCase() !== "remote") };
  const pill = "rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-text";

  return (
    <div className="space-y-8">
      <input type="hidden" name="postsPhrases" value={JSON.stringify(kept)} />
      <input type="hidden" name="postsVars" value={JSON.stringify(Object.fromEntries(custom.filter((v) => v.name).map((v) => [v.name, v.values])))} />

      {/* 1. placeholders */}
      <div>
        <h3 className="flex items-center text-sm font-semibold">Placeholders
          <InfoTip side="left">A placeholder is a word in curly brackets that stands for a list. <b>{"{role}"}</b> is your job types, <b>{"{city}"}</b> your cities. Make your own, e.g. <b>{"{level}"}</b> = junior, fresher, then write &ldquo;hiring {"{level}"} {"{role}"}&rdquo;.</InfoTip></h3>
        <p className="mt-1 text-sm text-muted">
          Words that change in your phrases. A phrase runs once for every combination, so{" "}
          <span className={pill}>{"{role} in {city}"}</span> with 2 job types and 3 cities makes 6 searches.
        </p>

        <div className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border">
          <div className="grid gap-2 p-4 sm:grid-cols-[150px_1fr] sm:gap-4">
            <div>
              <span className={pill}>{"{role}"}</span>
              <p className="mt-1.5 text-xs text-subtle">Built in</p>
            </div>
            <div>
              <div className="flex min-h-10 flex-wrap items-center gap-1.5">
                {roles.length ? roles.map((r) => (
                  <span key={r} className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-xs">{r}</span>
                )) : <span className="text-sm text-muted">No job types yet</span>}
              </div>
              <p className="hint">Your job types. Change them under <Link href="/profile" className="text-text underline">Job profile</Link>.</p>
            </div>
          </div>

          <div className="grid gap-2 p-4 sm:grid-cols-[150px_1fr] sm:gap-4">
            <div>
              <span className={pill}>{"{city}"}</span>
              <p className="mt-1.5 text-xs text-subtle">Built in</p>
            </div>
            <div>
              <TagInput name="postsAreas" defaultValue={initialAreas} onChange={setAreas} placeholder="Add a city, e.g. Noida" />
              <p className="hint">
                {areas.length ? "One city each." : `Empty, so your cities are used: ${builtinValues.city.join(", ") || "none yet"}.`}
              </p>
            </div>
          </div>

          {custom.map((v, i) => {
            const bad = v.name.length > 0 && (!VAR_NAME.test(v.name) || BUILTIN_VARS.includes(v.name) || custom.findIndex((c) => c.name === v.name) !== i);
            return (
              <div key={i} className="grid gap-2 p-4 sm:grid-cols-[150px_1fr] sm:gap-4">
                <div>
                  <div className={`flex h-10 items-center rounded-md border bg-surface px-2 font-mono text-sm ${bad ? "border-bad/60" : "border-border focus-within:border-muted"}`}>
                    <span className="text-subtle">{"{"}</span>
                    <input value={v.name} onChange={(e) => setVar(i, { name: cleanName(e.target.value) })} placeholder="name"
                      aria-label={`Placeholder ${i + 1} name`} className="min-w-0 flex-1 bg-transparent px-0.5 outline-none placeholder:text-subtle" />
                    <span className="text-subtle">{"}"}</span>
                  </div>
                  {bad && <p className="mt-1 text-xs text-bad">{BUILTIN_VARS.includes(v.name) ? "Built in already" : "Use 2–20 letters, numbers or _, once each"}</p>}
                </div>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Chips value={v.values} onChange={(values) => setVar(i, { values })} placeholder="Add a word and press Enter, e.g. junior" />
                  </div>
                  <button type="button" onClick={() => setCustom((prev) => prev.filter((_, j) => j !== i))}
                    aria-label={`Remove placeholder ${v.name || i + 1}`} title="Remove"
                    className="mt-1 rounded-md p-2 text-muted transition hover:bg-bad-soft hover:text-bad">
                    <Icon name="trash" className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {custom.length < MAX_VARS && (
          <button type="button" onClick={() => setCustom((prev) => [...prev, { name: "", values: [] }])}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-md border border-dashed border-border-strong text-sm font-medium text-muted transition hover:border-muted hover:text-text">
            <Icon name="plus" className="h-4 w-4" /> New placeholder
          </button>
        )}
      </div>

      {/* 2. phrases */}
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="flex items-center text-sm font-semibold">Search phrases
            <InfoTip side="left">Each phrase runs once for every combination of its placeholders. The number on the right of a phrase is how many searches it makes. A phrase with an unknown placeholder is skipped.</InfoTip></h3>
          <button type="button" onClick={() => setPhrases(DEFAULT_POST_PHRASES)} className="text-xs text-muted hover:text-text">
            Reset to suggested
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">
          Written the way you&apos;d search on LinkedIn. Include a city or &ldquo;india&rdquo;, or most posts found are from abroad.
        </p>

        <div className="mt-4 space-y-2">
          {phrases.map((p, i) => {
            const unknown = placeholders(p).filter((n) => !known.has(n));
            const count = p.trim() ? postQueries([p], roles, areas, cities, vars).length : 0;
            return (
              <div key={i}>
                <div className="flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <input value={p} onChange={(e) => edit(i, e.target.value)} onFocus={() => setFocused(i)} maxLength={100}
                      placeholder="e.g. urgent hiring {role} {city}" aria-label={`Search phrase ${i + 1}`}
                      className={`input pr-24 ${unknown.length ? "border-bad/60" : ""}`} />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs tabular-nums text-subtle">
                      {count} {count === 1 ? "search" : "searches"}
                    </span>
                  </div>
                  <button type="button" onClick={() => setPhrases((prev) => prev.filter((_, j) => j !== i))}
                    aria-label={`Remove phrase ${i + 1}`} className="shrink-0 rounded-md p-2 text-muted transition hover:bg-bad-soft hover:text-bad">
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </div>
                {unknown.length > 0 && (
                  <p className="mt-1 text-xs text-bad">
                    {unknown.map((n) => `{${n}}`).join(", ")} isn&apos;t a placeholder yet, so this phrase is skipped. Add it above or fix the spelling.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-subtle">Insert into phrase {Math.min(focused, phrases.length - 1) + 1 || ""}</span>
          {[...known].map((n) => (
            <button key={n} type="button" onClick={() => insert(n)} disabled={!phrases.length}
              className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs text-muted transition hover:border-border-strong hover:text-text disabled:opacity-40">
              {`{${n}}`}
            </button>
          ))}
        </div>

        {phrases.length < 20 && (
          <button type="button" onClick={() => { setPhrases((prev) => [...prev, ""]); setFocused(phrases.length); }}
            className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-md border border-dashed border-border-strong text-sm font-medium text-muted transition hover:border-muted hover:text-text">
            <Icon name="plus" className="h-4 w-4" /> Add phrase
          </button>
        )}
      </div>

      {/* 3. schedule + preview */}
      <div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Preview</h3>
            <p className="mt-1 text-sm text-muted">{queries.length} {queries.length === 1 ? "search" : "searches"} in total.</p>
          </div>
          <div className="w-44">
            <div className="label flex items-center"><label htmlFor="postsEveryHours">How often</label>
              <InfoTip side="right">How often the post searches run. The free plan allows about 1,000 searches a month; if your phrases make more than fit, they take turns across runs.</InfoTip></div>
            <select id="postsEveryHours" name="postsEveryHours" value={everyHours}
              onChange={(e) => setEveryHours(Number(e.target.value))} className="input h-10">
              {schedules.map((s) => <option key={s.hours} value={s.hours}>{s.label}</option>)}
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-lg border border-border">
          {queries.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted">Add a phrase to search for posts.</p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {queries.slice(0, 5).map((q) => (
                  <li key={q} className="flex items-center gap-2.5 px-4 py-2 text-sm">
                    <Icon name="search" className="h-3.5 w-3.5 shrink-0 text-subtle" />
                    <span className="truncate">{q}</span>
                  </li>
                ))}
                {queries.length > 5 && <li className="px-4 py-2 text-xs text-muted">+ {queries.length - 5} more</li>}
              </ul>
              <div className="border-t border-border bg-bg px-4 py-3">
                <div className="mb-1.5 flex items-baseline justify-between text-xs">
                  <span className="text-muted">Free searches used per month</span>
                  <span className="tabular-nums">~{plan.perMonth.toLocaleString()} / 1,000</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <div className={`h-full rounded-full ${usedPct >= 90 ? "bg-warn" : "bg-accent"}`} style={{ width: `${usedPct}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted">
                  {plan.revisitHours <= everyHours ? (
                    <>All searches run {SCHEDULES.find((s) => s.hours === everyHours)?.label.toLowerCase() ?? `every ${days(everyHours)}`}, each
                      looking at posts from the past week.</>
                  ) : (
                    <>More than fit in one run ({POSTS_DAILY_SEARCHES} a day on the free plan), so they take turns: {plan.perRun} per run,
                      each one again every {days(plan.revisitHours)}.</>
                  )}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
