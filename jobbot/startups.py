"""Y Combinator startups that hire remotely: the jobs on their own job boards, and who to write to.

The list of companies comes from yc-oss.github.io, an open list of YC companies. Everything else comes from
each startup itself: its website is read once a month for a link to its job board (Ashby, Greenhouse or Lever,
which have free public APIs) and for an email address it publishes there. Addresses are never guessed, and
nothing is read from YC's own pages.

The bot only suggests startups to write to. The user checks and sends every email (web: Founders page)."""

import logging
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import requests

from . import semantic
from .abroad import TECH, site_region
from .abroad_sites import site_job, too_old
from .models import Job, find_emails
from .scoring import _has, _title

log = logging.getLogger("jobbot.startups")

LIST_URL = "https://yc-oss.github.io/api/companies/hiring.json"
CHECKS_PER_RUN = 80     # websites read per run: the whole list takes about 3 days, then a monthly refresh
RECHECK_DAYS = 30
MAX_SUGGESTED = 20      # suggestions waiting on the Founders page: always the best ones found so far
MAX_TEAM = 100          # in bigger companies an email to the team address doesn't reach a founder
_AGENT = {"User-Agent": "Mozilla/5.0 (compatible; jobs-reader/1.0)"}


def get(url: str, **params) -> requests.Response | None:
    try:
        r = requests.get(url, params=params or None, headers=_AGENT, timeout=15)
        return r if r.ok else None
    except requests.RequestException:
        return None


def listed() -> list[dict]:
    """Companies on the list that are hiring and say they hire remotely."""
    r = requests.get(LIST_URL, headers=_AGENT, timeout=60)
    r.raise_for_status()
    return [{"slug": c["slug"], "name": c["name"], "website": c["website"], "one_liner": c.get("one_liner") or "",
             "description": (c.get("long_description") or "")[:2000], "tags": c.get("tags") or [],
             "regions": c.get("regions") or [], "team_size": c.get("team_size") or 0, "batch": c.get("batch") or ""}
            for c in r.json() if c.get("website") and "Remote" in (c.get("regions") or [])]


# ---------------------------------------------------------------- a startup's own website

_PAGES = ("", "/careers", "/jobs", "/contact", "/about")
_BOARD = re.compile(
    r"(?:jobs\.(ashby)hq\.com/|(?:job-)?boards\.(greenhouse)\.io/(?:embed/job_board(?:/js)?\?(?:[^\"'\s]*&)?for=)?|jobs\.(lever)\.co/)"
    r"([\w.-]+)", re.I)
# Best address first: a founder, then hiring, then the general one
_BOXES = [re.compile(p, re.I) for p in (r"^(?:co-?)?founders?@", r"^(?:jobs?|careers?|hiring|recruit\w*|talent|join|work|people)@",
                                        r"^(?:hello|hi|hey|team|contact|info)@")]
_FOUNDER = re.compile(r"\b(?:co-?founder|founder|ceo|cto)\b", re.I)


def best_email(pages: list[tuple[str, str]], domain: str) -> tuple[str, str]:
    """(address, page it's on) to write to, from (url, html) pages. Only addresses on the startup's own domain:
    a team address, or a person's if the page calls them a founder right there."""
    best = (99, "", "")
    for url, page in pages:
        text = unescape(re.sub(r"\\u003[ce]", " ", page))
        # every address on the page, not just the first 3 find_emails returns for a job post
        for e in dict.fromkeys(m.lower().strip(".") for m in re.findall(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", text)):
            if not e.endswith("@" + domain) or not find_emails(e):
                continue
            rank = next((i for i, box in enumerate(_BOXES) if box.match(e)), None)
            if rank is None:
                at = text.lower().find(e)
                near = re.sub(r"<[^>]+>", " ", text[max(0, at - 300):at + 300])
                if not _FOUNDER.search(near):
                    continue
                rank = 0
            if rank < best[0]:
                best = (rank, e, url)
    return best[1], best[2]


def _domain(website: str) -> str:
    return (urlparse(website if "//" in website else "https://" + website).hostname or "").removeprefix("www.")


def check(startup: dict) -> dict:
    """Read a startup's website: {ats, board, email, email_page}, empty where it has none."""
    site = startup["website"] if "//" in startup["website"] else "https://" + startup["website"]
    robots = RobotFileParser()
    r = get(urljoin(site, "/robots.txt"))
    robots.parse(r.text.splitlines() if r is not None and "<html" not in r.text[:500].lower() else [])
    pages = []
    for path in _PAGES:
        url = urljoin(site, path) if path else site
        if robots.can_fetch("jobs-reader", url) and (r := get(url)) is not None:
            pages.append((r.url, r.text[:2_000_000]))
    ats = board = ""
    for _, page in pages:
        m = next((m for m in _BOARD.finditer(unescape(page)) if m.group(4).lower() not in ("embed", "api", "v1")), None)
        if m:
            ats, board = (m.group(1) or m.group(2) or m.group(3)).lower(), m.group(4)
            break
    if not board:  # no link on the page (many draw it with JavaScript): try its name, if the board mentions its website
        for name in BOARDS:
            jobs = BOARDS[name](startup["slug"])
            if jobs and any(_domain(site) in (j["html"] or "") for j in jobs):
                ats, board = name, startup["slug"]
                break
    email, page = best_email(pages, _domain(site))
    return {"ats": ats, "board": board, "email": email, "email_page": page}


# ---------------------------------------------------------------- job boards


def _ashby(slug: str) -> list[dict]:
    r = get(f"https://api.ashbyhq.com/posting-api/job-board/{slug}")
    return [{"title": j["title"], "url": j["jobUrl"], "html": j.get("descriptionHtml") or j.get("descriptionPlain") or "",
             "place": "; ".join(p for p in [j.get("location"), *(x.get("location") for x in j.get("secondaryLocations") or [])] if p),
             "remote": bool(j.get("isRemote")), "type": j.get("employmentType") or "",
             "posted": datetime.fromisoformat(j["publishedAt"].replace("Z", "+00:00"))} for j in (r.json().get("jobs") or [])] if r else []


def _greenhouse(slug: str) -> list[dict]:
    r = get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs", content="true")
    return [{"title": j["title"], "url": j["absolute_url"], "html": unescape(j.get("content") or ""),
             "place": (j.get("location") or {}).get("name") or "", "remote": False, "type": "",
             "posted": datetime.fromisoformat(j.get("first_published") or j["updated_at"])} for j in (r.json().get("jobs") or [])] if r else []


def _lever(slug: str) -> list[dict]:
    r = get(f"https://api.lever.co/v0/postings/{slug}", mode="json")
    return [{"title": j["text"], "url": j["hostedUrl"], "html": j.get("descriptionPlain") or "",
             "place": (j.get("categories") or {}).get("location") or "", "remote": j.get("workplaceType") == "remote",
             "type": (j.get("categories") or {}).get("commitment") or "",
             "posted": datetime.fromtimestamp(j["createdAt"] / 1000, timezone.utc)} for j in r.json()] if r else []


BOARDS = {"ashby": _ashby, "greenhouse": _greenhouse, "lever": _lever}
_JUST_REMOTE = re.compile(r"^\W*(?:fully |100% )?remote\W*$", re.I)


def board_jobs(startup: dict, jobs: list[dict]) -> list[Job]:
    """The remote tech jobs on a board that are open to people in India, or that only say "Remote"."""
    out = []
    for j in jobs:
        place = j["place"]
        if not TECH.search(j["title"]) or not (j["remote"] or re.search(r"\bremote\b", place, re.I)):
            continue
        where = site_region(j["title"], place if re.search(r"\bremote\b", place, re.I) else f"Remote ({place})", re.sub(r"<[^>]+>", " ", j["html"]))
        if where == "closed" or (where == "unclear" and not _JUST_REMOTE.match(place)):  # "Remote (Boston)" isn't for us
            continue
        out.append(site_job(title=j["title"].strip(), company=startup["name"], location=place or "Remote", url=j["url"],
                            source="yc_startup", html=j["html"], posted=j["posted"], where=where,
                            job_type=re.sub(r"[^a-z]", "", j["type"].lower())))
    return out


def from_startups(startups: list[dict]) -> tuple[list[Job], dict[int, list[str]]]:
    """(recent jobs on all boards, {startup id: titles of its open jobs, also older ones})."""
    def read(s: dict) -> tuple[dict, list[Job]]:
        try:
            return s, board_jobs(s, BOARDS[s["ats"]](s["board"]))
        except Exception as e:  # one odd board must not stop the others
            log.warning("job board of %s failed: %s", s["name"], e)
            return s, []
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(read, startups))
    now = datetime.now(timezone.utc)
    recent = [j for _, jobs in found for j in jobs
              if not too_old(datetime(j.date_posted.year, j.date_posted.month, j.date_posted.day, tzinfo=now.tzinfo))]
    return recent, {s["id"]: [j.title for j in jobs if j.abroad == "open"][:5] for s, jobs in found}


# ---------------------------------------------------------------- who to write to

# Jobs on a board that aren't a reason to write: too senior, or not building the product
_NOT_FOR_YOU = re.compile(r"\b(?:senior|sr|staff|principal|lead|head|director|manager|vp|chief|gtm|sales|support|solutions|customer)\b", re.I)


def suggest(user: dict, startups: list[dict]) -> list[tuple[int, int, str]]:
    """(startup id, score 0-100, why) for small startups with an email that can hire someone in India, best first."""
    fits = [s for s in startups if s["email"] and 0 < s["team_size"] <= MAX_TEAM
            and (s["open_jobs"] or "Fully Remote" in s["regions"] or "India" in s["regions"])]
    vecs = semantic.embed([semantic.profile_text(user)] + [f"{s['name']}: {s['one_liner']} {s['description'][:800]}" for s in fits]) if fits else None
    sims = vecs[1:] @ vecs[0] if vecs is not None else [0.0] * len(fits)
    order = sorted(range(len(fits)), key=lambda i: sims[i])
    place = {i: n / max(len(fits) - 1, 1) for n, i in enumerate(order)}  # 0 = reads least like the user's work, 1 = most
    words = [w.lower() for r in user["roles"] or [] for w in (r.get("titleWords") or []) if w]
    rows = []
    for i, s in enumerate(fits):
        reachable = [t for t in s["open_jobs"] if not _NOT_FOR_YOU.search(t)]
        mine = next((t for t in reachable if any(_has(w, _title(Job(t, "", "", "", ""))) for w in words)), None)
        points, why = 20 * place[i], []
        if mine or reachable:
            points += 40 if mine else 25
            why.append(f"hiring: {mine or reachable[0]}")
        elif s["open_jobs"]:
            points += 10
            why.append("hires people in India")
        if "Fully Remote" in s["regions"]:
            points += 20
            why.append("fully remote")
        if "India" in s["regions"]:
            points += 10
            why.append("has people in India")
        points += 10 if s["team_size"] <= 30 else 0
        why.append(f"{s['team_size']} people")
        rows.append((s["id"], round(min(points, 100)), " · ".join(why)))
    return sorted(rows, key=lambda r: -r[1])
