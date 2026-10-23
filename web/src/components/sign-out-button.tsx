"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Icon } from "./icons";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await authClient.signOut();
        router.push("/login");
        router.refresh();
      }}
      className="inline-flex items-center gap-1.5 font-mono text-xs text-muted hover:text-text"
    >
      <Icon name="logout" className="h-3.5 w-3.5" />
      Sign out
    </button>
  );
}
