import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import type { Role } from "@/lib/types";
import { ProfileEditor } from "./profile-form";
import { ResumeCard } from "./resume-card";

// Starting values for a brand-new profile
const STARTER = {
  roles: [{ search: "Frontend Developer", titleWords: ["frontend", "react"], main: true }] as Role[],
  locations: ["Bangalore"],
  skills: ["react|react.js|reactjs", "javascript|js", "typescript|ts"],
  excludeWords: ["senior", "sr", "lead", "principal", "manager", "intern", "internship", "contract"],
  postsAreas: [] as string[],
  postsPhrases: [] as string[],
  experienceYears: 1,
  maxRequiredYears: 3,
  minScore: 60,
  maxJobsPerAlert: 10,
  postsEnabled: false,
  postsEveryHours: 12,
  paused: false,
  workModes: ["onsite", "hybrid", "remote"],
  minSalaryLpa: null as number | null,
  description: null as string | null,
};

export default async function ProfilePage() {
  const user = await requireUser();
  const profile = await db.profile.findUnique({ where: { userId: user.id } });
  const initial = profile ? { ...profile, roles: profile.roles as Role[] } : STARTER;

  return (
    <>
      <PageHeader
        title="Job profile"
        description="What the bot searches for and how it scores jobs. Changes apply from the next search run."
      />
      {!profile && (
        <p className="mb-6 rounded-lg bg-accent-soft px-4 py-3 text-sm text-accent">
          Welcome! Fill this in once and save. The bot starts searching for you on its next run.
        </p>
      )}
      <div className="mb-5">
        <ResumeCard fileName={profile?.resumeFileName ?? null} currentSkills={profile?.skills ?? []} />
      </div>
      {/* version: re-mount after saves (here or e.g. resume skills) so the form shows fresh values */}
      <ProfileEditor version={profile?.updatedAt.toISOString() ?? "new"} initial={initial} />
    </>
  );
}
