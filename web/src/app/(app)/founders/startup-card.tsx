"use client";

import { useTransition } from "react";
import { EmailComposer } from "@/components/email-composer";
import { Icon } from "@/components/icons";
import { ReplyButton } from "@/components/reply-button";
import { draftFounderEmail, sendFounderEmail, skipStartup } from "../email/actions";

type Row = {
  id: number;
  reason: string;
  status: string;
  emailedAt: Date | null;
  emailedTo: string | null;
  repliedAt: Date | null;
  startup: { name: string; website: string; oneLiner: string; batch: string; slug: string; email: string; emailPage: string };
};

/** One startup: what it does, why it was suggested, where its email comes from, and the email to write. */
export function StartupCard({ row }: { row: Row }) {
  const [pending, start] = useTransition();
  const s = row.startup;
  return (
    <li className="card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-sm font-semibold uppercase" aria-hidden>{s.name.trim()[0] ?? "?"}</span>
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 font-medium">{s.name}<span className="badge">YC {s.batch}</span></h2>
          <p className="mt-0.5 text-sm text-muted">{s.oneLiner}</p>
        </div>
        {row.status !== "sent" && (
          <button type="button" disabled={pending} onClick={() => start(() => skipStartup(row.id, row.status !== "skipped"))}
            className="btn-ghost h-8 shrink-0 px-3 text-xs">{row.status === "skipped" ? "Bring back" : "Skip"}</button>
        )}
      </div>
      <p className="mt-3 text-sm">{row.reason}</p>
      <p className="mb-4 mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <a href={s.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-text"><Icon name="globe" className="h-3.5 w-3.5" />Website</a>
        <a href={`https://www.ycombinator.com/companies/${s.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-text"><Icon name="external" className="h-3.5 w-3.5" />YC page</a>
        <a href={s.emailPage} target="_blank" rel="noreferrer" title="The page on their website with this address" className="inline-flex items-center gap-1.5 hover:text-text"><Icon name="mail" className="h-3.5 w-3.5" />{s.email}</a>
      </p>
      {row.status !== "skipped" && (
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <EmailComposer userJobId={row.id} emailedAt={row.emailedAt} emailedTo={row.emailedTo} loadDraft={draftFounderEmail} sendEmail={sendFounderEmail}
              label="Write the email" hint="Look at their website first, then replace the parts in square brackets." />
          </div>
          {row.status === "sent" && <ReplyButton kind="startup" id={row.id} replied={!!row.repliedAt} />}
        </div>
      )}
    </li>
  );
}
