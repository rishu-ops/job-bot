"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { encrypt } from "@/lib/crypto";
import { daysAgo } from "@/lib/data";
import { db } from "@/lib/db";
import { ABROAD_BODY, ABROAD_SUBJECT, DEFAULT_BODY, DEFAULT_SUBJECT, FOUNDER_BODY, FOUNDER_SUBJECT, fillTemplate, sendWithResume, smtpError, transport } from "@/lib/mail";
import { requireUser } from "@/lib/session";
import { FOUNDERS_PER_DAY, unfinished } from "@/lib/types";

export type MailState = { ok?: boolean; error?: string; message?: string };

const MailboxInput = z.object({
  fromName: z.string().trim().min(1, "Enter your name").max(100),
  fromEmail: z.email("Enter a valid email address").max(200),
  // Gmail shows app passwords as "abcd efgh ijkl mnop"
  password: z.string().transform((s) => s.replace(/\s+/g, "")).pipe(z.string().max(200)),
  smtpHost: z.string().trim().min(3).max(200),
  smtpPort: z.coerce.number().int().min(1).max(65535),
});

/** Log in to the mail server to check the details, then save them (password encrypted). */
export async function saveMailbox(_prev: MailState, form: FormData): Promise<MailState> {
  const user = await requireUser();
  const parsed = MailboxInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  const { password, ...rest } = parsed.data;

  const existing = await db.mailSettings.findUnique({ where: { userId: user.id } });
  // An empty password keeps the saved one (the form never shows it)
  const encrypted = password ? encrypt(password) : existing?.passwordEncrypted;
  if (!encrypted) return { error: "Enter the app password." };
  if (password) {
    try {
      await transport({ host: rest.smtpHost, port: rest.smtpPort, user: rest.fromEmail, pass: password }).verify();
    } catch (e) {
      return { error: smtpError(e) };
    }
  }

  const data = { ...rest, passwordEncrypted: encrypted };
  await db.mailSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, subject: DEFAULT_SUBJECT, body: DEFAULT_BODY, ...data },
    update: data,
  });
  revalidatePath("/email");
  return { ok: true };
}

export async function disconnectMailbox() {
  const user = await requireUser();
  await db.mailSettings.updateMany({
    where: { userId: user.id },
    data: { passwordEncrypted: null, autoSend: false, autoSendAbroad: false },
  });
  revalidatePath("/email");
}

const TemplateInput = z.object({
  subject: z.string().trim().min(3, "Write a subject").max(300),
  body: z.string().trim().min(20, "Write the email").max(5000),
  abroadSubject: z.string().trim().min(3, "Write a subject for jobs abroad").max(300),
  abroadBody: z.string().trim().min(20, "Write the email for jobs abroad").max(5000),
  founderSubject: z.string().trim().min(3, "Write a subject for founders").max(300),
  founderBody: z.string().trim().min(20, "Write the email for founders").max(5000),
  autoSend: z.literal("on").optional(),
  autoSendAbroad: z.literal("on").optional(),
  autoMinScore: z.coerce.number().int().min(0).max(100),
  dailyLimit: z.coerce.number().int().min(1).max(25),
});

export async function saveTemplate(_prev: MailState, form: FormData): Promise<MailState> {
  const user = await requireUser();
  const parsed = TemplateInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  const { autoSend, autoSendAbroad, ...rest } = parsed.data;
  const existing = await db.mailSettings.findUnique({ where: { userId: user.id } });
  if ((autoSend || autoSendAbroad) && !existing?.passwordEncrypted) return { error: "Connect your mailbox before turning on auto-send." };
  const missing = autoSendAbroad && unfinished(`${rest.abroadSubject}\n${rest.abroadBody}`);
  if (missing) return { error: `Fill in ${missing} on the Jobs abroad tab before turning on auto-send for them.` };

  const data = { ...rest, autoSend: !!autoSend, autoSendAbroad: !!autoSendAbroad };
  await db.mailSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, fromName: user.name, ...data },
    update: data,
  });
  revalidatePath("/email");
  return { ok: true };
}

const SAMPLE_JOB = {
  title: "Frontend Developer",
  company: "Example Technologies",
  location: "Bangalore",
  description: "We are looking for a developer with React, TypeScript, Next.js and Node.js experience.",
};

/** Send the saved template, filled in for a sample job, to the user's own address or one they type in. */
export async function sendTestEmail(_prev: MailState, form: FormData): Promise<MailState> {
  const user = await requireUser();
  const typed = String(form.get("to") ?? "").trim();
  if (typed && !z.email().max(200).safeParse(typed).success) return { error: "Enter a valid email address." };
  const [settings, resume, profile] = await Promise.all([
    db.mailSettings.findUnique({ where: { userId: user.id } }),
    db.resumeFile.findUnique({ where: { userId: user.id } }),
    db.profile.findUnique({ where: { userId: user.id } }),
  ]);
  if (!settings?.fromEmail || !settings.passwordEncrypted) return { error: "Connect your mailbox first." };
  if (!resume) return { error: "Upload your resume on the Job profile page first." };
  const me = { name: settings.fromName || user.name, email: settings.fromEmail };
  const p = { skills: profile?.skills ?? [], experienceYears: profile?.experienceYears ?? 0, resumeText: profile?.resumeText ?? null };
  const to = typed || settings.fromEmail;
  try {
    await sendWithResume(settings, resume, {
      to,
      subject: `[Test] ${fillTemplate(settings.subject, SAMPLE_JOB, p, me)}`,
      body: fillTemplate(settings.body, SAMPLE_JOB, p, me),
    });
  } catch (e) {
    return { error: smtpError(e) };
  }
  return { ok: true, message: `Sent to ${to}` };
}

// ------------------------------------------------------------ one job (Jobs page)

export type Draft = { error?: string; to?: string[]; subject?: string; body?: string; resume?: string };

/** The template filled in for one of the user's jobs, for them to check before sending. */
export async function draftJobEmail(userJobId: number): Promise<Draft> {
  const user = await requireUser();
  const [uj, settings, resume, profile] = await Promise.all([
    db.userJob.findFirst({ where: { id: userJobId, userId: user.id }, include: { job: true } }),
    db.mailSettings.findUnique({ where: { userId: user.id } }),
    db.resumeFile.findUnique({ where: { userId: user.id }, select: { fileName: true } }),
    db.profile.findUnique({ where: { userId: user.id } }),
  ]);
  if (!uj) return { error: "Job not found." };
  if (!settings?.fromEmail || !settings.passwordEncrypted) return { error: "mailbox" };
  if (!resume) return { error: "resume" };
  const to = uj.job.emails.split(",").map((e) => e.trim()).filter(Boolean);
  if (!to.length) return { error: "This job has no HR email." };
  const me = { name: settings.fromName || user.name, email: settings.fromEmail };
  const p = { skills: profile?.skills ?? [], experienceYears: profile?.experienceYears ?? 0, resumeText: profile?.resumeText ?? null };
  return {
    to,
    subject: fillTemplate(uj.job.abroad ? settings.abroadSubject ?? ABROAD_SUBJECT : settings.subject, uj.job, p, me),
    body: fillTemplate(uj.job.abroad ? settings.abroadBody ?? ABROAD_BODY : settings.body, uj.job, p, me),
    resume: resume.fileName,
  };
}

const SendInput = z.object({
  to: z.email("That isn't a valid email address").max(200),
  subject: z.string().trim().min(1, "Write a subject").max(300),
  body: z.string().trim().min(1, "Write the email").max(10000),
});

/** Email HR about a job with the resume attached, and mark the job Applied. */
export async function sendJobEmail(userJobId: number, input: z.input<typeof SendInput>): Promise<MailState> {
  const user = await requireUser();
  const parsed = SendInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  const missing = unfinished(`${parsed.data.subject}\n${parsed.data.body}`);
  if (missing) return { error: `Fill in or remove ${missing} first.` };
  const [uj, settings, resume] = await Promise.all([
    db.userJob.findFirst({ where: { id: userJobId, userId: user.id }, select: { id: true, status: true } }),
    db.mailSettings.findUnique({ where: { userId: user.id } }),
    db.resumeFile.findUnique({ where: { userId: user.id } }),
  ]);
  if (!uj) return { error: "Job not found." };
  if (!settings || !resume) return { error: "Connect your mailbox and upload your resume first." };
  try {
    await sendWithResume(settings, resume, parsed.data);
  } catch (e) {
    return { error: smtpError(e) };
  }
  await db.userJob.update({
    where: { id: uj.id },
    data: {
      emailedAt: new Date(),
      emailedTo: parsed.data.to,
      ...(["new", "notified"].includes(uj.status) && { status: "applied" }),
    },
  });
  revalidatePath("/jobs");
  revalidatePath("/email");
  revalidatePath("/");
  return { ok: true };
}

// ------------------------------------------------------------ startups (Founders page)

/** The founder template filled in for a suggested startup. The user finishes it before sending. */
export async function draftFounderEmail(userStartupId: number): Promise<Draft> {
  const user = await requireUser();
  const [us, settings, resume, profile] = await Promise.all([
    db.userStartup.findFirst({ where: { id: userStartupId, userId: user.id }, include: { startup: true } }),
    db.mailSettings.findUnique({ where: { userId: user.id } }),
    db.resumeFile.findUnique({ where: { userId: user.id }, select: { fileName: true } }),
    db.profile.findUnique({ where: { userId: user.id } }),
  ]);
  if (!us) return { error: "Startup not found." };
  if (!settings?.fromEmail || !settings.passwordEncrypted) return { error: "mailbox" };
  if (!resume) return { error: "resume" };
  const s = us.startup;
  const me = { name: settings.fromName || user.name, email: settings.fromEmail };
  const p = { skills: profile?.skills ?? [], experienceYears: profile?.experienceYears ?? 0, resumeText: profile?.resumeText ?? null };
  const job = { title: s.openJobs.join(", "), company: s.name, location: "", description: `${s.description}\n${s.tags.join(", ")}` };
  const extra = { what_they_do: s.oneLiner.trim().replace(/\.$/, "") || "your product" };
  return {
    to: [s.email],
    subject: fillTemplate(settings.founderSubject ?? FOUNDER_SUBJECT, job, p, me, extra),
    body: fillTemplate(settings.founderBody ?? FOUNDER_BODY, job, p, me, extra),
    resume: resume.fileName,
  };
}

/** Send a founder email the user has checked: a few a day, and no address twice within a month. */
export async function sendFounderEmail(userStartupId: number, input: z.input<typeof SendInput>): Promise<MailState> {
  const user = await requireUser();
  const parsed = SendInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  const { to, subject, body } = parsed.data;
  const missing = unfinished(`${subject}\n${body}`);
  if (missing) return { error: `Fill in or remove ${missing} first.` };
  const sameAddress = { userId: user.id, emailedAt: { gte: daysAgo(30) }, emailedTo: { equals: to, mode: "insensitive" as const } };
  const [us, settings, resume, today, jobBefore, startupBefore] = await Promise.all([
    db.userStartup.findFirst({ where: { id: userStartupId, userId: user.id }, select: { id: true } }),
    db.mailSettings.findUnique({ where: { userId: user.id } }),
    db.resumeFile.findUnique({ where: { userId: user.id } }),
    db.userStartup.count({ where: { userId: user.id, emailedAt: { gte: daysAgo(1) } } }),
    db.userJob.count({ where: sameAddress }),
    db.userStartup.count({ where: sameAddress }),
  ]);
  if (!us) return { error: "Startup not found." };
  if (!settings || !resume) return { error: "Connect your mailbox and upload your resume first." };
  if (today >= FOUNDERS_PER_DAY) return { error: `That's ${FOUNDERS_PER_DAY} founder emails in 24 hours. Send more tomorrow.` };
  if (jobBefore + startupBefore) return { error: "You already emailed this address in the last 30 days." };
  try {
    await sendWithResume(settings, resume, { to, subject, body });
  } catch (e) {
    return { error: smtpError(e) };
  }
  await db.userStartup.update({ where: { id: us.id }, data: { status: "sent", emailedAt: new Date(), emailedTo: to } });
  revalidatePath("/founders");
  revalidatePath("/email");
  return { ok: true };
}

/** Not interested in a startup (or bring it back). Sent ones stay as they are. */
export async function skipStartup(userStartupId: number, skip: boolean) {
  const user = await requireUser();
  await db.userStartup.updateMany({
    where: { id: userStartupId, userId: user.id, emailedAt: null },
    data: { status: skip ? "skipped" : "suggested" },
  });
  revalidatePath("/founders");
}

/** The user says a company answered (or takes it back). */
export async function setReplied(kind: "job" | "startup", id: number, replied: boolean) {
  const user = await requireUser();
  const args = { where: { id, userId: user.id }, data: { repliedAt: replied ? new Date() : null } };
  if (kind === "job") await db.userJob.updateMany(args);
  else await db.userStartup.updateMany(args);
  revalidatePath("/email");
  revalidatePath("/founders");
}
