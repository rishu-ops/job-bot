"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function LoginButtons({ googleConfigured, devLogin }: { googleConfigured: boolean; devLogin: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function google() {
    setBusy(true);
    await authClient.signIn.social({ provider: "google", callbackURL: "/", errorCallbackURL: "/login" });
  }

  async function dev(form: FormData) {
    setBusy(true);
    setError(null);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    // First time: create the account; afterwards: sign in
    const signIn = await authClient.signIn.email({ email, password });
    const failed = signIn.error && (await authClient.signUp.email({ email, password, name: email.split("@")[0] })).error;
    if (failed) {
      setError(failed.message ?? "Sign-in failed");
      setBusy(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <button onClick={google} disabled={busy || !googleConfigured} className="btn w-full bg-white py-3 text-black hover:bg-white/90">
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
          <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" />
        </svg>
        Continue with Google
      </button>
      {!googleConfigured && (
        <p className="hint text-center">Google sign-in isn&apos;t set up yet (GOOGLE_CLIENT_ID in .env).</p>
      )}

      {devLogin && (
        <form action={dev} className="space-y-2 border-t border-border pt-4">
          <p className="text-xs font-medium text-warn">Local test login (AUTH_DEV_LOGIN)</p>
          <input name="email" type="email" required placeholder="Allowed email" className="input" />
          <input name="password" type="password" required minLength={8} placeholder="Password" className="input" />
          {error && <p className="text-sm text-bad">{error}</p>}
          <button disabled={busy} className="btn-primary w-full">Sign in</button>
        </form>
      )}
    </div>
  );
}
