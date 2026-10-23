"use client";

import { useActionState, useState, type ReactNode } from "react";
import { RoleEditor } from "@/components/role-editor";
import { TagInput } from "@/components/tag-input";
import type { Role } from "@/lib/types";
import { saveProfile, type SaveState } from "./actions";
import { PostSearches } from "./post-searches";

type Initial = {
  roles: Role[];
  locations: string[];
  skills: string[];
  excludeWords: string[];
  postsAreas: string[];
  postsPhrases: string[];
  experienceYears: number;
  maxRequiredYears: number;
  minScore: number;
  maxJobsPerAlert: number;
  postsEnabled: boolean;
  postsEveryHours: number;
  paused: boolean;
  workModes: string[];
  minSalaryLpa: number | null;
  description: string | null;
};

const WORK_MODES = [
  { id: "onsite", label: "Office" },
  { id: "hybrid", label: "Hybrid" },
  { id: "remote", label: "Remote" },
];

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="font-mono font-bold">{title}</h2>
      {hint && <p className="mb-4 mt-0.5 text-sm text-muted">{hint}</p>}
      <div className={hint ? "" : "mt-4"}>{children}</div>
    </section>
  );
}

/** The save state lives here, outside the form: the form re-mounts (new `version`) after every save to show
 *  the saved values, and would otherwise lose its "Saved ✓". */
export function ProfileEditor({ initial, version }: { initial: Initial; version: string }) {
  const [state, action, pending] = useActionState<SaveState, FormData>(saveProfile, {});
  return <ProfileForm key={version} initial={initial} action={action} state={state} pending={pending} />;
}

function ProfileForm({ initial, action, state, pending }: {
  initial: Initial;
  action: (form: FormData) => void;
  state: SaveState;
  pending: boolean;
}) {
  const [modes, setModes] = useState<string[]>(initial.workModes);
  // the LinkedIn post searches are built from these, so keep them live
  const [roles, setRoles] = useState<Role[]>(initial.roles);
  const [cities, setCities] = useState<string[]>(initial.locations);

  return (
    <form action={action} className="space-y-5">
      <Section title="About you" hint="What kind of job and company you're looking for, in your own words.">
        <textarea name="description" defaultValue={initial.description ?? ""} rows={3} maxLength={2000}
          placeholder="e.g. Frontend developer, 2 years in React/Next.js, looking for a product startup in Noida or Gurgaon."
          className="input" />
      </Section>

      <Section
        title="Job types"
        hint="Each one is searched separately. A job title containing any of its title words counts as that type."
      >
        <RoleEditor defaultValue={initial.roles} onChange={setRoles} />
      </Section>

      <Section title="Where & how" hint="Cities to search in, and the work modes you accept.">
        <TagInput name="locations" defaultValue={initial.locations.filter((l) => l.toLowerCase() !== "remote")}
          placeholder="Type a city and press Enter" onChange={setCities} />
        <input type="hidden" name="workModes" value={JSON.stringify(modes)} />
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          {WORK_MODES.map((m) => (
            <label key={m.id} className="flex items-center gap-2">
              <input type="checkbox" checked={modes.includes(m.id)}
                onChange={(e) => setModes((prev) => (e.target.checked ? [...prev, m.id] : prev.filter((x) => x !== m.id)))} />
              {m.label}
            </label>
          ))}
        </div>
        <div className="mt-4 sm:w-64">
          <label className="label" htmlFor="minSalaryLpa">Minimum salary (lakh per year)</label>
          <input id="minSalaryLpa" name="minSalaryLpa" type="number" min={0} step="0.5"
            defaultValue={initial.minSalaryLpa ?? ""} placeholder="No minimum" className="input" />
          <p className="hint">Skips only jobs that state a lower salary.</p>
        </div>
      </Section>

      <Section
        title="Skills"
        hint="Jobs that mention more of these score higher. Use | for other spellings, e.g. next.js|nextjs"
      >
        <TagInput name="skills" defaultValue={initial.skills} placeholder="react|reactjs, typescript…" shortLabels />
      </Section>

      <Section title="Experience">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="experienceYears">Your experience (years)</label>
            <input id="experienceYears" name="experienceYears" type="number" step="0.5" min={0}
              defaultValue={initial.experienceYears} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="maxRequiredYears">Skip jobs asking for more than (years)</label>
            <input id="maxRequiredYears" name="maxRequiredYears" type="number" step="0.5" min={0}
              defaultValue={initial.maxRequiredYears} className="input" />
          </div>
        </div>
      </Section>

      <Section title="Skip jobs with these words" hint="Checked against the job title and job type.">
        <TagInput name="excludeWords" defaultValue={initial.excludeWords} placeholder="senior, intern, contract…" />
      </Section>

      <Section title="Alerts">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="minScore">Minimum match score (0–100)</label>
            <input id="minScore" name="minScore" type="number" min={0} max={100}
              defaultValue={initial.minScore} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="maxJobsPerAlert">Max jobs per alert</label>
            <input id="maxJobsPerAlert" name="maxJobsPerAlert" type="number" min={1} max={30}
              defaultValue={initial.maxJobsPerAlert} className="input" />
          </div>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input type="checkbox" name="paused" defaultChecked={initial.paused} />
          Pause my searches and alerts
        </label>
      </Section>

      <Section
        title="LinkedIn hiring posts"
        hint="Real “we're hiring” posts from the past week, found with your own search key (Tavily is free; add it under API keys)."
      >
        <label className="mb-4 flex items-center gap-2 text-sm">
          <input type="checkbox" name="postsEnabled" defaultChecked={initial.postsEnabled} />
          Search LinkedIn posts
        </label>
        <PostSearches phrases={initial.postsPhrases} areas={initial.postsAreas} everyHours={initial.postsEveryHours}
          roles={roles.map((r) => r.search).filter((r) => r.trim())} cities={cities} />
      </Section>

      <div className="sticky bottom-0 -mx-1 flex items-center gap-3 bg-bg/90 px-1 py-3 backdrop-blur">
        <button disabled={pending} className="btn-primary">{pending ? "Saving…" : "Save profile"}</button>
        {state.ok && !pending && <span className="text-sm text-good">Saved ✓</span>}
        {state.error && <span className="text-sm text-bad">{state.error}</span>}
      </div>
    </form>
  );
}
