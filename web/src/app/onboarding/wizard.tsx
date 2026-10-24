"use client";

import QRCode from "qrcode";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition, type ReactNode } from "react";
import { analyzeResume, saveProfile, type ResumeState } from "@/app/(app)/profile/actions";
import { ensureNtfyTopic } from "@/app/(app)/notifications/actions";
import { TestButton } from "@/app/(app)/notifications/test-button";
import { Chips } from "@/components/chips";
import { Icon, type IconName } from "@/components/icons";
import { CITY_SUGGESTIONS, DEFAULT_SKIP_WORDS, ROLE_PRESETS, SKILLS } from "@/lib/skills";
import type { Role } from "@/lib/types";

const STEPS = ["Resume", "About you", "Job types", "Where & how", "Skills & filters", "Alerts"];
const WORK_MODES: { id: string; label: string; hint: string; icon: IconName }[] = [
  { id: "onsite", label: "Office", hint: "Work from the office", icon: "building" },
  { id: "hybrid", label: "Hybrid", hint: "Some days at home", icon: "home" },
  { id: "remote", label: "Remote", hint: "Fully from home", icon: "laptop" },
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
      postsEveryHours: "12",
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

  const s = resumeState.suggestions;

  return (
    <div>
      {/* progress: numbered steps, labels from sm up; finished steps can be revisited (until the profile is saved) */}
      <ol className="mb-6 flex items-center gap-2" aria-label="Setup steps">
        {STEPS.map((label, i) => {
          const done = i < step;
          const canGo = done && step < 5;
          return (
            <li key={label} className="flex flex-1 items-center gap-2 last:flex-none">
              <button type="button" disabled={!canGo} onClick={() => { setError(null); setStep(i); }}
                aria-current={i === step ? "step" : undefined}
                className="flex shrink-0 items-center gap-2 disabled:cursor-default">
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums transition ${
                  done ? "bg-accent text-white" : i === step ? "bg-text text-black" : "border border-border-strong text-muted"
                }`}>
                  {done ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.5} /> : i + 1}
                </span>
                <span className={`hidden text-xs font-medium lg:inline ${i === step ? "text-text" : "text-muted"}`}>{label}</span>
              </button>
              {i < STEPS.length - 1 && <span className={`h-px flex-1 ${done ? "bg-accent" : "bg-border-strong"}`} aria-hidden />}
            </li>
          );
        })}
      </ol>

      <div className="card">
        <div className="p-6 sm:p-8">
          <p className="mb-2 text-xs font-medium text-muted">
            Step {step + 1} of {STEPS.length} · {STEPS[step]}
          </p>

          {step === 0 && (
            <Step title={`Hi ${firstName}, let's set up your job search`}
              hint="Upload your resume and we'll fill in your skills, experience and job types. You can change everything later.">
              <form action={analyze}>
                <label className="relative flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-bg px-6 py-10 text-center transition hover:border-accent">
                  {analyzing ? (
                    <>
                      <Icon name="loader" className="h-6 w-6 animate-spin text-accent" />
                      <span className="text-sm text-muted">Reading your resume…</span>
                    </>
                  ) : (
                    <>
                      <span className="flex h-11 w-11 items-center justify-center rounded-md bg-accent-soft text-accent">
                        <Icon name={resume ? "file" : "upload"} className="h-5 w-5" />
                      </span>
                      <span className="text-sm">
                        {resume ? (
                          <><span className="font-medium">{resume.fileName}</span> · <span className="text-accent">Replace</span></>
                        ) : (
                          <><span className="font-medium text-accent">Click to upload</span> or drag and drop</>
                        )}
                      </span>
                      <span className="text-xs text-muted">PDF, DOCX or TXT, up to 4 MB. Only the text is kept.</span>
                    </>
                  )}
                  {/* covers the whole box so both clicking and dropping a file work */}
                  <input type="file" name="resume" accept=".pdf,.docx,.txt" aria-label="Upload your resume" disabled={analyzing}
                    className="absolute inset-0 cursor-pointer opacity-0"
                    onChange={(e) => e.currentTarget.form?.requestSubmit()} />
                </label>
              </form>
              {resumeState.error && <p className="mt-3 text-sm text-bad">{resumeState.error}</p>}
              {s && !analyzing && (
                <div className="mt-4 rounded-lg border border-border p-4">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <Icon name="checkCircle" className="h-4 w-4 text-good" />
                    Here&apos;s what we found
                  </p>
                  <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                    <Fact label="Skills" value={`${s.skills.length} found`} />
                    <Fact label="Experience" value={s.experienceYears !== null ? `About ${s.experienceYears} years` : "Not found, add it next"} />
                    <Fact label="Job types" value={s.roles.map((r) => r.search).join(", ") || "Pick them in step 3"} />
                  </dl>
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
            <Step title="What jobs do you want?" hint="Pick as many as you like, then choose your main one: it ranks highest.">
              <div className="flex flex-wrap gap-2">
                {ROLE_PRESETS.map((p) => {
                  const on = roles.some((r) => r.search === p.search);
                  return (
                    <button key={p.search} type="button" onClick={() => toggleRole(p)} aria-pressed={on}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition ${
                        on ? "border-accent bg-accent-soft text-accent" : "border-border text-text hover:border-muted"
                      }`}>
                      <Icon name={on ? "check" : "plus"} className={`h-3.5 w-3.5 ${on ? "" : "text-muted"}`} />
                      {p.search.replace(" Node.js", " (Node.js)")}
                    </button>
                  );
                })}
              </div>
              <CustomRole onAdd={(search) => setRoles((prev) => [...prev, { search, titleWords: [], main: prev.length === 0 }])} />
              {roles.length > 0 && (
                <ul className="mt-5 divide-y divide-border rounded-lg border border-border">
                  {roles.map((r, i) => (
                    <li key={r.search} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 text-sm">
                      <span className="min-w-40 flex-1 font-medium">{r.search}</span>
                      <label className="flex cursor-pointer items-center gap-1.5 text-muted">
                        <input type="radio" name="main" checked={!!r.main} onChange={() => updateRole(i, { main: true })} className="accent-accent" />
                        Main
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5 text-muted">
                        <input type="checkbox" checked={!!r.freshersOnly} onChange={(e) => updateRole(i, { freshersOnly: e.target.checked })} className="accent-accent" />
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
              <Field label="Work mode" className="mt-6">
                <div className="grid gap-2 sm:grid-cols-3">
                  {WORK_MODES.map((m) => {
                    const on = modes.includes(m.id);
                    return (
                      <button key={m.id} type="button" aria-pressed={on}
                        onClick={() => setModes((prev) => (on ? prev.filter((x) => x !== m.id) : [...prev, m.id]))}
                        className={`relative flex items-start gap-3 rounded-lg border p-3.5 text-left transition ${
                          on ? "border-accent bg-accent-soft" : "border-border hover:border-muted"
                        }`}>
                        <Icon name={m.icon} className={`mt-0.5 h-5 w-5 shrink-0 ${on ? "text-accent" : "text-muted"}`} />
                        <span>
                          <span className={`block text-sm font-medium ${on ? "text-accent" : ""}`}>{m.label}</span>
                          <span className="text-xs text-muted">{m.hint}</span>
                        </span>
                        {on && <Icon name="check" className="absolute right-3 top-3.5 h-4 w-4 text-accent" />}
                      </button>
                    );
                  })}
                </div>
              </Field>
              <Field label="Minimum salary (lakh per year, optional)" className="mt-6">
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
              <Field label="Skip jobs whose title has these words" className="mt-6">
                <Chips value={skip} onChange={setSkip} suggestions={["java", ".net", "php", "sales", "wordpress", "android", "ios"]} />
              </Field>
            </Step>
          )}

          {step === 5 && topic && <AlertsStep topic={topic} />}

          {error && <p className="mt-5 rounded-lg border border-bad/30 bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-6 py-4 sm:px-8">
          {step > 0 && step < 5 ? (
            <button type="button" onClick={() => { setError(null); setStep(step - 1); }} className="btn-ghost">
              <Icon name="arrowLeft" /> Back
            </button>
          ) : <span />}
          {step === 5 ? (
            <button type="button" onClick={() => { router.push("/"); router.refresh(); }} className="btn-primary px-5">
              Go to my dashboard <Icon name="arrowRight" />
            </button>
          ) : step === 0 && !resume ? (
            <button type="button" onClick={next} disabled={analyzing} className="btn-ghost">
              Skip, I&apos;ll fill it in <Icon name="arrowRight" />
            </button>
          ) : (
            <button type="button" onClick={next} disabled={saving || analyzing} className="btn-primary px-5">
              {step === 4 ? (saving ? <><Icon name="loader" className="h-4 w-4 animate-spin" /> Saving…</> : "Save & continue") : "Continue"}
              {!saving && <Icon name="arrowRight" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Step({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
      {hint && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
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

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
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
        onClick={() => { onAdd(value.trim()); setValue(""); }}>
        <Icon name="plus" /> Add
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
      <div className="grid gap-6 sm:grid-cols-[180px_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR code */}
        {qr && <img src={qr} alt="QR code to subscribe in the ntfy app" width={180} height={180} className="rounded-lg bg-white p-1" />}
        <div>
          <ol className="space-y-3 text-sm">
            {[
              <>Install <b>ntfy</b> from the Play Store or App Store.</>,
              <>Tap <b>+</b> and enter <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs">{topic}</code>, or scan the code.</>,
              <>Tap <b>Subscribe</b>, then send a test.</>,
            ].map((text, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-medium text-text">{i + 1}</span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4"><TestButton /></div>
          <p className="hint mt-4">
            You can do this later under Notifications. The bot searches 3 times a day (9 AM, 3 PM, 9 PM), and your first jobs arrive after the
            next search.
          </p>
        </div>
      </div>

      <div className="mt-8 border-t border-border pt-6">
        <h2 className="text-sm font-semibold">What&apos;s next (optional)</h2>
        <p className="mt-1 text-sm text-muted">Do these any time; your dashboard keeps a checklist.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {([
            ["megaphone", "Find LinkedIn hiring posts", "Add a free Tavily key, about 2 minutes.", "/keys"],
            ["mail", "Email HR from your mailbox", "Connect Gmail and send your resume in one click.", "/email"],
          ] as const).map(([icon, title, text, href]) => (
            <Link key={href} href={href}
              className="group flex gap-3 rounded-lg border border-border bg-bg p-4 transition hover:border-border-strong hover:bg-[#0f0f0f]">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted group-hover:text-text">
                <Icon name={icon} className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-sm font-medium">
                  {title}<Icon name="arrowRight" className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100" />
                </span>
                <span className="mt-0.5 block text-xs text-muted">{text}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </Step>
  );
}
