"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Chips } from "@/components/chips";
import { Icon } from "@/components/icons";
import { Section } from "@/components/settings";
import { TagInput } from "@/components/tag-input";
import {
  BUILTIN_VARS, DEFAULT_POST_PHRASES, FREE_SEARCHES_PER_KEY, MAX_VARS, POST_SITES, VAR_NAME, placeholders, postQueries, postsPlan,
  searchLabel, timeAgo, type PostSiteId, type PostVars, type SearchStats,
} from "@/lib/posts";

const SCHEDULES = [
  { hours: 6, label: "Every run (3 a day)" },
  { hours: 12, label: "Twice a day" },
  { hours: 24, label: "Once a day" },
];

const days = (hours: number) => (hours < 48 ? `${hours} hours` : `${Math.round(hours / 24)} days`);
// "Work Level" -> "work_level": what a placeholder name may contain
const cleanName = (s: string) => s.toLowerCase().replace(/[{}]/g, "").replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").slice(0, 20);

/** LinkedIn post searches, as settings sections: the phrases, the placeholders they use ({role}, {city} and the
 *  user's own), how often they run with what that costs in searches, and a preview of every search. */
export function PostSearches({ phrases: initialPhrases, areas: initialAreas, vars: initialVars, everyHours: initialHours, roles, cities, help, usedThisMonth, keys, stats, sites: initialSites }: {
  phrases: string[];
  areas: string[];
  vars: PostVars;
  everyHours: number;
  /** the job types and cities currently in the form above */
  roles: string[];
  cities: string[];
  /** shown under the phrases, e.g. the ChatGPT keyword prompt box */
  help?: ReactNode;
  /** searches the user's keys have really made since the 1st */
  usedThisMonth: number;
  /** how many search keys the user saved (Tavily, Brave): each brings its own free searches */
  keys: number;
  /** how each search did so far */
  stats: SearchStats;
  /** where to look for posts */
  sites: string[];
}) {
  const [phrases, setPhrases] = useState(initialPhrases.length ? initialPhrases : DEFAULT_POST_PHRASES);
  const [areas, setAreas] = useState(initialAreas);
  const [custom, setCustom] = useState(Object.entries(initialVars ?? {}).map(([name, values]) => ({ name, values })));
  const [everyHours, setEveryHours] = useState(initialHours);
  const [focused, setFocused] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [sites, setSites] = useState<string[]>(initialSites.length ? initialSites : ["linkedin"]);

  const vars: PostVars = Object.fromEntries(custom.filter((v) => VAR_NAME.test(v.name)).map((v) => [v.name, v.values]));
  const known = new Set([...BUILTIN_VARS, ...Object.keys(vars)]);
  const kept = phrases.map((p) => p.trim()).filter(Boolean);
  const queries = postQueries(kept, roles, areas, cities, vars);
  // every phrase runs on every chosen site
  const plan = postsPlan(queries.length * sites.length, everyHours, keys);
  const limit = FREE_SEARCHES_PER_KEY * Math.max(1, keys);
  const plannedPct = Math.min(100, Math.round((plan.perMonth / limit) * 100));
  /** a search's counts over the chosen sites */
  const statsFor = (q: string) => sites.map((site) => stats[searchLabel(site, q)]).filter((st) => st?.runs)
    .reduce((a, st) => ({ runs: a.runs + st.runs, fresh: a.fresh + st.fresh, contacts: a.contacts + st.contacts,
      lastRunAt: !a.lastRunAt || (st.lastRunAt && st.lastRunAt > a.lastRunAt) ? st.lastRunAt : a.lastRunAt }),
    { runs: 0, fresh: 0, contacts: 0, lastRunAt: null as string | null });
  const tried = queries.filter((q) => statsFor(q).runs).length;
  /** each site's counts over all its searches */
  const bySite = (site: string) => Object.entries(stats)
    .filter(([label]) => (site === "linkedin" ? !/^(x|instagram|telegram|facebook): /.test(label) : label.startsWith(`${site}: `)))
    .reduce((a, [, st]) => ({ runs: a.runs + st.runs, fresh: a.fresh + st.fresh, contacts: a.contacts + st.contacts }), { runs: 0, fresh: 0, contacts: 0 });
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

  const shown = showAll ? queries : queries.slice(0, 6);
  const addLink = "inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-muted transition hover:bg-surface-2 hover:text-text";

  return (
    <>
      <input type="hidden" name="postsPhrases" value={JSON.stringify(kept)} />
      <input type="hidden" name="postsVars" value={JSON.stringify(Object.fromEntries(custom.filter((v) => v.name).map((v) => [v.name, v.values])))} />
      <input type="hidden" name="postsSites" value={JSON.stringify(sites)} />

      <Section id="sites" title="Where to look"
        description="Each phrase runs on every site you pick, so more sites use more searches. The bot runs the searches that find HR contacts more often."
        info="The bot finds public posts through your search keys, the same way for every site. It never logs in to these sites. Posts that ask for money are dropped, a personal Gmail on a non-LinkedIn post gets a warning, and posts from other countries are filtered out by your cities.">
        <div className="divide-y divide-border border-y border-border">
          {POST_SITES.map((site) => {
            const on = sites.includes(site.id);
            const st = bySite(site.id);
            return (
              <label key={site.id} className="flex cursor-pointer items-start gap-3 py-3">
                <input type="checkbox" checked={on} className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                  onChange={() => setSites((prev) => (on ? prev.filter((x) => x !== site.id) : [...prev, site.id as PostSiteId]))} />
                <span className="min-w-0 flex-1">
                  <span className="text-sm font-medium">{site.name}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">{site.note}</span>
                </span>
                <span className="shrink-0 text-right text-xs tabular-nums text-muted">
                  {st.runs ? <>{st.fresh} new · <span className={st.contacts ? "font-medium text-good" : ""}>{st.contacts} with contact</span></> : "not searched yet"}
                </span>
              </label>
            );
          })}
        </div>
        {sites.length === 0 && <p className="mt-2 text-xs text-bad">Pick at least one site.</p>}
      </Section>

      <Section id="phrases" title="Search phrases"
        description={<>Written the way you&apos;d search on LinkedIn. Include <span className={pill}>{"{city}"}</span> or &ldquo;india&rdquo;, or most posts found are from abroad.</>}
        info="Each phrase runs once for every combination of its placeholders. The number on the right of a phrase is how many searches it makes. A phrase with an unknown placeholder is skipped."
        action={<button type="button" onClick={() => setPhrases(DEFAULT_POST_PHRASES)} className="text-xs text-muted hover:text-text">Reset to suggested</button>}>
        <div className="space-y-2">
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
                    aria-label={`Remove phrase ${i + 1}`} className="shrink-0 rounded-md p-2 text-subtle transition hover:bg-surface-2 hover:text-text">
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </div>
                {unknown.length > 0 && (
                  <p className="mt-1 text-xs text-bad">
                    {unknown.map((n) => `{${n}}`).join(", ")} isn&apos;t a placeholder yet, so this phrase is skipped. Add it under Placeholders or fix the spelling.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {phrases.length < 20 && (
            <button type="button" onClick={() => { setPhrases((prev) => [...prev, ""]); setFocused(phrases.length); }} className={`${addLink} -ml-2`}>
              <Icon name="plus" className="h-4 w-4" /> Add phrase
            </button>
          )}
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-subtle">Insert into phrase {Math.min(focused, phrases.length - 1) + 1 || ""}</span>
            {[...known].map((n) => (
              <button key={n} type="button" onClick={() => insert(n)} disabled={!phrases.length}
                className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs text-muted transition hover:border-border-strong hover:text-text disabled:opacity-40">
                {`{${n}}`}
              </button>
            ))}
          </span>
        </div>

        {help && <div className="mt-6">{help}</div>}
      </Section>

      <Section id="placeholders" title="Placeholders"
        description={<>Words that change in your phrases. A phrase runs once for every combination, so <span className={pill}>{"{role} in {city}"}</span> with 2 job types and 3 cities makes 6 searches.</>}
        info={<>A placeholder is a word in curly brackets that stands for a list. <b>{"{role}"}</b> is your job types, <b>{"{city}"}</b> your cities. Make your own, e.g. <b>{"{level}"}</b> = junior, fresher, then write &ldquo;hiring {"{level}"} {"{role}"}&rdquo;.</>}>
        <div className="divide-y divide-border border-y border-border">
          <div className="grid gap-2 py-4 sm:grid-cols-[140px_1fr] sm:gap-6">
            <div>
              <span className={pill}>{"{role}"}</span>
              <p className="mt-1.5 text-xs text-subtle">Your job types</p>
            </div>
            <div>
              <p className="text-sm leading-7">{roles.length ? roles.join(", ") : <span className="text-muted">No job types yet</span>}</p>
              <p className="hint">Change them under <Link href="/profile" className="text-text underline">Job profile</Link>.</p>
            </div>
          </div>

          <div className="grid gap-2 py-4 sm:grid-cols-[140px_1fr] sm:gap-6">
            <div>
              <span className={pill}>{"{city}"}</span>
              <p className="mt-1.5 text-xs text-subtle">Cities</p>
            </div>
            <div>
              <TagInput name="postsAreas" defaultValue={initialAreas} onChange={setAreas} placeholder="Add a city, e.g. Noida" />
              <p className="hint">
                {areas.length ? "One search per city." : `Empty, so your job profile cities are used: ${builtinValues.city.join(", ") || "none yet"}.`}
              </p>
            </div>
          </div>

          {custom.map((v, i) => {
            const bad = v.name.length > 0 && (!VAR_NAME.test(v.name) || BUILTIN_VARS.includes(v.name) || custom.findIndex((c) => c.name === v.name) !== i);
            return (
              <div key={i} className="grid gap-2 py-4 sm:grid-cols-[140px_1fr] sm:gap-6">
                <div>
                  <div className={`flex h-9 items-center rounded-md border bg-surface px-2 font-mono text-sm ${bad ? "border-bad/60" : "border-border focus-within:border-muted"}`}>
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
                    className="mt-0.5 rounded-md p-2 text-subtle transition hover:bg-surface-2 hover:text-text">
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {custom.length < MAX_VARS && (
          <button type="button" onClick={() => setCustom((prev) => [...prev, { name: "", values: [] }])} className={`${addLink} -ml-2 mt-3`}>
            <Icon name="plus" className="h-4 w-4" /> New placeholder
          </button>
        )}
      </Section>

      <Section id="schedule" title="How often"
        info="Each free plan allows about 1,000 searches a month, so two keys (Tavily and Brave) give twice as many. If your phrases make more searches than fit, the bot picks the best ones for each run: the searches that find new posts with an HR contact run more often, and every search gets another try at least once a week.">
        <div className="flex flex-wrap items-start gap-x-10 gap-y-6">
          <select id="postsEveryHours" name="postsEveryHours" value={everyHours} aria-label="How often"
            onChange={(e) => setEveryHours(Number(e.target.value))} className="input h-9 w-48">
            {schedules.map((s) => <option key={s.hours} value={s.hours}>{s.label}</option>)}
          </select>
          <div className="min-w-64 flex-1">
            <div className="mb-1.5 flex items-baseline justify-between text-sm">
              <span className="text-muted">Planned per month</span>
              <span className="tabular-nums">about {plan.perMonth.toLocaleString()} <span className="text-muted">of your {limit.toLocaleString()} free searches{keys > 1 ? ` (${keys} keys)` : ""}</span></span>
            </div>
            {/* the plan, with what's really been used this month drawn over it */}
            <div className="relative h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className="absolute inset-y-0 left-0 rounded-full bg-border-strong" style={{ width: `${plannedPct}%` }} />
              <div className="absolute inset-y-0 left-0 rounded-full bg-text" style={{ width: `${Math.min(100, (usedThisMonth / limit) * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs">
              <span className="text-text tabular-nums">{usedThisMonth.toLocaleString()}</span>
              <span className="text-muted"> used so far this month. The bot keeps under the free limit on its own.</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              {queries.length === 0 ? "No searches yet: add a phrase." : plan.revisitHours <= everyHours ? (
                <>All {queries.length} searches run {SCHEDULES.find((s) => s.hours === everyHours)?.label.toLowerCase() ?? `every ${days(everyHours)}`}, each
                  looking at posts from the past week.</>
              ) : (
                <>{queries.length} searches are more than fit in one run, so {plan.perRun} run each time: the ones that find new posts with an HR
                  contact most often, plus any not tried for a week.</>
              )}
            </p>
          </div>
        </div>
      </Section>

      <Section id="preview" title="Your searches"
        description={`The ${queries.length} ${queries.length === 1 ? "search" : "searches"} your phrases make, and what each found so far${tried < queries.length ? ` (${tried} tried yet)` : ""}.`}
        info="New posts: posts the bot hadn't seen before. With contact: those that give an HR email or phone. The bot runs the searches with the most new contacts more often.">
        {queries.length === 0 ? (
          <p className="text-sm text-muted">Add a phrase to search for posts.</p>
        ) : (
          <>
            <ol className="divide-y divide-border border-y border-border text-sm">
              {shown.map((q, i) => {
                const st = statsFor(q);
                return (
                  <li key={q} className="flex items-baseline gap-4 py-2">
                    <span className="w-6 shrink-0 text-right tabular-nums text-subtle">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{q}</span>
                    {st?.runs ? (
                      <span className="shrink-0 text-xs tabular-nums text-muted" title={st.lastRunAt ? `Last run ${timeAgo(new Date(st.lastRunAt))}` : undefined}>
                        {st.fresh} new · <span className={st.contacts ? "font-medium text-good" : ""}>{st.contacts} with contact</span>
                        <span className="hidden text-subtle sm:inline"> · {st.runs} {st.runs === 1 ? "run" : "runs"}</span>
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-subtle">not run yet</span>
                    )}
                  </li>
                );
              })}
            </ol>
            {queries.length > 6 && (
              <button type="button" onClick={() => setShowAll(!showAll)} className={`${addLink} -ml-2 mt-2`}>
                {showAll ? "Show fewer" : `Show all ${queries.length}`}
              </button>
            )}
          </>
        )}
      </Section>
    </>
  );
}
