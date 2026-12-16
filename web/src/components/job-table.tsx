"use client";

import { useEffect, useRef, useState } from "react";
import { SOURCE_NAMES } from "@/lib/types";
import { EmailComposer } from "./email-composer";
import { ReplyButton } from "./reply-button";
import { FeedbackButtons } from "./feedback-buttons";
import { CopyButton } from "./copy-button";
import { Icon, type IconName } from "./icons";
import { InfoTip } from "./info-tip";
import { StatusSelect } from "./status-select";

export type JobRow = {
  id: number;
  score: number;
  reason: string;
  flags: string[];
  status: string;
  notes: string | null;
  emailedAt: Date | null;
  emailedTo: string | null;
  repliedAt: Date | null;
  feedback: string | null;
  feedbackReason: string | null;
  similarity: number | null;
  aiScore: number | null;
  /** { why, years, seniority, missing[], provider } from the user's optional AI key */
  aiVerdict: unknown;
  job: {
    title: string;
    company: string;
    location: string;
    salary: string;
    datePosted: Date | null;
    emails: string;
    phones: string;
    description: string | null;
    reposts: number;
    /** remote job abroad: open / unclear / closed to people in India; "" = a normal job */
    abroad: string;
    links: { source: string; url: string }[];
  };
};

export function scoreClass(score: number) {
  if (score >= 85) return "text-good";
  if (score >= 70) return "text-text";
  return "text-muted";
}

const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—");
const sourceName = (s: string) => SOURCE_NAMES[s] ?? s;
/** What the worker read in the post of a remote job abroad (jobbot/abroad.py). */
const ABROAD: Record<string, string> = {
  open: "Open to people in India",
  unclear: "Doesn't say if people in India can apply",
  closed: "Not open to people in India",
};
const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
/** Phones are stored as 10-digit Indian mobiles (jobbot/models.py find_phones). */
const whatsappLink = (phone: string) => `https://wa.me/91${phone.replace(/\D/g, "").slice(-10)}`;

/** Jobs as table rows; click a row to open its details (why it matched, warnings, HR contacts, apply links) in a modal. */
export function JobTable({ rows }: { rows: JobRow[] }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const selected = rows.find((r) => r.id === openId);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted">
            <th className="w-20 py-2.5 pl-4 pr-3 text-right font-normal"><span className="inline-flex items-center">Score<InfoTip side="left"><>Every job gets 0–100 points: up to <b>40</b> for the title matching your job types, <b>40</b> for how many of your skills it mentions and <b>20</b> for experience. Each ⚠ warning takes 8 points off.</></InfoTip></span></th>
            <th className="px-2 py-2.5 font-normal">Job</th>
            <th className="hidden px-2 py-2.5 font-normal md:table-cell">Location</th>
            <th className="hidden px-2 py-2.5 font-normal lg:table-cell">Source</th>
            <th className="hidden px-2 py-2.5 text-right font-normal lg:table-cell">Posted</th>
            <th className="px-2 py-2.5 font-normal"><span className="inline-flex items-center">Status<InfoTip side="right">
              <b>New</b>: just found. <b>Notified</b>: sent to your phone. Change it to <b>Applied</b>, <b>Interview</b> or <b>Offer</b> as you go, or <b>Not interested</b> to hide it.
            </InfoTip></span></th>
            <th className="hidden px-2 py-2.5 font-normal sm:table-cell"><span className="inline-flex items-center">Match?<InfoTip side="right">Tell the bot if this is a good match. It learns from your answers: jobs like your good matches rank higher, like the ones you turned down lower.</InfoTip></span></th>
            <th className="w-10 py-3 pr-3"><span className="sr-only">Details</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((uj) => {
            const j = uj.job;
            return (
              <tr key={uj.id} onClick={() => setOpenId(uj.id)} className="group cursor-pointer border-b border-border align-middle transition last:border-b-0 hover:bg-[#111]">
                <td className="py-3 pl-4 pr-3 text-right">
                  <span className={`text-sm font-semibold tabular-nums ${scoreClass(uj.score)}`} title="Match score">
                    {uj.score}<span className="text-xs font-normal text-muted">%</span>
                  </span>
                </td>
                {/* w-full + max-w-0: take the spare width and truncate long titles instead of widening the table */}
                <td className="w-full max-w-0 px-2 py-3">
                  <p className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{j.title}</span>
                    {j.abroad && <span className="badge shrink-0" title={ABROAD[j.abroad]}>Abroad</span>}
                    {uj.flags.length > 0 && (
                      <span className="shrink-0 text-warn" title={uj.flags.join("\n")}>
                        <Icon name="alert" className="h-3.5 w-3.5" />
                        <span className="sr-only"> {uj.flags.length} warning(s)</span>
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {j.company}
                    <span className="md:hidden">{j.location && ` · ${j.location}`}</span>
                  </p>
                </td>
                <td className="hidden max-w-48 truncate px-2 py-3 text-muted md:table-cell">{j.location || "—"}</td>
                <td className="hidden whitespace-nowrap px-2 py-3 text-muted lg:table-cell">
                  {j.links[0] ? sourceName(j.links[0].source) : "—"}
                  {j.links.length > 1 && <span className="badge ml-1.5">+{j.links.length - 1}</span>}
                </td>
                <td className="hidden whitespace-nowrap px-2 py-3 text-right tabular-nums text-muted lg:table-cell">{fmtDate(j.datePosted)}</td>
                <td className="whitespace-nowrap px-2 py-3" onClick={(e) => e.stopPropagation()}>
                  <StatusSelect id={uj.id} status={uj.status} />
                </td>
                <td className="hidden whitespace-nowrap px-2 py-3 sm:table-cell">
                  <FeedbackButtons id={uj.id} feedback={uj.feedback} reason={uj.feedbackReason} />
                </td>
                <td className="py-3 pr-3 text-right">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setOpenId(uj.id); }}
                    aria-label={`Show details for ${j.title}`}
                    className="rounded-md p-1 text-muted transition group-hover:text-text hover:bg-surface-2"
                  >
                    <Icon name="chevronRight" className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {selected && <JobModal uj={selected} onClose={() => setOpenId(null)} />}
    </div>
  );
}

/** Score reason from the worker: "[Role] skill, skill · 3+ yrs" (role and years optional). */
function parseReason(reason: string) {
  const m = reason.match(/^\[(.+?)\]\s*(.*)$/);
  const [rest, years] = (m ? m[2] : reason).split(" · ");
  const skills = /^(fresher role|no listed skills found)$/.test(rest) || !rest ? [] : rest.split(",").map((s) => s.trim()).filter(Boolean);
  return { role: m?.[1], skills, note: skills.length ? null : rest, years };
}

/** Job details in a native <dialog>: Esc, the close button or a click on the backdrop closes it. */
function JobModal({ uj, onClose }: { uj: JobRow; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // no close() on cleanup: it fires "close" asynchronously, which would shut the modal again under StrictMode
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  // keep the page behind still while the modal is open
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = before; };
  }, []);

  const j = uj.job;
  const why = parseReason(uj.reason);
  const emails = split(j.emails);
  const phones = split(j.phones);
  const sources = j.links.map((l) => sourceName(l.source)).filter((s, i, a) => a.indexOf(s) === i).join(", ");
  const company = encodeURIComponent(j.company);
  const meta: [IconName, string][] = (
    [
      ["calendar", j.datePosted ? `Posted ${fmtDate(j.datePosted)}` : ""],
      ["globe", sources && `Seen on ${sources}`],
      ["wallet", j.salary],
      ["laptop", ABROAD[j.abroad] ?? ""],
    ] as [IconName, string][]
  ).filter(([, v]) => v);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby={`job-${uj.id}-title`}
      className="m-auto max-h-[88vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-border-strong bg-surface p-0 text-text shadow-2xl shadow-black backdrop:bg-black/70 open:flex open:flex-col"
    >
      {/* header */}
      <div className="flex items-start gap-3 p-5 pb-4 sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 id={`job-${uj.id}-title`} className="text-lg font-semibold leading-snug tracking-tight">{j.title}</h2>
          <p className="mt-1 text-sm text-muted">{j.company}{j.location && <> · {j.location}</>}</p>
        </div>
        <span className="mt-0.5 shrink-0 text-right leading-tight" title="Match score">
          <span className={`block text-lg font-semibold tabular-nums ${scoreClass(uj.score)}`}>{uj.score}%</span>
          <span className="block text-xs text-muted">match</span>
        </span>
        <button type="button" onClick={onClose} aria-label="Close" autoFocus
          className="-mr-1.5 -mt-0.5 rounded-md p-1 text-muted transition hover:bg-surface-2 hover:text-text">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      {/* body: the only part that scrolls, and it never scrolls the page behind */}
      <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">
        {meta.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted">
            {meta.map(([icon, v]) => (
              <li key={icon} className="inline-flex items-center gap-1.5"><Icon name={icon} className="h-3.5 w-3.5" />{v}</li>
            ))}
          </ul>
        )}

        <div className="flex items-center gap-3 rounded-lg border border-border bg-bg px-3.5 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-sm font-semibold uppercase">
            {j.company.trim()[0] ?? "?"}
          </span>
          <p className="min-w-0 flex-1 truncate text-sm font-medium">{j.company}</p>
          <a href={`https://www.google.com/search?q=${company}+official+website`} target="_blank" rel="noreferrer"
            className="btn-ghost h-8 px-2.5 text-xs">
            <Icon name="globe" className="h-3.5 w-3.5" />Website
          </a>
          <a href={`https://www.linkedin.com/search/results/companies/?keywords=${company}`} target="_blank" rel="noreferrer"
            className="btn-ghost h-8 px-2.5 text-xs">
            LinkedIn<Icon name="external" className="h-3 w-3" />
          </a>
        </div>

        <section>
          <h3 className="mb-2 flex items-center text-sm font-medium">Why it matched<InfoTip side="left">The job type it matched (blue), your skills found in the post, and the experience it asks for. Every job gets 0–100 points: up to <b>40</b> for the title matching your job types, <b>40</b> for how many of your skills it mentions and <b>20</b> for experience. Each ⚠ warning takes 8 points off.</InfoTip></h3>
          <p className="flex flex-wrap items-center gap-1.5 text-sm">
            {why.role && <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">{why.role}</span>}
            {why.skills.map((s) => (
              <span key={s} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs">{s}</span>
            ))}
            {why.note && <span className="text-muted">{why.note}</span>}
            {why.years && <span className="text-xs text-muted">· {why.years} experience</span>}
          </p>
        </section>

        <AiVerdict uj={uj} />

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3.5 py-3">
          <span className="text-sm">Is this a good match for you?</span>
          <FeedbackButtons id={uj.id} feedback={uj.feedback} reason={uj.feedbackReason} size="lg" />
        </section>

        {uj.flags.length > 0 && (
          <ul className="space-y-1.5">
            {uj.flags.map((f) => (
              <li key={f} className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
                <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
                <span><span className="sr-only">Warning: </span>{f}</span>
              </li>
            ))}
          </ul>
        )}

        {(emails.length > 0 || phones.length > 0) && (
          <section>
            <h3 className="mb-2 text-sm font-medium">HR contact</h3>
            <ul className="space-y-1.5">
              {[...emails.map((e) => ["mail", e, `mailto:${e}`] as const), ...phones.map((p) => ["phone", p, `tel:${p}`] as const)].map(([icon, v, href]) => (
                <li key={v} className="flex items-center gap-2.5 text-sm">
                  <Icon name={icon} className="h-4 w-4 shrink-0 text-muted" />
                  <a href={href} className="min-w-0 truncate hover:underline">{v}</a>
                  <CopyButton text={v} />
                  {icon === "phone" && (
                    <a href={whatsappLink(v)} target="_blank" rel="noreferrer" className="text-accent hover:underline">WhatsApp</a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {emails.length > 0 && <EmailComposer userJobId={uj.id} emailedAt={uj.emailedAt} emailedTo={uj.emailedTo} />}

        {(uj.emailedAt || ["applied", "interview", "offer"].includes(uj.status)) && <ReplyButton kind="job" id={uj.id} replied={!!uj.repliedAt} />}

        {j.description && (
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted hover:text-text">
              <Icon name="chevronRight" className="h-4 w-4 transition-transform group-open:rotate-90" />
              Job description
            </summary>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted">{j.description}</p>
          </details>
        )}
      </div>

      {/* footer */}
      {j.links.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3.5 sm:px-6">
          {j.links.slice(0, 4).map((l, i) => (
            <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className={i === 0 ? "btn-primary" : "btn-ghost"}>
              Apply on {sourceName(l.source)}
              <Icon name="external" className="h-3.5 w-3.5" />
            </a>
          ))}
        </div>
      )}
    </dialog>
  );
}

type Verdict = { why?: string; years?: number | null; seniority?: string; missing?: string[]; provider?: string };

/** What the optional AI judge said about this job (only when the user added an AI key). */
function AiVerdict({ uj }: { uj: JobRow }) {
  const v = uj.aiVerdict as Verdict | null;
  if (uj.aiScore == null || !v) return null;
  return (
    <section className="rounded-lg border border-border bg-bg p-3.5">
      <p className="flex items-center justify-between gap-3 text-sm font-medium">
        <span className="inline-flex items-center gap-1.5"><Icon name="sparkle" className="h-4 w-4 text-muted" />AI review</span>
        <span className={`tabular-nums ${scoreClass(uj.aiScore)}`}>{uj.aiScore}% fit</span>
      </p>
      {v.why && <p className="mt-2 text-sm text-muted">{v.why}</p>}
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {v.years != null && <span>Asks for {v.years}+ years</span>}
        {v.seniority && <span>Level: {v.seniority}</span>}
        {v.provider && <span>By {v.provider}</span>}
      </p>
      {!!v.missing?.length && (
        <p className="mt-2 text-xs"><span className="text-muted">You may be missing: </span>{v.missing.join(", ")}</p>
      )}
    </section>
  );
}
