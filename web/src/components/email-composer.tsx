"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { draftJobEmail, sendJobEmail, type Draft, type MailState } from "@/app/(app)/email/actions";
import { Icon } from "./icons";

const SETUP: Record<string, { text: string; link: string; label: string }> = {
  mailbox: { text: "Connect your mailbox to email HR from here.", link: "/email", label: "Set up email" },
  resume: { text: "Upload your resume so it can be attached.", link: "/profile?tab=resume", label: "Upload resume" },
};

/** "Email HR" in a job's details: the template filled in for this job, editable, sent with the resume attached.
 *  The Founders page uses it for startups, with its own actions and words. */
export function EmailComposer({ userJobId, emailedAt, emailedTo, loadDraft = draftJobEmail, sendEmail = sendJobEmail,
  label = "Email HR with my resume", hint = "Sending marks this job as Applied." }: {
  /** the job's id (or the suggested startup's, with the matching actions) */
  userJobId: number;
  emailedAt: Date | null;
  emailedTo: string | null;
  loadDraft?: (id: number) => Promise<Draft>;
  sendEmail?: (id: number, mail: { to: string; subject: string; body: string }) => Promise<MailState>;
  label?: string;
  hint?: string;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [sentAt, setSentAt] = useState(emailedAt);
  const [sentTo, setSentTo] = useState(emailedTo);
  const [pending, start] = useTransition();

  const open = () =>
    start(async () => {
      setError("");
      const d = await loadDraft(userJobId);
      setDraft(d);
      if (!d.error) {
        setTo(d.to![0]);
        setSubject(d.subject!);
        setBody(d.body!);
      }
    });

  const send = () =>
    start(async () => {
      setError("");
      const res = await sendEmail(userJobId, { to, subject, body });
      if (res.error) return setError(res.error);
      setSentAt(new Date());
      setSentTo(to);
      setDraft(null);
    });

  const sent = sentAt && (
    <p className="inline-flex items-center gap-1.5 text-sm text-good">
      <Icon name="checkCircle" className="h-4 w-4" />
      Resume emailed to {sentTo} on {sentAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
    </p>
  );

  if (!draft) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {sent}
        <button type="button" onClick={open} disabled={pending} className="btn-ghost px-3 py-1.5 text-xs">
          <Icon name={pending ? "loader" : "mail"} className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} />
          {sentAt ? "Email again" : label}
        </button>
      </div>
    );
  }

  if (draft.error) {
    const setup = SETUP[draft.error];
    return (
      <p className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-2 px-3 py-2 text-sm">
        {setup ? setup.text : draft.error}
        {setup && <Link href={setup.link} className="text-accent hover:underline">{setup.label}</Link>}
        <button type="button" onClick={() => setDraft(null)} className="ml-auto text-xs text-muted hover:text-text">Close</button>
      </p>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-bg p-4">
      {sent}
      <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
        <div>
          <label className="label" htmlFor={`to-${userJobId}`}>To</label>
          {draft.to!.length > 1 ? (
            <select id={`to-${userJobId}`} value={to} onChange={(e) => setTo(e.target.value)} className="input">
              {draft.to!.map((e) => <option key={e}>{e}</option>)}
            </select>
          ) : (
            <input id={`to-${userJobId}`} type="email" value={to} onChange={(e) => setTo(e.target.value)} className="input" />
          )}
        </div>
        <div>
          <label className="label" htmlFor={`subject-${userJobId}`}>Subject</label>
          <input id={`subject-${userJobId}`} value={subject} onChange={(e) => setSubject(e.target.value)} className="input" />
        </div>
      </div>
      <textarea aria-label="Email" rows={12} value={body} onChange={(e) => setBody(e.target.value)}
        className="input text-sm leading-relaxed" />
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Icon name="file" className="h-3.5 w-3.5" /> Attached: {draft.resume}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={send} disabled={pending} className="btn-primary">
          <Icon name={pending ? "loader" : "mail"} className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} />
          {pending ? "Sending…" : "Send"}
        </button>
        <button type="button" onClick={() => setDraft(null)} disabled={pending} className="btn-ghost">Cancel</button>
        {error && <span className="text-sm text-bad">{error}</span>}
      </div>
      <p className="hint">{hint}</p>
    </div>
  );
}
