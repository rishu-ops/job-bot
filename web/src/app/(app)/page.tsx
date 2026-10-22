import Link from "next/link";
import { Icon } from "@/components/icons";
import { DailyBars, Panel, Pipeline } from "@/components/charts";
import { JobTable } from "@/components/job-table";
import { PageHeader } from "@/components/page-header";
import { SourceHealth } from "@/components/source-health";
import { InsightCard, Notice, StatCard } from "@/components/ui";
import { db } from "@/lib/db";
import { daysAgo, jobRowSelect, matchesPerDay, sourceHealth, toJobRows } from "@/lib/data";
import { requireUser } from "@/lib/session";

export default async function DashboardPage() {
  const user = await requireUser();
  const weekAgo = daysAgo(7);
  const matched = { userId: user.id, status: { not: "rejected" } };

  const [profile, channel, counts, newThisWeek, newLastWeek, top, perDay, health, postsThisWeek] = await Promise.all([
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
  ]);
  const count = (...s: string[]) => counts.filter((c) => s.includes(c.status)).reduce((n, c) => n + c._count, 0);
  const applied = count("applied", "interview", "offer");

  return (
    <>
      <PageHeader
        title={`Welcome back, ${user.name.split(" ")[0]}!`}
        description="Here's what the bot has found for you."
        action={<Link href="/posts" className="btn-primary"><Icon name="megaphone" className="h-4 w-4" />LinkedIn posts</Link>}
      />

      {!channel && <Notice href="/notifications">Turn on phone notifications to get new jobs instantly.</Notice>}
      {profile?.paused && (
        <Notice tone="warn" href="/profile">▲ Your searches are paused. Un-pause them in your job profile.</Notice>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard icon="sparkle" label="New matches this week" value={newThisWeek} change={newThisWeek - newLastWeek}
          hint="vs last week" href="/jobs" />
        <StatCard icon="inbox" label="Waiting to apply" value={count("new", "notified")} href="/jobs?tab=matches" />
        <StatCard icon="send" label="Applied" value={count("applied")} href="/jobs?tab=applied" />
        <StatCard icon="trophy" label="Interviews & offers" value={count("interview", "offer")} href="/jobs?tab=interview" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Matching jobs per day"
          action={<span className="rounded-full border border-border px-3 py-1 text-xs text-muted">Last 14 days</span>}
          footer={{ href: "/jobs", label: "View all jobs" }}
        >
          <DailyBars title="Matching jobs found per day" data={perDay} />
        </Panel>
        <div className="grid gap-4">
          <InsightCard label="LinkedIn posts" href="/posts" progress={Math.min(1, postsThisWeek / Math.max(1, newThisWeek))}>
            <span className="rounded-full border-2 border-white/80 px-2">{postsThisWeek}</span> hiring{" "}
            {postsThisWeek === 1 ? "post" : "posts"} matched you this week. Contact the posters directly.
          </InsightCard>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Application pipeline" footer={{ href: "/jobs?tab=applied", label: "Track applications" }}>
          <Pipeline
            stages={[
              { label: "Matched", value: count("new", "notified", "not_interested") + applied, href: "/jobs?tab=matches" },
              { label: "Applied", value: applied, href: "/jobs?tab=applied" },
              { label: "Interview", value: count("interview", "offer"), href: "/jobs?tab=interview" },
              { label: "Offer", value: count("offer"), href: "/jobs?tab=interview" },
            ]}
          />
        </Panel>

        <Panel className="lg:col-span-2" title="Top matches this week" footer={{ href: "/jobs", label: "View all matches" }}>
        {top.length ? (
          <div className="-mx-5 -mb-5 border-t border-border">
            <JobTable rows={toJobRows(top)} />
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted">No matches this week yet.</p>
        )}
      </Panel>
      </div>

      <SourceHealth health={health} />
    </>
  );
}
