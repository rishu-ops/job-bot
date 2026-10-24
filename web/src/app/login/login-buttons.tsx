"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Icon } from "@/components/icons";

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
    <div className="space-y-3">
      <button onClick={google} disabled={!!busy || !googleConfigured} autoFocus
        className="btn-primary h-12 w-full text-[15px]">
        {busy === "google" ? (
          <Icon name="loader" className="h-5 w-5 animate-spin" />
        ) : (
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
            <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" />
          </svg>
        )}
        Continue with Google
      </button>
      {!googleConfigured && (
        <p className="text-center text-sm text-warn">Google sign-in isn&apos;t set up yet (GOOGLE_CLIENT_ID in .env).</p>
      )}

      {devLogin && (
        <form action={dev} className="space-y-3 pt-3">
          <div className="flex items-center gap-3 text-xs text-subtle">
            <span className="h-px flex-1 bg-border" />
            Local test login
            <span className="h-px flex-1 bg-border" />
          </div>
          <input name="email" type="email" required placeholder="Email address" aria-label="Email" className="input h-12" />
          <input name="password" type="password" required minLength={8} placeholder="Password" aria-label="Password" className="input h-12" />
          {error && <p className="text-sm text-bad">{error}</p>}
          <button disabled={!!busy} className="btn-ghost h-12 w-full">
            {busy === "dev" && <Icon name="loader" className="h-4 w-4 animate-spin" />}
            Continue with Email
          </button>
        </form>
      )}
    </div>
  );
}
