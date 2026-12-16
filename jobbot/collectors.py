"""Fetch jobs from every source and convert them to Job objects.

Each collector is independent: if one site fails or blocks us, the others
still run and the error is just logged.
"""

import html
import logging
import re
import time
import unicodedata
from datetime import date, datetime, timedelta, timezone

import pandas as pd
import requests
from jobspy import scrape_jobs

from dataclasses import dataclass

from .abroad import from_hackernews
from .abroad_sites import from_himalayas, from_weworkremotely
from .config import Settings
from .keypool import KeyBusy, KeyPool, KeyRejected, KeyUsedUp, SearchKey
from .models import POST_SOURCES, Job, find_emails, find_phones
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
# its value grows back over this many hours.
REFRESH_HOURS = 72

_AUTHOR = re.compile(
    r"^(.+?)(?: on (?:LinkedIn|X|Twitter|Instagram|Facebook|Telegram):?|['’]s Post| posted this| posted on the topic)\s*(.*)$", re.S)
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
    """This run's searches. `stats`: lowercased search -> {runs, contacts, last_run_at} so far.

    Up to half the run goes to searches never run yet (in the phrases' order), so new phrases and sites get
    tried without crowding out the searches that work. The rest goes by new posts with an HR contact per run
    (with a small start value, so one dry run doesn't bury a search), times how long since the search last ran
    (REFRESH_HOURS): a dry search still gets a turn while the good ones wait to refresh."""
    if budget <= 0:
        return []
    now = now or datetime.now(timezone.utc)

    def last_run(q: str) -> datetime | None:
        st = stats.get(q.lower())
        if not st or not st["runs"] or not st["last_run_at"]:
            return None
        return st["last_run_at"] if st["last_run_at"].tzinfo else st["last_run_at"].replace(tzinfo=timezone.utc)

    def value(q: str) -> float:
        st, hours = stats[q.lower()], (now - last_run(q)).total_seconds() / 3600
        return (st["contacts"] + 0.5) / (st["runs"] + 1) * min(1.0, hours / REFRESH_HOURS)

    new = [q for q in queries if last_run(q) is None]
    old = sorted((q for q in queries if last_run(q) is not None), key=value, reverse=True)  # stable on ties
    n_new = min(len(new), budget if not old else max(1, (budget + 1) // 2))
    picked = new[:n_new] + old[:budget - n_new]
    picked += new[n_new:n_new + budget - len(picked)]  # few tried ones: more new ones fill the run
    return picked


def _raise_for_key(r: requests.Response, provider: str) -> None:
    """Turn the provider's answer into what the key pool acts on (see keypool.py)."""
    if r.status_code in (401, 403):
        raise KeyRejected(r.text[:200])
    if r.status_code == 402 or (provider == "tavily" and r.status_code in (432, 433)):
        raise KeyUsedUp(r.text[:200])
    if r.status_code == 429:
        # Brave: "X-RateLimit-Remaining: <this second>, <this month>"; 0 left this month = used up
        left = [p.strip() for p in r.headers.get("X-RateLimit-Remaining", "").split(",")]
        if provider == "brave" and len(left) > 1 and left[-1] == "0":
            raise KeyUsedUp(r.text[:200])
        raise KeyBusy(r.text[:200])
    r.raise_for_status()


def _brave(query: str, key: SearchKey, site: "Site") -> list[dict]:
    time.sleep(1.05)  # Brave's free plan allows 1 search a second
    r = requests.get(
        "https://api.search.brave.com/res/v1/web/search",
        headers={"X-Subscription-Token": key.secret, "Accept": "application/json"},
        params={"q": f"{site.brave} {query}", "count": 20, "freshness": "pw", "country": "IN", "extra_snippets": "true"},
        timeout=30,
    )
    key.remaining = r.headers.get("X-RateLimit-Remaining") or key.remaining
    key.limit = r.headers.get("X-RateLimit-Limit") or key.limit
    _raise_for_key(r, "brave")
    return [{"url": x.get("url", ""), "title": x.get("title", ""),
             "text": " ".join([x.get("description", "")] + (x.get("extra_snippets") or []))}
            for x in (r.json().get("web") or {}).get("results", [])]


def _tavily(query: str, key: SearchKey, site: "Site") -> list[dict]:
    r = requests.post(
        "https://api.tavily.com/search",
        headers={"Authorization": f"Bearer {key.secret}"},
        # linkedin.com/posts, not linkedin.com: the whole site returns mostly /jobs/ listing pages.
        # "week", not "day": posts take a few days to be indexed, so "day" finds almost nothing local
        json={"query": query, "search_depth": "basic", "max_results": 20,
              "include_domains": list(site.domains), "time_range": "week"},
        timeout=30,
    )
    _raise_for_key(r, "tavily")
    return [{"url": x.get("url", ""), "title": x.get("title", ""), "text": x.get("content", "")}
            for x in r.json().get("results", [])]


SEARCH_PROVIDERS = {"tavily": _tavily, "brave": _brave}


@dataclass(frozen=True)
class Site:
    """A site whose public hiring posts are found through the search keys (the bot never logs in or
    scrapes the site itself, except Telegram's public channel pages)."""
    key: str
    name: str
    source: str             # the job link's source
    domains: tuple          # Tavily's include_domains
    brave: str              # Brave's site: filter
    post_url: re.Pattern    # a link to one real post, not a profile, topic or listing page


SITES = {
    "linkedin": Site("linkedin", "LinkedIn", "linkedin_post", ("linkedin.com/posts",), "site:linkedin.com/posts",
                     re.compile(r"linkedin\.com/posts/")),
    "x": Site("x", "X", "x_post", ("x.com", "twitter.com"), "(site:x.com OR site:twitter.com)",
              re.compile(r"(?:x|twitter)\.com/\w+/status/\d+")),
    "instagram": Site("instagram", "Instagram", "instagram_post", ("instagram.com",), "site:instagram.com",
                      re.compile(r"instagram\.com/(?:[\w.]+/)?(?:p|reel)/[\w-]+")),
    "telegram": Site("telegram", "Telegram", "telegram_post", ("t.me",), "site:t.me",
                     re.compile(r"t\.me/(?:s/)?\w{4,}")),
    "facebook": Site("facebook", "Facebook", "facebook_post", ("facebook.com",), "site:facebook.com",
                     re.compile(r"facebook\.com/.*(?:groups/|/posts/|permalink|story_fbid)")),
}
assert POST_SOURCES == {site.source for site in SITES.values()}
# On these sites people also post about anything; keep only posts that read like a job opening
_JOB_WORDS = re.compile(r"\b(?:hiring|vacanc(?:y|ies)|openings?|we(?:'re| are) looking for|looking for an?|job|apply|send (?:your )?(?:cv|resume))\b", re.I)
_DEV_WORDS = re.compile(r"\b(?:developer|engineer|programmer|sde|full ?stack|front ?end|back ?end|react|node|python|java|mern|devops|software|qa|tester)\b", re.I)


_TITLE_JUNK = re.compile(r"^(?:[^\w(]+|(?:job )?title\s*[:\-–]\s*|(?:we(?:'re|’re| are)\s+|now\s+|urgently\s+)?hiring\b\s*[:\-–|!]?\s*|for\s+(?:the\s+)?(?:role|post|position)?\s*(?:of\s+)?|an?\s+|the\s+)+", re.I)


def _post_title(rest: str, text: str, tags: str) -> str:
    """A job title from a post: "Hiring for Full Stack Developer" -> "Full Stack Developer". Emojis, "Title:" and
    "for (the role of)" at the start are dropped."""
    title = _raw_post_title(rest, text, tags)
    return _TITLE_JUNK.sub("", title).strip() or title.strip()


def _raw_post_title(rest: str, text: str, tags: str) -> str:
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
    # no clear title: the post's own first line (not cut at "Sriya.AI"), so skip words still apply
    first = rest.strip(": ") or next((ln for ln in re.split(r"[!\n]|\.\s", text.strip()) if re.search(r"\w{3}", ln)), "")
    cut = _NEXT_LABEL.sub("", first).strip(" .,:;-–…")
    return cut if re.search(r"\w{3}", cut) else first  # "🚀 We're Hiring: Data Scientist" is cut at "We": keep the line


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


# A Telegram channel page lists its messages; each has data-post="channel/123", its text and its time
_TG_MESSAGE = re.compile(r'data-post="([\w]+/\d+)"(.*?)(?=data-post="|\Z)', re.S)
_TG_TEXT = re.compile(r'<div class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>', re.S)
_TG_TIME = re.compile(r'<time datetime="([^"]+)"')


def _telegram_messages(url: str, cutoff: date) -> list[dict]:
    """The hiring messages on the public channel page a search result points to (free, no login): one result
    per message, with its own link and date. Telegram results are channel pages, not single messages."""
    m = re.search(r"t\.me/(?:s/)?(\w+)(?:/(\d+))?", url)
    if not m:
        return []
    page = f"https://t.me/s/{m.group(1)}" + (f"/{m.group(2)}" if m.group(2) else "")
    q = re.search(r"[?&](before|after)=(\d+)", url)
    if q and not m.group(2):
        page += f"?{q.group(1)}={q.group(2)}"
    try:
        r = requests.get(page, headers=_BROWSER, timeout=20)
        r.raise_for_status()
    except requests.RequestException as e:
        log.info("telegram page %s: %s", page, e)
        return []
    found = []
    for post, block in _TG_MESSAGE.findall(r.text):
        text_m, time_m = _TG_TEXT.search(block), _TG_TIME.search(block)
        if not text_m or not time_m:
            continue
        posted = datetime.fromisoformat(time_m.group(1)).date()
        text = unicodedata.normalize("NFKC", html.unescape(_TAGS.sub("", re.sub(r"<br\s*/?>", "\n", text_m.group(1))))).strip()
        if posted >= cutoff and _JOB_WORDS.search(text) and _DEV_WORDS.search(text):
            found.append({"url": f"https://t.me/{post}", "title": f"{post.split('/')[0]} on Telegram", "text": text,
                          "posted": posted})
    return found


def _post_date(url: str) -> date | None:
    """LinkedIn post ids and X status ids hold their creation time."""
    m = _POST_ID.search(url)
    if m:  # LinkedIn: first 41 bits = ms since 1970
        return datetime.fromtimestamp((int(m.group(1)) >> 22) / 1000, timezone.utc).date()
    m = re.search(r"/status/(\d{15,})", url)
    if m:  # X: first 42 bits = ms since 4 Nov 2010
        return datetime.fromtimestamp(((int(m.group(1)) >> 22) + 1288834974657) / 1000, timezone.utc).date()
    return None


def search_label(site: str, query: str) -> str:
    """How a search is named in the per-search counts: LinkedIn's plain, other sites' with the site first."""
    return query if site == "linkedin" else f"{site}: {query}"


def from_posts(s: Settings, searches: list[tuple[str, str]], pool: KeyPool) -> tuple[list[Job], list[tuple[str, str]]]:
    """Hiring posts for (site, search) pairs, through the user's search keys (keypool.py).
    Returns the posts and the searches that really ran: when every key is used up the rest are left for the
    next run, and a search that failed (network trouble) isn't counted."""
    jobs, seen, ran = [], set(), []
    cutoff = date.today() - timedelta(days=s.posts_max_age_days)
    for site_key, query in searches:
        site = SITES[site_key]
        try:
            results, key = pool.call(lambda k: SEARCH_PROVIDERS[k.provider](query, k, site))
        except requests.RequestException as e:
            log.warning("%s search '%s' failed: %s", site.name, query, e)
            record(site.source, error=str(e))
            continue
        if key is None:  # every key is used up or out of budget: stop, nothing crashes
            record(site.source, error="no search key left (used up)")
            break
        ran.append((site_key, query))
        if site_key == "telegram":  # results are channel pages: read their messages (free)
            results = [msg for res in results if site.post_url.search(res.get("url", ""))
                       for msg in _telegram_messages(res["url"], cutoff)]
        kept = 0
        for res in results:
            url = res.get("url", "").split("?")[0]
            posted = res.get("posted") or _post_date(url)
            if not site.post_url.search(url) or url in seen or (posted and posted < cutoff):
                continue
            seen.add(url)
            # NFKC turns "fancy" letters posts use for bold (𝗛𝗜𝗥𝗜𝗡𝗚, 𝐫𝐞𝐚𝐜𝐭) into plain ones, so titles, skills and
            # emails written in them are found
            text = unicodedata.normalize("NFKC", _TAGS.sub("", html.unescape(res["text"])))
            head = unicodedata.normalize("NFKC", _TAGS.sub("", html.unescape(res.get("title", ""))))
            if _SEEKER.search(f"{head} {text}") and not _HIRING.search(f"{head} {text}"):
                continue
            if site_key != "linkedin" and not (_JOB_WORDS.search(f"{head} {text}") and _DEV_WORDS.search(f"{head} {text}")):
                continue
            # Titles: "Name on LinkedIn: text" (Brave), "Name's Post" / "Name posted this" (Tavily), "Name on X: …"
            m_author = _AUTHOR.match(head)
            author, rest = (m_author.group(1), m_author.group(2).strip(' "“”')) if m_author else ("", head)
            # A LinkedIn post URL carries its hashtags: /posts/user_hiring-react-javascript-activity-…
            slug = re.search(r"/posts/[^_/]+_(.+?)-(?:activity|ugcpost|share)", url, re.I)
            tags = " ".join(re.split(r"[-_]", slug.group(1))) if slug else ""
            location, remote = _post_location(f"{rest}\n{text}", s)
            post_id = _POST_ID.search(url)
            jobs.append(Job(
                title=_post_title(rest, text, tags)[:90],
                company=f"{author.strip()} ({site.name} post)" if author.strip() else f"{site.name} post",
                location=location, is_remote=remote,
                url=url, source=site.source, description=f"{rest}\n{text}" + (f"\nTags: {tags}" if tags else ""),
                date_posted=posted, uid="post|" + (post_id.group(0) if post_id else url),
                found_by=search_label(site_key, query),
            ))
            kept += 1
        log.info("%s posts '%s': %d", site.name, query, kept)
        record(site.source, jobs=kept)
    return jobs, ran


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
    text = unicodedata.normalize("NFKC", text)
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


def read_full_posts(jobs: list[Job], s: Settings, pool: KeyPool | None = None, limit: int = FULL_READS_PER_RUN) -> int:
    """Open LinkedIn posts that show no contact and read the whole text. Changes the jobs in place; returns how
    many gained an email or phone. The fallback is Tavily's page reader on the user's Tavily keys (1 credit per
    5 pages), switching keys like the searches do."""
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
    if fallback and pool and pool.usable({"tavily"}, budget=False):
        for n in range(0, len(fallback), 20):  # the page reader takes up to 20 links at a time
            batch = {j.url: j for j in fallback[n:n + 20]}

            def extract(k: SearchKey) -> list[dict]:
                r = requests.post("https://api.tavily.com/extract", timeout=60, headers={"Authorization": f"Bearer {k.secret}"},
                                  json={"urls": list(batch), "extract_depth": "basic"})
                _raise_for_key(r, "tavily")
                return r.json().get("results", [])
            try:
                results, key = pool.call(extract, {"tavily"}, budget=False, cost=-(-len(batch) // 5))  # credits, rounded up
            except requests.RequestException as e:
                log.warning("tavily page reader failed: %s", e)
                record("linkedin_post", error=f"tavily page reader: {e}")
                break
            if key is None:  # no Tavily key left
                break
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
    if s.abroad:  # at least one user wants remote jobs from abroad
        roles = [r.search for r in s.roles]
        for name, collect in (("hackernews", from_hackernews), ("weworkremotely", from_weworkremotely),
                              ("himalayas", lambda: from_himalayas(roles))):
            try:
                found = collect()
                record(name, jobs=len(found))
                log.info("%s: %d jobs", name, len(found))
                jobs += found
            except Exception as e:
                log.warning("%s failed: %s", name, e)
                record(name, error=e)
    return jobs
