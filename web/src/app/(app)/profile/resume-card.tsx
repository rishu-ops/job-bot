"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { analyzeResume, applyResume, removeResume, type ResumeState } from "./actions";
import { Section } from "@/components/settings";

type SavedFile = { fileName: string; mimeType: string; uploadedAt: Date } | null;

const kind = (f: NonNullable<SavedFile>) => (f.mimeType === "application/pdf" ? "PDF" : f.fileName.split(".").pop()?.toUpperCase() ?? "File");
const fmtDay = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function ResumeCard({ file, text, currentSkills }: { file: SavedFile; text: string | null; currentSkills: string[] }) {
  const [previewing, setPreviewing] = useState(false);
  const [state, analyze, analyzing] = useActionState<ResumeState, FormData>(analyzeResume, {});
  const [saving, start] = useTransition();
  const [done, setDone] = useState(false);
  const known = new Set(currentSkills.map((s) => s.split("|")[0]));
  const s = state.suggestions;
  const newSkills = s ? s.skills.filter((k) => !known.has(k.split("|")[0])) : [];

  return (
    <Section
      id="resume"
      title="Resume"
      description="Used to find your skills and match jobs better, and attached when you email HR."
      info="We read the text of your resume to suggest skills and your years of experience; you choose what to add. The file itself is attached when you email HR. Only you can see it."
      footer="PDF or DOCX. We read it to suggest skills; you choose what to add."
    >
      <form action={analyze}>
        {file ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-border bg-bg p-3 sm:p-4">
            <button type="button" onClick={() => setPreviewing(true)} aria-label="Preview resume"
              className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="relative flex h-11 w-9 shrink-0 items-end justify-center rounded-[5px] border border-border-strong bg-surface-2 pb-1">
                <span className="rounded-[3px] bg-bad px-1 text-[9px] font-bold leading-tight text-white">{kind(file)}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium hover:underline" title={file.fileName}>{file.fileName}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-good" />Saved · {fmtDay(file.uploadedAt)}
                </span>
              </span>
            </button>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setPreviewing(true)} className="btn-ghost h-8 px-3 text-xs">
                <Icon name="eye" className="h-3.5 w-3.5" />Preview
              </button>
              <label className="btn-ghost h-8 cursor-pointer px-3 text-xs">
                <Icon name="upload" className="h-3.5 w-3.5" />Replace
                <input type="file" name="resume" accept=".pdf,.docx,.txt" className="sr-only"
                  onChange={(e) => { setDone(false); e.currentTarget.form?.requestSubmit(); }} />
              </label>
              <a href="/api/resume?download=1" aria-label="Download resume" title="Download"
                className="flex h-8 w-8 items-center justify-center rounded-md text-muted transition hover:bg-surface-2 hover:text-text">
                <Icon name="download" className="h-4 w-4" />
              </a>
              <button type="button" onClick={() => start(() => removeResume())} aria-label="Remove resume" title="Remove"
                className="flex h-8 w-8 items-center justify-center rounded-md text-muted transition hover:bg-bad-soft hover:text-bad">
                <Icon name="trash" className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong bg-bg px-6 py-8 text-center transition hover:border-muted">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-muted">
              <Icon name="upload" className="h-5 w-5" />
            </span>
            <span className="text-sm"><span className="font-medium">Click to upload</span> your resume</span>
            <span className="text-xs text-muted">PDF or DOCX</span>
            <input type="file" name="resume" accept=".pdf,.docx,.txt" className="sr-only"
              onChange={(e) => { setDone(false); e.currentTarget.form?.requestSubmit(); }} />
          </label>
        )}
        {analyzing && (
          <p className="mt-3 inline-flex items-center gap-2 text-sm text-muted">
            <Icon name="loader" className="h-4 w-4 animate-spin" />Reading your resume…
          </p>
        )}
        {state.error && <p className="mt-3 text-sm text-bad">{state.error}</p>}
      </form>

      {s && !analyzing && !done && (
        <div className="mt-4 rounded-lg border border-accent/30 bg-accent-soft/50 p-4 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Icon name="sparkle" className="h-4 w-4 text-accent" />
            Found {s.skills.length} skills
            {s.experienceYears !== null && <> and about {s.experienceYears} years of experience</>}
          </p>
          {newSkills.length > 0 ? (
            <>
              <p className="mt-2 text-muted">New skills not in your profile yet:</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {newSkills.map((k) => (
                  <span key={k} className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs">{k.split("|")[0]}</span>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-1 text-muted">All its skills are already in your profile.</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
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
      {previewing && file && <ResumePreview file={file} text={text} onClose={() => setPreviewing(false)} />}
      {done && (
        <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-good"><Icon name="checkCircle" className="h-4 w-4" />Resume saved</p>
      )}
    </Section>
  );
}

/** The saved resume in a modal: PDFs are shown as they are, other files as the text read from them. */
function ResumePreview({ file, text, onClose }: { file: NonNullable<SavedFile>; text: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // no close() on cleanup: it fires "close" asynchronously, which would shut the modal again under StrictMode
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  // keep the page behind still while the modal is open
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = before; };
  }, []);
  const pdf = file.mimeType === "application/pdf";

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-label={`Preview of ${file.fileName}`}
      className="m-auto h-[88vh] w-[calc(100%-2rem)] max-w-4xl overflow-hidden rounded-xl border border-border-strong bg-surface p-0 text-text shadow-2xl shadow-black backdrop:bg-black/70 open:flex open:flex-col">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <Icon name="file" className="h-4 w-4 shrink-0 text-muted" />
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{file.fileName}</p>
        <a href="/api/resume?download=1" className="btn-ghost h-8 px-3 text-xs">
          <Icon name="download" className="h-3.5 w-3.5" />Download
        </a>
        <button type="button" onClick={onClose} aria-label="Close" autoFocus
          className="rounded-md p-1 text-muted transition hover:bg-surface-2 hover:text-text">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>
      {pdf ? (
        <iframe src={`/api/resume?v=${file.uploadedAt.getTime()}`} title={file.fileName} className="w-full flex-1 bg-white" />
      ) : (
        <div className="flex-1 overflow-y-auto overscroll-contain bg-bg p-6">
          <p className="mb-4 text-xs text-muted">{kind(file)} files can&apos;t be shown here, so this is the text we read from it.</p>
          <p className="mx-auto max-w-2xl whitespace-pre-line text-sm leading-relaxed">{text || "No text was read from this file."}</p>
        </div>
      )}
    </dialog>
  );
}
