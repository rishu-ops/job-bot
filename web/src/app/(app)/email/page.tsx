import Link from "next/link";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { daysAgo } from "@/lib/data";
import { db } from "@/lib/db";
import { DEFAULT_BODY, DEFAULT_SUBJECT } from "@/lib/mail";
import { requireUser } from "@/lib/session";
import { disconnectMailbox } from "./actions";
import { MailboxForm, TemplateForm, TestEmailButton } from "./forms";

const fmt = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function EmailPage() {
  const user = await requireUser();
  const [settings, resume, sent, sentToday] = await Promise.all([
    db.mailSettings.findUnique({ where: { userId: user.id } }),
    db.resumeFile.findUnique({ where: { userId: user.id }, select: { fileName: true, uploadedAt: true } }),
    db.userJob.findMany({
      where: { userId: user.id, emailedAt: { not: null } },
      orderBy: { emailedAt: "desc" },
      take: 10,
      select: { id: true, emailedAt: true, emailedTo: true, job: { select: { title: true, company: true } } },
    }),
    db.userJob.count({ where: { userId: user.id, emailedAt: { gte: daysAgo(1) } } }),
  ]);
  const connected = !!settings?.fromEmail && !!settings.passwordEncrypted;

  return (
    <>
      <PageHeader
        title="Email to HR"
        description="Send your resume to the HR email found in a job post, from your own mailbox, with your own template."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-medium">1. Your mailbox</h2>
              <p className="mt-0.5 text-sm text-muted">Emails go out from your address, so HR replies reach you.</p>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${connected ? "bg-good-soft text-good" : "bg-surface-2 text-muted"}`}>
              {connected ? "Connected" : "Not connected"}
            </span>
          </div>
          {!connected && (
            <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>
                Gmail needs an <b className="text-text">app password</b>: turn on 2-Step Verification, then create one at{" "}
                <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="text-accent hover:underline">
                  myaccount.google.com/apppasswords
                </a>.
              </li>
              <li>Paste the 16-letter password below. It is checked, then saved encrypted.</li>
            </ol>
          )}
          <MailboxForm
            initial={{
              fromName: settings?.fromName || user.name,
              fromEmail: settings?.fromEmail ?? user.email,
              smtpHost: settings?.smtpHost ?? "smtp.gmail.com",
              smtpPort: settings?.smtpPort ?? 465,
            }}
            connected={connected}
          />
          {connected && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <TestEmailButton />
              <form action={disconnectMailbox}>
                <button className="btn-ghost text-bad">Disconnect</button>
              </form>
            </div>
          )}
        </section>

        <section className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-medium">2. Resume to attach</h2>
              <p className="mt-0.5 text-sm text-muted">The file you uploaded on your job profile goes with every email.</p>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${resume ? "bg-good-soft text-good" : "bg-warn-soft text-warn"}`}>
              {resume ? "Ready" : "Missing"}
            </span>
          </div>
          {resume ? (
            <p className="mt-4 flex items-center gap-2 text-sm">
              <Icon name="file" className="h-4 w-4 text-muted" />
              <span className="truncate font-medium">{resume.fileName}</span>
              <span className="text-muted">· uploaded {fmt(resume.uploadedAt)}</span>
            </p>
          ) : (
            <p className="mt-4 text-sm text-muted">
              No resume file yet (older uploads kept only the text).
            </p>
          )}
          <Link href="/profile" className="btn-ghost mt-4">{resume ? "Replace on Job profile" : "Upload on Job profile"}</Link>
        </section>
      </div>

      <section className="card mt-5 p-5">
        <h2 className="font-medium">3. Email template</h2>
        <p className="mt-0.5 text-sm text-muted">
          Filled in for each job. On the Jobs page you can read and edit every email before it goes out.
        </p>
        <TemplateForm
          initial={{
            subject: settings?.subject ?? DEFAULT_SUBJECT,
            body: settings?.body ?? DEFAULT_BODY,
            autoSend: settings?.autoSend ?? false,
            autoMinScore: settings?.autoMinScore ?? 75,
            dailyLimit: settings?.dailyLimit ?? 10,
          }}
          defaults={{ subject: DEFAULT_SUBJECT, body: DEFAULT_BODY }}
          connected={connected}
          sentToday={sentToday}
        />
      </section>

      <section className="card mt-5 overflow-hidden">
        <h2 className="px-5 pt-5 font-medium">Sent recently</h2>
        {sent.length === 0 ? (
          <p className="px-5 pb-5 pt-1 text-sm text-muted">Nothing sent yet.</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <tbody>
              {sent.map((s) => (
                <tr key={s.id} className="border-t border-border">
                  <td className="max-w-0 px-5 py-2.5">
                    <p className="truncate font-medium">{s.job.title}</p>
                    <p className="truncate text-xs text-muted">{s.job.company} · {s.emailedTo}</p>
                  </td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-right tabular-nums text-muted">{fmt(s.emailedAt!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
