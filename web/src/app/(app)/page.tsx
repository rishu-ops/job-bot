import Link from "next/link";
import { DailyBars, Panel } from "@/components/charts";
import { DetailGroup, DetailRail } from "@/components/detail-rail";
import { JobTable } from "@/components/job-table";
import { PageHeader } from "@/components/page-header";
import { SourceHealth } from "@/components/source-health";
import { SetupChecklist, Suggestions } from "@/components/setup-checklist";
import { Icon } from "@/components/icons";
import { Notice, StatStrip } from "@/components/ui";
import { db } from "@/lib/db";
import { daysAgo, jobRowSelect, matchesPerDay, myJobs, sourceHealth, toJobRows } from "@/lib/data";
import { POST_SOURCES } from "@/lib/posts";
import { getSetup } from "@/lib/setup";
import { requireUser } from "@/lib/session";
import { AI_PROVIDERS } from "@/lib/ai";
import type { Role } from "@/lib/types";

// The bot runs at these hours, India time (.github/workflows/bot.yml)
const RUN_HOURS = [9, 15, 21];

/** The next scheduled search, in words: "Today, 3 PM" or "Tomorrow, 9 AM" (`lower`: "today at 3 PM", for inside a sentence). */
function nextSearch(lower = false, now = new Date()) {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  const hour = ist.getUTCHours() + ist.getUTCMinutes() / 60;
  const next = RUN_HOURS.find((h) => h > hour);
  const h = next ?? RUN_HOURS[0];
  const day = next === undefined ? "Tomorrow" : "Today";
  const time = `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
  return lower ? `${day.toLowerCase()} at ${time}` : `${day}, ${time}`;
}

export default async function DashboardPage() {
  const user = await requireUser();
  const weekAgo = daysAgo(7);
  const mine = await myJobs(user.id);
  const matched = { ...mine, status: { not: "rejected" } };

  const monthStart = new Date(new Date().toISOString().slice(0, 7) + "-01");
  const [profile, channel, counts, newThisWeek, newLastWeek, top, perDay, health, postsThisWeek, setup, weekTop, mail, keys, usage] = await Promise.all([
    db.profile.findUnique({ where: { userId: user.id }, select: { paused: true, roles: true, locations: true, experienceYears: true, minScore: true, postsEnabled: true } }),
    db.notificationChannel.findFirst({ where: { userId: user.id, enabled: true } }),
    db.userJob.groupBy({ by: ["status"], where: mine, _count: true }),
    db.userJob.count({ where: { ...matched, createdAt: { gte: weekAgo } } }),
    db.userJob.count({ where: { ...matched, createdAt: { gte: daysAgo(14), lt: weekAgo } } }),
    db.userJob.findMany({
      where: { ...mine, status: { in: ["new", "notified"] }, createdAt: { gte: weekAgo } },
      orderBy: [{ score: "desc" }, { createdAt: "desc" }],
      take: 5,
      select: jobRowSelect,
    }),
    matchesPerDay(mine),
    sourceHealth(),
    db.userJob.count({ where: { ...matched, createdAt: { gte: weekAgo }, job: { links: { some: { source: { in: POST_SOURCES } } } } } }),
    getSetup(user.id),
    // the week's 10 best matches, to see how many were right (thumbs up or acted on)
    db.userJob.findMany({
      where: { ...mine, createdAt: { gte: weekAgo }, status: { not: "rejected" } },
      orderBy: { score: "desc" }, take: 10, select: { feedback: true, status: true },
    }),
    db.mailSettings.findUnique({ where: { userId: user.id }, select: { fromEmail: true, passwordEncrypted: true, autoSend: true, autoSendAbroad: true, autoMinScore: true } }),
    db.apiKey.findMany({ where: { userId: user.id }, orderBy: [{ priority: "asc" }, { id: "asc" }], select: { provider: true, last4: true, model: true, createdAt: true, enabled: true } }),
    db.apiUsage.groupBy({ by: ["provider"], where: { userId: user.id, day: { gte: monthStart } }, _sum: { requests: true } }),
  ]);
  const rated = weekTop.filter((j) => j.feedback || ["applied", "interview", "offer", "not_interested"].includes(j.status));
  const right = weekTop.filter((j) => j.feedback === "up" || ["applied", "interview", "offer"].includes(j.status)).length;
  const count = (...s: string[]) => counts.filter((c) => s.includes(c.status)).reduce((n, c) => n + c._count, 0);
  const applied = count("applied", "interview", "offer");

  const roles = (profile?.roles ?? []) as Role[];
  const main = roles.find((r) => r.main) ?? roles[0];
  const cities = (profile?.locations ?? []).filter((c) => c.toLowerCase() !== "remote");
  const remote = (profile?.locations ?? []).some((c) => c.toLowerCase() === "remote");
  const searchKeys = keys.filter((k) => (k.provider === "tavily" || k.provider === "brave") && k.enabled);
  const searchKey = searchKeys[0];
  const aiKey = keys.filter((k) => k.model && AI_PROVIDERS.some((p) => p.id === k.provider)).sort((a, b) => +b.createdAt - +a.createdAt)[0];
  const used = (p?: string) => usage.find((u) => u.provider === p)?._sum.requests ?? 0;
  const mailbox = !!mail?.fromEmail && !!mail.passwordEncrypted;
  const monthName = monthStart.toLocaleDateString("en-IN", { month: "short", day: "numeric" });

  return (
    <>
      <PageHeader
        title="Overview"
        description={health.lastRun
          ? `Last search ${health.lastRun.startedAt.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. Next one ${nextSearch(true)}.`
          : `No search has run yet. The first one is ${nextSearch(true)}.`}
        action={<Link href="/jobs" className="btn-ghost"><Icon name="briefcase" className="h-4 w-4" />All jobs</Link>}
      />

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_288px]">
        <div className="min-w-0">
          {setup.show && <SetupChecklist setup={setup} />}
          <Suggestions tips={setup.tips} />
          {profile?.paused && (
            <Notice tone="warn" href="/notifications#alerts">Your searches are paused. Turn them back on under Notifications.</Notice>
          )}

          <StatStrip stats={[
            { label: "New this week", value: newThisWeek, change: newThisWeek - newLastWeek, period: "vs last week", href: "/jobs",
              info: "Jobs found in the last 7 days that passed your filters and reached your minimum score." },
            { label: "Waiting to apply", value: count("new", "notified"), href: "/jobs?tab=matches",
              info: "Matches you haven't marked yet. Set a job to Applied or Not interested to move it out." },
            { label: "Applied", value: count("applied"), href: "/jobs?tab=applied",
              info: "Jobs you marked Applied, or that auto-send emailed HR about." },
            { label: "Interviews & offers", value: count("interview", "offer"), href: "/jobs?tab=interview",
              info: "Jobs you marked Interview or Offer. Keep them updated to track your progress." },
          ]} />

          <Panel className="mt-6" title="Top matches this week" flush footer={{ href: "/jobs", label: "View all matches" }}
            info={<>Every job gets 0–100 points: up to <b>40</b> for the title matching your job types, <b>40</b> for how many of your skills it mentions and <b>20</b> for experience. Each ⚠ warning takes 8 points off.</>}
            action={<span className="text-xs text-muted">{rated.length ? <><b className="font-semibold text-text tabular-nums">{right} of {rated.length}</b> rated were right for you</> : "Rate them to teach the bot"}</span>}>
            {top.length ? (
              <JobTable rows={toJobRows(top)} />
            ) : (
              <p className="px-5 py-8 text-sm text-muted">No matches this week yet. New ones appear after the next search, {nextSearch(true)}.</p>
            )}
          </Panel>

          <Panel className="mt-6" title="Matching jobs per day"
            info="How many new matches each search day brought, for the last 14 days. The busiest day is in green and labelled."
            action={<span className="text-xs text-muted">
              Last 14 days · <Link href="/posts" className="text-text hover:underline">{postsThisWeek} from hiring posts</Link> this week
            </span>}>
            <DailyBars title="Matching jobs found per day" data={perDay} />
          </Panel>

          <SourceHealth health={health} />
        </div>

        <DetailRail>
          <DetailGroup title="Your search" rows={[
            { label: "Main job", value: main?.search ?? "None yet", href: "/profile", dim: !main },
            { label: "Job types", value: roles.length, href: "/profile" },
            { label: "Cities", value: cities.length ? `${cities.slice(0, 3).join(", ")}${cities.length > 3 ? ` +${cities.length - 3}` : ""}${remote ? " · Remote" : ""}` : remote ? "Remote only" : "None yet", href: "/profile" },
            { label: "Experience", value: `${profile?.experienceYears ?? 0} ${profile?.experienceYears === 1 ? "year" : "years"}`, href: "/profile?tab=skills" },
            { label: "Minimum score", value: `${profile?.minScore ?? 60}%`, href: "/notifications" },
            { label: "Next search", value: profile?.paused ? "Paused" : nextSearch(), dim: profile?.paused },
          ]} />
          <DetailGroup title="Applications" rows={[
            { label: "Matched", value: (count("new", "notified", "not_interested") + applied).toLocaleString(), href: "/jobs?tab=matches" },
            { label: "Applied", value: applied.toLocaleString(), href: "/jobs?tab=applied" },
            { label: "Interview", value: count("interview", "offer").toLocaleString(), href: "/jobs?tab=interview" },
            { label: "Offer", value: count("offer").toLocaleString(), href: "/jobs?tab=interview" },
          ]} />
          <DetailGroup title="Alerts & email" rows={[
            { label: "Phone alerts", value: channel ? "On" : "Off", href: "/notifications", dim: !channel },
            { label: "Mailbox", value: mailbox ? mail!.fromEmail! : "Not connected", href: "/email", dim: !mailbox },
            { label: "Auto-send", value: mailbox && (mail?.autoSend || mail?.autoSendAbroad) ? `On · ${mail.autoMinScore}%+` : "Off", href: "/email?tab=auto", dim: !(mailbox && (mail?.autoSend || mail?.autoSendAbroad)) },
          ]} />
          <DetailGroup title="Keys & usage" note={`Since ${monthName}`} rows={[
            { label: searchKeys.length > 1 ? "Search keys" : "Search key", value: searchKeys.length > 1 ? `${searchKeys.length} keys` : searchKey ? `${searchKey.provider === "tavily" ? "Tavily" : "Brave"} ••••${searchKey.last4}` : "None yet", href: "/keys", dim: !searchKey },
            { label: "Post searches", value: searchKey ? `${(used("tavily") + used("brave")).toLocaleString()} of ${(searchKeys.length * 1000).toLocaleString()}` : "—", href: "/keys?tab=usage", dim: !searchKey },
            { label: "Hiring posts", value: profile?.postsEnabled && searchKey ? "On" : "Off", href: "/posts?tab=settings", dim: !(profile?.postsEnabled && searchKey) },
            { label: "AI review", value: aiKey ? `${AI_PROVIDERS.find((p) => p.id === aiKey.provider)?.name} · ${used(aiKey.provider)} requests` : "Off", href: "/keys?tab=ai", dim: !aiKey },
          ]} />
        </DetailRail>
      </div>
    </>
  );
}
