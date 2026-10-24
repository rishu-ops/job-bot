import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "./db";

/** Optional allowlist: if ALLOWED_EMAILS is set, only those emails may sign in; if empty, anyone can. */
export function isAllowed(email: string | null | undefined): boolean {
  const allowed = (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.length === 0 || (!!email && allowed.includes(email.toLowerCase()));
}

const devLogin = process.env.AUTH_DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";

export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      prompt: "select_account",
    },
  },
  // Email+password exists only for local testing (AUTH_DEV_LOGIN=true)
  emailAndPassword: { enabled: devLogin },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          if (!isAllowed(user.email)) {
            throw new APIError("FORBIDDEN", { message: "This email isn't allowed to sign in." });
          }
        },
      },
    },
    session: {
      create: {
        // Also blocks people removed from ALLOWED_EMAILS after signing up (when the list is used)
        before: async (session) => {
          const user = await db.user.findUnique({ where: { id: session.userId } });
          if (!isAllowed(user?.email)) {
            throw new APIError("FORBIDDEN", { message: "This email isn't allowed to sign in." });
          }
        },
      },
    },
  },
  plugins: [nextCookies()],
});

/**
 * Local development only: skip sign-in and act as AUTH_BYPASS_EMAIL (or the oldest account).
 * Never on in a production build, so Vercel always requires a real login.
 */
export const authBypass = process.env.AUTH_BYPASS === "true" && process.env.NODE_ENV !== "production";

export const googleConfigured = !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
export const devLoginEnabled = devLogin;
