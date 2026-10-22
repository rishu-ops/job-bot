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
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* glow behind the card */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/20 blur-[120px]" />
      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-[28px] md:min-h-[480px] border border-border bg-surface/80 shadow-2xl shadow-black/60 backdrop-blur md:grid-cols-2">
        <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#a888ff] via-[#8a62f6] to-[#5b30d6] p-8 text-white md:flex">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/25 blur-3xl" />
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 backdrop-blur"><Logo size="h-6 w-6" /></span>
            <span className="font-medium">Job Radar</span>
          </div>
          <div className="py-8">
            <p className="text-3xl font-medium leading-tight">Jobs and LinkedIn hiring posts that fit you, every few hours.</p>
            <ul className="mt-6 space-y-2 text-sm text-white/85">
              <li>✓ LinkedIn, Indeed, Naukri and company career pages</li>
              <li>✓ “We&apos;re hiring” posts with HR contacts</li>
              <li>✓ Alerts on your phone, resume emailed in one click</li>
            </ul>
          </div>
          <div className="flex gap-1" aria-hidden>
            {Array.from({ length: 12 }, (_, i) => <span key={i} className={`h-2.5 flex-1 rounded ${i < 8 ? "bg-white" : "bg-white/25"}`} />)}
          </div>
        </div>

        <div className="flex flex-col justify-center p-8 sm:p-10">
          <div className="mb-8 flex items-center gap-3 md:hidden">
            <Logo size="h-10 w-10" />
            <span className="text-lg font-medium">Job Radar</span>
          </div>
          <h1 className="text-2xl font-medium tracking-tight">Welcome back</h1>
          <p className="mt-1.5 text-sm text-muted">Sign in to see your matches and alerts.</p>

          {message && <p className="mt-5 rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">{message}</p>}

          <div className="mt-8">
            <LoginButtons googleConfigured={googleConfigured} devLogin={devLoginEnabled} />
          </div>

          <p className="mt-8 text-center text-xs text-muted">Each Google account gets its own profile and alerts.</p>
        </div>
      </div>
    </main>
  );
}
