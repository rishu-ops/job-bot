import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/ui";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import type { Role } from "@/lib/types";
import type { IconName } from "@/components/icons";
import { ProfileEditor, type ProfileTab } from "./profile-form";
import { ResumeCard } from "./resume-card";

// Starting values for a brand-new profile
const STARTER = {
  roles: [{ search: "Frontend Developer", titleWords: ["frontend", "react"], main: true }] as Role[],
  locations: ["Bangalore"],
  skills: ["react|react.js|reactjs", "javascript|js", "typescript|ts"],
  excludeWords: ["senior", "sr", "lead", "principal", "manager", "intern", "internship", "contract"],
  experienceYears: 1,
  maxRequiredYears: 3,
  workModes: ["onsite", "hybrid", "remote"],
  minSalaryLpa: null as number | null,
  description: null as string | null,
  jobFocus: "contact",
  abroadRemote: false,
};

const TABS: { key: ProfileTab; label: string; icon: IconName; description: string }[] = [
  { key: "search", label: "Jobs & places", icon: "briefcase", description: "The jobs you want and where you want to work." },
  { key: "skills", label: "Skills & experience", icon: "sparkle", description: "Jobs that mention more of your skills rank higher." },
  { key: "resume", label: "Resume", icon: "file", description: "Fills in your skills, and is attached when you email HR." },
  { key: "filters", label: "Filters", icon: "filter", description: "Jobs you never want to see." },
];

export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  const user = await requireUser();
  const { tab: raw } = await searchParams;
  const tab = TABS.find((t) => t.key === raw) ?? TABS[0];
  const [profile, resumeFile, mail] = await Promise.all([
    db.profile.findUnique({ where: { userId: user.id } }),
    db.resumeFile.findUnique({ where: { userId: user.id }, select: { fileName: true, mimeType: true, uploadedAt: true } }),
    db.mailSettings.findUnique({ where: { userId: user.id }, select: { fromEmail: true, passwordEncrypted: true, autoSend: true, autoSendAbroad: true } }),
  ]);
  const autoSend = !mail?.fromEmail || !mail.passwordEncrypted ? "no mailbox" : mail.autoSend || mail.autoSendAbroad ? "on" : "off";
  const initial = profile ? { ...profile, roles: profile.roles as Role[] } : STARTER;

  return (
    <>
      <PageHeader
        title="Job profile"
        description={tab.description}
        tabs={TABS.map((t) => ({
          href: `/profile?tab=${t.key}`, label: t.label, icon: t.icon, active: t.key === tab.key,
          count: { search: initial.roles.length, skills: initial.skills.length, resume: undefined, filters: initial.excludeWords.length }[t.key],
        }))}
      />
      {!profile && <Notice>Welcome! Fill this in once and save. The bot starts searching for you on its next run.</Notice>}

      <div className="max-w-5xl">
        {tab.key === "resume" && <ResumeCard file={resumeFile} text={profile?.resumeText ?? null} currentSkills={profile?.skills ?? []} />}
        {/* version: re-mount after saves (here or e.g. resume skills) so the form shows fresh values.
            Always mounted, also on the Resume tab, so unsaved edits survive switching tabs. */}
        <ProfileEditor version={profile?.updatedAt.toISOString() ?? "new"} initial={initial} tab={tab.key} autoSend={autoSend} />
      </div>
    </>
  );
}
