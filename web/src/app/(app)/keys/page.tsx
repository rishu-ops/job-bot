import Link from "next/link";
import { DailyBars, Meter } from "@/components/charts";
import type { IconName } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/settings";
import { SourceHealth } from "@/components/source-health";
import { db } from "@/lib/db";
import { lastDays, sourceHealth } from "@/lib/data";
import { postQueries, postsPlan, type PostVars } from "@/lib/posts";
import { requireUser } from "@/lib/session";
import type { Role } from "@/lib/types";
import { AI_PROVIDERS } from "@/lib/ai";
import { deleteKey, saveAiKey } from "./actions";
import { KeySetup, SavedKey, type ProviderInfo } from "./key-form";
import { SearchKeyList, type SearchKeyRow } from "./search-keys";

const PROVIDERS: (ProviderInfo & { monthlyFree: number })[] = [
  {
    id: "tavily",
    logo: "tavily",
    name: "Tavily",
    tag: "Free",
    free: true,
    placeholder: "tvly-…",
    signup: "https://app.tavily.com",
    note: "1,000 free searches every month. No credit card.",
    steps: ["Sign up at Tavily with Google or your email.", "On the dashboard, copy your API key. It starts with tvly-.", "Paste it below and save."],
    monthlyFree: 1000,
  },
  {
    id: "brave",
    logo: "brave",
    name: "Brave Search",
    tag: "Needs a card",
    signup: "https://api-dashboard.search.brave.com",
    note: "About 1,000 free searches a month ($5 credit), but it asks for a card.",
    steps: ["Sign up for the Brave Search API and add a card.", "Subscribe to the free plan, then create an API key.", "Paste it below and save."],
    monthlyFree: 1000,
  },
];

const TABS: { key: string; label: string; icon: IconName; description: string }[] = [
  { key: "key", label: "Search key", icon: "key", description: "A free search key lets the bot find LinkedIn “we're hiring” posts." },
  { key: "ai", label: "AI review", icon: "sparkle", description: "Optional: an AI reads your best matches like a recruiter would. Several have free plans." },
  { key: "usage", label: "Usage", icon: "dashboard", description: "How many searches your key has made this month." },
  { key: "sites", label: "Job sites", icon: "globe", description: "Which job sites worked in the recent searches." },
];

const fmtDay = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default async function KeysPage({ searchParams }: PageProps<"/keys">) {
  const user = await requireUser();
  const { tab: raw } = await searchParams;
  const tab = TABS.find((t) => t.key === raw) ?? TABS[0];
  const monthStart = new Date(new Date().toISOString().slice(0, 7) + "-01");
  const [keys, usage, keyUsage, profile, health] = await Promise.all([
    db.apiKey.findMany({ where: { userId: user.id }, orderBy: [{ priority: "asc" }, { id: "asc" }] }),
    db.apiUsage.findMany({ where: { userId: user.id, day: { gte: monthStart } }, orderBy: { day: "asc" } }),
    db.keyUsage.groupBy({ by: ["keyId"], where: { key: { userId: user.id }, day: { gte: monthStart } }, _sum: { requests: true } }),
    db.profile.findUnique({ where: { userId: user.id } }),
    sourceHealth(),
  ]);

  // Optional AI review key: the one saved last (the worker uses the same rule)
  const aiKey = keys.filter((k) => AI_PROVIDERS.some((p) => p.id === k.provider) && k.model)
    .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())[0];
  const today = new Date().toISOString().slice(0, 10);
  const aiUsedToday = aiKey ? usage.filter((u) => u.provider === aiKey.provider && u.day.toISOString().slice(0, 10) === today)
    .reduce((n, u) => n + u.requests, 0) : 0;

  // Search keys, in the order the bot uses them (it switches to the next when one runs out)
  const now = new Date();
  const searchKeys: SearchKeyRow[] = keys.flatMap((k) => {
    const info = PROVIDERS.find((p) => p.id === k.provider);
    if (!info) return [];
    return [{
      id: k.id, provider: k.provider, providerName: info.name, logo: info.logo, last4: k.last4, label: k.label,
      name: k.label || `${info.name} ••••${k.last4}`, enabled: k.enabled, exhaustedUntil: k.exhaustedUntil, lastError: k.lastError,
      usedThisMonth: keyUsage.find((u) => u.keyId === k.id)?._sum.requests ?? 0, monthlyFree: info.monthlyFree,
      added: fmtDay(k.createdAt), lastUsed: k.lastUsedAt ? fmtDay(k.lastUsedAt) : null,
    }];
  });
  const working = searchKeys.filter((k) => k.enabled && !(k.exhaustedUntil && k.exhaustedUntil > now));
  const roles = Array.isArray(profile?.roles) ? (profile.roles as Role[]).map((r) => r.search) : [];
  const searches = profile ? postQueries(profile.postsPhrases, roles, profile.postsAreas, profile.locations, (profile.postsVars ?? {}) as PostVars).length
    * Math.max(1, profile.postsSites.length) : 0;
  const { perMonth } = postsPlan(searches, profile?.postsEveryHours || 12, working.length);
  const used = searchKeys.reduce((n, k) => n + k.usedThisMonth, 0);
  const limit = searchKeys.filter((k) => k.enabled).reduce((n, k) => n + k.monthlyFree, 0);
  const byDay = new Map<string, number>();
  for (const u of usage.filter((u) => PROVIDERS.some((p) => p.id === u.provider))) {
    const day = u.day.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + u.requests);
  }
  const postsOn = !!profile?.postsEnabled && searchKeys.length > 0;

  const status = [
    { label: "LinkedIn posts", value: postsOn ? "On" : !searchKeys.length ? "Off · no key" : "Off", ok: postsOn, href: "/posts?tab=settings" },
    { label: "Search keys", value: searchKeys.length ? `${working.length} of ${searchKeys.length} working` : "None yet", ok: working.length > 0, href: "/keys" },
    { label: "This month", value: searchKeys.length ? `${used.toLocaleString()} of ${limit.toLocaleString()} searches` : "—", ok: searchKeys.length > 0 && used < limit * 0.9, href: "/keys?tab=usage" },
  ];

  return (
    <>
      <PageHeader
        title="API keys & usage"
        description={tab.description}
        tabs={TABS.map((t) => ({ href: `/keys?tab=${t.key}`, label: t.label, icon: t.icon, active: t.key === tab.key }))}
      />

      {(tab.key === "key" || tab.key === "usage") && <div className="card mb-8 grid max-w-5xl overflow-hidden sm:grid-cols-3">
        {status.map((s, i) => (
          <Link key={s.label} href={s.href}
            className={`min-w-0 px-4 py-3.5 transition hover:bg-[#0f0f0f] ${i > 0 ? "border-t border-border sm:border-l sm:border-t-0" : ""}`}>
            <span className="block text-xs text-muted">{s.label}</span>
            <span className="mt-1 flex items-center gap-2 text-sm font-medium">
              <span className={`h-2 w-2 shrink-0 rounded-full ${s.ok ? "bg-good" : "bg-border-strong"}`} aria-hidden />
              <span className="truncate tabular-nums">{s.value}</span>
            </span>
          </Link>
        ))}
      </div>}

      <div className="max-w-5xl">
        {tab.key === "key" && (
          <>
            {searchKeys.length ? (
              <>
                <Section id="key" title="Your search keys"
                  description="Used from the top. When a key runs out, the bot switches to the next one, even in the middle of a search."
                  info={<>
                    <p>Add keys from several Tavily or Brave accounts: each brings its own free searches, and they all count for your one Job Radar account.</p>
                    <p className="mt-2"><b>Turn off</b> a key to keep it but not use it. A key the provider says is <b>used up</b> is skipped for a day, then tried again (free plans reset on different dates). Keys are stored encrypted; only the last 4 characters are shown.</p>
                  </>}
                  footer={profile?.postsEnabled
                    ? <>Your searches use about <b className="text-text">{perMonth.toLocaleString()}</b> of your {limit.toLocaleString()} free searches a month. <Link href="/posts?tab=settings" className="text-text underline">Change them</Link></>
                    : <>Post searches are turned off. <Link href="/posts?tab=settings" className="text-text underline">Turn them on</Link></>}>
                  <SearchKeyList keys={searchKeys} now={now} />
                </Section>
                {searchKeys.length < 10 && (
                  <Section id="add-key" title="Add another key (optional)"
                    description="From another Tavily or Brave account. More keys, more free searches, more posts with an HR email or phone.">
                    <KeySetup providers={PROVIDERS} withLabel providerInfo="Each key is used in turn, after the ones above it." />
                  </Section>
                )}
              </>
            ) : (
              <Section id="key" title="Get a free search key" description="Takes about 2 minutes. You can add more keys later."
                info="Job sites don't list “we're hiring” posts. A search service finds them on LinkedIn for you, and it needs a key from your own free account."
                footer="Your key is tested with one search, then saved encrypted. It's never shown again.">
                <KeySetup providers={PROVIDERS} withLabel />
              </Section>
            )}
          </>
        )}

        {tab.key === "ai" && (
          <AiReview aiKey={aiKey} usedToday={aiUsedToday} />
        )}

        {tab.key === "usage" && (
          <Section id="usage" title="Searches this month"
            info="Counted by the bot each time it searches. The provider's own dashboard has the exact number; this is close."
            footer={searchKeys.length ? <>Free plans reset each month; the provider&apos;s own dashboard has the exact count.</> : undefined}>
            {searchKeys.length ? (
              <>
                <div className="space-y-5">
                  {searchKeys.map((k) => <Meter key={k.id} used={k.usedThisMonth} limit={k.monthlyFree} label={`${k.name} searches`} />)}
                </div>
                <div className="mt-8">
                  <p className="mb-3 text-sm font-medium">Per day, last 14 days</p>
                  <DailyBars title="Searches per day" data={lastDays(14).map((day) => ({ day, value: byDay.get(day) ?? 0 }))} />
                </div>
              </>
            ) : (
              <p className="text-sm text-muted">No key yet, so nothing has been searched. <Link href="/keys" className="text-text underline">Add a free key</Link></p>
            )}
          </Section>
        )}

        {tab.key === "sites" && <SourceHealth health={health} />}
      </div>
    </>
  );
}

const AI_INFO = "Groq, Gemini and OpenRouter have free plans: start with Groq. Claude and OpenAI are paid by use. You only need one.";

/** The AI review tab: the saved key (model, today's use) or the setup to add one. */
function AiReview({ aiKey, usedToday }: {
  aiKey: { provider: string; last4: string; model: string | null; createdAt: Date; lastUsedAt: Date | null } | undefined;
  usedToday: number;
}) {
  const provider = AI_PROVIDERS.find((p) => p.id === aiKey?.provider);
  return (
    <>
      <Section id="ai" title={aiKey ? "Your AI key" : "Add an AI key (optional)"}
        description={aiKey ? undefined : "Matching works without it. With a key, an AI also reads your top matches and explains each fit."}
        info="After the free matching, the AI reads the best new jobs (five per request) and judges the real fit: the kind of work, the years and seniority asked, and skills you're missing. That's blended into the score, and its note shows in each job's details. Each job is read once."
        footer={provider?.privacy ?? "Your profile (job types, skills, experience, notes) and the job posts are sent to the provider you pick. Your key is stored encrypted."}>
        {aiKey && provider ? (
          <>
            <SavedKey providers={AI_PROVIDERS} save={saveAiKey} removeAction={deleteKey} providerInfo={AI_INFO}
              saved={{ provider: provider.id, last4: aiKey.last4, model: aiKey.model, added: fmtDay(aiKey.createdAt),
                lastUsed: aiKey.lastUsedAt ? fmtDay(aiKey.lastUsedAt) : null }} />
            <div className="mt-6">
              <Meter used={usedToday} limit={provider.perDay} label="Requests today (5 jobs each)" />
            </div>
          </>
        ) : (
          <KeySetup providers={AI_PROVIDERS} save={saveAiKey} providerInfo={AI_INFO} />
        )}
      </Section>
    </>
  );
}
