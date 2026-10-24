"use client";

import { Fragment, useState } from "react";
import { SOURCE_NAMES } from "@/lib/types";
import { EmailComposer } from "./email-composer";
import { Icon } from "./icons";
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
    links: { source: string; url: string }[];
  };
};

export function scoreClass(score: number) {
  if (score >= 85) return "border-good/30 bg-good-soft text-good";
  if (score >= 70) return "border-accent/30 bg-accent-soft text-accent";
  return "border-border bg-surface-2 text-muted";
}

const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—");
const sourceName = (s: string) => SOURCE_NAMES[s] ?? s;
const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

/** Jobs as table rows; click a row to see why it matched, warnings, HR contacts and apply links. */
export function JobTable({ rows }: { rows: JobRow[] }) {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-[#0d0d0d] text-left text-xs text-muted">
            <th className="w-16 py-2.5 pl-4 pr-2 font-normal">Score</th>
            <th className="px-2 py-2.5 font-normal">Job</th>
            <th className="hidden px-2 py-2.5 font-normal md:table-cell">Location</th>
            <th className="hidden px-2 py-2.5 font-normal lg:table-cell">Source</th>
            <th className="hidden px-2 py-2.5 font-normal lg:table-cell">Posted</th>
            <th className="px-2 py-2.5 font-normal">Status</th>
            <th className="w-10 py-3 pr-3"><span className="sr-only">Details</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((uj) => {
            const j = uj.job;
            const isOpen = open === uj.id;
            const toggle = () => setOpen(isOpen ? null : uj.id);
            return (
              <Fragment key={uj.id}>
                <tr onClick={toggle} className={`cursor-pointer border-b border-border align-middle last:border-b-0 transition hover:bg-[#111] ${isOpen ? "bg-[#111]" : ""}`}>
                  <td className="py-3 pl-4 pr-2">
                    <span className={`inline-block w-12 rounded-full border py-0.5 text-center font-mono text-xs font-medium tabular-nums ${scoreClass(uj.score)}`} title="Match score">
                      {uj.score}%
                    </span>
                  </td>
                  {/* w-full + max-w-0: take the spare width and truncate long titles instead of widening the table */}
                  <td className="w-full max-w-0 px-2 py-3">
                    <p className="flex items-center gap-1.5 font-medium">
                      <span className="truncate">{j.title}</span>
                      {uj.flags.length > 0 && (
                        <span className="shrink-0 text-xs text-warn" title={uj.flags.join("\n")}>
                          ▲<span className="sr-only"> {uj.flags.length} warning(s)</span>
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
                  <td className="hidden whitespace-nowrap px-2 py-3 tabular-nums text-muted lg:table-cell">{fmtDate(j.datePosted)}</td>
                  <td className="whitespace-nowrap px-2 py-3" onClick={(e) => e.stopPropagation()}>
                    <StatusSelect id={uj.id} status={uj.status} />
                  </td>
                  <td className="py-3 pr-3 text-right">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); toggle(); }}
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? "Hide" : "Show"} details for ${j.title}`}
                      className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-text"
                    >
                      <Icon name="chevronDown" className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="border-b border-border bg-[#070707] last:border-b-0">
                    <td colSpan={7} className="px-5 py-5">
                      <JobDetails uj={uj} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function JobDetails({ uj }: { uj: JobRow }) {
  const j = uj.job;
  const emails = split(j.emails);
  const phones = split(j.phones);
  const facts = [
    ["Company", j.company],
    ["Location", j.location],
    ["Salary", j.salary],
    ["Posted", j.datePosted ? fmtDate(j.datePosted) : ""],
    ["Seen on", j.links.map((l) => sourceName(l.source)).filter((s, i, a) => a.indexOf(s) === i).join(", ")],
  ].filter(([, v]) => v);

  return (
    <div className="space-y-4">
      <p>{uj.reason}</p>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-0.5">{v}</dd>
          </div>
        ))}
      </dl>

      {uj.flags.length > 0 && (
        <ul className="space-y-1">
          {uj.flags.map((f) => (
            <li key={f} className="flex gap-1.5 rounded-md border border-warn/20 bg-warn-soft px-2.5 py-1.5 text-xs text-warn">
              <span aria-hidden>▲</span>
              <span><span className="sr-only">Warning: </span>{f}</span>
            </li>
          ))}
        </ul>
      )}

      {(emails.length > 0 || phones.length > 0) && (
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {emails.map((e) => (
            <a key={e} href={`mailto:${e}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
              <Icon name="mail" className="h-3.5 w-3.5" />{e}
            </a>
          ))}
          {phones.map((p) => (
            <a key={p} href={`tel:${p}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
              <Icon name="phone" className="h-3.5 w-3.5" />{p}
            </a>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {j.links.slice(0, 4).map((l, i) => (
          <a key={l.url} href={l.url} target="_blank" rel="noreferrer"
            className={`${i === 0 ? "btn-primary" : "btn-ghost"} h-8 px-3 text-xs`}>
            Apply on {sourceName(l.source)}
            <Icon name="external" className="h-3.5 w-3.5" />
          </a>
        ))}
      </div>

      {emails.length > 0 && <EmailComposer userJobId={uj.id} emailedAt={uj.emailedAt} emailedTo={uj.emailedTo} />}

      {j.description && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-muted hover:text-text">Job description</summary>
          <p className="mt-2 max-h-80 overflow-y-auto whitespace-pre-line rounded-lg border border-border bg-bg p-4 text-xs leading-relaxed text-muted">
            {j.description}
          </p>
        </details>
      )}
    </div>
  );
}
