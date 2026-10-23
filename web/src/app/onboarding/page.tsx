import { requireUser } from "@/lib/session";
import { Logo } from "@/components/icons";
import { Wizard } from "./wizard";

export default async function OnboardingPage() {
  // New users land here from the app layout; existing users can come back to redo their setup
  const user = await requireUser();

  return (
    <main className="min-h-screen px-4 py-8 md:py-12">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center gap-2.5">
          <Logo />
          <span className="font-mono font-bold">job-radar</span>
          <span className="ml-auto text-sm text-muted">{user.email}</span>
        </div>
        <Wizard firstName={user.name.split(" ")[0]} />
      </div>
    </main>
  );
}
