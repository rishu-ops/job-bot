"""Settings for one user's search: from their profile in the database
(website) or, for the one-time import, from profile.yaml."""

import os
from dataclasses import dataclass, field
from pathlib import Path

import yaml
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent


@dataclass
class Role:
    search: str                 # text typed into the job sites
    title_words: list[str]      # any of these in a job title -> this role
    main: bool = False          # main role ranks higher
    freshers_only: bool = False  # only keep 0-1 year jobs


def _role(raw) -> Role:
    if isinstance(raw, str):  # plain "Python Developer" still works
        words = [w for w in raw.lower().split() if w not in ("developer", "engineer")]
        return Role(search=raw, title_words=words or [raw.lower()])
    # profile.yaml uses snake_case, the website stores camelCase
    words = raw.get("title_words") or raw.get("titleWords") or raw["search"].lower().split()
    return Role(
        search=raw["search"],
        title_words=[w.lower() for w in words if w],
        main=bool(raw.get("main")),
        freshers_only=bool(raw.get("freshers_only") or raw.get("freshersOnly")),
    )


@dataclass
class Settings:
    roles: list[Role]
    locations: list[str]
    skills: list[str]
    experience_years: float
    max_required_years: float
    exclude_title_words: list[str]
    resume_path: str
    sites: list[str]
    country: str
    results_per_search: int
    max_age_hours: int
    fetch_descriptions: bool
    greenhouse: dict[str, str]  # display name -> board slug
    lever: dict[str, str]
    ashby: dict[str, str]
    posts_enabled: bool
    posts_every_hours: int
    posts_areas: list[str]
    posts_max_age_days: int
    min_score: int
    max_jobs_per_alert: int
    channels: list[str]
    env: dict[str, str] = field(default_factory=dict)
    work_modes: list[str] = field(default_factory=lambda: ["onsite", "hybrid", "remote"])
    min_salary_lpa: float | None = None
    posts_phrases: list[str] = field(default_factory=list)  # empty = collectors.DEFAULT_POST_PHRASES
    posts_vars: dict[str, list[str]] = field(default_factory=dict)  # the user's own {placeholders}
    contact_only: bool = False  # "Only jobs with an HR contact": the rest are kept but never shown or sent
    abroad: bool = False  # "Remote jobs from abroad" (abroad.py)
    posts_sites: list[str] = field(default_factory=lambda: ["linkedin"])  # where to look for hiring posts


# Job-site search settings shared by all users (one search serves everyone)
SEARCH = {
    "sites": ["linkedin", "indeed", "naukri", "glassdoor"],
    "country": "india",
    "results_per_search": 15,
    "max_age_hours": 48,
    "fetch_descriptions": True,
}


def settings_from_profile(p: dict, env: dict[str, str] | None = None) -> Settings:
    """Build Settings from a row of the `profiles` table."""
    return Settings(
        roles=[_role(r) for r in p["roles"] or []],
        locations=p["locations"] or [],
        skills=[s.lower() for s in p["skills"] or []],
        experience_years=float(p["experience_years"]),
        max_required_years=float(p["max_required_years"]),
        exclude_title_words=[w.lower() for w in p["exclude_words"] or []],
        resume_path="",
        sites=SEARCH["sites"],
        country=SEARCH["country"],
        results_per_search=SEARCH["results_per_search"],
        max_age_hours=SEARCH["max_age_hours"],
        fetch_descriptions=SEARCH["fetch_descriptions"],
        greenhouse={}, lever={}, ashby={},
        posts_enabled=bool(p["posts_enabled"]),
        posts_every_hours=int(p["posts_every_hours"]),
        posts_areas=p["posts_areas"] or [],
        posts_max_age_days=7,
        min_score=int(p["min_score"]),
        max_jobs_per_alert=int(p["max_jobs_per_alert"]),
        channels=[],
        env=dict(env or {}),
        work_modes=p.get("work_modes") or ["onsite", "hybrid", "remote"],
        min_salary_lpa=p.get("min_salary_lpa"),
        posts_phrases=p.get("posts_phrases") or [],
        posts_vars={str(k): [str(v) for v in vs] for k, vs in (p.get("posts_vars") or {}).items() if isinstance(vs, list)},
        contact_only=p.get("job_focus") == "contact",
        abroad=bool(p.get("abroad_remote")),
        posts_sites=[x for x in (p.get("posts_sites") or ["linkedin"])] or ["linkedin"],
    )


def _companies(raw) -> dict[str, str]:
    """Accept {Name: slug} or a plain [slug, ...] list."""
    if isinstance(raw, dict):
        return {str(k): str(v) for k, v in raw.items()}
    return {slug: slug for slug in raw or []}


def load_settings(profile_path: Path | None = None) -> Settings:
    load_dotenv(ROOT / ".env")
    path = profile_path or ROOT / "profile.yaml"
    raw = yaml.safe_load(path.read_text()) or {}
    search = raw.get("search") or {}
    companies = raw.get("companies") or {}
    alerts = raw.get("alerts") or {}
    posts = raw.get("linkedin_posts") or {}

    settings = Settings(
        roles=[_role(r) for r in raw.get("roles") or []],
        locations=raw.get("locations") or ["Remote"],
        skills=[s.lower() for s in raw.get("skills") or []],
        experience_years=float(raw.get("experience_years") or 0),
        max_required_years=float(raw.get("max_required_years") or (raw.get("experience_years") or 0) + 2),
        exclude_title_words=[w.lower() for w in raw.get("exclude_title_words") or []],
        resume_path=raw.get("resume_path") or "",
        sites=search.get("sites") or ["linkedin", "indeed", "naukri", "glassdoor", "google"],
        country=search.get("country") or "india",
        results_per_search=int(search.get("results_per_search") or 20),
        max_age_hours=int(search.get("max_age_hours") or 72),
        fetch_descriptions=bool(search.get("fetch_descriptions", True)),
        greenhouse=_companies(companies.get("greenhouse")),
        lever=_companies(companies.get("lever")),
        ashby=_companies(companies.get("ashby")),
        posts_enabled=bool(posts.get("enabled", False)),
        posts_every_hours=int(posts.get("every_hours") or 24),
        posts_areas=posts.get("areas") or [],
        posts_max_age_days=int(posts.get("max_age_days") or 7),
        min_score=int(alerts.get("min_score") or 60),
        max_jobs_per_alert=int(alerts.get("max_jobs_per_alert") or 10),
        channels=alerts.get("channels") or ["whatsapp"],
        env={k: v for k, v in os.environ.items() if k.startswith(("CALLMEBOT_", "TELEGRAM_", "NTFY_", "SEARCH_"))},
    )
    if not settings.roles:
        raise SystemExit("profile.yaml: add at least one entry under 'roles'")
    return settings
