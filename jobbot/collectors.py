"""Fetch jobs from every source and convert them to Job objects.

Each collector is independent: if one site fails or blocks us, the others
still run and the error is just logged.
"""

import html
import logging
import re
from datetime import date, datetime, timedelta, timezone

import pandas as pd
import requests
from jobspy import scrape_jobs

from .config import Settings
from .models import Job
from .scoring import city_in_text

log = logging.getLogger("jobbot.collect")
_TAGS = re.compile(r"<[^>]+>")

# Per-site results of the current run, shown on the website's "Job sites" table
stats: dict[str, dict] = {}


def record(source: str, jobs: int = 0, error: str | None = None) -> None:
    s = stats.setdefault(source, {"jobs": 0, "errors": 0})
    s["jobs"] += jobs
    if error:
        s["errors"] += 1
        s["lastError"] = str(error)[:300]


def _clean(value) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    return str(value).strip()


def _salary(row) -> str:
    lo, hi, cur = row.get("min_amount"), row.get("max_amount"), _clean(row.get("currency"))
    if pd.isna(lo) and pd.isna(hi):
        return ""
    fmt = lambda n: f"{n / 100000:.1f}L" if cur == "INR" and n >= 100000 else f"{n:,.0f}"
    parts = [fmt(n) for n in (lo, hi) if not pd.isna(n)]
    interval = _clean(row.get("interval"))
    return f"{cur} {' - '.join(parts)}{f' /{interval}' if interval else ''}".strip()


def _description(row) -> str:
    """Description plus the structured fields some sites (Naukri) give instead."""
    parts = [_clean(row.get("description"))]
    skills = row.get("skills")
    if isinstance(skills, list) and skills:
        parts.append("Skills: " + ", ".join(skills))
    if _clean(row.get("experience_range")):
        parts.append("Experience: " + _clean(row.get("experience_range")))
    return "\n".join(p for p in parts if p)


def _job_type(value) -> str:
    if not isinstance(value, list):
        return ""
    names = []
    for t in value:
        v = getattr(t, "value", t)
        names.append(v[0] if isinstance(v, tuple) else str(v))
    return ", ".join(names)


def _location(loc) -> str:
    if isinstance(loc, dict):
        return ", ".join(p for p in (loc.get("city"), loc.get("state")) if p)
    return _clean(loc)


def from_jobspy(s: Settings) -> list[Job]:
    jobs: list[Job] = []
    for role in (r.search for r in s.roles):
        for place in s.locations:
            remote = place.strip().lower() == "remote"
            # "Delhi" alone makes LinkedIn search Delhi, Ohio — always say the country
            where = s.country.title() if remote else f"{place}, {s.country.title()}"
            try:
                df = scrape_jobs(
                    site_name=s.sites,
                    search_term=role,
                    google_search_term=f"{role} jobs {'remote' if remote else 'in ' + place} since yesterday",
                    location=where,
                    is_remote=remote,
                    results_wanted=s.results_per_search,
                    hours_old=s.max_age_hours,
                    country_indeed=s.country,
                    fetch_description=s.fetch_descriptions,
                    verbose=0,
                )
            except Exception as e:  # one bad search must not stop the run
                log.warning("search '%s' @ %s failed: %s", role, place, e)
                record("jobspy", error=e)
                continue
            for site, err in (df.attrs.get("errors") or {}).items():
                log.warning("%s failed for '%s' @ %s: %s", site, role, place, err)
                record(site, error=err)
            for site, n in df["site"].value_counts().items() if len(df) else []:
                record(str(site), jobs=int(n))
            for _, row in df.iterrows():
                url = _clean(row.get("job_url"))
                if not url or not _clean(row.get("title")):
                    continue
                posted = row.get("date_posted")
                jobs.append(Job(
                    title=_clean(row.get("title")),
                    company=_clean(row.get("company")),
                    location=_location(row.get("location")) or place,
                    url=url,
                    source=_clean(row.get("site")),
                    description=_description(row),
                    salary=_salary(row),
                    date_posted=posted if posted and not pd.isna(posted) else None,
                    is_remote=bool(row.get("is_remote")) or remote,
                    job_type=_job_type(row.get("job_type")),
                    emails=list(row.get("emails")) if isinstance(row.get("emails"), list) else [],
                ))
            log.info("'%s' @ %s: %d jobs", role, place, len(df))
    return jobs


def _too_old(dt: datetime, s: Settings) -> bool:
    return dt < datetime.now(timezone.utc) - timedelta(hours=s.max_age_hours)


def _get_json(url: str, what: str, **params):
    try:
        r = requests.get(url, params=params, timeout=30)
        r.raise_for_status()
        return r.json()
    except (requests.RequestException, ValueError) as e:
        log.warning("%s failed: %s", what, e)
        record(what.split("/")[0], error=f"{what}: {e}")
        return None


def from_greenhouse(s: Settings) -> list[Job]:
    jobs = []
    for name, slug in s.greenhouse.items():
        data = _get_json(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs", f"greenhouse/{slug}", content="true")
        for j in (data or {}).get("jobs", []):
            published = datetime.fromisoformat(j.get("first_published") or j["updated_at"])
            if _too_old(published, s):
                continue
            jobs.append(Job(
                title=j["title"], company=name, location=(j.get("location") or {}).get("name", ""),
                url=j["absolute_url"], source="greenhouse",
                description=_TAGS.sub(" ", html.unescape(j.get("content") or "")),
                date_posted=published.date(),
            ))
    return jobs


def from_lever(s: Settings) -> list[Job]:
    jobs = []
    for name, slug in s.lever.items():
        for j in _get_json(f"https://api.lever.co/v0/postings/{slug}", f"lever/{slug}", mode="json") or []:
            created = datetime.fromtimestamp(j["createdAt"] / 1000, timezone.utc)
            if _too_old(created, s):
                continue
            cats = j.get("categories") or {}
            jobs.append(Job(
                title=j["text"], company=name, location=cats.get("location", ""),
                url=j["hostedUrl"], source="lever", description=j.get("descriptionPlain") or "",
                date_posted=created.date(), is_remote=j.get("workplaceType") == "remote",
                job_type=cats.get("commitment", ""),
            ))
    return jobs


def from_ashby(s: Settings) -> list[Job]:
    jobs = []
    for name, slug in s.ashby.items():
        data = _get_json(f"https://api.ashbyhq.com/posting-api/job-board/{slug}", f"ashby/{slug}")
        for j in (data or {}).get("jobs", []):
            published = datetime.fromisoformat(j["publishedAt"].replace("Z", "+00:00"))
            if _too_old(published, s):
                continue
            jobs.append(Job(
                title=j["title"], company=name, location=j.get("location") or "",
                url=j["jobUrl"], source="ashby", description=j.get("descriptionPlain") or "",
                date_posted=published.date(), is_remote=bool(j.get("isRemote")),
                job_type=j.get("employmentType") or "",
            ))
    return jobs


# ---------------------------------------------------------------- LinkedIn posts
_AUTHOR = re.compile(r"^(.+?)(?: on LinkedIn:?|['’]s Post| posted this| posted on the topic)\s*(.*)$", re.S)
_POST_ID = re.compile(r"(?:activity|ugcPost|share)[-:](\d{19})")
_HIRING_LINE = re.compile(
    r"(?:hiring|looking for|opening for|vacancy for|required)\W+(?:an?\s+)?"
    r"([A-Za-z.+/#\- ]{2,40}?(?:developer|engineer|programmer|sde))", re.I)


def _post_date(url: str) -> date | None:
    """LinkedIn post ids contain their creation time (first 41 bits = ms)."""
    m = _POST_ID.search(url)
    if not m:
        return None
    return datetime.fromtimestamp((int(m.group(1)) >> 22) / 1000, timezone.utc).date()


def _brave(term: str, area: str, key: str, usage: dict) -> list[dict]:
    r = requests.get(
        "https://api.search.brave.com/res/v1/web/search",
        headers={"X-Subscription-Token": key, "Accept": "application/json"},
        params={"q": f'site:linkedin.com/posts hiring "{term.replace(" Fresher", "")}" {area}', "count": 20,
                "freshness": "pw",
                "country": "IN", "extra_snippets": "true"},
        timeout=30,
    )
    usage["remaining"] = r.headers.get("X-RateLimit-Remaining") or usage.get("remaining")
    usage["limit"] = r.headers.get("X-RateLimit-Limit") or usage.get("limit")
    r.raise_for_status()
    return [{"url": x.get("url", ""), "title": x.get("title", ""),
             "text": " ".join([x.get("description", "")] + (x.get("extra_snippets") or []))}
            for x in (r.json().get("web") or {}).get("results", [])]


def _tavily(term: str, area: str, key: str, usage: dict) -> list[dict]:
    r = requests.post(
        "https://api.tavily.com/search",
        headers={"Authorization": f"Bearer {key}"},
        # Tested phrasing: plain words, ONE city, "share your resume" -> mostly LinkedIn posts.
        # Several cities in one query or quoted phrases returned no posts.
        json={"query": f"hiring {term.lower()} {area.lower()} share your resume",
              "search_depth": "basic", "max_results": 20,
              "include_domains": ["linkedin.com"], "time_range": "week"},
        timeout=30,
    )
    r.raise_for_status()
    return [{"url": x.get("url", ""), "title": x.get("title", ""), "text": x.get("content", "")}
            for x in r.json().get("results", [])]


SEARCH_PROVIDERS = {"tavily": _tavily, "brave": _brave}


def from_linkedin_posts(s: Settings, usage: dict | None = None) -> list[Job]:
    """LinkedIn hiring posts via a search API (Tavily or Brave, the user's own key).
    `usage` collects the number of requests made and rate-limit info."""
    usage = {} if usage is None else usage
    provider, key = s.env.get("SEARCH_PROVIDER"), s.env.get("SEARCH_API_KEY")
    if not s.posts_enabled or not key or provider not in SEARCH_PROVIDERS:
        return []
    search = SEARCH_PROVIDERS[provider]
    jobs, seen = [], set()
    cutoff = date.today() - timedelta(days=s.posts_max_age_days)
    for role in s.roles:
        term = role.search
        for area in s.posts_areas:
            usage["requests"] = usage.get("requests", 0) + 1
            try:
                results = search(term, area, key, usage)
            except requests.RequestException as e:
                log.warning("%s search '%s' @ %s failed: %s", provider, term, area, e)
                record("linkedin_post", error=f"{provider}: {e}")
                continue
            kept = 0
            for res in results:
                url = res.get("url", "").split("?")[0]
                posted = _post_date(url)
                if "/posts/" not in url or url in seen or (posted and posted < cutoff):
                    continue
                seen.add(url)
                text = _TAGS.sub("", html.unescape(res["text"]))
                head = _TAGS.sub("", html.unescape(res.get("title", "")))
                # Titles: "Name on LinkedIn: text" (Brave) or "Name's Post" / "Name posted this" (Tavily)
                m_author = _AUTHOR.match(head)
                author, rest = (m_author.group(1), m_author.group(2)) if m_author else ("", head)
                # The post URL carries its hashtags: /posts/user_hiring-react-javascript-activity-…
                slug = re.search(r"/posts/[^_/]+_(.+?)-(?:activity|ugcpost|share)", url, re.I)
                tags = "\nTags: " + " ".join(re.split(r"[-_]", slug.group(1))) if slug else ""
                # "#hiring We are hiring a React Developer" -> shortest match: "React Developer"
                no_tags = re.sub(r"#\w+", " ", f"{rest} {text}")
                titles = sorted((g.strip() for g in _HIRING_LINE.findall(no_tags)), key=len)
                jobs.append(Job(
                    # no "hiring a ___ developer" phrase: use the post's own first line, so skip words still apply
                    title=(titles[0] if titles else rest.strip(": ") or re.split(r"[.!\n]", text.strip())[0])[:90],
                    company=f"{author.strip()} (LinkedIn post)" if author.strip() else "LinkedIn post",
                    location=city_in_text(f"{rest} {text}", s),
                    url=url, source="linkedin_post", description=f"{rest}\n{text}{tags}",
                    date_posted=posted, uid="post|" + (_POST_ID.search(url) or re.search(".*", url)).group(0),
                ))
                kept += 1
            log.info("posts '%s' @ %s: %d new", term, area, kept)
            record("linkedin_post", jobs=kept)
    return jobs


def collect_shared(s: Settings) -> list[Job]:
    """Job sites + company pages, searched once for everyone. Resets `stats`."""
    stats.clear()
    jobs = []
    for collector in (from_jobspy, from_greenhouse, from_lever, from_ashby):
        try:
            found = collector(s)
            if collector is not from_jobspy:  # jobspy records per site itself
                record(collector.__name__.removeprefix("from_"), jobs=len(found))
            log.info("%s: %d jobs", collector.__name__.removeprefix("from_"), len(found))
            jobs += found
        except Exception as e:
            log.exception("%s crashed: %s", collector.__name__, e)
            record(collector.__name__.removeprefix("from_"), error=e)
    return jobs
