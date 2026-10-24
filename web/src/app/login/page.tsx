import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, devLoginEnabled, googleConfigured } from "@/lib/auth";
import { Logo } from "@/components/icons";
import { LoginButtons } from "./login-buttons";

const ERRORS: Record<string, string> = {
  notAllowed: "This email isn't allowed to sign in.",
  default: "Sign-in failed. Please try again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await auth.api.getSession({ headers: await headers() })) redirect("/");
  const { error } = await searchParams;
  const message = error ? (/forbid|allowed/i.test(String(error)) ? ERRORS.notAllowed : ERRORS.default) : null;

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden">
      {/* faint grid fading out from the top, like vercel.com */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#ffffff0a_1px,transparent_1px),linear-gradient(to_bottom,#ffffff0a_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_70%_55%_at_50%_0%,#000_40%,transparent_100%)]" />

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
