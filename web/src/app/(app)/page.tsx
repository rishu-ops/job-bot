import Link from "next/link";
import { DailyBars, Panel, Pipeline, StatTile } from "@/components/charts";
import { JobTable } from "@/components/job-table";
import { PageHeader } from "@/components/page-header";
import { SourceHealth } from "@/components/source-health";
import { db } from "@/lib/db";
import { daysAgo, jobRowSelect, matchesPerDay, sourceHealth, toJobRows } from "@/lib/data";
import { requireUser } from "@/lib/session";

export default async function DashboardPage() {
  const user = await requireUser();
  const weekAgo = daysAgo(7);
  const matched = { userId: user.id, status: { not: "rejected" } };

  const [profile, channel, counts, newThisWeek, newLastWeek, top, perDay, health] = await Promise.all([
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
  ]);
  const count = (...s: string[]) => counts.filter((c) => s.includes(c.status)).reduce((n, c) => n + c._count, 0);
  const applied = count("applied", "interview", "offer");

  return (
    <>
      <PageHeader title="Dashboard" description={<>Hi {user.name.split(" ")[0]} 👋 Here&apos;s what the bot has found for you.</>} />

      {!channel && (
        <Link href="/notifications" className="mb-5 flex items-center justify-between rounded-lg border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-accent hover:brightness-110">
          <span>Turn on phone notifications to get new jobs instantly.</span>
          <span aria-hidden>→</span>
        </Link>
      )}
      {profile?.paused && (
        <p className="mb-5 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
          ▲ Your searches are paused. Un-pause them in your <Link href="/profile" className="underline">job profile</Link>.
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="New matches this week" value={newThisWeek} delta={{ change: newThisWeek - newLastWeek, period: "last week" }} />
        <StatTile label="Waiting to apply" value={count("new", "notified")} />
        <StatTile label="Applied" value={count("applied")} />
        <StatTile label="Interviews & offers" value={count("interview", "offer")} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Matching jobs found per day"
          action={<span className="rounded-md border border-border px-2.5 py-1 text-xs text-muted">Last 14 days</span>}
          footer={{ href: "/jobs", label: "View all jobs" }}
        >
          <DailyBars title="Matching jobs found per day" data={perDay} />
        </Panel>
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
      </div>

      <Panel className="mt-5" title="Top matches this week" footer={{ href: "/jobs", label: "View all matches" }}>
        {top.length ? (
          <div className="-mx-5 -mb-5 border-t border-border">
            <JobTable rows={toJobRows(top)} />
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted">No matches this week yet.</p>
        )}
      </Panel>

      <SourceHealth health={health} />
    </>
  );
}
