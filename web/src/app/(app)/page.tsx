import Link from "next/link";
import { DailyBars, Panel, Pipeline } from "@/components/charts";
import { JobTable } from "@/components/job-table";
import { PageHeader } from "@/components/page-header";
import { SourceHealth } from "@/components/source-health";
import { SetupChecklist, Suggestions } from "@/components/setup-checklist";
import { Notice, StatStrip } from "@/components/ui";
import { db } from "@/lib/db";
import { daysAgo, jobRowSelect, matchesPerDay, sourceHealth, toJobRows } from "@/lib/data";
import { getSetup } from "@/lib/setup";
import { requireUser } from "@/lib/session";

export default async function DashboardPage() {
  const user = await requireUser();
  const weekAgo = daysAgo(7);
  const matched = { userId: user.id, status: { not: "rejected" } };

  const [profile, channel, counts, newThisWeek, newLastWeek, top, perDay, health, postsThisWeek, setup, weekTop] = await Promise.all([
    db.profile.findUnique({ where: { userId: user.id }, select: { paused: true } }),
    db.notificationChannel.findFirst({ where: { userId: user.id, enabled: true } }),
    db.userJob.groupBy({ by: ["status"], where: { userId: user.id }, _count: true }),
    db.userJob.count({ where: { ...matched, createdAt: { gte: weekAgo } } }),
    db.userJob.count({ where: { ...matched, createdAt: { gte: daysAgo(14), lt: weekAgo } } }),
    db.userJob.findMany({
      where: { userId: user.id, status: { in: ["new", "notified"] }, createdAt: { gte: weekAgo } },
      orderBy: [{ score: "desc" }, { createdAt: "desc" }],
      take: 5,
      select: jobRowSelect,
    }),
    matchesPerDay(user.id),
    sourceHealth(),
    db.userJob.count({ where: { ...matched, createdAt: { gte: weekAgo }, job: { links: { some: { source: "linkedin_post" } } } } }),
    getSetup(user.id),
    // the week's 10 best matches, to see how many were right (thumbs up or acted on)
    db.userJob.findMany({
      where: { userId: user.id, createdAt: { gte: weekAgo }, status: { not: "rejected" } },
      orderBy: { score: "desc" }, take: 10, select: { feedback: true, status: true },
    }),
  ]);
  const rated = weekTop.filter((j) => j.feedback || ["applied", "interview", "offer", "not_interested"].includes(j.status));
  const right = weekTop.filter((j) => j.feedback === "up" || ["applied", "interview", "offer"].includes(j.status)).length;
  const count = (...s: string[]) => counts.filter((c) => s.includes(c.status)).reduce((n, c) => n + c._count, 0);
  const applied = count("applied", "interview", "offer");

  return (
    <>
      <PageHeader
        title="Overview"
        description={health.lastRun
          ? `Last search ${health.lastRun.startedAt.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. The bot searches 3 times a day: 9 AM, 3 PM and 9 PM.`
          : "No search has run yet. The bot searches 3 times a day: 9 AM, 3 PM and 9 PM."}
      />

      {setup.show && <SetupChecklist setup={setup} />}
      <Suggestions tips={setup.tips} />
      {!setup.show && !channel && <Notice href="/notifications">Turn on phone notifications to get new jobs instantly.</Notice>}
      {profile?.paused && (
        <Notice tone="warn" href="/notifications#alerts">Your searches are paused. Turn them back on under Notifications.</Notice>
      )}

      <StatStrip stats={[
        { label: "New matches this week", value: newThisWeek, change: newThisWeek - newLastWeek, period: "vs last week", href: "/jobs",
          info: "Jobs found in the last 7 days that passed your filters and reached your minimum score." },
        { label: "Waiting to apply", value: count("new", "notified"), href: "/jobs?tab=matches",
          info: "Matches you haven't marked yet. Set a job to Applied or Not interested to move it out." },
        { label: "Applied", value: count("applied"), href: "/jobs?tab=applied",
          info: "Jobs you marked Applied, or that auto-send emailed HR about." },
        { label: "Interviews & offers", value: count("interview", "offer"), href: "/jobs?tab=interview",
          info: "Jobs you marked Interview or Offer. Keep them updated to track your progress." },
      ]} />

      <Link href="/jobs" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-4 py-3 text-sm transition hover:border-border-strong">
        <span className="font-medium">Match accuracy</span>
        {rated.length ? (
          <span className="text-muted"><b className="font-semibold text-text tabular-nums">{right} of {rated.length}</b> rated top matches this week were right for you.</span>
        ) : (
          <span className="text-muted">Rate your top matches with 👍 or 👎 and the bot learns what you want.</span>
        )}
        <span className="ml-auto text-xs text-muted">Rate jobs →</span>
      </Link>

      <div className="mt-8">
        <Panel
          title="Matching jobs per day"
          info="How many new matches each search day brought, for the last 14 days. The tallest day is labelled."
          action={<span className="text-xs text-muted">
            Last 14 days · <Link href="/posts" className="text-text hover:underline">{postsThisWeek} from LinkedIn posts</Link> this week
          </span>}
          footer={{ href: "/jobs", label: "View all jobs" }}
        >
          <DailyBars title="Matching jobs found per day" data={perDay} />
        </Panel>
      </div>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
        <Panel title="Application pipeline"
          info="Your matches as a funnel: how many you applied to, then got interviews and offers for. The % is the share of all matches." footer={{ href: "/jobs?tab=applied", label: "Track applications" }}>
          <Pipeline
            stages={[
              { label: "Matched", value: count("new", "notified", "not_interested") + applied, href: "/jobs?tab=matches" },
              { label: "Applied", value: applied, href: "/jobs?tab=applied" },
              { label: "Interview", value: count("interview", "offer"), href: "/jobs?tab=interview" },
              { label: "Offer", value: count("offer"), href: "/jobs?tab=interview" },
            ]}
          />
        </Panel>

        <Panel className="lg:col-span-2" title="Top matches this week" info={<>Every job gets 0–100 points: up to <b>40</b> for the title matching your job types, <b>40</b> for how many of your skills it mentions and <b>20</b> for experience. Each ⚠ warning takes 8 points off.</>} footer={{ href: "/jobs", label: "View all matches" }} flush>
          {top.length ? (
            <JobTable rows={toJobRows(top)} />
          ) : (
            <p className="p-10 text-center text-sm text-muted">No matches this week yet.</p>
          )}
        </Panel>
      </div>

      <SourceHealth health={health} />
    </>
  );
}
