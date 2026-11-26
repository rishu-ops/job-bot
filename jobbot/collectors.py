"""Fetch jobs from every source and convert them to Job objects.

Each collector is independent: if one site fails or blocks us, the others
still run and the error is just logged.
"""

import html
import logging
import re
import time
from datetime import date, datetime, timedelta, timezone

import pandas as pd
import requests
from jobspy import scrape_jobs

from .config import Settings
from .models import Job, find_emails, find_phones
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
# Search phrases when the user hasn't written their own: {role} = each job type, {city} = each posts area.
# Tested: without a city or "india" most posts found are from abroad.
DEFAULT_POST_PHRASES = ["we are hiring {role} {city}", "{role} hiring {city}", "hiring {role} india"]
# Searches a day per user and key: Tavily's and Brave's free plans are ~1,000 a month each, so a user
# with both keys gets twice the searches. Which searches run is plan_posts' choice.
POSTS_DAILY_SEARCHES = 30
POSTS_MONTHLY_CAP = 950
POSTS_MAX_PER_RUN = 40
# A search re-run soon finds mostly the posts it found last time (results cover the past week):
# its value grows back over this many hours. Not run for STALE_HOURS: it gets another try.
REFRESH_HOURS = 72
STALE_HOURS = 7 * 24

_AUTHOR = re.compile(r"^(.+?)(?: on LinkedIn:?|['’]s Post| posted this| posted on the topic)\s*(.*)$", re.S)
_POST_ID = re.compile(r"(?:activity|ugcPost|share)[-:](\d{19})")
_TECH_ROLE = r"[A-Za-z.+/#\- ]{2,40}?(?:developer|engineer|programmer|sde|intern)s?"
_HIRING_LINE = re.compile(
    rf"(?:hiring|looking for|opening for|vacancy for|required)\W+(?:an?\s+)?({_TECH_ROLE})\b", re.I)
# "Job Title: React Developer", "Role - Backend Engineer", "Position: SDE 1"
_ROLE_LINE = re.compile(r"\b(?:job title|job role|role|position|designation|opening)\s*[:\-–]\s*([^\n|•]{3,60})", re.I)
_ROLE_TAG = re.compile(r"#(\w{2,30}?)(developer|engineer)\b", re.I)
# "Location: Noida", "📍 Bengaluru", "Based in Gurugram"
_LOCATION_LINE = re.compile(r"(?:\b(?:job |work )?locations?\s*[:\-–|]|📍|\bbased (?:in|out of))\s*([^\n|•]{2,80})", re.I)
# Where a label's value ends in a flattened snippet: the next "Experience:", "Salary:" ...
_NEXT_LABEL = re.compile(
    r"\s*📍.*|\s+(?:location|experience|exp|salary|ctc|package|job type|employment|work mode|mode|role|skills?|apply|email|mail|"
    r"position|notice|qualification|education|budget|openings?|contact|immediate|required|we|interested)\b.*", re.I | re.S)
# Posts from abroad rarely have a "Location:" line; these names in the text give them away
_ABROAD = re.compile(
    r"\b(dubai|abu dhabi|uae|saudi|riyadh|qatar|doha|kuwait|oman|bahrain|usa|united states|new york|"
    r"san francisco|california|texas|canada|toronto|uk|united kingdom|london|ireland|germany|berlin|netherlands|"
    r"amsterdam|france|paris|spain|portugal|lisbon|poland|europe|singapore|malaysia|australia|sydney|"
    r"pakistan|lahore|karachi|islamabad|bangladesh|dhaka|sri lanka|nepal|nigeria|lagos|kenya|nairobi|egypt|cairo|"
    r"ethiopia|philippines|manila|vietnam|indonesia|jakarta)\b", re.I)
_ANYWHERE = re.compile(r"pan[\s-]?india|anywhere in india|multiple (?:locations|cities)", re.I)
_REMOTE_WORDS = re.compile(r"\b(remote|work from home|wfh)\b", re.I)
# Job seekers' posts ("open to work", "I'm looking for a frontend role") aren't openings
_SEEKER = re.compile(
    r"#?open\s?to\s?work|\bi(?:'m| am) (?:actively )?(?:looking|searching|seeking) for\b|"
    r"\bseeking (?:a )?new (?:role|opportunit)", re.I)
_HIRING = re.compile(r"\b(?:we(?:'re| are)\s+hiring|is hiring|#hiring|now hiring|hiring alert|urgent(?:ly)? hiring)\b", re.I)


def _post_date(url: str) -> date | None:
    """LinkedIn post ids contain their creation time (first 41 bits = ms)."""
    m = _POST_ID.search(url)
    if not m:
        return None
    return datetime.fromtimestamp((int(m.group(1)) >> 22) / 1000, timezone.utc).date()


def post_queries(s: Settings) -> list[str]:
    """Every search the user's phrases make: each {placeholder} in a phrase is replaced by each of its
    words, in every combination. {role} -> each job type, {city} -> each posts area (or each of their
    cities), others -> the user's own placeholders (posts_vars). A phrase with a placeholder that has
    no words makes no searches. Same rules as postQueries() in web/src/lib/posts.ts."""
    values = {
        **s.posts_vars,
        "role": [r for r in (re.sub(r"\s+freshers?\b", "", r.search, flags=re.I).strip() for r in s.roles) if r],
        "city": s.posts_areas or [c for c in s.locations if c.lower() != "remote"],
    }
    queries: dict[str, str] = {}
    for phrase in s.posts_phrases or DEFAULT_POST_PHRASES:
        names = list(dict.fromkeys(re.findall(r"\{([a-z0-9_]+)\}", phrase)))
        if any(not values.get(n) for n in names):
            continue
        filled = [phrase]
        for name in names:
            filled = [f.replace("{" + name + "}", v) for f in filled for v in values[name]]
        for f in filled:
            q = " ".join(f.split())
            if q:
                queries.setdefault(q.lower(), q)
    return list(queries.values())


def posts_budget(every_hours: int, used_this_month: int) -> int:
    """Searches one key may make this run: its share of the daily budget, within what's left this month."""
    per_run = max(1, round(POSTS_DAILY_SEARCHES * every_hours / 24))
    return max(0, min(per_run, POSTS_MAX_PER_RUN, POSTS_MONTHLY_CAP - used_this_month))


def plan_posts(queries: list[str], stats: dict[str, dict], budget: int, now: datetime | None = None) -> list[str]:
    """This run's searches, best first. `stats`: lowercased search -> {runs, contacts, last_run_at} so far.

    1. Searches never run yet, in the phrases' order.
    2. Searches not run for a week, longest-waiting first, so a search that was dry gets another chance.
    3. The rest by how many new posts with an HR contact a run of them brings (with a small start value,
       so one dry run doesn't bury a search), times how long since they last ran (see REFRESH_HOURS)."""
    now = now or datetime.now(timezone.utc)

    def priority(q: str) -> tuple[int, float]:
        st = stats.get(q.lower())
        if not st or not st["runs"] or not st["last_run_at"]:
            return 2, 0.0
        last = st["last_run_at"] if st["last_run_at"].tzinfo else st["last_run_at"].replace(tzinfo=timezone.utc)
        hours = (now - last).total_seconds() / 3600
        if hours >= STALE_HOURS:
            return 1, hours
        return 0, (st["contacts"] + 0.5) / (st["runs"] + 1) * min(1.0, hours / REFRESH_HOURS)

    return sorted(queries, key=priority, reverse=True)[:max(0, budget)]  # stable: ties keep the phrases' order


def _brave(query: str, key: str, usage: dict) -> list[dict]:
    r = requests.get(
        "https://api.search.brave.com/res/v1/web/search",
        headers={"X-Subscription-Token": key, "Accept": "application/json"},
        params={"q": f"site:linkedin.com/posts {query}", "count": 20,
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


def _tavily(query: str, key: str, usage: dict) -> list[dict]:
    r = requests.post(
        "https://api.tavily.com/search",
        headers={"Authorization": f"Bearer {key}"},
        # linkedin.com/posts, not linkedin.com: the whole site returns mostly /jobs/ listing pages.
        # "week", not "day": posts take a few days to be indexed, so "day" finds almost nothing local
        json={"query": query, "search_depth": "basic", "max_results": 20,
              "include_domains": ["linkedin.com/posts"], "time_range": "week"},
        timeout=30,
    )
    r.raise_for_status()
    return [{"url": x.get("url", ""), "title": x.get("title", ""), "text": x.get("content", "")}
            for x in r.json().get("results", [])]


SEARCH_PROVIDERS = {"tavily": _tavily, "brave": _brave}


def _post_title(rest: str, text: str, tags: str) -> str:
    # "#hiring We are hiring a React Developer" -> shortest match: "React Developer"
    no_tags = re.sub(r"#\w+", " ", f"{rest} {text}")
    titles = sorted((g.strip() for g in _HIRING_LINE.findall(no_tags)), key=len)
    if titles:
        return titles[0]
    m = _ROLE_LINE.search(f"{rest}\n{text}")
    if m and (title := _NEXT_LABEL.sub("", m.group(1)).strip(" .,:;-–")):
        return title
    # "#merndeveloper" in the post or its link -> "mern developer"
    m = _ROLE_TAG.search(f"{rest} {text} {tags.replace(' ', ' #')}")
    if m:
        return f"{m.group(1)} {m.group(2)}"
    # no clear title: the post's own first line, so skip words still apply
    first = rest.strip(": ") or re.split(r"[.!\n]", text.strip())[0]
    return _NEXT_LABEL.sub("", first).strip(" .,:;-–…") or first


def _post_location(text: str, s: Settings) -> tuple[str, bool]:
    """(location, is_remote). A "Location: ..." line wins, so posts for other cities get filtered out."""
    m = _LOCATION_LINE.search(text)
    if m:
        where = _NEXT_LABEL.sub("", m.group(1)).strip(" .,:;-–()")
        if _ANYWHERE.search(where):
            return "", False
        remote = bool(_REMOTE_WORDS.search(where))
        return city_in_text(where, s) or ("Remote" if remote else where[:60]), remote
    abroad = _ABROAD.search(text)
    return city_in_text(text, s) or (abroad.group(1).title() if abroad else ""), bool(_REMOTE_WORDS.search(text))


def from_linkedin_posts(s: Settings, queries: list[str], usage: dict | None = None,
                        provider: str | None = None, key: str | None = None) -> list[Job]:
    """LinkedIn hiring posts via a search API (Tavily or Brave, the user's own key; default: the one in s.env).
    `usage` collects the number of requests made, rate-limit info and the searches that failed."""
    usage = {} if usage is None else usage
    provider, key = provider or s.env.get("SEARCH_PROVIDER"), key or s.env.get("SEARCH_API_KEY")
    if not s.posts_enabled or not key or provider not in SEARCH_PROVIDERS:
        return []
    search = SEARCH_PROVIDERS[provider]
    jobs, seen = [], set()
    cutoff = date.today() - timedelta(days=s.posts_max_age_days)
    for n, query in enumerate(queries):
        if provider == "brave" and n:
            time.sleep(1.1)  # Brave's free plan allows 1 search a second
        usage["requests"] = usage.get("requests", 0) + 1
        try:
            results = search(query, key, usage)
        except requests.RequestException as e:
            log.warning("%s search '%s' failed: %s", provider, query, e)
            record("linkedin_post", error=f"{provider}: {e}")
            usage.setdefault("failed", []).append(query)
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
            if _SEEKER.search(f"{head} {text}") and not _HIRING.search(f"{head} {text}"):
                continue
            # Titles: "Name on LinkedIn: text" (Brave) or "Name's Post" / "Name posted this" (Tavily)
            m_author = _AUTHOR.match(head)
            author, rest = (m_author.group(1), m_author.group(2)) if m_author else ("", head)
            # The post URL carries its hashtags: /posts/user_hiring-react-javascript-activity-…
            slug = re.search(r"/posts/[^_/]+_(.+?)-(?:activity|ugcpost|share)", url, re.I)
            tags = " ".join(re.split(r"[-_]", slug.group(1))) if slug else ""
            location, remote = _post_location(f"{rest}\n{text}", s)
            jobs.append(Job(
                title=_post_title(rest, text, tags)[:90],
                company=f"{author.strip()} (LinkedIn post)" if author.strip() else "LinkedIn post",
                location=location, is_remote=remote,
                url=url, source="linkedin_post", description=f"{rest}\n{text}" + (f"\nTags: {tags}" if tags else ""),
                date_posted=posted, uid="post|" + (_POST_ID.search(url) or re.search(".*", url)).group(0),
                found_by=query,
            ))
            kept += 1
        log.info("posts '%s': %d new", query, kept)
        record("linkedin_post", jobs=kept)
    return jobs


# ---------------------------------------------------------------- full post text
# Search results give only the first ~600 characters of a post, and the HR email is usually at the end:
# in a test, 6 of 15 posts that looked contact-less had an email further down. So posts without a contact
# are opened in full: the public post page first (free), Tavily's page reader if LinkedIn blocks us.
FULL_READS_PER_RUN = 80
_BROWSER = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
                          "Chrome/131.0 Safari/537.36", "Accept-Language": "en-IN,en;q=0.9"}
# The post body and each comment are <p class="attributed-text-segment-list__content ...">; comments add "comment__text"
_TEXT_BLOCK = re.compile(r'<p[^>]*class="([^"]*attributed-text-segment-list__content[^"]*)"[^>]*>(.*?)</p>', re.S)
_MD_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")


def _page_text(page: str) -> str:
    """The post's own text from a public post page, without the comments (where job seekers leave their emails)."""
    for cls, body in _TEXT_BLOCK.findall(page):
        if "comment" not in cls:
            return html.unescape(_TAGS.sub("", re.sub(r"<br\s*/?>", "\n", body))).strip()
    return ""


def _reader_text(raw: str) -> str:
    """The post's own text from Tavily's page copy (markdown). The comments come after it, their links tagged
    public_post_comment, so cut at the paragraph before the first of those."""
    cut = raw.find("public_post_comment")
    if cut > 0:
        para = raw.rfind("\n\n", 0, cut)
        raw = raw[:para if para > 0 else cut]
    return _MD_LINK.sub(r"\1", raw).strip()


def _with_full_text(job: Job, text: str, s: Settings) -> bool:
    """Put the full post text on the job and look for contacts again. True if a contact turned up."""
    if len(text) <= len(job.description) // 2:  # a cookie wall or an error page, not the post
        return False
    tags = job.description.rsplit("\nTags: ", 1)[1] if "\nTags: " in job.description else ""
    job.description = text + (f"\nTags: {tags}" if tags else "")
    job.emails, job.phones = find_emails(text), find_phones(text)
    # the full text beats the snippet's guess ("Location: Delhi NCR" is often below the cut)
    location, remote = _post_location(text, s)
    if location:
        job.location, job.is_remote = location, remote
    return bool(job.emails or job.phones)


def read_full_posts(jobs: list[Job], s: Settings, usage: dict | None = None, limit: int = FULL_READS_PER_RUN) -> int:
    """Open posts that show no contact and read the whole text. Changes the jobs in place; returns how many
    gained an email or phone. Tavily (the user's key) is the fallback; its page reader costs 1 credit per 5 pages."""
    usage = {} if usage is None else usage
    todo = [j for j in jobs if j.source == "linkedin_post" and not (j.emails or j.phones)][:limit]
    found, blocked, fallback = 0, 0, []
    session = requests.Session()
    for i, job in enumerate(todo):
        if blocked >= 3:  # LinkedIn stopped answering us: the rest go to the fallback
            fallback += todo[i:]
            break
        try:
            r = session.get(job.url, headers=_BROWSER, timeout=20)
        except requests.RequestException as e:
            log.info("full post %s: %s", job.url, e)
            continue
        if r.status_code in (404, 410):  # the post was deleted
            continue
        text = _page_text(r.text) if r.status_code == 200 else ""
        if not text:
            blocked += 1
            fallback.append(job)
            continue
        blocked = 0
        found += _with_full_text(job, text, s)
        time.sleep(0.5)
    if fallback and s.env.get("SEARCH_PROVIDER") == "tavily" and s.env.get("SEARCH_API_KEY"):
        for n in range(0, len(fallback), 20):  # the page reader takes up to 20 links at a time
            batch = {j.url: j for j in fallback[n:n + 20]}
            try:
                r = requests.post("https://api.tavily.com/extract", timeout=60,
                                  headers={"Authorization": f"Bearer {s.env['SEARCH_API_KEY']}"},
                                  json={"urls": list(batch), "extract_depth": "basic"})
                r.raise_for_status()
            except requests.RequestException as e:
                log.warning("tavily page reader failed: %s", e)
                record("linkedin_post", error=f"tavily page reader: {e}")
                break
            results = r.json().get("results", [])
            usage["requests"] = usage.get("requests", 0) + -(-len(results) // 5)  # credits, rounded up
            for res in results:
                if (job := batch.get(res.get("url", ""))) is not None:
                    found += _with_full_text(job, _reader_text(res.get("raw_content") or ""), s)
    if todo:
        log.info("full posts: read %d, %d gained a contact%s", len(todo), found,
                 f" ({len(fallback)} through Tavily, LinkedIn blocked us)" if fallback else "")
    return found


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
