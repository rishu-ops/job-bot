import Link from "next/link";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/ui";
import { daysAgo } from "@/lib/data";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { FOUNDERS_PER_DAY } from "@/lib/types";
import { StartupCard } from "./startup-card";

const TABS = [
  { key: "suggested", label: "To write to" },
  { key: "sent", label: "Sent" },
  { key: "skipped", label: "Skipped" },
] as const;

/** Startups that can hire someone in India, for the user to write to. Every email is checked and sent by the user. */
export default async function FoundersPage({ searchParams }: PageProps<"/founders">) {
  const user = await requireUser();
  const { tab: raw } = await searchParams;
  const tab = TABS.find((t) => t.key === raw) ?? TABS[0];
  const [profile, rows, counts, today] = await Promise.all([
    db.profile.findUnique({ where: { userId: user.id }, select: { abroadRemote: true } }),
    db.userStartup.findMany({
      where: { userId: user.id, status: tab.key },
      orderBy: tab.key === "sent" ? { emailedAt: "desc" } : [{ score: "desc" }, { id: "asc" }],
      take: 50,
      include: { startup: { select: { name: true, website: true, oneLiner: true, batch: true, slug: true, email: true, emailPage: true } } },
    }),
    db.userStartup.groupBy({ by: ["status"], where: { userId: user.id }, _count: true }),
    db.userStartup.count({ where: { userId: user.id, emailedAt: { gte: daysAgo(1) } } }),
  ]);

  return (
    <>
      <PageHeader
        title="Founders"
        info={<>
          <p>Small Y Combinator startups that hire remotely and can take someone in India. The email address is one they publish on their own website.</p>
          <p className="mt-2">Best first: hiring for your kind of job, fully remote, small team.</p>
          <p className="mt-2">The bot only writes the draft. You finish and send each email.</p>
        </>}
        description="Write to startups directly. One honest line about their product works better than ten copies of the same email."
        action={<span className="text-sm tabular-nums text-muted">{today} of {FOUNDERS_PER_DAY} sent in 24 hours</span>}
        tabs={TABS.map((t) => ({
          href: `/founders?tab=${t.key}`, label: t.label, active: t.key === tab.key,
          count: counts.find((c) => c.status === t.key)?._count ?? 0,
        }))}
      />
      {!profile?.abroadRemote && (
        <Notice tone="warn" href="/profile#abroad">Turn on “Find remote jobs at companies abroad” in your job profile to get startups here.</Notice>
      )}
      {rows.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-muted"><Icon name="send" className="h-5 w-5" /></span>
          <p className="text-sm font-medium">{tab.key === "suggested" ? "No startups to write to yet" : "Nothing here yet"}</p>
          <p className="max-w-sm text-sm text-muted">
            {tab.key === "suggested" ? "The bot adds some after each search. Reading all the startup websites takes about 3 days." : "Startups you email or skip are listed here."}
          </p>
        </div>
      ) : (
        <ul className="max-w-4xl space-y-3">
          {rows.map((r) => <StartupCard key={r.id} row={r} />)}
        </ul>
      )}
      {tab.key === "suggested" && rows.length > 0 && (
        <p className="mt-5 text-sm text-muted">
          Change the starting text under <Link href="/email?tab=founders" className="text-accent hover:underline">Email to HR → Founders</Link>.
        </p>
      )}
    </>
  );
}
