import { requireUser } from "@/lib/session";
import { Logo } from "@/components/icons";
import { Wizard } from "./wizard";

export default async function OnboardingPage() {
  // New users land here from the app layout; existing users can come back to redo their setup
  const user = await requireUser();

  return (
    <main className="min-h-screen px-4 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-10 flex h-16 items-center gap-2.5 border-b border-border md:mb-14">
          <Logo />
          <span className="font-semibold">Job Radar</span>
          <span className="ml-auto text-sm text-muted">{user.email}</span>
        </div>
        <Wizard firstName={user.name.split(" ")[0]} />
      </div>
    </main>
  );
}
