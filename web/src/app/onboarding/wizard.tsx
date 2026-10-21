"use client";

import QRCode from "qrcode";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition, type ReactNode } from "react";
import { analyzeResume, saveProfile, type ResumeState } from "@/app/(app)/profile/actions";
import { ensureNtfyTopic } from "@/app/(app)/notifications/actions";
import { TestButton } from "@/app/(app)/notifications/test-button";
import { Chips } from "@/components/chips";
import { CITY_SUGGESTIONS, DEFAULT_SKIP_WORDS, ROLE_PRESETS, SKILLS } from "@/lib/skills";
import type { Role } from "@/lib/types";

const STEPS = ["Resume", "About you", "Job types", "Where & how", "Skills & filters", "Alerts"];
const WORK_MODES = [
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
      postsEveryHours: "24",
      minSalaryLpa: minSalary,
      description,
      resumeText: resume?.text ?? "",
      resumeFileName: resume?.fileName ?? "",
      postsEnabled: "on",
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

  return (
    <div>
      {/* progress */}
      <div className="mb-2 flex items-center justify-between text-sm">
        <span className="font-medium">{STEPS[step]}</span>
        <span className="text-muted">Step {step + 1} of {STEPS.length}</span>
      </div>
      <div className="mb-8 flex gap-1" aria-hidden>
        {STEPS.map((s, i) => (
          <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-border"}`} />
        ))}
      </div>

      {step === 0 && (
        <Step title={`Hi ${firstName}! Let's set up your job search`}
          hint="Upload your resume and we'll fill in your skills, experience and job types for you. You can change everything after.">
          <form action={analyze} className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface px-4 py-8 text-center hover:border-accent">
              <span className="text-3xl" aria-hidden>📄</span>
              <span className="text-sm font-medium">Choose your resume</span>
              <span className="text-xs text-muted">PDF, DOCX or TXT · max 4 MB · only the text is kept</span>
              <input type="file" name="resume" accept=".pdf,.docx,.txt" className="sr-only"
                onChange={(e) => e.currentTarget.form?.requestSubmit()} />
            </label>
            {analyzing && <p className="text-sm text-muted">Reading your resume…</p>}
            {resumeState.error && <p className="text-sm text-bad">{resumeState.error}</p>}
          </form>
          {resumeState.suggestions && !analyzing && (
            <div className="mt-4 rounded-lg bg-good-soft p-4 text-sm text-good">
              <p className="font-medium">✓ Read {resumeState.fileName}</p>
              <ul className="mt-1 list-disc pl-5 text-text">
                <li>{resumeState.suggestions.skills.length} skills found</li>
                <li>
                  Experience:{" "}
                  {resumeState.suggestions.experienceYears !== null
                    ? `about ${resumeState.suggestions.experienceYears} years`
                    : "not found — you can enter it next"}
                </li>
                <li>
                  Suggested job types:{" "}
                  {resumeState.suggestions.roles.map((r) => r.search).join(", ") || "none — pick them in step 3"}
                </li>
              </ul>
            </div>
          )}
        </Step>
      )}

      {step === 1 && (
        <Step title="Tell us about you" hint="In your own words: what kind of job and company are you looking for?">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={2000}
            placeholder="e.g. Frontend developer with 2 years in React/Next.js. Looking for a product startup in Noida or Gurgaon, open to full stack roles."
            className="input" />
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Your experience (years)">
              <input type="number" step="0.5" min={0} value={experience} onChange={(e) => setExperience(e.target.value)} className="input" />
            </Field>
            <Field label="Skip jobs asking for more than (years)">
              <input type="number" step="0.5" min={0} value={maxYears} onChange={(e) => setMaxYears(e.target.value)} className="input" />
            </Field>
          </div>
        </Step>
      )}

      {step === 2 && (
        <Step title="What jobs do you want?" hint="Pick as many as you like. Choose one as your main job type: it ranks highest.">
          <div className="flex flex-wrap gap-2">
            {ROLE_PRESETS.map((p) => {
              const on = roles.some((r) => r.search === p.search);
              return (
                <button key={p.search} type="button" onClick={() => toggleRole(p)} aria-pressed={on}
                  className={`rounded-lg border px-3 py-2 text-sm ${on ? "border-accent bg-accent-soft font-medium text-accent" : "border-border bg-surface hover:border-accent"}`}>
                  {on ? "✓ " : ""}{p.search.replace(" Node.js", " (Node.js)")}
                </button>
              );
            })}
          </div>
          <CustomRole onAdd={(search) => setRoles((prev) => [...prev, { search, titleWords: [], main: prev.length === 0 }])} />
          {roles.length > 0 && (
            <ul className="mt-5 divide-y divide-border rounded-lg border border-border bg-surface">
              {roles.map((r, i) => (
                <li key={r.search} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-sm">
                  <span className="min-w-40 flex-1 font-medium">{r.search}</span>
                  <label className="flex items-center gap-1.5">
                    <input type="radio" name="main" checked={!!r.main} onChange={() => updateRole(i, { main: true })} /> Main
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={!!r.freshersOnly} onChange={(e) => updateRole(i, { freshersOnly: e.target.checked })} />
                    Freshers only
                  </label>
                </li>
              ))}
            </ul>
          )}
        </Step>
      )}

      {step === 3 && (
        <Step title="Where and how do you want to work?">
          <Field label="Cities">
            <Chips value={cities} onChange={setCities} suggestions={CITY_SUGGESTIONS.filter((c) => c !== "Remote")}
              placeholder="Type a city and press Enter" />
          </Field>
          <Field label="Work mode" className="mt-5">
            <div className="grid gap-2 sm:grid-cols-3">
              {WORK_MODES.map((m) => {
                const on = modes.includes(m.id);
                return (
                  <button key={m.id} type="button" aria-pressed={on}
                    onClick={() => setModes((prev) => (on ? prev.filter((x) => x !== m.id) : [...prev, m.id]))}
                    className={`rounded-lg border p-3 text-left ${on ? "border-accent bg-accent-soft" : "border-border bg-surface hover:border-accent"}`}>
                    <span className={`block text-sm font-medium ${on ? "text-accent" : ""}`}>{on ? "✓ " : ""}{m.label}</span>
                    <span className="text-xs text-muted">{m.hint}</span>
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Minimum salary (lakh per year, optional)" className="mt-5">
            <input type="number" min={0} step="0.5" value={minSalary} onChange={(e) => setMinSalary(e.target.value)}
              placeholder="e.g. 6" className="input sm:w-48" />
            <p className="hint">Only jobs that state a lower salary are skipped. Most posts don&apos;t show one.</p>
          </Field>
        </Step>
      )}

      {step === 4 && (
        <Step title="Skills and filters">
          <Field label="Your skills" hint={resume ? "Filled in from your resume. Jobs mentioning more of these score higher." : "Jobs mentioning more of these score higher."}>
            <Chips value={skills} onChange={setSkills} suggestions={POPULAR_SKILLS} label={skillName} placeholder="react, node.js…" />
          </Field>
          <Field label="Skip jobs whose title has these words" className="mt-5">
            <Chips value={skip} onChange={setSkip} suggestions={["java", ".net", "php", "sales", "wordpress", "android", "ios"]} />
          </Field>
        </Step>
      )}

      {step === 5 && topic && <AlertsStep topic={topic} />}

      {error && <p className="mt-4 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}

      <div className="mt-8 flex items-center justify-between">
        {step > 0 && step < 5 ? (
          <button type="button" onClick={() => { setError(null); setStep(step - 1); }} className="btn-ghost">Back</button>
        ) : <span />}
        {step < 5 ? (
          <button type="button" onClick={next} disabled={saving || analyzing} className="btn-primary px-5">
            {step === 0 && !resume ? "Skip — fill in myself" : step === 4 ? (saving ? "Saving…" : "Save & continue") : "Continue"}
          </button>
        ) : (
          <button type="button" onClick={() => { router.push("/"); router.refresh(); }} className="btn-primary px-5">
            Go to my dashboard →
          </button>
        )}
      </div>
    </div>
  );
}

function Step({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-6">{children}</div>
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

function CustomRole({ onAdd }: { onAdd: (search: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="mt-3 flex gap-2">
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Something else? e.g. UI/UX Designer"
        onKeyDown={(e) => { if (e.key === "Enter" && value.trim().length > 1) { e.preventDefault(); onAdd(value.trim()); setValue(""); } }}
        className="input" />
      <button type="button" className="btn-ghost" disabled={value.trim().length < 2}
        onClick={() => { onAdd(value.trim()); setValue(""); }}>Add</button>
    </div>
  );
}

function AlertsStep({ topic }: { topic: string }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL(`https://ntfy.sh/${topic}`, { margin: 1, width: 200 }).then(setQr);
  }, [topic]);
  return (
    <Step title="All set! Now connect your phone" hint="New jobs arrive as phone notifications through the free ntfy app.">
      <div className="grid gap-6 sm:grid-cols-[200px_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR code */}
        {qr && <img src={qr} alt="QR code to subscribe in the ntfy app" width={200} height={200} className="rounded-lg border border-border bg-white" />}
        <div>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>Install <b>ntfy</b> from the Play Store or App Store.</li>
            <li>Tap <b>+</b> and enter: <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono">{topic}</code></li>
            <li>Tap <b>Subscribe</b>, then send a test:</li>
          </ol>
          <div className="mt-3"><TestButton /></div>
          <p className="hint mt-4">
            You can skip this and do it later under Notifications. The bot searches every 6 hours; your first jobs
            arrive after the next search.
          </p>
        </div>
      </div>
    </Step>
  );
}
