import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { ReplyButton } from "@/components/reply-button";
import { daysAgo, resultsBySource } from "@/lib/data";
import { db } from "@/lib/db";
import { ABROAD_BODY, ABROAD_SUBJECT, DEFAULT_BODY, DEFAULT_SUBJECT, FOUNDER_BODY, FOUNDER_SUBJECT, experienceText, skillsFor } from "@/lib/mail";
import { requireUser } from "@/lib/session";
import { Section } from "@/components/settings";
import { disconnectMailbox } from "./actions";
import { MailboxForm, TemplateForm, TestEmailButton, type EmailTab } from "./forms";

const fmt = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const TABS: { key: EmailTab; label: string; icon: IconName; description: string }[] = [
  { key: "setup", label: "Setup", icon: "mail", description: "Connect your mailbox once; emails go out from your own address." },
  { key: "template", label: "Template", icon: "file", description: "The email HR gets, filled in for each job. You can still edit each one before sending." },
  { key: "abroad", label: "Jobs abroad", icon: "globe", description: "The email for remote jobs at companies abroad: shorter, with links to your work." },
  { key: "founders", label: "Founders", icon: "user", description: "The first email to a startup's founders. You finish and send each one on the Founders page." },
  { key: "auto", label: "Auto-send", icon: "send", description: "Let the bot email HR for your best new matches after each search." },
  { key: "sent", label: "Sent", icon: "inbox", description: "Emails sent to HR and founders, and which sources get you replies." },
];

// The job the template preview is filled in for
const SAMPLE = { title: "Frontend Developer", company: "Example Technologies", location: "Bangalore",
  description: "We are looking for a developer with React, TypeScript, Next.js and Node.js experience." };

const SAMPLE_ABROAD = { title: "Full Stack Engineer", company: "Acme", location: "REMOTE (worldwide)",
  description: "Small team building with React, TypeScript, Node.js and PostgreSQL." };

const SAMPLE_STARTUP = { title: "", company: "Acme", location: "",
  description: "Acme builds tools with React, TypeScript and Node.js." };

export default async function EmailPage({ searchParams }: PageProps<"/email">) {
  const user = await requireUser();
  const { tab: raw } = await searchParams;
  const tab = TABS.find((t) => t.key === raw) ?? TABS[0];
  const [settings, resume, profile, sentJobs, sentToday, jobsTotal, sentStartups, startupsToday, startupsTotal, results] = await Promise.all([
    db.mailSettings.findUnique({ where: { userId: user.id } }),
    db.resumeFile.findUnique({ where: { userId: user.id }, select: { fileName: true, uploadedAt: true } }),
    db.profile.findUnique({ where: { userId: user.id }, select: { skills: true, experienceYears: true, resumeText: true } }),
    db.userJob.findMany({
      where: { userId: user.id, emailedAt: { not: null } },
      orderBy: { emailedAt: "desc" },
      take: 30,
      select: { id: true, emailedAt: true, emailedTo: true, repliedAt: true, job: { select: { title: true, company: true } } },
    }),
    db.userJob.count({ where: { userId: user.id, emailedAt: { gte: daysAgo(1) } } }),
    db.userJob.count({ where: { userId: user.id, emailedAt: { not: null } } }),
    db.userStartup.findMany({
      where: { userId: user.id, emailedAt: { not: null } },
      orderBy: { emailedAt: "desc" },
      take: 30,
      select: { id: true, emailedAt: true, emailedTo: true, repliedAt: true, startup: { select: { name: true } } },
    }),
    db.userStartup.count({ where: { userId: user.id, emailedAt: { gte: daysAgo(1) } } }),
    db.userStartup.count({ where: { userId: user.id, emailedAt: { not: null } } }),
    tab.key === "sent" ? resultsBySource(user.id) : [],
  ]);
  const sentTotal = jobsTotal + startupsTotal;
  const sent = [
    ...sentJobs.map((s) => ({ ...s, kind: "job" as const, title: s.job.title, company: s.job.company })),
    ...sentStartups.map((s) => ({ ...s, kind: "startup" as const, title: "Email to the founders", company: s.startup.name })),
  ].sort((a, b) => +b.emailedAt! - +a.emailedAt!).slice(0, 30);
  const connected = !!settings?.fromEmail && !!settings.passwordEncrypted;
  const autoOn = connected && (settings.autoSend || settings.autoSendAbroad);
  const me = { name: settings?.fromName || user.name, email: settings?.fromEmail || user.email };
  // what each {placeholder} becomes for the sample job, for the live preview
  const sampleFor = (job: typeof SAMPLE): Record<string, string> => ({
    job_title: job.title,
    company: job.company,
    location: job.location,
    my_name: me.name,
    my_email: me.email,
    skills: skillsFor(profile?.skills ?? [], `${job.title}\n${job.description}`, profile?.resumeText ?? ""),
    experience: experienceText(profile?.experienceYears ?? 0),
  });

  const status: { key: EmailTab; label: string; value: string; ok: boolean }[] = [
    { key: "setup", label: "Mailbox", value: connected ? me.email : "Not connected", ok: connected },
    { key: "setup", label: "Resume", value: resume ? resume.fileName : "Missing", ok: !!resume },
    { key: "auto", label: "Auto-send", value: autoOn ? `On · ${settings!.autoMinScore}%+ matches` : "Off", ok: autoOn },
  ];

  return (
    <>
      <PageHeader
        title="Email to HR"
        description={tab.description}
        tabs={TABS.map((t) => ({
          href: `/email?tab=${t.key}`, label: t.label, icon: t.icon, active: t.key === tab.key,
          ...(t.key === "sent" && { count: sentTotal }),
        }))}
      />

      {/* status at a glance */}
      <div className="card mb-8 grid max-w-5xl overflow-hidden sm:grid-cols-3">
        {status.map((s, i) => (
          <Link key={s.label} href={`/email?tab=${s.key}`}
            className={`min-w-0 px-4 py-3.5 transition hover:bg-[#0f0f0f] ${i > 0 ? "border-t border-border sm:border-l sm:border-t-0" : ""}`}>
            <span className="block text-xs text-muted">{s.label}</span>
            <span className="mt-1 flex items-center gap-2 text-sm font-medium">
              <span className={`h-2 w-2 shrink-0 rounded-full ${s.ok ? "bg-good" : "bg-border-strong"}`} aria-hidden />
              <span className="truncate">{s.value}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="max-w-5xl">
        {tab.key === "setup" && (
          <div>
            <Section
              id="mailbox"
              title="Your mailbox"
              description="Emails go out from your address, so HR replies reach your inbox."
              action={<span className={`inline-flex items-center gap-1.5 text-sm ${connected ? "text-good" : "text-muted"}`}>
                <span className={`h-2 w-2 rounded-full ${connected ? "bg-good" : "bg-border-strong"}`} />{connected ? "Connected" : "Not connected"}</span>}
              footer={connected
                ? <div className="flex flex-wrap items-start justify-between gap-3">
                    <TestEmailButton ownEmail={me.email} />
                    <form action={disconnectMailbox}>
                      <button className="h-8 text-sm text-muted transition hover:text-bad">Disconnect mailbox</button>
                    </form>
                  </div>
                : "Your password is checked with your mail server, then saved encrypted. It's never shown again."}
            >
              <MailboxForm
                initial={{ fromName: me.name, fromEmail: me.email, smtpHost: settings?.smtpHost ?? "smtp.gmail.com", smtpPort: settings?.smtpPort ?? 465 }}
                connected={connected}
              />
            </Section>

            <Section id="resume" title="Resume to attach" description="The file from your job profile goes with every email.">
              {resume ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-bg p-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted">
                    <Icon name="file" className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{resume.fileName}</p>
                    <p className="text-xs text-muted">Uploaded {fmt(resume.uploadedAt)}</p>
                  </div>
                  <Link href="/profile?tab=resume" className="btn-ghost h-8 px-3 text-xs">Change</Link>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warn/25 bg-warn-soft px-4 py-3 text-sm text-warn">
                  <Icon name="alert" className="h-4 w-4 shrink-0" />
                  <span className="flex-1">No resume file yet, so nothing can be attached.</span>
                  <Link href="/profile?tab=resume" className="btn-primary h-8 px-3 text-xs">Upload resume</Link>
                </div>
              )}
            </Section>
          </div>
        )}

        {tab.key === "sent" && results.length > 0 && (
          <div className="card mb-6 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th className="py-2.5 pl-4 font-normal">Where the job was found</th>
                  <th className="px-3 py-2.5 text-right font-normal">Applied</th>
                  <th className="px-3 py-2.5 text-right font-normal">Replies</th>
                  <th className="py-2.5 pl-3 pr-4 text-right font-normal">Interviews</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {results.map((r) => (
                  <tr key={r.name} className="border-b border-border last:border-b-0">
                    <td className="py-2.5 pl-4 font-medium">{r.name}</td>
                    <td className="px-3 py-2.5 text-right">{r.applied}</td>
                    <td className="px-3 py-2.5 text-right">{r.replies}{r.applied >= 5 && <span className="ml-1.5 text-xs text-muted">{Math.round((100 * r.replies) / r.applied)}%</span>}</td>
                    <td className="py-2.5 pl-3 pr-4 text-right">{r.interviews}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-border px-4 py-2.5 text-xs text-muted">Mark “Got a reply?” when a company answers, so you can see which sources work for you.</p>
          </div>
        )}

        {tab.key === "sent" && (
          <div className="card overflow-hidden">
            {sent.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-muted"><Icon name="send" className="h-5 w-5" /></span>
                <p className="text-sm font-medium">Nothing sent yet</p>
                <p className="max-w-sm text-sm text-muted">Open a job with an HR email and use “Email HR with my resume”, or turn on auto-send.</p>
                <Link href="/jobs" className="btn-ghost mt-2 h-8 px-3 text-xs">Browse jobs</Link>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {sent.map((s) => (
                  <li key={`${s.kind}-${s.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-[#0f0f0f]">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold uppercase">
                      {s.company.trim()[0] ?? "?"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{s.title}</p>
                      <p className="truncate text-xs text-muted">{s.company} · {s.emailedTo}</p>
                    </div>
                    <ReplyButton kind={s.kind} id={s.id} replied={!!s.repliedAt} />
                    <span className="hidden whitespace-nowrap text-xs tabular-nums text-muted sm:inline">{fmt(s.emailedAt!)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* The templates and Auto-send are one form (one Save); it stays mounted so edits survive switching between them */}
        <TemplateForm
          tab={tab.key}
          initial={{
            subject: settings?.subject ?? DEFAULT_SUBJECT,
            body: settings?.body ?? DEFAULT_BODY,
            abroadSubject: settings?.abroadSubject ?? ABROAD_SUBJECT,
            abroadBody: settings?.abroadBody ?? ABROAD_BODY,
            founderSubject: settings?.founderSubject ?? FOUNDER_SUBJECT,
            founderBody: settings?.founderBody ?? FOUNDER_BODY,
            autoSend: settings?.autoSend ?? false,
            autoSendAbroad: settings?.autoSendAbroad ?? false,
            autoMinScore: settings?.autoMinScore ?? 75,
            dailyLimit: settings?.dailyLimit ?? 10,
          }}
          defaults={{ subject: DEFAULT_SUBJECT, body: DEFAULT_BODY, abroadSubject: ABROAD_SUBJECT, abroadBody: ABROAD_BODY,
            founderSubject: FOUNDER_SUBJECT, founderBody: FOUNDER_BODY }}
          sample={sampleFor(SAMPLE)}
          sampleAbroad={sampleFor(SAMPLE_ABROAD)}
          sampleFounder={{ ...sampleFor(SAMPLE_STARTUP), what_they_do: "Invoices for small shops" }}
          connected={connected}
          sentToday={sentToday + startupsToday}
          resumeName={resume?.fileName ?? null}
        />
      </div>
    </>
  );
}
