import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, authBypass, devLoginEnabled, googleConfigured } from "@/lib/auth";
import { Logo } from "@/components/icons";
import { db } from "@/lib/db";
import { LoginButtons } from "./login-buttons";

const ERRORS: Record<string, string> = {
  notAllowed: "This email isn't allowed to sign in.",
  default: "Sign-in failed. Please try again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  // AUTH_BYPASS: no login page locally (unless there's no account yet to act as)
  if (authBypass && (await db.user.count()) > 0) redirect("/");
  if (await auth.api.getSession({ headers: await headers() })) redirect("/");
  const { error } = await searchParams;
  const message = error ? (/forbid|allowed/i.test(String(error)) ? ERRORS.notAllowed : ERRORS.default) : null;

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden">

      <header className="relative flex h-16 items-center gap-2.5 px-6">
        <Logo />
        <span className="text-sm font-semibold">Job Radar</span>
      </header>

      <main className="relative flex flex-1 items-center justify-center px-4 pb-24">
        <div className="w-full max-w-sm">
          <h1 className="text-center text-3xl font-semibold tracking-tight">Log in to Job Radar</h1>
          <p className="mt-3 text-center text-sm text-muted">Jobs and LinkedIn hiring posts that fit you, every few hours.</p>

          {message && (
            <p className="mt-6 rounded-lg border border-bad/30 bg-bad-soft px-4 py-2.5 text-center text-sm text-bad">{message}</p>
          )}
          <div className="mt-8">
            <LoginButtons googleConfigured={googleConfigured} devLogin={devLoginEnabled} />
          </div>
        </div>
      </main>
    </div>
  );
}
