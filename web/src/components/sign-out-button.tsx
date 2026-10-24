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
      className="flex h-8 w-full items-center gap-2 rounded-md px-3 text-sm text-muted hover:bg-surface-2 hover:text-text"
    >
      <Icon name="logout" className="h-4 w-4" />
      Sign out
    </button>
  );
}
