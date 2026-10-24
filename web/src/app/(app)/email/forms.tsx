"use client";

import { useActionState, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { SaveBar, Section, StepperInput, useUnsavedChanges } from "@/components/settings";
import { InfoTip } from "@/components/info-tip";
import { Switch } from "@/components/ui";
import { EMAIL_PLACEHOLDERS } from "@/lib/types";
import { saveMailbox, saveTemplate, sendTestEmail, type MailState } from "./actions";

/** Tabs of the Email to HR page. */
export type EmailTab = "setup" | "template" | "auto" | "sent";

const PROVIDERS = [
  { id: "gmail", label: "Gmail", host: "smtp.gmail.com", port: 465, help: "https://myaccount.google.com/apppasswords" },
  { id: "outlook", label: "Outlook", host: "smtp-mail.outlook.com", port: 587, help: "https://account.live.com/proofs/AppPassword" },
  { id: "zoho", label: "Zoho", host: "smtp.zoho.in", port: 465, help: "https://accounts.zoho.in/home#security/app_password" },
  { id: "other", label: "Other", host: "", port: 465, help: "" },
] as const;

export function MailboxForm({ initial, connected }: {
  initial: { fromName: string; fromEmail: string; smtpHost: string; smtpPort: number };
  connected: boolean;
}) {
  const [state, action, pending] = useActionState<MailState, FormData>(saveMailbox, {});
  const [provider, setProvider] = useState<string>(
    PROVIDERS.find((p) => p.host === initial.smtpHost && p.port === initial.smtpPort)?.id ?? "other",
  );
  const p = PROVIDERS.find((x) => x.id === provider)!;
  // when connected, the form stays folded until "Change" is clicked
  const [editing, setEditing] = useState(!connected);

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-bg p-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-good-soft text-good">
          <Icon name="mail" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{initial.fromName}</p>
          <p className="truncate text-xs text-muted">{initial.fromEmail} · {initial.smtpHost}</p>
        </div>
        <button type="button" onClick={() => setEditing(true)} className="btn-ghost h-8 px-3 text-xs">Change</button>
        {state.ok && <span className="w-full text-sm text-good">Login works and is saved.</span>}
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <div>
        <p className="label flex items-center">Email provider<InfoTip side="left">Where your email account is. Pick Other for any other provider and enter its SMTP server (ask your provider or IT team).</InfoTip></p>
        <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-bg p-1">
          {PROVIDERS.map((x) => (
            <button key={x.id} type="button" aria-pressed={provider === x.id} onClick={() => setProvider(x.id)}
              className={`h-8 rounded-md px-3.5 text-sm font-medium transition ${
                provider === x.id ? "bg-surface-2 text-text" : "text-muted hover:text-text"
              }`}>
              {x.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="fromName">Your name</label>
          <input id="fromName" name="fromName" defaultValue={initial.fromName} required className="input" />
          <p className="hint">Shown to HR as the sender.</p>
        </div>
        <div>
          <label className="label" htmlFor="fromEmail">Email address</label>
          <input id="fromEmail" name="fromEmail" type="email" defaultValue={initial.fromEmail} required className="input" />
        </div>
      </div>

      {provider !== "other" ? (
        <>
          <input type="hidden" name="smtpHost" value={p.host} />
          <input type="hidden" name="smtpPort" value={p.port} />
          <ol className="space-y-2.5 rounded-lg border border-border bg-bg p-4 text-sm">
            {[
              <>Turn on <b>2-Step Verification</b> for your {p.label} account.</>,
              <>Create an <b>app password</b>{" "}
                <a href={p.help} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-text underline">
                  here<Icon name="external" className="h-3 w-3" />
                </a>. Name it anything, e.g. &ldquo;Job Radar&rdquo;.</>,
              <>Paste the password below. It&apos;s not your normal {p.label} password.</>,
            ].map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-medium">{i + 1}</span>
                <span className="text-muted [&_b]:text-text">{step}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <div>
            <label className="label" htmlFor="smtpHost">SMTP server</label>
            <input id="smtpHost" name="smtpHost" defaultValue={initial.smtpHost} placeholder="smtp.example.com" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="smtpPort">Port</label>
            <input id="smtpPort" name="smtpPort" type="number" defaultValue={initial.smtpPort} className="input" />
            <p className="hint">Usually 465 or 587</p>
          </div>
        </div>
      )}

      <div>
        <div className="label flex items-center"><label htmlFor="password">App password</label>
          <InfoTip side="left">A separate 16-letter password your email provider makes just for one app. It lets Job Radar send email as you without your real password, and you can delete it any time in your account settings. We check it works, then store it encrypted.</InfoTip></div>
        <input id="password" name="password" type="password" autoComplete="off" required={!connected}
          placeholder={connected ? "Saved. Paste a new one to replace it" : "abcd efgh ijkl mnop"} className="input" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-primary">
          {pending && <Icon name="loader" className="h-4 w-4 animate-spin" />}
          {pending ? "Checking login…" : connected ? "Save changes" : "Connect mailbox"}
        </button>
        {connected && <button type="button" onClick={() => setEditing(false)} className="btn-ghost">Cancel</button>}
        {state.ok && !pending && <span className="inline-flex items-center gap-1.5 text-sm text-good"><Icon name="checkCircle" className="h-4 w-4" />Login works and is saved</span>}
        {state.error && <span className="text-sm text-bad">{state.error}</span>}
      </div>
    </form>
  );
}

export function TestEmailButton() {
  const [state, action, pending] = useActionState<MailState>(sendTestEmail, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button disabled={pending} className="btn-ghost h-8 px-3 text-xs">
        <Icon name={pending ? "loader" : "send"} className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} />
        {pending ? "Sending…" : "Send me a test email"}
      </button>
      {state.message && <span className="text-xs text-good">{state.message}</span>}
      {state.error && <span className="text-xs text-bad">{state.error}</span>}
    </form>
  );
}

/** Template (subject + body with a live preview) and the auto-send settings: one form, shown on two tabs. */
export function TemplateForm({ tab, initial, defaults, sample, connected, sentToday }: {
  tab: EmailTab;
  initial: { subject: string; body: string; autoSend: boolean; autoMinScore: number; dailyLimit: number };
  defaults: { subject: string; body: string };
  /** what each placeholder becomes for a sample job */
  sample: Record<string, string>;
  connected: boolean;
  sentToday: number;
}) {
  const [state, action, pending] = useActionState<MailState, FormData>(saveTemplate, {});
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [minScore, setMinScore] = useState(initial.autoMinScore);
  const { count, savedTick, formProps } = useUnsavedChanges(state);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (m, k: string) => sample[k] ?? m);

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
    <form action={action} hidden={tab !== "template" && tab !== "auto"} {...formProps}>
      <div hidden={tab !== "template"}>
        <Section id="template" title="Email template"
          info={<>Words in curly brackets are filled in for each job: <b>{"{job_title}"}</b> becomes the job&apos;s title, <b>{"{skills}"}</b> up to 5 of your skills (the ones the job asks for first). Hover a placeholder button to see what it becomes.</>}
          description="Click a placeholder to put it where your cursor is. It's replaced with the job's details when sent."
          action={<button type="button" onClick={() => { setSubject(defaults.subject); setBody(defaults.body); }}
            className="text-xs text-muted hover:text-text">Reset to default</button>}>
          <label className="label" htmlFor="subject">Subject</label>
          <input id="subject" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="input" />

          <label className="label mt-5" htmlFor="body">Message</label>
          <textarea id="body" name="body" ref={bodyRef} rows={12} value={body} onChange={(e) => setBody(e.target.value)}
            className="input resize-y text-sm leading-relaxed" />
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-subtle">Insert</span>
            {EMAIL_PLACEHOLDERS.map(([token, what]) => (
              <button key={token} type="button" onClick={() => insert(token)} title={what}
                className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs text-muted transition hover:border-border-strong hover:text-text">
                {token}
              </button>
            ))}
          </div>
        </Section>

        <Section id="preview" title="Preview" description={`How it reads for a sample job: ${sample.job_title} at ${sample.company}.`}>
          <div className="overflow-hidden rounded-lg border border-border bg-bg">
            <div className="space-y-1 border-b border-border px-4 py-3 text-sm">
              <p><span className="inline-block w-16 text-muted">From</span>{sample.my_name} &lt;{sample.my_email}&gt;</p>
              <p><span className="inline-block w-16 text-muted">To</span>hr@{sample.company.toLowerCase().split(" ")[0]}.com</p>
              <p className="font-medium"><span className="inline-block w-16 font-normal text-muted">Subject</span>{fill(subject)}</p>
            </div>
            <p className="whitespace-pre-line px-4 py-4 text-sm leading-relaxed">{fill(body)}</p>
            <div className="flex items-center gap-2 border-t border-border px-4 py-2.5 text-xs text-muted">
              <Icon name="file" className="h-3.5 w-3.5" />Your resume is attached
            </div>
          </div>
        </Section>
      </div>

      <div hidden={tab !== "auto"}>
        <Section id="auto" title="Auto-send"
          info="Only jobs found in the last 3 days with an HR email and no warnings are sent. Each one is marked Applied. The same HR address never gets more than one email a month, and nothing goes over your daily limit."
          description="After each search, the bot emails HR for new matches that have an HR email and no warnings, and marks them Applied."
          footer="Each HR address gets at most one email a month, so nobody is spammed.">
          <Switch name="autoSend" defaultChecked={initial.autoSend} disabled={!connected}
            label="Send emails automatically"
            description={connected ? "You can still email any job yourself from the Jobs page." : "Connect your mailbox on the Setup tab first."} />

          <div className="mt-6 grid gap-6 border-t border-border pt-6 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="flex items-center text-sm font-medium"><label htmlFor="autoMinScore">Only for matches of at least</label>
                  <InfoTip side="left">The match score (0–100) a job needs before the bot emails HR for you. Set it high, e.g. 80%, so only your best matches are sent.</InfoTip></span>
                <span className="text-sm font-medium tabular-nums">{minScore}%</span>
              </div>
              <input id="autoMinScore" name="autoMinScore" type="range" min={0} max={100} step={5} value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
              <p className="hint">Higher means fewer, better-fitting emails.</p>
            </div>
            <StepperInput id="dailyLimit" name="dailyLimit" label="Emails a day, at most" unit="emails" min={1} max={25}
              defaultValue={initial.dailyLimit}
              info="Sending many emails a day from one address can get it flagged as spam. 10 or fewer is safe for most mailboxes."
              hint={<>{sentToday} sent in the last 24 hours. Keep it low so your mail isn&apos;t marked as spam.</>} />
          </div>
        </Section>
      </div>

      <SaveBar pending={pending} count={count} savedTick={savedTick} state={state} />
    </form>
  );
}
