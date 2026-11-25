"use client";

import QRCode from "qrcode";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition, type ReactNode } from "react";
import { analyzeResume, saveProfile, type ResumeState } from "@/app/(app)/profile/actions";
import { ensureNtfyTopic } from "@/app/(app)/notifications/actions";
import { TestButton } from "@/app/(app)/notifications/test-button";
import { Chips } from "@/components/chips";
import { Icon } from "@/components/icons";
import { JobFocusPicker, type JobFocus } from "@/components/job-focus";
import { CITY_SUGGESTIONS, DEFAULT_SKIP_WORDS, ROLE_PRESETS, SKILLS } from "@/lib/skills";
import type { Role } from "@/lib/types";

const STEPS = ["Resume", "About you", "Job types", "Where & how", "Skills & filters", "Alerts"];
const WORK_MODES: { id: string; label: string; hint: string }[] = [
  { id: "onsite", label: "Office", hint: "Work from the office" },
  { id: "hybrid", label: "Hybrid", hint: "Some days at home" },
  { id: "remote", label: "Remote", hint: "Fully from home" },
];
const skillName = (s: string) => s.split("|")[0];
const POPULAR_SKILLS = SKILLS.slice(0, 24);

export function Wizard({ firstName }: { firstName: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  // Everything the user picks
  const [resume, setResume] = useState<{ text: string; fileName: string } | null>(null);
  const [description, setDescription] = useState("");
  const [focus, setFocus] = useState<JobFocus>("contact");
  const [experience, setExperience] = useState("1");
  const [maxYears, setMaxYears] = useState("3");
  const [roles, setRoles] = useState<Role[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [modes, setModes] = useState<string[]>(["onsite", "hybrid", "remote"]);
  const [minSalary, setMinSalary] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [skip, setSkip] = useState<string[]>(DEFAULT_SKIP_WORDS);
  const [topic, setTopic] = useState<string | null>(null);

  // Step 1: resume analysis fills in the later steps
  const [resumeState, analyze, analyzing] = useActionState<ResumeState, FormData>(analyzeResume, {});
  useEffect(() => {
    const s = resumeState.suggestions;
    if (!s) return;
    /* eslint-disable react-hooks/set-state-in-effect -- copying suggestions into the form once per upload */
    setResume({ text: s.text, fileName: resumeState.fileName ?? "resume" });
    if (s.skills.length) setSkills(s.skills);
    if (s.experienceYears !== null) {
      setExperience(String(s.experienceYears));
      setMaxYears(String(Math.max(2, Math.ceil(s.experienceYears) + 1)));
    }
    if (s.roles.length) setRoles(s.roles);
    if (s.locations.length) setCities(s.locations.filter((c) => c !== "Remote"));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [resumeState]);

  function check(): string | null {
    if (step === 2 && roles.length === 0) return "Pick at least one job type.";
    if (step === 3 && cities.length === 0 && !modes.includes("remote")) return "Add at least one city, or choose Remote.";
    if (step === 3 && modes.length === 0) return "Pick at least one work mode.";
    return null;
  }

  function next() {
    const problem = check();
    setError(problem);
    if (problem) return;
    if (step === 4) return save();
    setStep(step + 1);
  }

  function save() {
    const f = new FormData();
    const locations = cities.length ? cities : ["Remote"];
    // LinkedIn-post search works best with one city per search; keep it within the free credit
    const postsAreas = cities.filter((c) => c !== "Remote").map((c) => (c === "Delhi NCR" ? "Delhi" : c)).slice(0, 4);
    const fields: Record<string, string> = {
      roles: JSON.stringify(roles),
      locations: JSON.stringify(locations),
      skills: JSON.stringify(skills),
      excludeWords: JSON.stringify(skip),
      postsAreas: JSON.stringify(postsAreas),
      workModes: JSON.stringify(modes),
      experienceYears: experience || "0",
      maxRequiredYears: maxYears || "2",
      minScore: "60",
      maxJobsPerAlert: "10",
      postsEveryHours: "12",
      minSalaryLpa: minSalary,
      description,
      resumeText: resume?.text ?? "",
      resumeFileName: resume?.fileName ?? "",
      postsEnabled: "on",
      jobFocus: focus,
    };
    Object.entries(fields).forEach(([k, v]) => f.append(k, v));
    startSave(async () => {
      const res = await saveProfile({}, f);
      if (res.error) return setError(res.error);
      setTopic(await ensureNtfyTopic());
      setStep(5);
    });
  }

  const toggleRole = (preset: Role) =>
    setRoles((prev) =>
      prev.some((r) => r.search === preset.search)
        ? prev.filter((r) => r.search !== preset.search)
        : [...prev, { ...preset, main: prev.length === 0 }],
    );
  const updateRole = (i: number, patch: Partial<Role>) =>
    setRoles((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : patch.main ? { ...r, main: false } : r)));

  const s = resumeState.suggestions;
  const goTo = (i: number) => { setError(null); setStep(i); };

  return (
    <div className="grid gap-10 md:grid-cols-[200px_1fr] md:gap-16">
      {/* steps: a plain list down the side; finished ones can be revisited until the profile is saved */}
      <nav aria-label="Setup steps" className="md:sticky md:top-12 md:self-start">
        <p className="mb-3 text-sm text-muted md:hidden">Step {step + 1} of {STEPS.length}</p>
        <div className="mb-4 h-0.5 overflow-hidden rounded-full bg-border md:hidden">
          <div className="h-full bg-text transition-all" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
        <ol className="hidden space-y-1 md:block">
          {STEPS.map((label, i) => {
            const done = i < step;
            const canGo = done && step < 5;
            return (
              <li key={label}>
                <button type="button" disabled={!canGo} onClick={() => goTo(i)} aria-current={i === step ? "step" : undefined}
                  className={`flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm transition disabled:cursor-default ${
                    i === step ? "font-medium text-text" : done ? "text-muted hover:text-text" : "text-subtle"
                  }`}>
                  <span className="w-4 shrink-0 text-center text-xs tabular-nums">
                    {done ? <Icon name="check" className="h-3.5 w-3.5 text-good" strokeWidth={2.5} /> : i + 1}
                  </span>
                  {label}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="min-w-0">
        {step === 0 && (
          <Step title={`Hi ${firstName}, let's set up your job search`}
            hint="Upload your resume and we'll fill in your skills, experience and job types. You can change everything later.">
            <form action={analyze}>
              <label className="relative flex items-center gap-4 rounded-lg border border-dashed border-border-strong px-5 py-6 transition hover:border-muted hover:bg-surface">
                <Icon name={analyzing ? "loader" : resume ? "file" : "upload"} className={`h-5 w-5 shrink-0 text-muted ${analyzing ? "animate-spin" : ""}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {analyzing ? "Reading your resume…" : resume ? resume.fileName : "Drop your resume here"}
                  </span>
                  <span className="text-xs text-muted">PDF, DOCX or TXT, up to 4 MB. Only the text is kept.</span>
                </span>
                {!analyzing && <span className="btn-ghost pointer-events-none h-8 px-3 text-xs">{resume ? "Replace" : "Choose file"}</span>}
                {/* covers the whole box so both clicking and dropping a file work */}
                <input type="file" name="resume" accept=".pdf,.docx,.txt" aria-label="Upload your resume" disabled={analyzing}
                  className="absolute inset-0 cursor-pointer opacity-0"
                  onChange={(e) => e.currentTarget.form?.requestSubmit()} />
              </label>
            </form>
            {resumeState.error && <p className="mt-3 text-sm text-bad">{resumeState.error}</p>}
            {s && !analyzing && (
              <dl className="mt-6 divide-y divide-border border-y border-border text-sm">
                <Fact label="Skills" value={`${s.skills.length} found`} />
                <Fact label="Experience" value={s.experienceYears !== null ? `About ${s.experienceYears} years` : "Not found, add it next"} />
                <Fact label="Job types" value={s.roles.map((r) => r.search).join(", ") || "Pick them in step 3"} />
              </dl>
            )}
          </Step>
        )}

        {step === 1 && (
          <Step title="Tell us about you" hint="In your own words: what kind of job and company are you looking for?">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={2000}
              placeholder="e.g. Frontend developer with 2 years in React/Next.js. Looking for a product startup in Noida or Gurgaon, open to full stack roles."
              className="input leading-relaxed" />
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <Field label="Your experience" hint="In years. 0 if you're a fresher.">
                <input type="number" step="0.5" min={0} value={experience} onChange={(e) => setExperience(e.target.value)} className="input" />
              </Field>
              <Field label="Skip jobs asking for more than" hint="In years. A little above yours works well.">
                <input type="number" step="0.5" min={0} value={maxYears} onChange={(e) => setMaxYears(e.target.value)} className="input" />
              </Field>
            </div>
            <Field label="What should the bot find for you?" className="mt-8" hint="You can change this later in your job profile.">
              <JobFocusPicker name="wizardJobFocus" defaultValue={focus} onChange={setFocus} />
            </Field>
          </Step>
        )}

        {step === 2 && (
          <Step title="What jobs do you want?" hint="Pick as many as you like, then choose your main one: it ranks highest.">
            <div className="flex flex-wrap gap-2">
              {ROLE_PRESETS.map((p) => {
                const on = roles.some((r) => r.search === p.search);
                return (
                  <button key={p.search} type="button" onClick={() => toggleRole(p)} aria-pressed={on}
                    className={`h-8 rounded-full border px-3.5 text-sm transition ${
                      on ? "border-text bg-text font-medium text-black" : "border-border text-muted hover:border-border-strong hover:text-text"
                    }`}>
                    {p.search.replace(" Node.js", " (Node.js)")}
                  </button>
                );
              })}
            </div>
            <CustomRole onAdd={(search) => setRoles((prev) => [...prev, { search, titleWords: [], main: prev.length === 0 }])} />
            {roles.length > 0 && (
              <div className="mt-8">
                <p className="label">Your picks</p>
                <ul className="divide-y divide-border border-y border-border">
                  {roles.map((r, i) => (
                    <li key={r.search} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3 text-sm">
                      <span className="min-w-40 flex-1">{r.search}</span>
                      <label className="flex cursor-pointer items-center gap-2 text-muted has-[:checked]:text-text">
                        <input type="radio" name="main" checked={!!r.main} onChange={() => updateRole(i, { main: true })} className="accent-white" />
                        Main
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-muted has-[:checked]:text-text">
                        <input type="checkbox" checked={!!r.freshersOnly} onChange={(e) => updateRole(i, { freshersOnly: e.target.checked })} className="accent-white" />
                        Freshers only
                      </label>
                      <button type="button" aria-label={`Remove ${r.search}`} onClick={() => toggleRole(r)}
                        className="rounded p-1 text-subtle hover:text-text"><Icon name="close" className="h-3.5 w-3.5" /></button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Step>
        )}

        {step === 3 && (
          <Step title="Where and how do you want to work?">
            <Field label="Cities">
              <Chips value={cities} onChange={setCities} suggestions={CITY_SUGGESTIONS.filter((c) => c !== "Remote")}
                placeholder="Type a city and press Enter" />
            </Field>
            <Field label="Work mode" className="mt-8">
              <div className="divide-y divide-border border-y border-border">
                {WORK_MODES.map((m) => {
                  const on = modes.includes(m.id);
                  return (
                    <label key={m.id} className="flex cursor-pointer items-center gap-3 py-3">
                      <input type="checkbox" checked={on} className="h-4 w-4 accent-white"
                        onChange={() => setModes((prev) => (on ? prev.filter((x) => x !== m.id) : [...prev, m.id]))} />
                      <span className="text-sm">{m.label}</span>
                      <span className="text-sm text-muted">{m.hint}</span>
                    </label>
                  );
                })}
              </div>
            </Field>
            <Field label="Minimum salary" className="mt-8" hint="Lakh per year, optional. Only jobs that state a lower salary are skipped; most posts don't show one.">
              <input type="number" min={0} step="0.5" value={minSalary} onChange={(e) => setMinSalary(e.target.value)}
                placeholder="e.g. 6" className="input sm:w-40" />
            </Field>
          </Step>
        )}

        {step === 4 && (
          <Step title="Skills and filters">
            <Field label="Your skills" hint={resume ? "Filled in from your resume. Jobs mentioning more of these score higher." : "Jobs mentioning more of these score higher."}>
              <Chips value={skills} onChange={setSkills} suggestions={POPULAR_SKILLS} label={skillName} placeholder="react, node.js…" />
            </Field>
            <Field label="Skip jobs whose title has these words" className="mt-8">
              <Chips value={skip} onChange={setSkip} suggestions={["java", ".net", "php", "sales", "wordpress", "android", "ios"]} />
            </Field>
          </Step>
        )}

        {step === 5 && topic && <AlertsStep topic={topic} />}

        {error && <p className="mt-6 text-sm text-bad">{error}</p>}

        <div className="mt-10 flex items-center gap-3 border-t border-border pt-6">
          {step === 5 ? (
            <button type="button" onClick={() => { router.push("/"); router.refresh(); }} className="btn-primary px-5">
              Go to my dashboard <Icon name="arrowRight" />
            </button>
          ) : step === 0 && !resume ? (
            <button type="button" onClick={next} disabled={analyzing} className="btn-ghost">
              Skip, I&apos;ll fill it in
            </button>
          ) : (
            <button type="button" onClick={next} disabled={saving || analyzing} className="btn-primary px-5">
              {step === 4 ? (saving ? <><Icon name="loader" className="h-4 w-4 animate-spin" /> Saving…</> : "Save and finish") : "Continue"}
            </button>
          )}
          {step > 0 && step < 5 && (
            <button type="button" onClick={() => goTo(step - 1)} className="h-9 px-2 text-sm text-muted hover:text-text">Back</button>
          )}
        </div>
      </div>
    </div>
  );
}

function Step({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {hint && <p className="mt-2 max-w-xl text-sm text-muted">{hint}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <span className="label">{label}</span>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-4 py-2.5">
      <dt className="w-28 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0">{value}</dd>
    </div>
  );
}

function CustomRole({ onAdd }: { onAdd: (search: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="mt-4 flex max-w-md gap-2">
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Something else? e.g. UI/UX Designer"
        onKeyDown={(e) => { if (e.key === "Enter" && value.trim().length > 1) { e.preventDefault(); onAdd(value.trim()); setValue(""); } }}
        className="input" />
      <button type="button" className="btn-ghost" disabled={value.trim().length < 2}
        onClick={() => { onAdd(value.trim()); setValue(""); }}>
        Add
      </button>
    </div>
  );
}

function AlertsStep({ topic }: { topic: string }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL(`${window.location.origin}/connect/${topic}`, { margin: 1, width: 200 }).then(setQr);
  }, [topic]);
  return (
    <Step title="You're all set. Now connect your phone" hint="New jobs arrive as phone notifications through the free ntfy app.">
      <div className="grid items-start gap-8 sm:grid-cols-[160px_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR code */}
        {qr && <img src={qr} alt="QR code to subscribe in the ntfy app" width={160} height={160} className="rounded-md bg-white p-1" />}
        <div>
          <ol className="list-decimal space-y-2 pl-4 text-sm marker:text-subtle">
            <li>Install <b className="font-medium">ntfy</b> from the Play Store or App Store.</li>
            <li>Scan the code with your phone camera, or tap <b className="font-medium">+</b> in the app and enter <code className="font-mono text-xs text-muted">{topic}</code>.</li>
            <li>Send a test to check it works.</li>
          </ol>
          <div className="mt-4"><TestButton /></div>
          <p className="hint mt-4">
            You can do this later under Notifications. The bot searches 3 times a day (9 AM, 3 PM, 9 PM), and your first jobs arrive after the
            next search.
          </p>
        </div>
      </div>

      <div className="mt-10">
        <p className="label">Later, if you like</p>
        <ul className="divide-y divide-border border-y border-border">
          {([
            ["Find LinkedIn hiring posts", "Add a free Tavily key, about 2 minutes.", "/keys"],
            ["Email HR from your mailbox", "Connect Gmail and send your resume in one click.", "/email"],
          ] as const).map(([title, text, href]) => (
            <li key={href}>
              <Link href={href} className="group flex items-center gap-4 py-3 text-sm">
                <span className="min-w-0 flex-1"><span className="font-medium">{title}</span> <span className="text-muted">{text}</span></span>
                <Icon name="arrowRight" className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-text" />
              </Link>
            </li>
          ))}
        </ul>
        <p className="hint mt-3">Your dashboard keeps a list of these.</p>
      </div>
    </Step>
  );
}
