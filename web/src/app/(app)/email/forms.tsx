"use client";

import { useActionState, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { EMAIL_PLACEHOLDERS } from "@/lib/types";
import { saveMailbox, saveTemplate, sendTestEmail, type MailState } from "./actions";

export function MailboxForm({ initial, connected }: {
  initial: { fromName: string; fromEmail: string; smtpHost: string; smtpPort: number };
  connected: boolean;
}) {
  const [state, action, pending] = useActionState<MailState, FormData>(saveMailbox, {});
  const custom = initial.smtpHost !== "smtp.gmail.com" || initial.smtpPort !== 465;
  return (
    <form action={action} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="fromName">Your name</label>
          <input id="fromName" name="fromName" defaultValue={initial.fromName} required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="fromEmail">Email address</label>
          <input id="fromEmail" name="fromEmail" type="email" defaultValue={initial.fromEmail} required className="input" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="password">App password</label>
        <input id="password" name="password" type="password" autoComplete="off" required={!connected}
          placeholder={connected ? "Saved — paste a new one to replace it" : "abcd efgh ijkl mnop"} className="input" />
      </div>
      <details open={custom} className="text-sm">
        <summary className="cursor-pointer text-muted hover:text-text">Not Gmail? Mail server settings</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_120px]">
          <div>
            <label className="label" htmlFor="smtpHost">SMTP server</label>
            <input id="smtpHost" name="smtpHost" defaultValue={initial.smtpHost} className="input" />
            <p className="hint">Outlook: smtp-mail.outlook.com · Zoho: smtp.zoho.in</p>
          </div>
          <div>
            <label className="label" htmlFor="smtpPort">Port</label>
            <input id="smtpPort" name="smtpPort" type="number" defaultValue={initial.smtpPort} className="input" />
            <p className="hint">465 or 587</p>
          </div>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-primary">{pending ? "Checking…" : connected ? "Save" : "Connect mailbox"}</button>
        {state.ok && !pending && <span className="text-sm text-good">Login works and is saved ✓</span>}
        {state.error && <span className="text-sm text-bad">{state.error}</span>}
      </div>
    </form>
  );
}

export function TestEmailButton() {
  const [state, action, pending] = useActionState<MailState>(sendTestEmail, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <button disabled={pending} className="btn-ghost">
        <Icon name={pending ? "loader" : "mail"} className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} />
        {pending ? "Sending…" : "Send me a test email"}
      </button>
      {state.message && <span className="text-sm text-good">{state.message} ✓</span>}
      {state.error && <span className="text-sm text-bad">{state.error}</span>}
    </form>
  );
}

export function TemplateForm({ initial, defaults, connected, sentToday }: {
  initial: { subject: string; body: string; autoSend: boolean; autoMinScore: number; dailyLimit: number };
  defaults: { subject: string; body: string };
  connected: boolean;
  sentToday: number;
}) {
  const [state, action, pending] = useActionState<MailState, FormData>(saveTemplate, {});
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Put a placeholder where the cursor is in the email body
  const insert = (token: string) => {
    const el = bodyRef.current;
    if (!el) return;
    const at = el.selectionStart ?? body.length;
    setBody(body.slice(0, at) + token + body.slice(el.selectionEnd ?? at));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at + token.length, at + token.length);
    });
  };

  return (
    <form action={action} className="mt-4 space-y-4">
      <div>
        <label className="label" htmlFor="subject">Subject</label>
        <input id="subject" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="body">Email</label>
        <textarea id="body" name="body" ref={bodyRef} rows={14} value={body} onChange={(e) => setBody(e.target.value)}
          className="input font-mono text-xs leading-relaxed" />
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted">Insert:</span>
          {EMAIL_PLACEHOLDERS.map(([token, what]) => (
            <button key={token} type="button" onClick={() => insert(token)} title={what}
              className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-text hover:bg-accent-soft hover:text-accent">
              {token}
            </button>
          ))}
          <button type="button" onClick={() => { setSubject(defaults.subject); setBody(defaults.body); }}
            className="ml-auto text-muted hover:text-text">
            Reset to the default
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-border p-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="autoSend" defaultChecked={initial.autoSend} disabled={!connected} />
          Send automatically
        </label>
        <p className="hint ml-6">
          {connected
            ? "After each search, the bot emails HR for new matches that have an HR email and no ⚠ warnings, and marks them Applied. Each HR address gets at most one email a month."
            : "Connect your mailbox first."}
        </p>
        <div className="ml-6 mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="autoMinScore">Only for a match score of at least</label>
            <input id="autoMinScore" name="autoMinScore" type="number" min={0} max={100}
              defaultValue={initial.autoMinScore} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="dailyLimit">At most this many emails a day</label>
            <input id="dailyLimit" name="dailyLimit" type="number" min={1} max={25}
              defaultValue={initial.dailyLimit} className="input" />
            <p className="hint">{sentToday} sent in the last 24 hours. Keep it low so your mail isn&apos;t marked as spam.</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-primary">{pending ? "Saving…" : "Save template"}</button>
        {state.ok && !pending && <span className="text-sm text-good">Saved ✓</span>}
        {state.error && <span className="text-sm text-bad">{state.error}</span>}
      </div>
    </form>
  );
}
