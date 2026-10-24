"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { applyFeedback } from "@/lib/feedback";
import { JOB_STATUSES } from "@/lib/types";

const ALLOWED = new Set<string>(JOB_STATUSES.map((s) => s.value));

export async function setJobStatus(userJobId: number, status: string) {
  const user = await requireUser();
  if (!ALLOWED.has(status)) return;
  // updateMany with userId so nobody can change another user's job
  await db.userJob.updateMany({ where: { id: userJobId, userId: user.id }, data: { status } });
  revalidatePath("/jobs");
  revalidatePath("/");
}

/** Thumbs up / down on a match (null clears it). Down moves it to Not interested; clearing a down brings it back. */
export async function setJobFeedback(userJobId: number, feedback: "up" | "down" | null, reason: string | null = null) {
  const user = await requireUser();
  await applyFeedback(user.id, userJobId, feedback, reason);
  revalidatePath("/jobs");
  revalidatePath("/");
}
