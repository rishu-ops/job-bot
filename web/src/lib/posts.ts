/** LinkedIn post searches, the same rules the worker uses (jobbot/collectors.py: post_queries, plan_posts). */

// Without a city or "india" most posts found are from abroad
export const DEFAULT_POST_PHRASES = ["we are hiring {role} {city}", "{role} hiring {city}", "hiring {role} india"];
/** Searches a day per user and search key: Tavily's and Brave's free plans are about 1,000 a month each. */
export const POSTS_DAILY_SEARCHES = 30;
export const POSTS_MAX_PER_RUN = 40;
/** Free searches a month per key (Tavily and Brave alike). */
export const FREE_SEARCHES_PER_KEY = 1000;

/** The user's own placeholders: lowercase name -> the words it stands for. */
export type PostVars = Record<string, string[]>;
/** Names a custom placeholder may have ({level}, {stack_2}); role and city are built in. */
export const VAR_NAME = /^[a-z][a-z0-9_]{1,19}$/;
export const BUILTIN_VARS = ["role", "city"];
export const MAX_VARS = 5;

/** Every search the phrases make: each {placeholder} in a phrase is replaced by each of its words, in every
 *  combination. {role} = each job type, {city} = each posts area (or each of the user's cities), others = postsVars.
 *  A phrase with a placeholder that has no words (or doesn't exist) makes no searches. */
export function postQueries(phrases: string[], roles: string[], areas: string[], cities: string[], vars: PostVars = {}): string[] {
  const values: PostVars = {
    ...vars,
    role: roles.map((r) => r.replace(/\s+freshers?\b/gi, "").trim()).filter(Boolean),
    city: areas.length ? areas : cities.filter((c) => c.toLowerCase() !== "remote"),
  };
  const queries = new Map<string, string>();
  for (const phrase of phrases.length ? phrases : DEFAULT_POST_PHRASES) {
    const names = placeholders(phrase);
    if (names.some((n) => !values[n]?.length)) continue;
    let filled = [phrase];
    for (const name of names) {
      filled = filled.flatMap((p) => values[name].map((v) => p.replaceAll(`{${name}}`, v)));
    }
    for (const f of filled) {
      const q = f.split(/\s+/).filter(Boolean).join(" ");
      if (q && !queries.has(q.toLowerCase())) queries.set(q.toLowerCase(), q);
    }
  }
  return [...queries.values()];
}

/** The {placeholder} names in a phrase, each once. */
export function placeholders(phrase: string): string[] {
  return [...new Set([...phrase.matchAll(/\{([a-z0-9_]+)\}/g)].map((m) => m[1]))];
}

/** How a list of searches is spread over runs within the free plans of the user's `keys` search keys. */
export function postsPlan(searches: number, everyHours: number, keys = 1) {
  const n = Math.max(1, keys);
  const perRun = Math.min(
    n * Math.max(1, Math.round((POSTS_DAILY_SEARCHES * everyHours) / 24)),
    n * POSTS_MAX_PER_RUN,
    Math.max(searches, 1),
  );
  // The bot runs 3 times a day (9 AM, 3 PM, 9 PM): every 6 h = each run, 12 h = 2 of them, 24 h = 1
  const runsPerDay = Math.min(3, 24 / everyHours);
  // hours until the same search runs again
  const revisitHours = Math.ceil(searches / perRun) * everyHours;
  return { perRun, runsPerDay, revisitHours, perMonth: Math.round(perRun * runsPerDay * 30) };
}

/** How a search did so far (the post_searches table), keyed by the search in lowercase. */
export type SearchStats = Record<string, { runs: number; fresh: number; contacts: number; lastRunAt: string | null }>;

/** When a LinkedIn post was published: its id holds the time (first 41 bits = ms since 1970). */
export function postedAt(url: string): Date | null {
  const m = url.match(/(?:activity|ugcPost|share)[-:](\d{19})/);
  return m ? new Date(Number(BigInt(m[1]) >> BigInt(22))) : null;
}

/** Newest first, only those from the last `hours` hours (0 = all). */
export function newestFirst<T extends { at: Date }>(items: T[], hours: number, now = Date.now()): T[] {
  return items
    .filter((i) => !hours || now - i.at.getTime() <= hours * 3600_000)
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

export function timeAgo(d: Date, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - d.getTime()) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
