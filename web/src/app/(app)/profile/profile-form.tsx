"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { JobFocusPicker, type JobFocus } from "@/components/job-focus";
import { KeywordHelp } from "@/components/keyword-prompt";
import { RoleEditor } from "@/components/role-editor";
import { SaveBar, Section, StepperInput, UnitInput, useUnsavedChanges } from "@/components/settings";
import { TagInput } from "@/components/tag-input";
import { Switch } from "@/components/ui";
import { CITY_SUGGESTIONS, DEFAULT_SKIP_WORDS, SKILLS } from "@/lib/skills";
import type { Role } from "@/lib/types";
import { saveProfile, type SaveState } from "./actions";

type Initial = {
  roles: Role[];
  locations: string[];
  skills: string[];
  excludeWords: string[];
  experienceYears: number;
  maxRequiredYears: number;
  workModes: string[];
  minSalaryLpa: number | null;
  description: string | null;
  jobFocus: string;
  abroadRemote: boolean;
};

const WORK_MODES: { id: string; label: string; icon: IconName }[] = [
  { id: "onsite", label: "Office", icon: "building" },
  { id: "hybrid", label: "Hybrid", icon: "home" },
  { id: "remote", label: "Remote", icon: "laptop" },
];

/** The save state lives here, outside the form: the form re-mounts (new `version`) after every save to show
 *  the saved values, and would otherwise lose its "Saved". */
/** Tabs of the profile page. One form behind them (hidden tabs stay mounted), so edits survive switching tabs. */
export type ProfileTab = "search" | "skills" | "resume" | "filters";

export function ProfileEditor({ initial, version, tab, autoSend }: {
  initial: Initial; version: string; tab: ProfileTab;
  /** auto-send to HR: "on" / "off" / "no mailbox", shown under the job focus choice */
  autoSend: "on" | "off" | "no mailbox";
}) {
  const [state, action, pending] = useActionState<SaveState, FormData>(saveProfile, {});
  return <ProfileForm key={version} initial={initial} action={action} state={state} pending={pending} tab={tab} autoSend={autoSend} />;
}

/** What the bot looks for, split over tabs. */
function ProfileForm({ initial, action, state, pending, tab, autoSend }: {
  tab: ProfileTab;
  autoSend: "on" | "off" | "no mailbox";
  initial: Initial;
  action: (form: FormData) => void;
  state: SaveState;
  pending: boolean;
}) {
  const [modes, setModes] = useState<string[]>(initial.workModes);
  const [abroad, setAbroad] = useState(initial.abroadRemote);
  const { count, savedTick, formProps } = useUnsavedChanges(state);

  return (
    <form action={action} {...formProps}>
      <div hidden={tab !== "search"}>
      <Section id="focus" title="What should the bot find for you?"
        info={<>
          <p><b>Only jobs with an HR contact</b>: the bot still searches everywhere, but only shows and sends jobs whose post gives an HR email or phone number. The others are hidden on every page.</p>
          <p className="mt-2">Switch back to <b>All jobs</b> any time: the hidden jobs come back.</p>
        </>}>
        <JobFocusPicker defaultValue={(initial.jobFocus === "contact" ? "contact" : "all") as JobFocus} />
        <Link href="/email?tab=auto" className="mt-4 inline-flex items-center gap-2 text-sm text-muted hover:text-text">
          <Icon name="send" className="h-4 w-4" />
          Email HR for me automatically:{" "}
          <b className={autoSend === "on" ? "font-medium text-good" : "font-medium text-text"}>
            {autoSend === "on" ? "On" : autoSend === "off" ? "Off" : "Connect your mailbox first"}
          </b>
          <Icon name="arrowRight" className="h-3.5 w-3.5" />
        </Link>
      </Section>

      <Section id="job-types" title="What jobs do you want?" description="Each one is searched separately."
        info={<>
          <p>The bot searches job sites for each job type you add here.</p>
          <p className="mt-2"><b>⭐ Main</b>: your favourite type. A matching title is worth 40 of 100 points for it, 34 for your other types.</p>
          <p className="mt-2"><b>Freshers</b>: for this type, only keep jobs asking for at most 1 year, or that say they&apos;re for freshers. Your skills don&apos;t count against these jobs.</p>
          <p className="mt-2"><b>Keywords</b>: a job counts as this type if its title has one of these words, e.g. &ldquo;react&rdquo; makes &ldquo;React Engineer&rdquo; a Frontend Developer job.</p>
        </>}>
        <RoleEditor defaultValue={initial.roles} />
        <div className="mt-6"><KeywordHelp profile={initial} /></div>
      </Section>

      <Section id="location" title="Where do you want to work?"
        info={<>
          <p><b>Cities</b>: the bot searches for jobs in each of these cities.</p>
          <p className="mt-2"><b>Work mode</b>: with <b>Remote</b> on, you also get work-from-home jobs. With <b>only</b> Remote on, office jobs are skipped. With Remote off, work-from-home jobs are skipped.</p>
        </>}>
        <TagInput name="locations" defaultValue={initial.locations.filter((l) => l.toLowerCase() !== "remote")}
          placeholder="Type a city and press Enter" suggestions={CITY_SUGGESTIONS.filter((c) => c !== "Remote")} />
        <input type="hidden" name="workModes" value={JSON.stringify(modes)} />
        <p className="label mt-5 flex items-center">Work mode<InfoTip>Several can be on. Remote is the one that changes results: only Remote on skips office jobs, and Remote off skips work-from-home jobs.</InfoTip></p>
        {/* segmented, several can be on */}
        <div className="inline-flex gap-1 rounded-lg border border-border bg-bg p-1">
          {WORK_MODES.map((m) => {
            const on = modes.includes(m.id);
            return (
              <button key={m.id} type="button" aria-pressed={on}
                onClick={() => setModes((prev) => (on ? prev.filter((x) => x !== m.id) : [...prev, m.id]))}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition ${
                  on ? "bg-surface-2 text-text" : "text-muted hover:text-text"
                }`}>
                <Icon name={on ? "check" : m.icon} className={`h-3.5 w-3.5 ${on ? "text-accent" : ""}`} strokeWidth={on ? 2.5 : 1.8} />
                {m.label}
              </button>
            );
          })}
        </div>
      </Section>

      <Section id="abroad" title="Remote jobs from abroad"
        info={<>
          <p>Searches Hacker News (the monthly <b>Who is hiring?</b> post, often written by founders), We Work Remotely, Himalayas and the job pages of Y Combinator startups.</p>
          <p className="mt-2">Most of these you apply to on the job&apos;s page, so they show up even if you only want jobs with an HR contact. The bot also suggests startups to write to on the <b>Founders</b> page.</p>
          <p className="mt-2">Jobs that only take people in the US, Europe or another country are filtered out. If a post doesn&apos;t say, you still get it, with a warning.</p>
          <p className="mt-2">Contract jobs are kept for these, even if &ldquo;contract&rdquo; is one of your hidden words.</p>
        </>}>
        <input type="hidden" name="abroadRemote" value={abroad ? "on" : "off"} />
        <Switch checked={abroad} onChange={(e) => setAbroad(e.target.checked)}
          label="Find remote jobs at companies abroad"
          description="You work from India. Your cities and work mode above don't apply to these jobs." />
      </Section>

      </div>

      <div hidden={tab !== "skills"}>
      <Section id="skills" title="Your skills" description="Jobs that mention more of these rank higher."
        info={<>
          <p>Up to 40 of a job&apos;s 100 points come from how many of your skills its post mentions.</p>
          <p className="mt-2">Tip: write <code className="rounded bg-bg px-1 font-mono">next.js|nextjs</code> to count both spellings as one skill.</p>
        </>}>
        <TagInput name="skills" defaultValue={initial.skills} placeholder="Type a skill and press Enter" shortLabels suggestions={SKILLS} />
      </Section>

      <Section id="experience" title="Your experience"
        info="Worth up to 20 of 100 points: 20 when a job asks for no more experience than you have, 15 when it asks for more, 12 when it doesn't say.">
        <div className="sm:w-64">
          <StepperInput id="experienceYears" name="experienceYears" label="Years of experience" unit="years" step={0.5} max={40}
            defaultValue={initial.experienceYears} />
        </div>
      </Section>

      </div>

      <div hidden={tab !== "filters"}>
        <Section id="filters" title="Filters" description="Hide jobs you'd never take. Jobs filtered out are still listed under Jobs → Filtered out.">
          <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <StepperInput id="maxRequiredYears" name="maxRequiredYears" label="Hide jobs asking for more than" unit="years"
              step={0.5} max={40} defaultValue={initial.maxRequiredYears}
              info="Jobs that ask for more years than this are skipped completely. Set it a little above your own experience to still see stretch roles." />
            <UnitInput id="minSalaryLpa" name="minSalaryLpa" label="Minimum salary" unit="LPA" min={0} step="0.5"
              defaultValue={initial.minSalaryLpa ?? ""} placeholder="Any" hint="Only hides jobs that state a lower salary."
              info="In lakh rupees per year (LPA). Most posts don't show a salary, and those are always kept. Leave it empty to keep every job." />
          </div>
          <div>
            <p className="label flex items-center">Hide jobs with these words in the title<InfoTip>Any job whose title has one of these words goes to Filtered out and is never sent to you. Example: &ldquo;senior&rdquo; hides &ldquo;Senior React Developer&rdquo;.</InfoTip></p>
            <TagInput name="excludeWords" defaultValue={initial.excludeWords} placeholder="Type a word and press Enter"
              suggestions={[...DEFAULT_SKIP_WORDS, "java", ".net", "php", "sales", "wordpress", "android", "ios"]} />
          </div>
          <div>
            <div className="label flex items-center"><label htmlFor="description">About what you want</label><InfoTip>In your own words: the kind of work, product or company you want. The bot reads this when it compares each job with you, and so does the AI review if you added a key.</InfoTip></div>
            <textarea id="description" name="description" defaultValue={initial.description ?? ""} rows={3} maxLength={2000}
              placeholder="e.g. React developer who wants product work at a startup, open to full stack roles."
              className="input resize-y leading-relaxed" />
          </div>
          </div>
        </Section>
      </div>

      {/* not on the Resume tab: the resume saves by itself */}
      <div hidden={tab === "resume"}>
        <SaveBar pending={pending} count={count} savedTick={savedTick} state={state} />
      </div>
    </form>
  );
}
