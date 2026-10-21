import "server-only";
import { CITY_SUGGESTIONS, ROLE_PRESETS, findSkills } from "./skills";
import type { Role } from "./types";

export type ResumeSuggestions = {
  text: string;
  skills: string[];
  experienceYears: number | null;
  roles: Role[];
  locations: string[];
};

/** Plain text from a PDF or DOCX upload. */
export async function resumeText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(buf);
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  }
  if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(buf) });
    return value;
  }
  if (name.endsWith(".txt")) return new TextDecoder().decode(buf);
  throw new Error("Upload a PDF, DOCX or TXT file.");
}

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec";
// "Jan 2023 - Present", "03/2022 – 08/2024", "2021 - 2023"
const RANGE = new RegExp(
  `(?:(${MONTHS})[a-z]*\\.?\\s*|(\\d{1,2})/)?((?:19|20)\\d{2})\\s*(?:-|–|—|to)\\s*(?:(?:(${MONTHS})[a-z]*\\.?\\s*|(\\d{1,2})/)?((?:19|20)\\d{2})|(present|current|now|till date))`,
  "gi",
);
const MONTH_INDEX = (m?: string) => (m ? MONTHS.split("|").indexOf(m.slice(0, 3).toLowerCase()) : -1);

/** Years of work experience: an explicit "N years" phrase, else the sum of date ranges. */
function experienceYears(text: string): number | null {
  const stated = text.match(/(\d{1,2}(?:\.\d)?)\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:professional\s+|industry\s+|work\s+)?experience/i);
  if (stated) return Math.min(30, parseFloat(stated[1]));

  // Only look at the experience section if there is one (education dates would inflate it)
  const lower = text.toLowerCase();
  const start = lower.search(/\b(work experience|professional experience|experience|employment)\b/);
  const end = start >= 0 ? lower.slice(start + 10).search(/\b(education|projects|certifications|skills)\b/) : -1;
  const section = start >= 0 ? text.slice(start, end >= 0 ? start + 10 + end : undefined) : "";
  if (!section) return null;

  let months = 0;
  const now = new Date();
  for (const m of section.matchAll(RANGE)) {
    const fromMonth = m[1] ? MONTH_INDEX(m[1]) : m[2] ? +m[2] - 1 : 0;
    const from = new Date(+m[3], Math.max(0, fromMonth));
    const to = m[7] ? now : new Date(+m[6], Math.max(0, m[4] ? MONTH_INDEX(m[4]) : m[5] ? +m[5] - 1 : 11));
    const diff = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
    if (diff > 0 && diff < 480) months += diff;
  }
  return months ? Math.round((months / 12) * 2) / 2 : null;
}

/** Job types that fit the skills, most specific first. */
function rolesFor(skills: string[]): Role[] {
  const has = (s: string) => skills.some((k) => k.split("|")[0] === s);
  const picks: string[] = [];
  const frontend = has("react") || has("next.js") || has("vue") || has("angular");
  const node = has("node.js") || has("express") || has("nestjs");
  if (frontend) picks.push("Frontend Developer");
  if (frontend && node) picks.push("Full Stack Developer");
  if (has("react") && node && has("mongodb")) picks.push("MERN Stack Developer");
  if (node) picks.push("Backend Developer Node.js");
  if (has("python") && (has("django") || has("flask") || has("fastapi"))) picks.push("Python Developer");
  if (has("machine learning") || has("llm") || has("generative ai") || has("pytorch") || has("tensorflow")) picks.push("AI Engineer");
  if (has("react native")) picks.push("React Native Developer");
  if (has("java") || has("spring boot")) picks.push("Java Developer");
  if (has("kubernetes") || has("terraform")) picks.push("DevOps Engineer");
  return ROLE_PRESETS.filter((r) => picks.includes(r.search))
    .slice(0, 5)
    .map((r, i) => ({ ...r, titleWords: [...r.titleWords], main: i === 0 }));
}

export function suggestFromResume(text: string): ResumeSuggestions {
  const skills = findSkills(text);
  const locations = CITY_SUGGESTIONS.filter((c) =>
    c === "Delhi NCR" ? /\b(new delhi|delhi)\b/i.test(text) : new RegExp(`\\b${c}\\b`, "i").test(text),
  );
  return { text, skills, experienceYears: experienceYears(text), roles: rolesFor(skills), locations };
}
