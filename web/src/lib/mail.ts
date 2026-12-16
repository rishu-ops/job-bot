import "server-only";
import nodemailer from "nodemailer";
import type { MailSettings, ResumeFile } from "@/generated/prisma/client";
import { decrypt } from "./crypto";

// Emails to HR, sent from the user's own mailbox with their resume attached.
// jobbot/mailer.py fills the template the same way for the worker's auto-send.

export const DEFAULT_SUBJECT = "Application for {job_title} – {my_name}";
export const DEFAULT_BODY = `Dear Hiring Team at {company},

I came across the {job_title} opening at {company} and would like to apply for it. I have hands-on experience with {skills}, and I believe my background is a good fit for this role.

I have attached my resume for your review. I would welcome the chance to talk about how I can contribute to your team.

Thank you for your time and consideration.

Best regards,
{my_name}
{my_email}`;

// Remote jobs at companies abroad. The [add …] part is for the user to fill in: an email that still has it
// can't be sent (unfinished() in types.ts).
export const ABROAD_SUBJECT = "{job_title} – {my_name} (remote from India)";
export const ABROAD_BODY = `Hi {company} team,

I saw your post for the {job_title} role and would like to apply. I'm a developer in India with {experience} of experience, and I work with {skills}.

I'm looking for a remote role and can overlap with your working hours. A contract or a full-time position both work for me.

My work: [add your GitHub or portfolio link]

My resume is attached. If it looks like a fit, I'd be glad to have a short call or do a small task.

Thanks,
{my_name}
{my_email}`;

// The first email to a startup's founders. The "what you like" line has to be written for each one.
export const FOUNDER_SUBJECT = "Developer who'd like to help {company}";
export const FOUNDER_BODY = `Hi {company} team,

I came across {company} ({what_they_do}). [add one line: what you like about it, or an idea for it]

I'm a developer in India with {experience} of experience in {skills}. I work remotely, and a contract or a full-time role both work for me.

My work: [add your GitHub or portfolio link]

Could you use another pair of hands? My resume is attached, and I'd be glad to start with a small task.

Thanks,
{my_name}
{my_email}`;

export const RESUME_MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The alias as written in the text (keeps "Node.js" / "React" casing), or null if absent. */
function spelledIn(alias: string, text: string): string | null {
  return text.match(new RegExp(`(?<![a-z0-9.])${escape(alias)}(?![a-z0-9])`, "i"))?.[0] ?? null;
}

/** "a, b, c and d" */
function joinList(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

// Longer skills that contain a shorter one: "React Native" in a post doesn't mean React
const COMPOUNDS = ["react native", "c++", "c#", "objective-c", "vue native", "node-red"];

/** The job text without the longer skills (from the user's list and COMPOUNDS) that contain `alias`. */
function withoutLonger(alias: string, text: string, others: string[]): string {
  const a = alias.toLowerCase();
  return others
    .filter((o) => o.length > a.length && spelledIn(a, o))
    .reduce((t, o) => t.replace(new RegExp(`(?<![a-z0-9.])${escape(o)}(?![a-z0-9])`, "gi"), " "), text);
}

/** The user's skills that the job asks for (up to 5), spelled like the resume or job post spells them.
 *  Skills the job doesn't mention are left out, so a frontend post doesn't get "Node.js". If the post
 *  names none of them, the first 3 skills on the profile are used. */
export function skillsFor(skills: string[], jobText: string, resumeText: string): string {
  const all = [...skills.flatMap((s) => s.split("|")), ...COMPOUNDS].map((a) => a.toLowerCase());
  const named = skills.map((s) => {
    const aliases = s.split("|");
    const inJob = aliases.some((a) => spelledIn(a, withoutLonger(a, jobText, all.filter((o) => !aliases.includes(o)))));
    const name = aliases.map((a) => spelledIn(a, resumeText) ?? spelledIn(a, jobText)).find(Boolean)
      ?? aliases[0].charAt(0).toUpperCase() + aliases[0].slice(1);
    return { name, inJob };
  });
  const asked = named.filter((s) => s.inJob);
  const picked = (asked.length ? asked : named.slice(0, 3)).slice(0, 5);
  return joinList([...new Set(picked.map((s) => s.name))]);
}

export function experienceText(years: number): string {
  if (years < 1) return "under 1 year";
  return years === 1 ? "1 year" : `${years} years`;
}

export type TemplateJob = { title: string; company: string; location: string; description: string | null };
export type TemplateProfile = { skills: string[]; experienceYears: number; resumeText: string | null };

/** Fill {placeholders}; unknown ones are left as typed. */
export function fillTemplate(
  template: string,
  job: TemplateJob,
  profile: TemplateProfile,
  me: { name: string; email: string },
  extra: Record<string, string> = {},
): string {
  const values: Record<string, string> = {
    job_title: job.title,
    company: job.company || "your company",
    location: job.location,
    my_name: me.name,
    my_email: me.email,
    skills: skillsFor(profile.skills, `${job.title}\n${job.description ?? ""}`, profile.resumeText ?? ""),
    experience: experienceText(profile.experienceYears),
    ...extra,
  };
  return template.replace(/\{(\w+)\}/g, (m, key: string) => values[key] ?? m);
}

export type SmtpLogin = { host: string; port: number; user: string; pass: string };

export function transport({ host, port, user, pass }: SmtpLogin) {
  // 465 = TLS from the start; 587 and others upgrade with STARTTLS
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 20_000,
    socketTimeout: 30_000,
  });
}

/** Turn an SMTP failure into something the user can act on. */
export function smtpError(e: unknown): string {
  const err = e as { code?: string; responseCode?: number; message?: string };
  if (err.code === "EAUTH" || err.responseCode === 535 || err.responseCode === 534) {
    return "The mail server rejected the login. For Gmail, use an app password (not your normal password).";
  }
  if (err.code === "ETIMEDOUT" || err.code === "ECONNECTION" || err.code === "ESOCKET" || err.code === "EDNS") {
    return "Couldn't connect to the mail server. Check the server name and port.";
  }
  if (err.responseCode === 550 || err.responseCode === 553) return "The mail server refused that address.";
  return err.message ? `Sending failed: ${err.message.slice(0, 200)}` : "Sending failed.";
}

/** Send one email with the resume attached. Throws on failure (see smtpError). */
export async function sendWithResume(
  settings: MailSettings,
  resume: ResumeFile,
  mail: { to: string; subject: string; body: string },
) {
  if (!settings.fromEmail || !settings.passwordEncrypted) throw new Error("Connect your mailbox first.");
  const login = { host: settings.smtpHost, port: settings.smtpPort, user: settings.fromEmail, pass: decrypt(settings.passwordEncrypted) };
  await transport(login).sendMail({
    from: settings.fromName ? { name: settings.fromName, address: settings.fromEmail } : settings.fromEmail,
    to: mail.to,
    subject: mail.subject,
    text: mail.body,
    attachments: [{ filename: resume.fileName, content: Buffer.from(resume.data), contentType: resume.mimeType }],
  });
}
