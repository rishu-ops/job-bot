import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

/** The signed-in user's saved resume: shown inline (for the preview), or as a download with ?download=1. */
export async function GET(request: Request) {
  const user = await requireUser();
  const file = await db.resumeFile.findUnique({ where: { userId: user.id } });
  if (!file) return new Response("No resume saved", { status: 404 });

  const download = new URL(request.url).searchParams.has("download");
  const name = encodeURIComponent(file.fileName);
  return new Response(file.data, {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
