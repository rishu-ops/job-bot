"""Decide whether a job fits, and give it a 0-100 match score.

Score = title match (40, main role scores higher) + skills match (40)
      + experience fit (20).
Runs fully offline and free. If `sentence-transformers` is installed and a
resume is set, a semantic resume-vs-job similarity is blended in too.
"""

import logging
import re
from functools import lru_cache
from pathlib import Path

from .abroad import only_abroad
from .config import ROOT, Role, Settings
from .models import POST_SOURCES, Job

log = logging.getLogger("jobbot.score")

# "3+ years", "3-5 yrs", "minimum 4 years", "3 to 5 years", "0-1 Yrs"
_YEARS = re.compile(r"(\d{1,2})\s*(?:\+|-|–|to)?\s*(?:\d{1,2})?\s*\+?\s*(?:years?|yrs?)", re.I)
_FRESHER = re.compile(r"\b(fresher|freshers|entry[- ]level|graduate|trainee|junior|0\s*-\s*1)\b", re.I)
# Different spellings in job titles -> one word
_TITLE_FIXES = [(re.compile(p, re.I), r) for p, r in [
    (r"front[\s-]?end", "frontend"), (r"back[\s-]?end", "backend"), (r"full[\s-]?stack", "fullstack"),
    (r"gen[\s-]?ai", "genai"), (r"part-time", "part time"), (r"\bai\s*/\s*ml\b", "ai ml"),
]]


# A job title must contain one of these to count as a tech job at all
_TECH_TITLE = ("developer", "engineer", "programmer", "sde", "scientist", "frontend", "backend", "fullstack")
# Other names sites use for your cities (and what each search area covers).
# Two-letter state codes are what Indeed shows instead of a city.
_CITY_ALIASES = {
    "delhi ncr": ["delhi", "ncr", "gurgaon", "gurugram", "noida", "faridabad", "farīdābād", "ghaziabad", "dl"],
    "new delhi": ["delhi", "ncr", "dl"],
    "delhi": ["delhi", "ncr", "dl"],
    "gurugram": ["gurugram", "gurgaon", "hr"],
    "gurgaon": ["gurugram", "gurgaon", "hr"],
    "noida": ["noida", "up"],
    "mohali": ["mohali", "sas nagar", "sahibzada ajit singh nagar", "pb"],
    "chandigarh": ["chandigarh", "mohali", "panchkula", "zirakpur", "ch", "pb"],
    "bangalore": ["bangalore", "bengaluru", "ka"],
    "bengaluru": ["bangalore", "bengaluru", "ka"],
}


def _has(word: str, text: str) -> bool:
    """Whole-word / whole-phrase match, so 'ai' doesn't match 'email'."""
    return re.search(rf"(?<![a-z0-9.]){re.escape(word)}(?![a-z0-9])", text) is not None


def _title(job: Job) -> str:
    title = job.title.lower()
    for pattern, repl in _TITLE_FIXES:
        title = pattern.sub(repl, title)
    return title


_EXPERIENCE_WORD = re.compile(r"experience|\bexp\b|experienced", re.I)
_AGE_AFTER = re.compile(r"^\W{0,3}(?:ago|old)\b", re.I)


def required_years(text: str) -> int | None:
    """Years of experience a job asks for. Numbers next to the word "experience" win, and of
    those the largest ("1 year of React and 5+ years overall" asks for 5). A company's age
    ("founded 15 years ago", "10 years old") never counts, and 10+ beside a smaller figure is taken
    as a typo. Without "experience" nearby, the smallest number mentioned, as before."""
    text = text or ""
    near, other = [], []
    for m in _YEARS.finditer(text):
        n = int(m.group(1))
        if n > 15 or _AGE_AFTER.match(text[m.end():m.end() + 8]):
            continue
        context = text[max(0, m.start() - 50):m.end() + 60]
        (near if _EXPERIENCE_WORD.search(context) else other).append(n)
    if near:
        # "13 years" beside "2-5 yrs" in one post is almost always a typo for "1-3": drop such outliers
        usual = [n for n in near if n < 10]
        return max(usual or near)
    return min(other) if other else None


def _for_freshers(job: Job) -> bool:
    years = required_years(job.description)
    return years <= 1 if years is not None else bool(_FRESHER.search(f"{job.title} {job.description}"))


def best_role(job: Job, s: Settings) -> tuple[Role | None, float]:
    """Which of your roles this job is, and how well the title fits (0-1)."""
    title = _title(job)
    best, best_fit = None, 0.0
    if not any(_has(w, title) for w in _TECH_TITLE):
        return None, 0.0
    # "Software Engineer (AI / Automation)" abroad is a normal job unless the post wants freshers: don't let a
    # freshers-only AI job type claim it and then turn it down
    skip_fresher_roles = bool(job.abroad) and not _for_freshers(job)
    for role in s.roles:
        if role.freshers_only and skip_fresher_roles:
            continue
        if any(_has(w, title) for w in role.title_words):
            fit = 1.0 if role.main else 0.85
        elif _has("developer", title) or _has("engineer", title):
            fit = 0.35  # generic "Software Engineer" — skills decide
        else:
            fit = 0.0
        if fit > best_fit:
            best, best_fit = role, fit
    return best, best_fit


def city_in_text(text: str, s: Settings) -> str:
    """First of your cities (by any of its names) mentioned in free text."""
    text = text.lower()
    for place in s.locations:
        for name in _CITY_ALIASES.get(place.lower(), [place.lower()]):
            if len(name) > 2 and _has(name, text):  # skip 2-letter state codes in prose
                return name.title()
    return ""


def in_your_cities(job: Job, s: Settings) -> bool:
    loc = job.location.lower()
    if not loc or loc == s.country.lower():  # unknown / whole country: keep
        return True
    wanted = {p.lower() for p in s.locations}
    if "remote" in wanted and (job.is_remote or _has("remote", loc)):
        return not only_abroad(job.location)  # "Remote (US)" isn't open to someone in India
    names = {n for p in wanted for n in _CITY_ALIASES.get(p, [p])}
    return any(_has(n, loc) for n in names)


_REMOTE_TEXT = re.compile(r"\b(remote|work from home|wfh|work-from-home)\b", re.I)
_OFFICE_TEXT = re.compile(r"\b(on[- ]?site|in[- ]office|work from office|wfo|hybrid)\b", re.I)
_MONEY = re.compile(r"([\d,]+(?:\.\d+)?)\s*(l|lpa|lakh|k)?", re.I)


def max_salary_lpa(salary: str) -> float | None:
    """Top of a salary string in lakh/year: "INR 12.0L - 18.0L /yearly", "INR 20,000 - 45,000 /monthly"."""
    if not salary or "INR" not in salary.upper():
        return None  # other currencies: don't guess
    amounts = []
    for num, unit in _MONEY.findall(salary):
        value = float(num.replace(",", ""))
        unit = unit.lower()
        rupees = value * 100000 if unit in ("l", "lpa", "lakh") else value * 1000 if unit == "k" else value
        amounts.append(rupees)
    if not amounts:
        return None
    per_year = max(amounts) * (12 if "month" in salary.lower() else 1)
    return per_year / 100000


def work_mode_reason(job: Job, s: Settings) -> str | None:
    modes = set(s.work_modes)
    text = f"{job.title} {job.location} {job.description[:3000]}"
    remote_job = job.is_remote or bool(_REMOTE_TEXT.search(f"{job.title} {job.location}"))
    if modes == {"remote"} and not (remote_job or _REMOTE_TEXT.search(text)):
        return "not remote (you chose remote only)"
    if "remote" not in modes and remote_job and not _OFFICE_TEXT.search(text):
        return "remote job (you didn't choose remote)"
    return None


# Companies abroad mostly hire people in India as contractors, so these skip words don't count for their jobs
_CONTRACT_WORDS = {"contract", "contractual", "contractor"}


def reject_reason(job: Job, s: Settings) -> str | None:
    if job.abroad:  # always remote, so your cities and work modes don't apply
        if job.abroad == "closed":
            return f"not open to India: {job.location}"
    elif not in_your_cities(job, s):
        return f"location: {job.location}"
    elif mode := work_mode_reason(job, s):
        return mode
    if s.min_salary_lpa:
        top = max_salary_lpa(job.salary)
        if top is not None and top < s.min_salary_lpa:
            return f"salary up to {top:.1f}L, below your {s.min_salary_lpa:g}L"
    title = _title(job)
    for word in s.exclude_title_words:
        if job.abroad and word in _CONTRACT_WORDS:
            continue
        if _has(word, title) or _has(word, job.job_type.lower()):
            return f"has '{word}'"
    role, fit = best_role(job, s)
    if fit == 0:
        return "title not a match"
    years = required_years(job.description)
    if role and role.freshers_only and fit > 0.35:
        if years is not None and years > 1:
            return f"{role.search}: needs {years}+ yrs (freshers only)"
        if years is None and not _FRESHER.search(f"{job.title} {job.description}"):
            return f"{role.search}: not marked for freshers"
    if years is not None and years > s.max_required_years:
        return f"needs {years}+ yrs"
    return None


def _skill_score(job: Job, s: Settings) -> tuple[float, list[str]]:
    if not s.skills:
        return 20.0, []
    text = f"{job.title} {job.description}".lower()
    # "next.js|nextjs" = one skill with two spellings; show the first
    matched = [sk.split("|")[0] for sk in s.skills if any(_has(a.strip(), text) for a in sk.split("|"))]
    # No description, or a LinkedIn post (search engines only give a short preview):
    # don't punish missing skills, just reward the ones mentioned. Same for Hacker News: short, written
    # by a founder, and often with a plain "Software Engineer" title, so the skills have to decide
    if not job.description or job.source in POST_SOURCES or job.source == "hackernews":
        return 20 + 20 * min(len(matched), 2) / 2, matched
    return 40 * min(len(matched) / min(len(s.skills), 6), 1.0), matched


def _experience_score(job: Job, s: Settings) -> float:
    years = required_years(job.description)
    if years is None:
        return 12.0  # unknown
    return 20.0 if years <= s.experience_years else 15.0


@lru_cache(maxsize=1)
def _semantic_model(resume_path: str):
    """Optional: (model, resume_embedding) or None when unavailable."""
    if not resume_path:
        return None
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError:
        return None
    path = Path(resume_path) if Path(resume_path).is_absolute() else ROOT / resume_path
    if path.suffix.lower() == ".pdf":
        from pypdf import PdfReader
        text = " ".join(p.extract_text() or "" for p in PdfReader(path).pages)
    else:
        text = path.read_text()
    model = SentenceTransformer("all-MiniLM-L6-v2")
    log.info("semantic matching enabled with %s", path.name)
    return model, model.encode(text[:4000], normalize_embeddings=True)


# What founders call a job that can be frontend, backend or both
_PLAIN_TITLE = re.compile(r"\b(?:software (?:development )?engineer|software developer|product engineer|founding engineer|web developer|swe|sde)\b")


def score(job: Job, s: Settings) -> tuple[int, str]:
    """Return (score 0-100, short human reason)."""
    role, fit = best_role(job, s)
    skill_pts, matched = _skill_score(job, s)
    if job.abroad and len(matched) >= 2 and _PLAIN_TITLE.search(_title(job)):
        fit = max(fit, 0.7)  # a plain title, but the post names your skills
    title_pts = 40 * fit
    exp_pts = _experience_score(job, s)
    if role and role.freshers_only and fit > 0.35:
        # Fresher roles (e.g. AI) are new ground: your current skills shouldn't
        # count against them, and passing the fresher check is the fit.
        skill_pts, exp_pts = max(skill_pts, 20.0), 20.0
    total = title_pts + skill_pts + exp_pts

    sem = _semantic_model(s.resume_path)
    if sem and job.description:
        model, resume_vec = sem
        sim = float(model.encode(job.description[:4000], normalize_embeddings=True) @ resume_vec)
        # MiniLM similarities for a good fit are ~0.45-0.7; map 0.2..0.7 -> 0..100
        total = 0.7 * total + 0.3 * max(0.0, min(100.0, (sim - 0.2) * 200))

    years = required_years(job.description)
    fresher = role and role.freshers_only and fit > 0.35
    reason = ", ".join(matched[:5]) or ("fresher role" if fresher else "no listed skills found")
    if years is not None:
        reason += f" · {years}+ yrs"
    if role:
        reason = f"[{role.search.replace(' Fresher', '')}] {reason}"
    return round(total), reason
