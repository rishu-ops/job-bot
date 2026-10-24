"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Role } from "@/lib/types";
import { Icon } from "./icons";

export type PromptProfile = {
  roles: Role[];
  skills: string[];
  experienceYears: number;
  locations: string[];
  description: string | null;
};

/** A prompt for ChatGPT (or any chatbot), filled in from the user's profile, that asks for job titles,
 *  title keywords, skip words and LinkedIn post phrases in the shapes this site uses. */
export function keywordPrompt(p: PromptProfile): string {
  const roles = p.roles.map((r) => `${r.search}${r.main ? " (main)" : ""}${r.freshersOnly ? " (fresher roles only)" : ""}`);
  const lines = [
    `- Job types I want: ${roles.join(", ") || "not chosen yet"}`,
    `- Skills: ${p.skills.map((s) => s.split("|")[0]).join(", ") || "not added yet"}`,
    `- Experience: ${p.experienceYears} ${p.experienceYears === 1 ? "year" : "years"}`,
    `- Cities: ${p.locations.join(", ") || "anywhere in India"}`,
    ...(p.description?.trim() ? [`- In my own words: ${p.description.replace(/\s+/g, " ").trim()}`] : []),
  ];
  return `I use a job alert bot that searches Indian job sites and LinkedIn "we're hiring" posts for me. Help me choose the best search keywords.

About me:
${lines.join("\n")}

Reply with exactly these 4 lists, short and plain, no explanations:

1. JOB TYPES: 5 to 8 job titles that companies in India really use for jobs that fit me (e.g. "Frontend Developer", "React Developer"). Put a star next to the single best one.

2. TITLE KEYWORDS: for each job type, 2 to 4 short lowercase words that should appear in a job title for it to count (e.g. Frontend Developer: frontend, react, ui).

3. SKIP WORDS: 8 to 12 words that, in a job title, mean the job is not for me (e.g. senior, lead, java, sales).

4. LINKEDIN POST PHRASES: 5 short phrases that recruiters in India write in hiring posts, written as a LinkedIn search. Use {role} for the job type and {city} for the city, e.g. "we are hiring {role} {city}" or "urgent opening {role} {city}". Under 8 words each.`;
}

/** "Not sure which keywords to use?" box; opens a modal with the prompt to copy into ChatGPT. */
export function KeywordHelp({ profile }: { profile: PromptProfile }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="callout-tip flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Icon name="sparkle" className="h-4 w-4 shrink-0 text-[#f5c26b]" />
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-medium text-[#f5c26b]">Not sure which keywords to use?</span>{" "}
          <span className="text-muted">Get a prompt made from your profile, paste it into ChatGPT, and it suggests job titles, keywords and post phrases.</span>
        </p>
        <button type="button" onClick={() => setOpen(true)} className="btn-ghost h-8 shrink-0 px-3 text-xs">Get the prompt</button>
      </div>
      {open && <PromptModal text={keywordPrompt(profile)} onClose={() => setOpen(false)} />}
    </>
  );
}

const WHERE = [
  { what: "Job types and title keywords", where: "Job profile → What jobs do you want? (Add job type, then Keywords)", href: "/profile" },
  { what: "Skip words", where: "Job profile → Filters", href: "/profile?tab=filters" },
  { what: "LinkedIn post phrases", where: "LinkedIn posts → Search settings → Search phrases", href: "/posts?tab=settings" },
];

function PromptModal({ text, onClose }: { text: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  // no close() on cleanup: it fires "close" asynchronously, which would shut the modal again under StrictMode
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = before; };
  }, []);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()} aria-labelledby="prompt-title"
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-xl border border-border-strong bg-surface p-0 text-text shadow-2xl shadow-black backdrop:bg-black/70 open:flex open:flex-col">
      <div className="flex items-start gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 id="prompt-title" className="text-base font-semibold">Find better keywords with ChatGPT</h2>
          <p className="mt-1 text-sm text-muted">Copy this, paste it into ChatGPT (or Gemini, Claude…), and add what it suggests here.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-muted transition hover:bg-surface-2 hover:text-text">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
        <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-bg p-4 font-sans text-sm leading-relaxed text-muted">{text}</pre>
        <p className="mt-2 text-xs text-subtle">Made from your saved profile. It includes no email, phone or resume.</p>

        <h3 className="mt-6 text-sm font-medium">Where to add the answers</h3>
        <ul className="mt-2 divide-y divide-border border-y border-border text-sm">
          {WHERE.map((w) => (
            <li key={w.what} className="grid gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[170px_1fr]">
              <span>{w.what}</span>
              <Link href={w.href} onClick={onClose} className="text-muted underline decoration-border-strong underline-offset-2 hover:text-text">{w.where}</Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        <button type="button" onClick={copy} className="btn-primary" autoFocus>
          <Icon name={copied ? "check" : "copy"} className="h-4 w-4" />{copied ? "Copied" : "Copy prompt"}
        </button>
        <a href="https://chatgpt.com/" target="_blank" rel="noreferrer" className="btn-ghost">
          Open ChatGPT <Icon name="external" className="h-3.5 w-3.5" />
        </a>
      </div>
    </dialog>
  );
}
