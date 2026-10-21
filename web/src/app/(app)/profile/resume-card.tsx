"use client";

import { useActionState, useState, useTransition } from "react";
import { analyzeResume, applyResume, removeResume, type ResumeState } from "./actions";

export function ResumeCard({ fileName, currentSkills }: { fileName: string | null; currentSkills: string[] }) {
  const [state, analyze, analyzing] = useActionState<ResumeState, FormData>(analyzeResume, {});
  const [saving, start] = useTransition();
  const [done, setDone] = useState(false);
  const known = new Set(currentSkills.map((s) => s.split("|")[0]));
  const s = state.suggestions;
  const newSkills = s ? s.skills.filter((k) => !known.has(k.split("|")[0])) : [];

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Resume</h2>
          <p className="mt-0.5 text-sm text-muted">
            Used to find your skills and match jobs better. Only the text is kept, not the file.
          </p>
        </div>
        {fileName && (
          <div className="flex items-center gap-3 text-sm">
            <span className="rounded-full bg-good-soft px-2.5 py-0.5 text-xs font-medium text-good">Saved</span>
            <span className="max-w-48 truncate text-muted" title={fileName}>{fileName}</span>
            <button type="button" onClick={() => start(() => removeResume())} className="text-xs text-muted hover:text-bad">
              Remove
            </button>
          </div>
        )}
      </div>

      <form action={analyze} className="mt-4">
        <label className="btn-ghost cursor-pointer">
          {fileName ? "Upload a new resume" : "Upload resume"} (PDF, DOCX)
          <input type="file" name="resume" accept=".pdf,.docx,.txt" className="sr-only"
            onChange={(e) => { setDone(false); e.currentTarget.form?.requestSubmit(); }} />
        </label>
        {analyzing && <span className="ml-3 text-sm text-muted">Reading…</span>}
        {state.error && <p className="mt-2 text-sm text-bad">{state.error}</p>}
      </form>

      {s && !analyzing && !done && (
        <div className="mt-4 rounded-lg bg-surface-2 p-4 text-sm">
          <p>
            Read <b>{state.fileName}</b>: {s.skills.length} skills
            {s.experienceYears !== null && <>, about {s.experienceYears} years of experience</>}.
          </p>
          {newSkills.length > 0 ? (
            <p className="mt-1 text-muted">
              New skills not in your profile: {newSkills.map((k) => k.split("|")[0]).join(", ")}
            </p>
          ) : (
            <p className="mt-1 text-muted">All its skills are already in your profile.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {newSkills.length > 0 && (
              <button type="button" disabled={saving} className="btn-primary"
                onClick={() => start(async () => { await applyResume(s.text, state.fileName ?? "resume", newSkills); setDone(true); })}>
                Save resume &amp; add {newSkills.length} skills
              </button>
            )}
            <button type="button" disabled={saving} className="btn-ghost"
              onClick={() => start(async () => { await applyResume(s.text, state.fileName ?? "resume", []); setDone(true); })}>
              Save resume only
            </button>
          </div>
        </div>
      )}
      {done && <p className="mt-3 text-sm text-good">Resume saved ✓</p>}
    </section>
  );
}
