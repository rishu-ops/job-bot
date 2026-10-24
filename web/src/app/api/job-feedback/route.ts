import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { applyFeedback, validFeedbackToken } from "@/lib/feedback";

/** The Interested / Not for me buttons on a phone notification: POST ?id=<user job>&v=up|down&t=<signature>.
 *  No sign-in (ntfy calls it in the background); the signature proves the bot made the button. */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const id = Number(url.searchParams.get("id"));
  const value = url.searchParams.get("v");
  const token = url.searchParams.get("t") ?? "";
  if (!Number.isInteger(id) || id <= 0 || (value !== "up" && value !== "down") || !validFeedbackToken(id, value, token)) {
    return new Response("Invalid link", { status: 403 });
  }
  const job = await db.userJob.findUnique({ where: { id }, select: { userId: true } });
  if (!job || !(await applyFeedback(job.userId, id, value))) return new Response("Job not found", { status: 404 });
  revalidatePath("/jobs");
  revalidatePath("/");
  return new Response(value === "up" ? "Saved: interested" : "Saved: not for me");
}
