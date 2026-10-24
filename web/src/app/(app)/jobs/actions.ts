"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { FEEDBACK_REASONS, JOB_STATUSES } from "@/lib/types";

const ALLOWED = new Set<string>(JOB_STATUSES.map((s) => s.value));

export async function setJobStatus(userJobId: number, status: string) {
  const user = await requireUser();
  if (!ALLOWED.has(status)) return;
  // updateMany with userId so nobody can change another user's job
  await db.userJob.updateMany({ where: { id: userJobId, userId: user.id }, data: { status } });
  revalidatePath("/jobs");
  revalidatePath("/");
}

const REASONS = new Set<string>(FEEDBACK_REASONS.map((r) => r.value));

/** Thumbs up / down on a match (null clears it). Down moves it to Not interested; clearing a down brings it back. */
export async function setJobFeedback(userJobId: number, feedback: "up" | "down" | null, reason: string | null = null) {
  const user = await requireUser();
  const where = { id: userJobId, userId: user.id };
  const current = await db.userJob.findFirst({ where, select: { status: true, feedback: true } });
  if (!current) return;
  let status = current.status;
  if (feedback === "down" && ["new", "notified"].includes(status)) status = "not_interested";
  if (feedback !== "down" && current.feedback === "down" && status === "not_interested") status = "new";
  await db.userJob.updateMany({
    where,
    data: {
      feedback,
      feedbackReason: feedback === "down" && reason && REASONS.has(reason) ? reason : null,
      feedbackAt: feedback ? new Date() : null,
      status,
    },
  });
  revalidatePath("/jobs");
  revalidatePath("/");
}
