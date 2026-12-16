"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { RESUME_MIME } from "@/lib/mail";
import { BUILTIN_VARS, MAX_VARS, VAR_NAME } from "@/lib/posts";
import { resumeText, suggestFromResume, type ResumeSuggestions } from "@/lib/resume";
import { requireUser } from "@/lib/session";

const list = z
  .string()
  .transform((s) => JSON.parse(s || "[]"))
  .pipe(z.array(z.string().trim().min(1).max(80)).max(60));

const ProfileInput = z.object({
  roles: z
    .string()
    .transform((s) => JSON.parse(s || "[]"))
    .pipe(
      z
        .array(
          z.object({
            search: z.string().trim().min(2).max(80),
            titleWords: z.array(z.string().trim()).transform((w) => w.filter(Boolean).slice(0, 15)),
            main: z.boolean().optional(),
            freshersOnly: z.boolean().optional(),
          }),
        )
        .min(1, "Add at least one job type")
        .max(10),
    ),
  locations: list.pipe(z.array(z.string()).min(1, "Add at least one city")),
  skills: list,
  excludeWords: list,
  postsAreas: list.optional(),
  postsPhrases: z
    .string()
    .transform((s) => JSON.parse(s || "[]"))
    .pipe(z.array(z.string().trim().min(3, "Search phrases need at least 3 letters").max(100)).max(20))
    .optional(),
  // the user's own phrase placeholders: { "level": ["junior", "fresher"] }
  postsVars: z
    .string()
    .transform((s) => JSON.parse(s || "{}"))
    .pipe(
      z
        .record(
          z.string().regex(VAR_NAME, "Placeholder names use a–z, 0–9 and _ (2–20 characters)")
            .refine((n) => !BUILTIN_VARS.includes(n), "{role} and {city} are built in"),
          z.array(z.string().trim().min(1).max(60)).max(20),
        )
        .refine((v) => Object.keys(v).length <= MAX_VARS, `At most ${MAX_VARS} placeholders`),
    )
    .optional(),
  workModes: list
    .pipe(z.array(z.enum(["onsite", "hybrid", "remote"])).min(1, "Pick at least one work mode"))
    .optional(),
  experienceYears: z.coerce.number().min(0).max(40),
  maxRequiredYears: z.coerce.number().min(0).max(40),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  maxJobsPerAlert: z.coerce.number().int().min(1).max(30).optional(),
  postsEveryHours: z.coerce.number().int().min(6).max(168).optional(),
  minSalaryLpa: z
    .string()
    .optional()
    .transform((s) => (s && s.trim() ? Number(s) : null))
    .pipe(z.number().min(0).max(500).nullable()),
  description: z.string().max(2000).optional(),
  resumeText: z.string().max(60000).optional(),
  resumeFileName: z.string().max(200).optional(),
  postsEnabled: z.literal("on").optional(),
  paused: z.literal("on").optional(),
  jobFocus: z.enum(["contact", "all"]).optional(),
  // sent as on / off, so a form without the switch (the wizard) leaves it alone
  abroadRemote: z.enum(["on", "off"]).optional(),
});

export type SaveState = { ok?: boolean; error?: string };

const AlertsInput = z.object({
  minScore: z.coerce.number().int().min(0).max(100),
  maxJobsPerAlert: z.coerce.number().int().min(1).max(30),
  paused: z.literal("on").optional(),
});

/** Alert settings (Notifications page). */
export async function saveAlerts(_prev: SaveState, form: FormData): Promise<SaveState> {
  const user = await requireUser();
  const parsed = AlertsInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  const { paused, ...rest } = parsed.data;
  const { count } = await db.profile.updateMany({ where: { userId: user.id }, data: { ...rest, paused: !!paused } });
  if (!count) return { error: "Set up your job profile first." };
  revalidatePath("/", "layout");
  return { ok: true };
}

const PostSettingsInput = ProfileInput.pick({ postsAreas: true, postsPhrases: true, postsVars: true }).extend({
  postsEveryHours: z.coerce.number().int().min(6).max(168),
  postsEnabled: z.literal("on").optional(),
  postsSites: z
    .string()
    .transform((s) => JSON.parse(s || "[]"))
    .pipe(z.array(z.enum(["linkedin", "x", "instagram", "telegram", "facebook"])).min(1, "Pick at least one site to search"))
    .optional(),
});

/** LinkedIn post search settings (LinkedIn posts page). */
export async function savePostSettings(_prev: SaveState, form: FormData): Promise<SaveState> {
  const user = await requireUser();
  const parsed = PostSettingsInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  const p = parsed.data;
  const { count } = await db.profile.updateMany({
    where: { userId: user.id },
    data: {
      postsEnabled: !!p.postsEnabled,
      postsEveryHours: p.postsEveryHours,
      ...(p.postsAreas && { postsAreas: p.postsAreas }),
      ...(p.postsPhrases && { postsPhrases: [...new Set(p.postsPhrases)] }),
      ...(p.postsVars && { postsVars: p.postsVars }),
      ...(p.postsSites && { postsSites: [...new Set(p.postsSites)] }),
    },
  });
  if (!count) return { error: "Set up your job profile first." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveProfile(_prev: SaveState, form: FormData): Promise<SaveState> {
  const user = await requireUser();
  const parsed = ProfileInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(" · ") };
  }
  const p = parsed.data;
  const roles = p.roles.map((r) => ({
    ...r,
    // a role with no title words matches on its own search words
    titleWords: r.titleWords.length
      ? r.titleWords
      : r.search.toLowerCase().split(/\s+/).filter((w) => !["developer", "engineer", "fresher"].includes(w)),
  }));
  if (!roles.some((r) => r.main)) roles[0].main = true;

  // Remote work mode means searching "Remote" too
  const locations = [...p.locations];
  if (p.workModes?.includes("remote") && !locations.some((l) => l.toLowerCase() === "remote")) locations.push("Remote");
  if (p.workModes && !p.workModes.includes("remote")) {
    locations.splice(0, locations.length, ...locations.filter((l) => l.toLowerCase() !== "remote"));
  }

  const data = {
    roles,
    locations,
    skills: p.skills.map((s) => s.toLowerCase()),
    excludeWords: p.excludeWords.map((s) => s.toLowerCase()),
    experienceYears: p.experienceYears,
    maxRequiredYears: p.maxRequiredYears,
    minSalaryLpa: p.minSalaryLpa,
    // fields only some forms send (the wizard sends alert and LinkedIn settings too; the profile page
    // doesn't, they have their own forms): leave them alone when absent
    ...(p.postsAreas && { postsAreas: p.postsAreas }),
    ...(p.postsPhrases && { postsPhrases: [...new Set(p.postsPhrases)] }),
    ...(p.postsVars && { postsVars: p.postsVars }),
    ...(p.minScore !== undefined && { minScore: p.minScore }),
    ...(p.maxJobsPerAlert !== undefined && { maxJobsPerAlert: p.maxJobsPerAlert }),
    ...(p.postsEveryHours !== undefined && { postsEveryHours: p.postsEveryHours }),
    ...(p.postsEnabled && { postsEnabled: true }),
    ...(p.paused && { paused: true }),
    ...(p.workModes && { workModes: p.workModes }),
    ...(p.jobFocus && { jobFocus: p.jobFocus }),
    ...(p.abroadRemote && { abroadRemote: p.abroadRemote === "on" }),
    ...(p.description !== undefined && { description: p.description.trim() || null }),
    ...(p.resumeText !== undefined && { resumeText: p.resumeText || null, resumeFileName: p.resumeFileName || null }),
  };
  await db.profile.upsert({ where: { userId: user.id }, create: { userId: user.id, postsAreas: [], ...data }, update: data });
  revalidatePath("/", "layout");
  return { ok: true };
}

export type ResumeState = { error?: string; fileName?: string; suggestions?: ResumeSuggestions };

/** Read an uploaded resume and suggest skills, experience, job types and cities. Only the file is
 *  saved now (it's attached to emails to HR); the text and skills are saved by applyResume / saveProfile. */
export async function analyzeResume(_prev: ResumeState, form: FormData): Promise<ResumeState> {
  const user = await requireUser();
  const file = form.get("resume");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a resume file first." };
  // Vercel rejects request bodies over 4.5 MB, so cap below that
  if (file.size > 4 * 1024 * 1024) return { error: "That file is over 4 MB." };
  try {
    const text = (await resumeText(file)).replace(/\s+\n/g, "\n").trim();
    if (text.length < 100) {
      return { error: "Couldn't read text from this file. If it's a scanned image, upload a text PDF or DOCX." };
    }
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    const data = { fileName: file.name.slice(0, 200), mimeType: RESUME_MIME[ext] ?? "application/octet-stream",
      data: new Uint8Array(await file.arrayBuffer()), uploadedAt: new Date() };
    await db.resumeFile.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
    return { fileName: file.name, suggestions: suggestFromResume(text.slice(0, 60000)) };
  } catch (e) {
    return { error: e instanceof Error && e.message.startsWith("Upload") ? e.message : "Couldn't read this file." };
  }
}

/** Save an analysed resume on the profile, optionally adding its skills to the user's skills. */
export async function applyResume(text: string, fileName: string, addSkills: string[]): Promise<SaveState> {
  const user = await requireUser();
  const profile = await db.profile.findUnique({ where: { userId: user.id } });
  if (!profile) return { error: "Set up your profile first." };
  const known = new Set(profile.skills.map((s) => s.split("|")[0]));
  const skills = [...profile.skills, ...addSkills.filter((s) => !known.has(s.split("|")[0])).map((s) => s.toLowerCase())];
  await db.profile.update({
    where: { userId: user.id },
    data: { resumeText: text.slice(0, 60000), resumeFileName: fileName.slice(0, 200), skills },
  });
  revalidatePath("/profile");
  return { ok: true };
}

export async function removeResume() {
  const user = await requireUser();
  await db.profile.update({ where: { userId: user.id }, data: { resumeText: null, resumeFileName: null } });
  await db.resumeFile.deleteMany({ where: { userId: user.id } });
  revalidatePath("/profile");
  revalidatePath("/email");
}
