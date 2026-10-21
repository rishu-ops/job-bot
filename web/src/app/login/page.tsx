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
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm p-8 shadow-2xl shadow-black/40">
        <div className="mb-6 flex items-center gap-3">
          <Logo size="h-10 w-10" />
          <div>
            <h1 className="text-lg font-semibold">Job Radar</h1>
            <p className="text-sm text-muted">Your personal job-hunting bot</p>
          </div>
        </div>

        {message && <p className="mb-4 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{message}</p>}

        <LoginButtons googleConfigured={googleConfigured} devLogin={devLoginEnabled} />

        <p className="mt-6 text-center text-xs text-muted">Each Google account gets its own profile and alerts.</p>
      </div>
    </main>
  );
}
