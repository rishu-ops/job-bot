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
  const [keys, usage, profile, health] = await Promise.all([
    db.apiKey.findMany({ where: { userId: user.id } }),
    db.apiUsage.findMany({ where: { userId: user.id, day: { gte: monthStart } }, orderBy: { day: "asc" } }),
    db.profile.findUnique({ where: { userId: user.id } }),
    sourceHealth(),
  ]);

  // Optional AI review key: the one saved last (the worker uses the same rule)
  const aiKey = keys.filter((k) => AI_PROVIDERS.some((p) => p.id === k.provider) && k.model)
    .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())[0];
  const today = new Date().toISOString().slice(0, 10);
  const aiUsedToday = aiKey ? usage.filter((u) => u.provider === aiKey.provider && u.day.toISOString().slice(0, 10) === today)
    .reduce((n, u) => n + u.requests, 0) : 0;

  // Search keys, Tavily first: the worker uses every one saved, each within its own free plan
  const searchKeys = PROVIDERS.flatMap((p) => keys.filter((k) => k.provider === p.id).map((k) => ({ ...k, info: p })));
  const missing = PROVIDERS.filter((p) => !searchKeys.some((k) => k.provider === p.id));
  const roles = Array.isArray(profile?.roles) ? (profile.roles as Role[]).map((r) => r.search) : [];
  const searches = profile ? postQueries(profile.postsPhrases, roles, profile.postsAreas, profile.locations, (profile.postsVars ?? {}) as PostVars).length : 0;
  const { perMonth } = postsPlan(searches, profile?.postsEveryHours || 12, searchKeys.length);
  const usedBy = (provider: string) => usage.filter((u) => u.provider === provider).reduce((n, u) => n + u.requests, 0);
  const used = searchKeys.reduce((n, k) => n + usedBy(k.provider), 0);
  const limit = searchKeys.reduce((n, k) => n + k.info.monthlyFree, 0);
  const byDay = new Map<string, number>();
  for (const u of usage.filter((u) => searchKeys.some((k) => k.provider === u.provider))) {
    const day = u.day.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + u.requests);
  }
  const postsOn = !!profile?.postsEnabled && searchKeys.length > 0;

  const status = [
    { label: "LinkedIn posts", value: postsOn ? "On" : !searchKeys.length ? "Off · no key" : "Off", ok: postsOn, href: "/posts?tab=settings" },
    { label: searchKeys.length > 1 ? "Search keys" : "Search key", value: searchKeys.length ? searchKeys.map((k) => `${k.info.name} ••••${k.last4}`).join(" + ") : "None yet", ok: searchKeys.length > 0, href: "/keys" },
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
                <Section id="key" title={searchKeys.length > 1 ? "Your search keys" : "Your search key"}
                  info="The bot uses these keys to search for LinkedIn posts after each run, each within its own free plan. Only the last 4 characters are kept readable; keys are stored encrypted."
                  footer={profile?.postsEnabled
                    ? <>Your search phrases use about <b className="text-text">{perMonth.toLocaleString()}</b> of your {limit.toLocaleString()} free searches a month. <Link href="/posts?tab=settings" className="text-text underline">Change them</Link></>
                    : <>LinkedIn posts are turned off. <Link href="/posts?tab=settings" className="text-text underline">Turn them on</Link></>}>
                  <div className="space-y-3">
                    {searchKeys.map((k) => (
                      <SavedKey key={k.provider} providers={[k.info]} removeAction={deleteKey}
                        saved={{ provider: k.info.id, last4: k.last4, added: fmtDay(k.createdAt), lastUsed: k.lastUsedAt ? fmtDay(k.lastUsedAt) : null }} />
                    ))}
                  </div>
                </Section>
                {missing.length > 0 && (
                  <Section id="second-key" title="Add a second key (optional)"
                    description={`Twice the free searches: about ${(limit + missing[0].monthlyFree).toLocaleString()} a month. More searches find more posts with an HR email or phone.`}
                    info="Each search finds a slightly different set of posts, so more searches mean more posts. The bot uses both keys on every run and keeps each within its own free plan.">
                    <KeySetup providers={missing} providerInfo="The bot uses this key together with the one you saved." />
                  </Section>
                )}
              </>
            ) : (
              <Section id="key" title="Get a free search key" description="Takes about 2 minutes. You only need one key."
                info="Job sites don't list “we're hiring” posts. A search service finds them on LinkedIn for you, and it needs a key from your own free account."
                footer="Your key is tested with one search, then saved encrypted. It's never shown again.">
                <KeySetup providers={PROVIDERS} />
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
            footer={searchKeys.length ? <>Free plans reset on the 1st. {searchKeys.map((k, i) => (
              <span key={k.provider}>{i > 0 && " · "}<a href={k.info.signup} target="_blank" rel="noreferrer" className="text-text underline">Open {k.info.name}</a></span>
            ))} for the exact count.</> : undefined}>
            {searchKeys.length ? (
              <>
                <div className="space-y-5">
                  {searchKeys.map((k) => <Meter key={k.provider} used={usedBy(k.provider)} limit={k.info.monthlyFree} label={`${k.info.name} searches`} />)}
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
