"""Remote jobs at companies abroad: the monthly "Ask HN: Who is hiring?" thread on Hacker News, and
whether a remote job is open to someone living in India.

The posts are written by the companies themselves (often a founder) and many give an email to apply to.
The thread is read through Hacker News' public search API (hn.algolia.com): free, no key.

Most "remote" jobs abroad only take people in the US or Europe, so every job gets a region:
  open     says worldwide / anywhere / India
  closed   says only people in some other country or region: filtered out
  unclear  says "remote" and nothing else: kept with a warning, and never emailed automatically
"""

import html
import logging
import re
from datetime import datetime, timedelta, timezone

import requests

from .models import Job, find_emails

log = logging.getLogger("jobbot.abroad")

_API = "https://hn.algolia.com/api/v1"
# A thread stays the newest one for a month. Older posts are left out, because jobs older than 30 days
# are deleted (pgdb.purge_old_jobs) and would come back as new ones.
MAX_AGE_DAYS = 28
MAX_ROLES = 5  # one post can list several jobs

UNCLEAR = "May not accept people in India: the post doesn't say clearly"
NOT_FOR_APPLYING = "The email in this post may not be for job applications"

# ---------------------------------------------------------------- open to India?

# US / UK / EU in capitals only: "us" is also a word
_PLACE = (r"(?:(?:US|USA|U\.S\.A?\.?|UK|U\.K\.|EU|EEA|EMEA|LATAM)(?![A-Za-z])|(?i:united states|(?:north |south |latin )?america|americas|"
          r"canada|united kingdom|england|europe|european union|germany|france|spain|italy|netherlands|poland|portugal|"
          r"ireland|switzerland|sweden|norway|denmark|finland|austria|belgium|israel|brazil|mexico|argentina|colombia|"
          r"australia|new zealand|japan|singapore|philippines|china|nigeria|kenya|south africa|africa)\b)")
_HOURS = r"(?!\s*(?i:time\s?-?zones?|hours|business hours|working hours|overlap|friendly))"
_INDIA = re.compile(r"\b(?:india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|gurgaon|gurugram|noida|chennai)\b", re.I)
_WORLD = r"(?i:world\s?-?wide|anywhere|any\s?time\s?-?zone|any country|any location)"
_WORLD_HEAD = re.compile(rf"\b{_WORLD}\b|(?i:\bremote\b[^|\n]{{0,20}}\b(?:global|globally|international|apac|asia)\b)"
                         r"|(?i:\b(?:global|globally|international)\W{0,3}remote\b)")
_ANYWHERE_IN = re.compile(rf"(?i:anywhere|any location|any time\s?-?zone)\s+(?i:in|within|across)\s+(?i:the\s+)?(?:continental\s+)?{_PLACE}")
_CLOSED_HEAD = re.compile(
    rf"(?i:\bremote)\b[\s(\[\-–—:,/]*(?i:(?:only\s+)?(?:within|in|from|across)\s+)?(?i:the\s+)?{_PLACE}{_HOURS}"
    rf"|{_PLACE}[\s)\-–—,]*(?i:only|based|remote)\b")  # not "/": "Singapore / REMOTE" is an office or remote
_CLOSED_BODY = re.compile(
    rf"(?i:\b(?:must|need to|needs to|required to|have to|should)\b[^.\n]{{0,40}}\b(?:based|located|resid\w+|live|living|be in|be from)\b)[^.\n]{{0,30}}{_PLACE}{_HOURS}"
    rf"|(?i:\b(?:authori[sz]ed|eligible|authori[sz]ation|right|permit)\b[^.\n]{{0,12}}\bto work\b|\bwork authori[sz]ation\b)[^.\n]{{0,20}}{_PLACE}"
    rf"|{_PLACE}[\s-]*(?i:citizens?(?:hip)?|persons?|residents?)\b[^.\n]{{0,20}}(?i:only|required|must)"
    rf"|(?i:\bonly\b[^.\n]{{0,30}}\b(?:hire|hiring|accept\w*|consider\w*|candidates|applicants)\b)[^.\n]{{0,30}}{_PLACE}"
    rf"|(?i:\bremote\b)\s*\(?(?i:(?:within|in|from|across)\s+)?(?i:the\s+)?{_PLACE}\s*\)?\s*(?i:only)\b"
    rf"|{_PLACE}[\s-]+(?i:only)\b")
_OPEN_BODY = re.compile(
    rf"(?i:\bremote\b)[^.\n]{{0,30}}\b(?:{_WORLD}|(?i:globally|india|apac))\b"
    rf"|(?i:\b(?:hire|hiring|candidates|applicants|applications|work|based|located)\b)[^.\n]{{0,25}}\b(?:{_WORLD}|(?i:globally|in india|from india))\b")


def region(head: str, body: str = "") -> str:
    """open / closed / unclear for someone in India. `head`: the line with the location, `body`: the rest."""
    if _INDIA.search(head):
        return "open"
    if _ANYWHERE_IN.search(head) or _CLOSED_BODY.search(body):
        return "closed"
    if _WORLD_HEAD.search(head):
        return "open"
    if _CLOSED_HEAD.search(head) or _ANYWHERE_IN.search(body):
        return "closed"
    return "open" if _OPEN_BODY.search(body) else "unclear"


def only_abroad(location: str) -> bool:
    """A job site's location that names other countries only: "Remote (US)", "Remote - Germany"."""
    return bool(re.search(_PLACE, location)) and not _INDIA.search(location) and not _WORLD_HEAD.search(location)


# A job site's "anywhere in the world" is often just its default. These give away an employer hiring in the US.
_US_STAFF = re.compile(r"\b401\s?\(?k\)?|\be-?verify\b|\bW-?2\b|\b(?:US|U\.S\.|USA)[\s-]*(?:based|base (?:pay|salary)|pay range|salary range|employees|candidates|applicants)\b"
                       r"|\b(?:in|within|across) the (?:US|U\.S\.|United States)\b|\b(?:San Francisco|New York|California|Colorado)\b[^.\n]{0,60}\b(?:pay|salary|compensation)\b", re.I)


def site_region(title: str, place: str, body: str) -> str:
    """region() for a job site's own "who can apply" label, checked against the title and text."""
    if only_abroad(title):  # "Sales Engineer - UK"
        return "closed"
    where = region(place, body)
    if where == "open" and not _INDIA.search(f"{title} {place} {body}") and _US_STAFF.search(body) and not _OPEN_BODY.search(body):
        return "unclear"
    return where


# ---------------------------------------------------------------- emails

_AT = r"\s*(?:\[\s*at\s*\]|\(\s*at\s*\)|\{\s*at\s*\}|<\s*at\s*>)\s*"
_DOT = r"\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\}|<\s*dot\s*>|\s+dot\s+)\s*"
_HIDDEN = re.compile(rf"([\w.+-]+)(?:{_AT}|\s*@\s*)([\w-]+(?:(?:{_DOT}|\.)[\w-]+)+)", re.I)
# "jobs at example dot com". Without "dot" it's left alone: "engineer at example.com" isn't an address
_SPOKEN = re.compile(r"\b([\w.+-]+)\s+at\s+([\w-]+(?:\s+dot\s+[\w-]+)+)\b", re.I)
_NOT_A_NAME = {"us", "me", "you", "work", "working", "role", "roles", "engineer", "engineers", "developer", "team",
               "apply", "look", "more", "here", "everyone", "people", "position", "positions", "page", "site", "website", "is", "are"}


def plain_emails(text: str) -> str:
    """The text with hidden addresses written out: "jobs [at] example [dot] com" -> "jobs@example.com"."""
    def join(m: re.Match) -> str:
        if m.group(1).lower() in _NOT_A_NAME:
            return m.group(0)
        return f"{m.group(1)}@{re.sub(_DOT, '.', m.group(2), flags=re.I)}"
    return _SPOKEN.sub(join, _HIDDEN.sub(join, text))


_APPLY_BOX = re.compile(r"^(?:jobs?|careers?|hiring|hire|hr|talent|recruit\w*|join\w*|apply|work|team|founders?|people)\b", re.I)
_INVITES = re.compile(r"\b(?:apply|applications?|send|e-?mail|contact|reach|write|resumes?|résumés?|cvs?|ping|drop|interested)\b", re.I)
_REFUSES = re.compile(r"\b(?:do not|don['’]t|please no|no)\s+(?:\w+\s+){0,2}(?:e-?mails?|send|contact|apply)\b", re.I)


def apply_emails(text: str) -> tuple[list[str], bool]:
    """(addresses, whether the post asks people to write there). If it does, only those addresses."""
    found, invited = find_emails(text), []
    for e in found:
        at = text.lower().find(e)
        around = text[max(0, at - 160):at + len(e) + 40]
        if (_INVITES.search(around) or _APPLY_BOX.match(e)) and not _REFUSES.search(around):
            invited.append(e)
    return (invited, True) if invited else (found, False)


# ---------------------------------------------------------------- one post

TECH = re.compile(r"\b(?:developers?|engineers?|programmers?|sde|swe|scientists?|full[\s-]?stack|front[\s-]?end|back[\s-]?end)\b", re.I)
_REMOTE = re.compile(r"\bremote\b", re.I)
_NO_REMOTE = re.compile(r"\b(?:no|not|non)[\s-]+remote\b|\bremote\s*(?::|=)?\s*no\b", re.I)
_OFFICE = re.compile(r"\b(?:on[\s-]?site|hybrid|in[\s-](?:office|person))\b", re.I)
_OR_REMOTE = re.compile(r"(?:^|\||/|,|&|\bor\b|\band\b)\s*(?:fully |100% )?remote\b", re.I)
# People looking for work who post in the wrong thread, closed jobs, and unpaid or commission-only work
_NOT_A_JOB = re.compile(
    r"seeking work|willing to relocate\s*:|^\s*location\s*:|(?:résumé|resume|cv)\s*(?:/\s*cv)?\s*:\s*http|"
    r"applications? (?:are )?(?:now )?closed|position (?:has been |is )?filled|no longer hiring|commission[\s-]only|"
    r"equity[\s-]only|\bunpaid\b", re.I | re.M)
_MONEY = re.compile(r"[$€£₹]\s?\d|\b\d{2,3}\s?k\b|\blpa\b|\b(?:usd|eur|gbp|inr)\s?\d", re.I)
_LINK = re.compile(r'<a\s[^>]*?href="([^"]*)"[^>]*>.*?</a>', re.I | re.S)


def post_text(raw: str) -> str:
    text = re.sub(r"<p>|<br\s*/?>", "\n", _LINK.sub(r" \1 ", raw or ""), flags=re.I)
    text = html.unescape(re.sub(r"<[^>]+>", "", text))
    return "\n".join(line for line in (" ".join(x.split()) for x in text.split("\n")) if line)


def _split_roles(text: str) -> list[str]:
    """ "Backend Engineer, React Developer (Web, iOS)" -> two roles; commas inside brackets don't count."""
    text = re.sub(r"^.*?\b(?:roles?|positions?|hiring)\s*:\s*", "", text, flags=re.I)
    parts = re.split(r"(?:,|;|\||\s\+\s|\s&\s|\band\b)(?![^(]*\))", text)
    roles = []
    for part in parts:
        part = re.sub(r"\b(engineer|developer|programmer|scientist)s\b", r"\1", part, flags=re.I)
        part = re.sub(r"https?://\S+", "", part).strip(" .-–—•*:[]")
        part = re.sub(r"^.*?\b(?:looking for|hiring|seeking)\s+(?:an?\s+|our\s+|great\s+)*", "", part, flags=re.I)
        if TECH.search(part) and len(part) <= 90:
            roles.append(part)
    return roles


def _roles(segments: list[str], body: str) -> list[str]:
    roles = [r for s in segments for r in _split_roles(s)]
    if not roles:  # the first line doesn't name the job: short lines of the post that do ("- Backend Engineer")
        roles = [r for line in body.split("\n") if len(line) <= 90 for r in _split_roles(line)]
    return list(dict.fromkeys(roles))[:MAX_ROLES]


def _job_type(head: str) -> str:
    for pattern, name in ((r"full[\s-]?time", "fulltime"), (r"contract|freelance", "contract"),
                          (r"part[\s-]?time", "part time"), (r"\binterns?(?:hips?)?\b", "internship")):
        if re.search(pattern, head, re.I):
            return name
    return ""


def parse_post(post_id: int, raw: str, posted: datetime) -> list[Job]:
    """The remote tech jobs in one post: "Company | Role | Location | REMOTE | pay", then the details."""
    text = plain_emails(post_text(raw))
    if not text or _NOT_A_JOB.search(text):
        return []
    head, _, body = text.partition("\n")
    head, body = head[:500], body or head[500:]
    if "|" not in head or not _REMOTE.search(head) or _NO_REMOTE.search(head):
        return []
    if _OFFICE.search(head) and not _OR_REMOTE.search(head):  # "ONSITE (hybrid: remote 2 days a week)"
        return []
    company, *segments = [s.strip() for s in head.split("|")]
    company = re.sub(r"\(?\s*https?://\S+\s*\)?", "", company).strip(" -–—:")
    if not company:
        return []

    where = region(head, body)
    emails, invited = apply_emails(text)
    warnings = [UNCLEAR] if where == "unclear" else []
    if emails and not invited:
        warnings.append(NOT_FOR_APPLYING)
    place = next((s for s in segments if _REMOTE.search(s) and len(s) <= 80), "Remote")
    pay = next((s for s in segments if _MONEY.search(s) and len(s) <= 80), "")
    jobs = []
    for n, role in enumerate(_roles(segments, body)):
        job = Job(title=role, company=company, location=place, salary=pay, source="hackernews", description=text,
                  # each role needs its own link: one link is one job in the database
                  url=f"https://news.ycombinator.com/item?id={post_id}" + (f"#role-{n + 1}" if n else ""),
                  date_posted=posted.date(), is_remote=True, job_type=_job_type(head), abroad=where, warnings=list(warnings))
        job.emails = emails
        job.phones = []  # any 10-digit number would pass as an Indian mobile
        jobs.append(job)
    return jobs


# ---------------------------------------------------------------- the thread


def _get(path: str, **params) -> dict:
    r = requests.get(f"{_API}/{path}", params=params, timeout=60)
    r.raise_for_status()
    return r.json()


def from_hackernews() -> list[Job]:
    """Remote tech jobs in the newest "Who is hiring?" thread."""
    threads = _get("search_by_date", tags="story,author_whoishiring", hitsPerPage=10)["hits"]
    thread = next((h for h in threads if "who is hiring" in h["title"].lower()), None)
    if not thread:
        raise ValueError("no 'Who is hiring?' thread found")
    oldest = datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)
    jobs, posts = [], 0
    for c in _get(f"items/{thread['objectID']}").get("children") or []:
        posted = datetime.fromtimestamp(c["created_at_i"], timezone.utc)
        if not c.get("text") or posted < oldest:
            continue
        posts += 1
        jobs += parse_post(c["id"], c["text"], posted)
    log.info("%s: %d posts, %d remote tech jobs (%d open to India, %d unclear)", thread["title"], posts, len(jobs),
             sum(j.abroad == "open" for j in jobs), sum(j.abroad == "unclear" for j in jobs))
    return jobs
