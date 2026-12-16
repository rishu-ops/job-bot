"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { SaveBar, Section, StepperInput, useUnsavedChanges } from "@/components/settings";
import { InfoTip } from "@/components/info-tip";
import { Switch } from "@/components/ui";
import { EMAIL_PLACEHOLDERS, FOUNDER_PLACEHOLDERS, unfinished } from "@/lib/types";
import { saveMailbox, saveTemplate, sendTestEmail, type MailState } from "./actions";
import { GmailPreview } from "./gmail-preview";

/** Tabs of the Email to HR page. */
export type EmailTab = "setup" | "template" | "abroad" | "founders" | "auto" | "sent";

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
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted">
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

/** Send the template to yourself, or to someone else (a friend checking how it looks). */
export function TestEmailButton({ ownEmail }: { ownEmail: string }) {
  const [state, action, pending] = useActionState<MailState, FormData>(sendTestEmail, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input name="to" type="email" placeholder={ownEmail} aria-label="Send the test to" autoComplete="email"
        className="input h-8 w-64 py-1 text-xs" />
      <button disabled={pending} className="btn-ghost h-8 px-3 text-xs">
        <Icon name={pending ? "loader" : "send"} className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} />
        {pending ? "Sending…" : "Send test email"}
      </button>
      {state.message && <span className="text-xs text-good">{state.message}</span>}
      {state.error && <span className="text-xs text-bad">{state.error}</span>}
      <p className="hint basis-full">Leave it empty to send it to yourself, or type someone else&apos;s email to show them.</p>
    </form>
  );
}

/** One email template: subject, message with placeholder buttons, and a live preview for a sample job. */
function TemplateFields({ id, title, names, initial, defaults, sample, resumeName, note, placeholders = EMAIL_PLACEHOLDERS, perEmail = false }: {
  id: string;
  title: string;
  /** form field names for the subject and the message */
  names: [subject: string, body: string];
  initial: { subject: string; body: string };
  defaults: { subject: string; body: string };
  sample: Record<string, string>;
  resumeName: string | null;
  note?: ReactNode;
  placeholders?: readonly (readonly [token: string, what: string])[];
  /** [add …] parts can stay in the template: they're written for each email */
  perEmail?: boolean;
}) {
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (m, k: string) => sample[k] ?? m);
  const missing = unfinished(`${subject}\n${body}`);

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
    <>
      <Section id={id} title={title}
        info={<>Words in curly brackets are filled in for each email: <b>{"{company}"}</b> becomes the company&apos;s name, <b>{"{skills}"}</b> those of your skills the job asks for (up to 5). Hover a placeholder button to see what it becomes.</>}
        description="Click a placeholder to put it where your cursor is. It's replaced with the job's details when sent."
        action={<button type="button" onClick={() => { setSubject(defaults.subject); setBody(defaults.body); }}
          className="text-xs text-muted hover:text-text">Reset to default</button>}>
        {note}
        <label className="label" htmlFor={names[0]}>Subject</label>
        <input id={names[0]} name={names[0]} value={subject} onChange={(e) => setSubject(e.target.value)} className="input" />

        <label className="label mt-5" htmlFor={names[1]}>Message</label>
        <textarea id={names[1]} name={names[1]} ref={bodyRef} rows={12} value={body} onChange={(e) => setBody(e.target.value)}
          className="input resize-y text-sm leading-relaxed" />
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-subtle">Insert</span>
          {placeholders.map(([token, what]) => (
            <button key={token} type="button" onClick={() => insert(token)} title={what}
              className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs text-muted transition hover:border-border-strong hover:text-text">
              {token}
            </button>
          ))}
        </div>
        {missing && (
          <p className="mt-3 flex items-start gap-2 text-sm text-warn">
            <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
            {perEmail
              ? <span>Parts in square brackets are for you to write in each email. An email that still has one can&apos;t be sent. Put your own work link in here once.</span>
              : <span>Replace <b>{missing}</b> with your own link. Until then, this email can&apos;t be sent.</span>}
          </p>
        )}
      </Section>

      <Section id={`${id}-preview`} title="Preview" description={sample.job_title ? `How it looks in Gmail, for a sample job: ${sample.job_title} at ${sample.company}.` : `How it looks in Gmail, for a sample startup: ${sample.company}.`}>
        <GmailPreview fromName={sample.my_name} fromEmail={sample.my_email} resumeName={resumeName}
          to={`hr@${sample.company.toLowerCase().split(" ")[0]}.com`} subject={fill(subject)} body={fill(body)} />
      </Section>
    </>
  );
}

/** The email templates and the auto-send settings: one form, shown on four tabs. */
export function TemplateForm({ tab, initial, defaults, sample, sampleAbroad, sampleFounder, connected, sentToday, resumeName }: {
  tab: EmailTab;
  initial: { subject: string; body: string; abroadSubject: string; abroadBody: string; founderSubject: string; founderBody: string;
    autoSend: boolean; autoSendAbroad: boolean; autoMinScore: number; dailyLimit: number };
  defaults: { subject: string; body: string; abroadSubject: string; abroadBody: string; founderSubject: string; founderBody: string };
  /** what each placeholder becomes for a sample job */
  sample: Record<string, string>;
  sampleAbroad: Record<string, string>;
  sampleFounder: Record<string, string>;
  connected: boolean;
  sentToday: number;
  resumeName: string | null;
}) {
  const [state, action, pending] = useActionState<MailState, FormData>(saveTemplate, {});
  const [minScore, setMinScore] = useState(initial.autoMinScore);
  const { count, savedTick, formProps } = useUnsavedChanges(state);

  return (
    <form action={action} hidden={!["template", "abroad", "founders", "auto"].includes(tab)} {...formProps}>
      <div hidden={tab !== "template"}>
        <TemplateFields id="template" title="Email template" names={["subject", "body"]} initial={initial} defaults={defaults}
          sample={sample} resumeName={resumeName} />
      </div>

      <div hidden={tab !== "abroad"}>
        <TemplateFields id="abroad" title="Email for jobs abroad" names={["abroadSubject", "abroadBody"]}
          initial={{ subject: initial.abroadSubject, body: initial.abroadBody }}
          defaults={{ subject: defaults.abroadSubject, body: defaults.abroadBody }}
          sample={sampleAbroad} resumeName={resumeName}
          note={<p className="mb-5 text-sm text-muted">Used for remote jobs at companies abroad. Often a founder reads it, so keep it short and show your work.</p>} />
      </div>

      <div hidden={tab !== "founders"}>
        <TemplateFields id="founders" title="First email to founders" names={["founderSubject", "founderBody"]}
          initial={{ subject: initial.founderSubject, body: initial.founderBody }}
          defaults={{ subject: defaults.founderSubject, body: defaults.founderBody }}
          sample={sampleFounder} resumeName={resumeName} placeholders={FOUNDER_PLACEHOLDERS} perEmail
          note={<p className="mb-5 text-sm text-muted">The starting point for emails on the Founders page. You check and send each one yourself; the bot never does.</p>} />
      </div>

      <div hidden={tab !== "auto"}>
        <Section id="auto" title="Auto-send"
          info="Only jobs found in the last 3 days with an HR email and no warnings are sent. Each one is marked Applied. The same HR address never gets more than one email a month, and nothing goes over your daily limit."
          description="After each search, the bot emails HR for new matches that have an HR email and no warnings, and marks them Applied."
          footer="Each HR address gets at most one email a month, so nobody is spammed.">
          <Switch name="autoSend" defaultChecked={initial.autoSend} disabled={!connected}
            label="Send emails automatically"
            description={connected ? "You can still email any job yourself from the Jobs page." : "Connect your mailbox on the Setup tab first."} />
          <div className="mt-5 border-t border-border pt-5">
            <Switch name="autoSendAbroad" defaultChecked={initial.autoSendAbroad} disabled={!connected}
              label="Also for remote jobs abroad"
              description="Only when the post says people in India can apply and asks for applications by email. Uses the email on the Jobs abroad tab." />
          </div>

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
