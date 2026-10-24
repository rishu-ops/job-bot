import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ownerLinks } from "@/lib/owner";
import { requireUser } from "@/lib/session";
import type { Role } from "@/lib/types";
import { AppShell, type ShellAction } from "@/components/app-shell";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [profile, channel, fresh] = await Promise.all([
    db.profile.findUnique({ where: { userId: user.id }, select: { roles: true, locations: true } }),
    db.notificationChannel.findFirst({ where: { userId: user.id, enabled: true }, select: { id: true } }),
    db.userJob.count({ where: { userId: user.id, status: { in: ["new", "notified"] } } }),
  ]);
  // First visit: set up the job search before anything else
  if (!profile) redirect("/onboarding");

  const roles = profile.roles as Role[];
  const main = roles.find((r) => r.main) ?? roles[0];
  const cities = profile.locations.filter((c) => c.toLowerCase() !== "remote");
  const scope = {
    title: main?.search ?? "No job type yet",
    detail: `${roles.length} job ${roles.length === 1 ? "type" : "types"} · ${cities.length} ${cities.length === 1 ? "city" : "cities"}`,
  };
  // the shell's one green action: phone alerts until they're on, then the matches waiting
  const action: ShellAction = !channel
    ? { label: "Connect your phone", href: "/notifications", icon: "phone" }
    : { label: fresh ? `${fresh.toLocaleString()} jobs to review` : "Browse jobs", href: "/jobs", icon: "briefcase" };

  return (
    <AppShell user={{ name: user.name, email: user.email, image: user.image ?? null }} owner={ownerLinks()} scope={scope} action={action}>
      {children}
    </AppShell>
  );
}
