"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Cursor } from "@/components/linux";

export function LoginButtons({ googleConfigured, devLogin }: { googleConfigured: boolean; devLogin: boolean }) {
  const [busy, setBusy] = useState<"google" | "dev" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function google() {
    setBusy("google");
    await authClient.signIn.social({ provider: "google", callbackURL: "/", errorCallbackURL: "/login" });
  }

  async function dev(form: FormData) {
    setBusy("dev");
    setError(null);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    // First time: create the account; afterwards: sign in
    const signIn = await authClient.signIn.email({ email, password });
    const failed = signIn.error && (await authClient.signUp.email({ email, password, name: email.split("@")[0] })).error;
    if (failed) {
      setError(failed.message ?? "Sign-in failed");
      setBusy(null);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {/* focused on load, like the selected entry of a terminal menu: Enter signs in */}
      <button onClick={google} disabled={!!busy || !googleConfigured} autoFocus className="term-btn group w-full text-left">
        <span aria-hidden>&gt;</span>
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden>
            <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" />
          </svg>
        </span>
        <span className="flex-1">Continue with Google</span>
        <kbd className="hidden text-xs opacity-70 sm:group-focus:inline">Enter ↵</kbd>
      </button>
      {busy === "google" && <p className="text-term-yellow">Connecting to accounts.google.com<Cursor /></p>}
      {!googleConfigured && (
        <p className="text-term-yellow">login: Google sign-in isn&apos;t set up yet (GOOGLE_CLIENT_ID in .env).</p>
      )}

      {devLogin && (
        <form action={dev} className="space-y-2 border-t border-dashed border-white/15 pt-4">
          <p className="text-term-yellow"># Local test login (AUTH_DEV_LOGIN)</p>
          <label className="flex items-baseline gap-3">
            <span className="w-20 shrink-0 text-term-dim">email:</span>
            <input name="email" type="email" required placeholder="allowed email" className="term-input" />
          </label>
          <label className="flex items-baseline gap-3">
            <span className="w-20 shrink-0 text-term-dim">password:</span>
            <input name="password" type="password" required minLength={8} className="term-input" />
          </label>
          {error && <p className="text-term-red">login: {error}</p>}
          <button disabled={!!busy} className="term-btn mt-2">
            <span aria-hidden>&gt;</span> Sign in
          </button>
        </form>
      )}
    </div>
  );
}
