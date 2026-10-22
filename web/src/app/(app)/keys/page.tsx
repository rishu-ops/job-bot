import { Meter } from "@/components/charts";
import { PageHeader } from "@/components/page-header";
import { SourceHealth } from "@/components/source-health";
import { db } from "@/lib/db";
import { lastDays, sourceHealth } from "@/lib/data";
import { postQueries, postsPlan } from "@/lib/posts";
import { requireUser } from "@/lib/session";
import type { Role } from "@/lib/types";
import { deleteKey } from "./actions";
import { KeyForm } from "./key-form";

const PROVIDERS = [
  {
    id: "tavily",
    name: "Tavily",
    badge: "Recommended — free, no card",
    signup: "https://app.tavily.com",
    note: "1,000 free searches every month, no credit card.",
    monthlyFree: 1000,
  },
  {
    id: "brave",
    name: "Brave Search",
    badge: "Needs a card",
    signup: "https://api-dashboard.search.brave.com",
    note: "About 1,000 free searches a month ($5 credit); asks for a card.",
    monthlyFree: 1000,
  },
] as const;

export default async function KeysPage() {
  const user = await requireUser();
  const monthStart = new Date(new Date().toISOString().slice(0, 7) + "-01");
  const [keys, usage, profile, health] = await Promise.all([
    db.apiKey.findMany({ where: { userId: user.id } }),
    db.apiUsage.findMany({ where: { userId: user.id, day: { gte: monthStart } }, orderBy: { day: "asc" } }),
    db.profile.findUnique({ where: { userId: user.id } }),
    sourceHealth(),
  ]);

  // The worker uses Tavily if saved, otherwise Brave
  const active = keys.find((k) => k.provider === "tavily") ?? keys.find((k) => k.provider === "brave");
  const roles = Array.isArray(profile?.roles) ? (profile.roles as Role[]).map((r) => r.search) : [];
  const searches = profile ? postQueries(profile.postsPhrases, roles, profile.postsAreas, profile.locations).length : 0;
  const { perRun, perMonth } = postsPlan(searches, profile?.postsEveryHours || 12);
  const recent = lastDays(14).filter((d) => d >= monthStart.toISOString().slice(0, 10));

  return (
    <>
      <PageHeader
        title="API keys & usage"
        description={<>
          A search key lets the bot find LinkedIn &ldquo;we&apos;re hiring&rdquo; posts. One key is enough. Keys are
          encrypted before they&apos;re saved and never shown again.
        </>}
      />

      <p className="mb-5 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
        {active ? (
          <>LinkedIn posts are searched with <b>{active.provider === "tavily" ? "Tavily" : "Brave"}</b>.{" "}</>
        ) : (
          <>No search key yet, so LinkedIn posts are off. Add a Tavily key below (free, no card).{" "}</>
        )}
        {profile?.postsEnabled
          ? `Your search phrases use ${perRun} searches per run, ≈ ${perMonth.toLocaleString()} a month.`
          : "LinkedIn posts are turned off in your job profile."}
      </p>

      {PROVIDERS.map((p) => {
        const key = keys.find((k) => k.provider === p.id);
        const rows = usage.filter((u) => u.provider === p.id);
        const used = rows.reduce((n, u) => n + u.requests, 0);
        const byDay = new Map(rows.map((u) => [u.day.toISOString().slice(0, 10), u.requests]));
        const days = recent.filter((d) => byDay.get(d));
        return (
          <section key={p.id} className="card mb-5 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-medium">
                  {p.name}
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-normal text-muted">{p.badge}</span>
                </h2>
                <p className="mt-0.5 text-sm text-muted">
                  {p.note} Get a key at{" "}
                  <a href={p.signup} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                    {p.signup.replace("https://", "")}
                  </a>
                  .
                </p>
              </div>
              {key ? (
                <div className="flex items-center gap-3 text-sm">
                  <span className="rounded-full bg-good-soft px-2.5 py-0.5 text-xs font-medium text-good">Saved</span>
                  <span className="font-mono text-muted">••••{key.last4}</span>
                  <form action={deleteKey}>
                    <input type="hidden" name="provider" value={p.id} />
                    <button className="text-xs text-muted hover:text-bad">Remove</button>
                  </form>
                </div>
              ) : (
                <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-muted">No key</span>
              )}
            </div>
            <KeyForm provider={p.id} label={p.name} hasKey={!!key} />

            {(key || used > 0) && (
              <div className="mt-6 border-t border-border pt-5">
                <Meter used={used} limit={p.monthlyFree} label="Searches this month" />
                <p className="hint mt-2">
                  The free limit is an estimate; the {p.name} dashboard shows the exact number.
                </p>
                {days.length > 0 && (
                  <table className="mt-4 w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-muted">
                        <th className="pb-1 font-normal">Day</th>
                        <th className="pb-1 text-right font-normal">Searches</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {days.map((d) => (
                        <tr key={d} className="border-t border-border">
                          <td className="py-1.5">{d}</td>
                          <td className="py-1.5 text-right">{byDay.get(d)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </section>
        );
      })}

      <SourceHealth health={health} />
    </>
  );
}
