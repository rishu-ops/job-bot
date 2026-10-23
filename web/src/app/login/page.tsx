import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, devLoginEnabled, googleConfigured } from "@/lib/auth";
import { Cursor, TerminalWindow } from "@/components/linux";
import { LoginButtons } from "./login-buttons";

const ERRORS: Record<string, string> = {
  notAllowed: "This email isn't allowed to sign in.",
  default: "Sign-in failed. Please try again.",
};

// figlet -f standard "Job Radar"
const BANNER = [
  "     _       _       ____           _",
  "    | | ___ | |__   |  _ \\ __ _  __| | __ _ _ __",
  " _  | |/ _ \\| '_ \\  | |_) / _` |/ _` |/ _` | '__|",
  "| |_| | (_) | |_) | |  _ < (_| | (_| | (_| | |",
  " \\___/ \\___/|_.__/  |_| \\_\\__,_|\\__,_|\\__,_|_|",
].join("\n");

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await auth.api.getSession({ headers: await headers() })) redirect("/");
  const { error } = await searchParams;
  const message = error ? (/forbid|allowed/i.test(String(error)) ? ERRORS.notAllowed : ERRORS.default) : null;

  return (
    <main className="desktop flex min-h-screen items-center justify-center px-4 py-10">
      <TerminalWindow title="guest@job-radar: ~" className="w-full max-w-xl">
        <div className="p-5 text-[13px] leading-relaxed sm:p-7 sm:text-[15px]">
          <h1 className="sr-only">Job Radar</h1>
          <pre className="overflow-hidden font-mono text-[11px] font-bold leading-[1.2] text-term-orange sm:text-[15px]" aria-hidden>{BANNER}</pre>
          <p className="mt-4 text-term-dim">Jobs and LinkedIn hiring posts that fit you, every few hours.</p>

          <div className="mt-6">
            {message && <p className="text-term-red">login: {message}</p>}
            <p>job-radar login:<Cursor /></p>
          </div>
          <div className="mt-3">
            <LoginButtons googleConfigured={googleConfigured} devLogin={devLoginEnabled} />
          </div>
        </div>
      </TerminalWindow>
    </main>
  );
}
