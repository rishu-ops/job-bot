import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { FEEDBACK_REASONS } from "./types";

const REASONS = new Set<string>(FEEDBACK_REASONS.map((r) => r.value));

export type Feedback = "up" | "down" | null;

/** Thumbs up / down on one of the user's matches (null clears it). Down moves it to Not interested;
 *  clearing a down brings it back. Returns false when the job isn't theirs. */
export async function applyFeedback(userId: string, userJobId: number, feedback: Feedback, reason: string | null = null) {
  const where = { id: userJobId, userId };
  const current = await db.userJob.findFirst({ where, select: { status: true, feedback: true } });
  if (!current) return false;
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
  return true;
}

/** The signature on a phone notification's Interested / Not for me button, so it works without signing in.
 *  The worker signs the same text with the same key (jobbot/notify.py, feedback_token). */
export function feedbackToken(userJobId: number, value: "up" | "down") {
  return createHmac("sha256", process.env.ENCRYPTION_KEY ?? "").update(`job-feedback:${userJobId}:${value}`).digest("hex").slice(0, 32);
}

export function validFeedbackToken(userJobId: number, value: "up" | "down", token: string) {
  const want = Buffer.from(feedbackToken(userJobId, value));
  const got = Buffer.from(token);
  return !!process.env.ENCRYPTION_KEY && got.length === want.length && timingSafeEqual(got, want);
}
