import Link from "next/link";
import { Icon } from "@/components/icons";
import { JobTable } from "@/components/job-table";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/ui";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { jobRowSelect, myJobs, toJobRows } from "@/lib/data";
import { requireUser } from "@/lib/session";
import { JOB_TABS } from "@/lib/types";
import type { IconName } from "@/components/icons";

const TAB_ICONS: Record<string, IconName> = {
  matches: "sparkle", applied: "send", interview: "trophy", not_interested: "close", rejected: "filter",
};

const PAGE_SIZE = 30;

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = JOB_TABS.find((t) => t.key === sp.tab) ?? JOB_TABS[0];
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const abroad = sp.abroad === "1";
  const page = Math.max(1, Number(sp.page) || 1);
  const mine = await myJobs(user.id);
  const contactOnly = "AND" in mine;
  const profile = await db.profile.findUnique({ where: { userId: user.id }, select: { abroadRemote: true } });

  const where: Prisma.UserJobWhereInput = {
    ...mine,
    status: { in: [...tab.statuses] },
    ...((q || abroad) && {
      job: {
        ...(abroad && { abroad: { not: "" } }),
        ...(q && {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { company: { contains: q, mode: "insensitive" } },
            { location: { contains: q, mode: "insensitive" } },
          ],
        }),
      },
    }),
  };
  const [rows, total, counts] = await Promise.all([
    db.userJob.findMany({
      where,
      orderBy: tab.key === "matches" ? [{ createdAt: "desc" }, { score: "desc" }] : [{ updatedAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: jobRowSelect,
    }),
    db.userJob.count({ where }),
    db.userJob.groupBy({ by: ["status"], where: mine, _count: true }),
  ]);
  const countFor = (statuses: readonly string[]) =>
    counts.filter((c) => statuses.includes(c.status)).reduce((n, c) => n + c._count, 0);
  const href = (params: Record<string, string | number>) =>
    `/jobs?${new URLSearchParams({ tab: tab.key, ...(q && { q }), ...(abroad && { abroad: "1" }), ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <>
      <PageHeader
        title="Jobs"
        info={<>
          <p><b>Matches</b>: jobs that passed your filters and reached your minimum score.</p>
          <p className="mt-2"><b>Filtered out</b>: jobs that failed a filter (city, work mode, salary, a hidden word, too much experience) or scored too low. Check here if you think something was missed.</p>
          <p className="mt-2">Set a job&apos;s status to move it between tabs.</p>
        </>}
        description="Everything the bot found for you. Click a row for details; set a status to track applications."
        tabs={JOB_TABS.map((t) => ({
          href: `/jobs?tab=${t.key}`,
          label: t.label,
          icon: TAB_ICONS[t.key],
          count: countFor(t.statuses),
          active: t.key === tab.key,
        }))}
      />

      {contactOnly && (
        <Notice href="/profile#focus">Showing only jobs with an HR email or phone number{profile?.abroadRemote && ", and all jobs abroad"}. Change this in your job profile.</Notice>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form className="relative w-full sm:w-80">
          <input type="hidden" name="tab" value={tab.key} />
          {abroad && <input type="hidden" name="abroad" value="1" />}
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={q} placeholder="Search title, company, city" aria-label="Search jobs" className="input pl-9" />
        </form>
        {(profile?.abroadRemote || abroad) && (
          <Link href={abroad ? `/jobs?${new URLSearchParams({ tab: tab.key, ...(q && { q }) })}` : href({ abroad: 1 })}
            aria-current={abroad ? "true" : undefined} className={`btn-ghost h-9 px-3 text-sm ${abroad ? "border-border-strong text-text" : "text-muted"}`}>
            <Icon name={abroad ? "check" : "globe"} className="h-4 w-4" />Only jobs abroad
          </Link>
        )}
      </div>

      <div className="card overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">
            {q ? `No jobs match “${q}”.` : abroad ? "No jobs abroad here yet. New ones appear after the next search run." : "Nothing here yet. New matches appear after the next search run."}
          </div>
        ) : (
          <JobTable rows={toJobRows(rows)} />
        )}

        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
            <span className="text-muted">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex gap-2">
              {page > 1 && <Link href={href({ page: page - 1 })} className="btn-ghost py-1.5">Previous</Link>}
              {page * PAGE_SIZE < total && <Link href={href({ page: page + 1 })} className="btn-ghost py-1.5">Next</Link>}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
