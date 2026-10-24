import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, authBypass } from "./auth";
import { db } from "./db";

/** The signed-in user, or a redirect to /login. Use in every page and action. */
export async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) return session.user;
  if (authBypass) {
    const user = await localUser();
    if (user) return user;
  }
  redirect("/login");
}

/** AUTH_BYPASS: the account to act as locally, AUTH_BYPASS_EMAIL if set, else the oldest one. */
async function localUser() {
  const email = process.env.AUTH_BYPASS_EMAIL?.trim();
  return email
    ? db.user.findUnique({ where: { email } })
    : db.user.findFirst({ orderBy: { createdAt: "asc" } });
}
