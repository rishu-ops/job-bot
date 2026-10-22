"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { TagInput } from "@/components/tag-input";
import { DEFAULT_POST_PHRASES, POSTS_DAILY_SEARCHES, postQueries, postsPlan } from "@/lib/posts";

const SCHEDULES = [
  { hours: 6, label: "4 times a day" },
  { hours: 12, label: "Twice a day" },
  { hours: 24, label: "Once a day" },
];

const days = (hours: number) => (hours < 48 ? `${hours} hours` : `${Math.round(hours / 24)} days`);

/** Search phrases for LinkedIn posts, the cities they use, how often, and what that costs in searches. */
export function PostSearches({ phrases: initialPhrases, areas: initialAreas, everyHours: initialHours, roles, cities }: {
  phrases: string[];
  areas: string[];
  everyHours: number;
  /** the job types and cities currently in the form above */
  roles: string[];
  cities: string[];
}) {
  const [phrases, setPhrases] = useState(initialPhrases.length ? initialPhrases : DEFAULT_POST_PHRASES);
  const [areas, setAreas] = useState(initialAreas);
  const [everyHours, setEveryHours] = useState(initialHours);

  const kept = phrases.map((p) => p.trim()).filter(Boolean);
  const queries = postQueries(kept, roles, areas, cities);
  const plan = postsPlan(queries.length, everyHours);
  const schedules = SCHEDULES.some((s) => s.hours === initialHours)
    ? SCHEDULES
    : [...SCHEDULES, { hours: initialHours, label: `Every ${days(initialHours)}` }];

  const edit = (i: number, value: string) => setPhrases((prev) => prev.map((p, j) => (j === i ? value : p)));
  const insert = (i: number, word: string) => setPhrases((prev) => prev.map((p, j) => (j === i ? `${p.trimEnd()} ${word}`.trim() : p)));

  return (
    <div className="space-y-5">
      <div>
        <label className="label">Search phrases</label>
        <p className="hint mb-2 mt-0">
          Typed into the search the way you would on LinkedIn. <code className="text-accent">{"{role}"}</code> becomes
          each of your job types, <code className="text-accent">{"{city}"}</code> each search area. Add a city or
          &ldquo;india&rdquo;: without one, most posts found are from abroad.
        </p>
        <input type="hidden" name="postsPhrases" value={JSON.stringify(kept)} />
        <div className="space-y-2">
          {phrases.map((p, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <input value={p} onChange={(e) => edit(i, e.target.value)} maxLength={100}
                placeholder="e.g. urgent hiring {role} {city}" aria-label={`Search phrase ${i + 1}`} className="input basis-full sm:basis-auto" />
              <button type="button" onClick={() => insert(i, "{role}")} disabled={p.includes("{role}")}
                className="btn-ghost shrink-0 px-2 py-1.5 text-xs disabled:opacity-40">+ role</button>
              <button type="button" onClick={() => insert(i, "{city}")} disabled={p.includes("{city}")}
                className="btn-ghost shrink-0 px-2 py-1.5 text-xs disabled:opacity-40">+ city</button>
              <button type="button" onClick={() => setPhrases((prev) => prev.filter((_, j) => j !== i))}
                aria-label={`Remove phrase ${i + 1}`} className="shrink-0 rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-bad">
                <Icon name="close" className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          {phrases.length < 20 && (
            <button type="button" onClick={() => setPhrases((prev) => [...prev, ""])} className="inline-flex items-center gap-1 text-accent hover:underline">
              <Icon name="plus" className="h-3.5 w-3.5" /> Add phrase
            </button>
          )}
          <button type="button" onClick={() => setPhrases(DEFAULT_POST_PHRASES)} className="text-muted hover:text-text">
            Use the suggested phrases
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
        <div>
          <label className="label">Search areas ({"{city}"})</label>
          <TagInput name="postsAreas" defaultValue={initialAreas} onChange={setAreas} placeholder="Noida" />
          <p className="hint">One city per entry. Empty = your cities above.</p>
        </div>
        <div>
          <label className="label" htmlFor="postsEveryHours">How often</label>
          <select id="postsEveryHours" name="postsEveryHours" value={everyHours}
            onChange={(e) => setEveryHours(Number(e.target.value))} className="input">
            {schedules.map((s) => <option key={s.hours} value={s.hours}>{s.label}</option>)}
          </select>
        </div>
      </div>

      <div className="rounded-lg border border-border bg-surface-2 p-4 text-sm">
        {queries.length === 0 ? (
          <p className="text-muted">Add a phrase to search for posts.</p>
        ) : (
          <>
            <p>
              <b>{queries.length}</b> {queries.length === 1 ? "search" : "searches"}, for example:
            </p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {queries.slice(0, 6).map((q) => (
                <li key={q} className="rounded-md bg-bg px-2 py-0.5 text-xs">{q}</li>
              ))}
              {queries.length > 6 && <li className="px-1 py-0.5 text-xs text-muted">+{queries.length - 6} more</li>}
            </ul>
            <p className="mt-3 text-muted">
              {plan.revisitHours <= everyHours ? (
                <>All of them run {SCHEDULES.find((s) => s.hours === everyHours)?.label.toLowerCase() ?? `every ${days(everyHours)}`},
                  each looking at posts from the past week.</>
              ) : (
                <>That&apos;s more than fit in one run ({POSTS_DAILY_SEARCHES} searches a day on the free plan), so they
                  take turns: {plan.perRun} per run, and each search comes round every {days(plan.revisitHours)}, looking
                  at posts from the past week.</>
              )}{" "}
              About {plan.perMonth.toLocaleString()} of the ~1,000 free searches a month.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
