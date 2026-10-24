import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Quick redirect for visitors with no session cookie. This is only a
// shortcut: every page and action still checks the session with requireUser().
export function proxy(request: NextRequest) {
  // AUTH_BYPASS (local development only): let requireUser() pick the local account
  const bypass = process.env.AUTH_BYPASS === "true" && process.env.NODE_ENV !== "production";
  if (!bypass && !getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|connect|api/auth|api/job-feedback|_next|favicon.ico).*)"],
};
