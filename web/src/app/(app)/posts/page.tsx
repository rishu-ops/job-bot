import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { jobRowSelect, toJobRows } from "@/lib/data";
import { newestFirst, postedAt } from "@/lib/posts";
import { requireUser } from "@/lib/session";
import { PostList } from "./post-list";

const PAGE_SIZE = 20;
const WINDOWS = [
  { key: "all", label: "Any time", hours: 0 },
  { key: "24h", label: "Last 24 hours", hours: 24 },
  { key: "3d", label: "Last 3 days", hours: 72 },
  { key: "7d", label: "Last week", hours: 168 },
] as const;

export default async function PostsPage({ searchParams }: PageProps<"/posts">) {
  const user = await requireUser();
  const sp = await searchParams;
  const filtered = sp.tab === "filtered";
  const win = WINDOWS.find((w) => w.key === sp.when) ?? WINDOWS[0];
  const page = Math.max(1, Number(sp.page) || 1);

  const isPost = { links: { some: { source: "linkedin_post" } } } satisfies Prisma.JobWhereInput;
  const where: Prisma.UserJobWhereInput = {
    userId: user.id,
    status: filtered ? "rejected" : { not: "rejected" },
    job: isPost,
  };
  // Exact post times come from the post links, so order and filter a light list here, then load one page
  const [light, matchCount, filteredCount, profile, key] = await Promise.all([
    db.userJob.findMany({
      where,
      orderBy: [{ job: { datePosted: { sort: "desc", nulls: "last" } } }, { createdAt: "desc" }],
      take: 600,
      select: {
        id: true,
        createdAt: true,
        job: { select: { links: { where: { source: "linkedin_post" }, select: { url: true }, take: 1 } } },
      },
    }),
    db.userJob.count({ where: { userId: user.id, status: { not: "rejected" }, job: isPost } }),
    db.userJob.count({ where: { userId: user.id, status: "rejected", job: isPost } }),
    db.profile.findUnique({ where: { userId: user.id }, select: { postsEnabled: true, postsLastRunAt: true } }),
    db.apiKey.findFirst({ where: { userId: user.id, provider: { in: ["tavily", "brave"] } }, select: { provider: true } }),
  ]);

  const timed = newestFirst(
    light.map((r) => ({ id: r.id, at: (r.job.links[0] && postedAt(r.job.links[0].url)) || r.createdAt })),
    win.hours,
  );
  const pageIds = timed.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rows = await db.userJob.findMany({ where: { id: { in: pageIds.map((r) => r.id) } }, select: jobRowSelect });
  const byId = new Map(toJobRows(rows).map((r) => [r.id, r]));
  const posts = pageIds.flatMap((r) => {
    const row = byId.get(r.id);
    return row ? [{ ...row, postedAt: r.at.toISOString() }] : [];
  });

  const href = (params: Record<string, string | number>) => {
    const all: Record<string, string | number> = { tab: filtered ? "filtered" : "", when: win.key === "all" ? "" : win.key, ...params };
    const qs = new URLSearchParams(
      Object.entries(all).filter(([k, v]) => v !== "" && !(k === "page" && Number(v) === 1)).map(([k, v]) => [k, String(v)]),
    );
    return `/posts${qs.size ? `?${qs}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="LinkedIn posts"
        description="“We're hiring” posts from LinkedIn that match your profile, newest first. Contact the poster directly."
        tabs={[
          { href: href({ tab: "", page: 1 }), label: "Matches", count: matchCount, active: !filtered },
          { href: href({ tab: "filtered", page: 1 }), label: "Filtered out", count: filteredCount, active: filtered },
        ]}
      />

      {(!profile?.postsEnabled || !key) && (
        <p className="mb-5 rounded-md border border-accent/30 bg-accent-soft px-4 py-2.5 text-sm text-accent">
          {!key ? (
            <>Add a free Tavily key under <Link href="/keys" className="underline">API keys</Link> to search LinkedIn posts.</>
          ) : (
            <>LinkedIn posts are turned off. Turn them on in your <Link href="/profile" className="underline">job profile</Link>.</>
          )}
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {WINDOWS.map((w) => (
          <Link key={w.key} href={href({ when: w.key === "all" ? "" : w.key, page: 1 })}
            aria-current={w.key === win.key ? "page" : undefined}
            className={`inline-flex h-8 items-center rounded-full border px-3.5 text-sm transition ${
              w.key === win.key ? "border-border-strong bg-surface-2 font-medium text-text" : "border-border text-muted hover:border-border-strong hover:text-text"
            }`}>
            {w.label}
          </Link>
        ))}
        {profile?.postsLastRunAt && (
          <span className="ml-auto text-xs text-muted">
            Last searched {profile.postsLastRunAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
          </span>
        )}
      </div>

      {posts.length === 0 ? (
        <div className="card p-10 text-center text-sm text-muted">
          {win.hours ? (
            <>No posts from the {win.label.toLowerCase()}. <Link href={href({ when: "", page: 1 })} className="text-accent hover:underline">Show all</Link></>
          ) : filtered ? (
            "Nothing filtered out."
          ) : (
            "No LinkedIn posts yet. They appear after the next search run."
          )}
        </div>
      ) : (
        <PostList posts={posts} filtered={filtered} />
      )}

      {timed.length > PAGE_SIZE && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted">
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, timed.length)} of {timed.length}
          </span>
          <div className="flex gap-2">
            {page > 1 && <Link href={href({ page: page - 1 })} className="btn-ghost py-1.5">Previous</Link>}
            {page * PAGE_SIZE < timed.length && <Link href={href({ page: page + 1 })} className="btn-ghost py-1.5">Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
