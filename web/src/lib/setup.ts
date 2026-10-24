import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import type { IconName } from "@/components/icons";
import { db } from "./db";

export type SetupStep = {
  id: string;
  title: string;
  description: string;
  href: string;
  cta: string;
  minutes: number;
  icon: IconName;
  done: boolean;
  /** nice to have: doesn't keep the steps open */
  optional: boolean;
};

/** Cookie set when the user hides the setup guide (see dismissSetup). */
export const SETUP_DISMISSED = "setup-dismissed";

/** The home page's steps: what's set up and what isn't. Required steps first, then optional extras. */
export const getSetup = cache(async (userId: string) => {
  const [profile, resume, channel, key, mail, dismissed, aiKey, rated] = await Promise.all([
    db.profile.findUnique({ where: { userId }, select: { roles: true, locations: true, skills: true, description: true } }),
    db.resumeFile.findUnique({ where: { userId }, select: { userId: true } }),
    db.notificationChannel.findFirst({ where: { userId, enabled: true }, select: { id: true } }),
    db.apiKey.findFirst({ where: { userId }, select: { id: true } }),
    db.mailSettings.findUnique({ where: { userId }, select: { fromEmail: true, passwordEncrypted: true, autoSend: true } }),
    cookies().then((c) => c.has(SETUP_DISMISSED)),
    db.apiKey.findFirst({ where: { userId, model: { not: null } }, select: { id: true } }),
    db.userJob.count({ where: { userId, feedback: { not: null } } }),
  ]);
  const mailbox = !!mail?.fromEmail && !!mail.passwordEncrypted;
  const steps: SetupStep[] = [
    { id: "jobs", title: "Choose the jobs you want", description: "At least one job type and one city to search in.",
      href: "/profile", cta: "Choose jobs", minutes: 2, icon: "briefcase", optional: false,
      done: !!profile && (profile.roles as unknown[]).length > 0 && profile.locations.length > 0 },
    { id: "skills", title: "Add your skills", description: "At least 3. Jobs that mention more of them rank higher.",
      href: "/profile?tab=skills", cta: "Add skills", minutes: 1, icon: "sparkle", optional: false,
      done: (profile?.skills.length ?? 0) >= 3 },
    { id: "resume", title: "Upload your resume", description: "Fills in your skills, and is attached when you email HR.",
      href: "/profile?tab=resume", cta: "Upload resume", minutes: 1, icon: "file", optional: false, done: !!resume },
    { id: "about", title: "Say what you want, in your own words", description: "The kind of work and company you want. The matching reads it.",
      href: "/profile?tab=filters", cta: "Write it", minutes: 1, icon: "user", optional: true, done: !!profile?.description?.trim() },
    { id: "rate", title: "Rate a few matches", description: "Give 3 jobs a 👍 or 👎 and the bot learns what you want.",
      href: "/jobs", cta: "Rate jobs", minutes: 1, icon: "thumbsUp", optional: true, done: rated >= 3 },
    { id: "alerts", title: "Get alerts on your phone", description: "New matches arrive as notifications in the free ntfy app.",
      href: "/notifications", cta: "Turn on", minutes: 2, icon: "bell", optional: true, done: !!channel },
    { id: "posts", title: "Find LinkedIn hiring posts", description: "A free Tavily key finds “we're hiring” posts with HR contacts.",
      href: "/keys", cta: "Add free key", minutes: 2, icon: "megaphone", optional: true, done: !!key },
    { id: "email", title: "Email HR from your mailbox", description: "Send your resume to the HR email in a job post in one click.",
      href: "/email", cta: "Connect mailbox", minutes: 3, icon: "mail", optional: true, done: mailbox },
    { id: "ai", title: "Add an AI key for smarter matching", description: "Free with Groq or Gemini: an AI reads your best matches like a recruiter.",
      href: "/keys?tab=ai", cta: "Add AI key", minutes: 2, icon: "sparkle", optional: true, done: !!aiKey },
    { id: "auto", title: "Send applications automatically", description: "The bot emails HR for your best new matches after each search.",
      href: "/email?tab=auto", cta: "Set up", minutes: 1, icon: "send", optional: true, done: mailbox && !!mail?.autoSend },
  ];
  const required = steps.filter((s) => !s.optional);
  const requiredDone = required.every((s) => s.done);
  const done = steps.filter((s) => s.done).length;
  return {
    steps,
    done,
    total: steps.length,
    requiredLeft: required.filter((s) => !s.done).length,
    requiredDone,
    next: steps.find((s) => !s.done) ?? null,
    // required steps keep it open; once they're done it can be hidden, and it goes when everything is done
    show: done < steps.length && !(requiredDone && dismissed),
  };
});
