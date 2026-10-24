"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { SETUP_DISMISSED } from "@/lib/setup";

/** Hide the setup guide (dashboard checklist and sidebar card) for this browser. */
export async function dismissSetup() {
  (await cookies()).set(SETUP_DISMISSED, "1", { maxAge: 60 * 60 * 24 * 365, path: "/", sameSite: "lax" });
  revalidatePath("/", "layout");
}
