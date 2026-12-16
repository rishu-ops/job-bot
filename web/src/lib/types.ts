/** A job type the user searches for. Same shape the Python worker reads. */
export type Role = {
  search: string;
  titleWords: string[];
  main?: boolean;
  freshersOnly?: boolean;
};

export const JOB_STATUSES = [
  { value: "new", label: "New" },
  { value: "notified", label: "Sent" },
  { value: "applied", label: "Applied" },
  { value: "interview", label: "Interview" },
  { value: "offer", label: "Offer" },
  { value: "not_interested", label: "Not interested" },
  { value: "rejected", label: "Filtered out" },
] as const;

export const SOURCE_NAMES: Record<string, string> = {
  linkedin: "LinkedIn",
  indeed: "Indeed",
  naukri: "Naukri",
  glassdoor: "Glassdoor",
  google: "Google Jobs",
  greenhouse: "Company site",
  lever: "Company site",
  ashby: "Company site",
  linkedin_post: "LinkedIn post",
  x_post: "X post",
  instagram_post: "Instagram post",
  telegram_post: "Telegram post",
  facebook_post: "Facebook post",
  hackernews: "Hacker News",
  weworkremotely: "We Work Remotely",
  himalayas: "Himalayas",
  yc_startup: "YC startup",
};

/** Tabs on the Jobs page (also listed under Jobs in the sidebar). */
export const JOB_TABS = [
  { key: "matches", label: "Matches", statuses: ["new", "notified"] },
  { key: "applied", label: "Applied", statuses: ["applied"] },
  { key: "interview", label: "Interviews", statuses: ["interview", "offer"] },
  { key: "not_interested", label: "Not interested", statuses: ["not_interested"] },
  { key: "rejected", label: "Filtered out", statuses: ["rejected"] },
] as const;

/** What the HR email template can contain (filled in by lib/mail.ts and jobbot/mailer.py). */
export const EMAIL_PLACEHOLDERS = [
  ["{job_title}", "the job's title"],
  ["{company}", "the company"],
  ["{location}", "the job's city"],
  ["{my_name}", "your name"],
  ["{my_email}", "your email"],
  ["{skills}", "your skills that the job asks for (up to 5)"],
  ["{experience}", "your experience, e.g. “2 years”"],
] as const;

/** The same for the first email to a startup's founders (Founders page). */
export const FOUNDER_PLACEHOLDERS = [
  ["{company}", "the startup"],
  ["{what_they_do}", "what it does, in its own words"],
  ["{my_name}", "your name"],
  ["{my_email}", "your email"],
  ["{skills}", "your skills that fit the startup (up to 5)"],
  ["{experience}", "your experience, e.g. “2 years”"],
] as const;

/** Emails to founders a day, at most: a few good ones beat many, and keep your address out of spam. */
export const FOUNDERS_PER_DAY = 5;

/** A part of an email template the user still has to fill in: "[add your GitHub or portfolio link]". */
export const unfinished = (text: string): string | null => text.match(/\[add [^\]]*\]/i)?.[0] ?? null;

/** Why a match was wrong. The worker learns from these (jobbot/learn.py): "company" skips that company from then on. */
export const FEEDBACK_REASONS = [
  { value: "wrong_role", label: "Wrong kind of job" },
  { value: "too_senior", label: "Too senior" },
  { value: "location", label: "Wrong location" },
  { value: "company", label: "Not this company" },
  { value: "salary", label: "Pay too low" },
  { value: "other", label: "Something else" },
] as const;
