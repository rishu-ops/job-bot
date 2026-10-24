import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ownerLinks } from "@/lib/owner";
import { requireUser } from "@/lib/session";
import { AppShell } from "@/components/app-shell";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  // First visit: set up the job search before anything else
  if (!(await db.profile.findUnique({ where: { userId: user.id }, select: { userId: true } }))) redirect("/onboarding");


  return <AppShell user={{ name: user.name, email: user.email, image: user.image ?? null }} owner={ownerLinks()}>{children}</AppShell>;
}
