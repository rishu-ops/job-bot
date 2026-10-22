/** LinkedIn post searches, the same rules the worker uses (jobbot/collectors.py: post_queries, plan_posts). */

// Without a city or "india" most posts found are from abroad
export const DEFAULT_POST_PHRASES = ["we are hiring {role} {city}", "{role} hiring {city}", "hiring {role} india"];
/** Searches a day per user: Tavily's and Brave's free plans are about 1,000 a month. */
export const POSTS_DAILY_SEARCHES = 30;
export const POSTS_MAX_PER_RUN = 40;

/** Every search the phrases make: {role} -> each job type, {city} -> each posts area (or each of the user's cities). */
export function postQueries(phrases: string[], roles: string[], areas: string[], cities: string[]): string[] {
  const roleNames = roles.map((r) => r.replace(/\s+freshers?\b/gi, "").trim()).filter(Boolean);
  const places = areas.length ? areas : cities.filter((c) => c.toLowerCase() !== "remote");
  const queries = new Map<string, string>();
  for (const phrase of phrases.length ? phrases : DEFAULT_POST_PHRASES) {
    for (const role of phrase.includes("{role}") ? roleNames : [""]) {
      for (const city of phrase.includes("{city}") ? places : [""]) {
        const q = phrase.replaceAll("{role}", role).replaceAll("{city}", city).split(/\s+/).filter(Boolean).join(" ");
        if (q && !queries.has(q.toLowerCase())) queries.set(q.toLowerCase(), q);
      }
    }
  }
  return [...queries.values()];
}

/** How a list of searches is spread over runs within the free plan. */
export function postsPlan(searches: number, everyHours: number) {
  const perRun = Math.min(
    Math.max(1, Math.round((POSTS_DAILY_SEARCHES * everyHours) / 24)),
    POSTS_MAX_PER_RUN,
    Math.max(searches, 1),
  );
  const runsPerDay = 24 / everyHours;
  // hours until the same search runs again
  const revisitHours = Math.ceil(searches / perRun) * everyHours;
  return { perRun, runsPerDay, revisitHours, perMonth: Math.round(perRun * runsPerDay * 30) };
}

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
