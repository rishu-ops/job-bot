"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

const NTFY_SERVER = "https://ntfy.sh";

export async function enableNtfy() {
  const user = await requireUser();
  const existing = await db.notificationChannel.findUnique({ where: { userId_type: { userId: user.id, type: "ntfy" } } });
  if (existing) {
    await db.notificationChannel.update({ where: { id: existing.id }, data: { enabled: true } });
  } else {
    // Long random topic: on ntfy.sh, anyone who knows the name can read it
    const topic = `jobradar-${randomBytes(6).toString("hex")}`;
    await db.notificationChannel.create({ data: { userId: user.id, type: "ntfy", config: { topic } } });
  }
  revalidatePath("/notifications");
}

export async function disableNtfy() {
  const user = await requireUser();
  await db.notificationChannel.updateMany({ where: { userId: user.id, type: "ntfy" }, data: { enabled: false } });
  revalidatePath("/notifications");
}

export async function newNtfyTopic() {
  const user = await requireUser();
  const topic = `jobradar-${randomBytes(6).toString("hex")}`;
  await db.notificationChannel.updateMany({ where: { userId: user.id, type: "ntfy" }, data: { config: { topic } } });
  revalidatePath("/notifications");
}

export type TestState = { ok?: boolean; error?: string };

export async function sendTest(): Promise<TestState> {
  const user = await requireUser();
  const ch = await db.notificationChannel.findUnique({ where: { userId_type: { userId: user.id, type: "ntfy" } } });
  const topic = (ch?.config as { topic?: string } | null)?.topic;
  if (!ch?.enabled || !topic) return { error: "Turn on phone notifications first." };
  try {
    const res = await fetch(NTFY_SERVER, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic,
        title: "✅ Job Radar is connected",
        message: "Job alerts will arrive here. Tap a notification to open the apply page.",
        tags: ["tada"],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok ? { ok: true } : { error: `ntfy answered ${res.status}` };
  } catch {
    return { error: "Couldn't reach ntfy.sh. Check the internet connection and try again." };
  }
}

/** Turn on ntfy (creating a topic if needed) and return the topic name. Used by onboarding. */
export async function ensureNtfyTopic(): Promise<string> {
  await enableNtfy();
  const user = await requireUser();
  const ch = await db.notificationChannel.findUnique({ where: { userId_type: { userId: user.id, type: "ntfy" } } });
  return (ch?.config as { topic: string }).topic;
}
