import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { SOURCE_NAMES } from "./types";

type RunSources = Record<string, { jobs?: number; errors?: number; lastError?: string }>;

/** How each job site did over the last few worker runs. */
export async function sourceHealth(runs = 8) {
  const recent = await db.run.findMany({ where: { kind: "search" }, orderBy: { startedAt: "desc" }, take: runs });
  const bySource = new Map<string, { jobs: number; runs: number; failed: number; lastError?: string }>();
  for (const run of recent) {
    for (const [source, s] of Object.entries((run.sources ?? {}) as RunSources)) {
      const row = bySource.get(source) ?? { jobs: 0, runs: 0, failed: 0 };
      row.jobs += s.jobs ?? 0;
      row.runs += 1;
      if (s.errors) {
        row.failed += 1;
        row.lastError ??= s.lastError;
      }
      bySource.set(source, row);
    }
  }
  return {
    lastRun: recent[0] ?? null,
    sources: [...bySource.entries()]
      .map(([source, r]) => ({ source, name: SOURCE_NAMES[source] ?? source, ...r }))
      .sort((a, b) => b.jobs - a.jobs),
  };
}

/** A job with an HR email or phone. Jobs abroad always pass: they have their own switch, and most are
 *  applied to on the job's page. */
export const HAS_CONTACT = {
  job: { OR: [{ emails: { not: "" } }, { phones: { not: "" } }, { abroad: { not: "" } }] },
} satisfies Prisma.UserJobWhereInput;

/** The user's jobs they get to see. With "Only jobs with an HR contact" the others are hidden everywhere
 *  (the bot still scores them, so switching back shows them again). Spread it in place of `userId`. */
export async function myJobs(userId: string): Promise<Prisma.UserJobWhereInput> {
  const profile = await db.profile.findUnique({ where: { userId }, select: { jobFocus: true } });
  return profile?.jobFocus === "contact" ? { userId, AND: [HAS_CONTACT] } : { userId };
}

/** Applications, replies and interviews per source, most replies first. `startups`: the emails to founders. */
export async function resultsBySource(userId: string) {
  const [jobs, startups] = await Promise.all([
    db.userJob.findMany({
      where: { userId, OR: [{ emailedAt: { not: null } }, { status: { in: ["applied", "interview", "offer"] } }] },
      select: { status: true, repliedAt: true, job: { select: { links: { select: { source: true }, orderBy: { id: "asc" }, take: 1 } } } },
    }),
    db.userStartup.findMany({ where: { userId, emailedAt: { not: null } }, select: { repliedAt: true } }),
  ]);
  const rows = new Map<string, { name: string; applied: number; replies: number; interviews: number }>();
  const add = (name: string, replied: boolean, interview: boolean) => {
    const r = rows.get(name) ?? { name, applied: 0, replies: 0, interviews: 0 };
    r.applied += 1;
    r.replies += replied || interview ? 1 : 0; // an interview means they answered
    r.interviews += interview ? 1 : 0;
    rows.set(name, r);
  };
  for (const j of jobs) {
    const source = j.job.links[0]?.source ?? "";
    add(SOURCE_NAMES[source] ?? (source || "Other"), !!j.repliedAt, ["interview", "offer"].includes(j.status));
  }
  for (const s of startups) add("Founders", !!s.repliedAt, false);
  return [...rows.values()].sort((a, b) => b.replies - a.replies || b.applied - a.applied);
}

export function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86400_000);
}

/** Last `days` days as YYYY-MM-DD strings, oldest first. */
export function lastDays(days: number): string[] {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (days - 1 - i));
    return d.toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
  });
}

/** Matching jobs (not filtered out) found for a user per day. `mine`: from myJobs(). */
export async function matchesPerDay(mine: Prisma.UserJobWhereInput, days = 14) {
  const since = new Date();
  since.setDate(since.getDate() - days);
  const rows = await db.userJob.findMany({
    where: { ...mine, status: { not: "rejected" }, createdAt: { gte: since } },
    select: { createdAt: true },
  });
  const counts = new Map<string, number>();
  for (const r of rows) {
    const day = r.createdAt.toLocaleDateString("en-CA");
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return lastDays(days).map((day) => ({ day, value: counts.get(day) ?? 0 }));
}

/** Fields the jobs table needs. Rows are sent to the browser, so keep this lean. */
export const jobRowSelect = {
  id: true,
  score: true,
  reason: true,
  flags: true,
  status: true,
  notes: true,
  emailedAt: true,
  emailedTo: true,
  repliedAt: true,
  feedback: true,
  feedbackReason: true,
  similarity: true,
  aiScore: true,
  aiVerdict: true,
  job: {
    select: {
      title: true,
      company: true,
      location: true,
      salary: true,
      datePosted: true,
      emails: true,
      phones: true,
      description: true,
      reposts: true,
      abroad: true,
      links: { select: { source: true, url: true } },
    },
  },
} satisfies Prisma.UserJobSelect;

/** Cap descriptions so a page of rows stays small. */
export function toJobRows<T extends { job: { description: string | null } }>(rows: T[]): T[] {
  return rows.map((r) => ({ ...r, job: { ...r.job, description: r.job.description?.slice(0, 6000) ?? null } }));
}
