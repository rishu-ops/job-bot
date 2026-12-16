"""Remote jobs abroad from two job sites with a public feed: We Work Remotely (RSS) and Himalayas (API).
Both are free and need no key. Only jobs open to people in India are kept; jobs link to the site's own
page, which is where you apply (Himalayas asks for its applicationLink to be used unchanged)."""

import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import requests

from .abroad import NOT_FOR_APPLYING, TECH, UNCLEAR, apply_emails, plain_emails, post_text, site_region
from .models import Job

log = logging.getLogger("jobbot.abroad")

MAX_AGE_DAYS = 14
_AGENT = {"User-Agent": "Mozilla/5.0 (compatible; jobs-reader/1.0)"}


def site_job(*, title: str, company: str, location: str, url: str, source: str, html: str, posted: datetime,
             where: str, salary: str = "", job_type: str = "") -> Job:
    """A job from a site or company board. Emails count only if the text asks for applications there."""
    text = plain_emails(post_text(html))
    emails, invited = apply_emails(text)
    job = Job(title=title, company=company, location=location, url=url, source=source, description=text, salary=salary,
              date_posted=posted.date(), is_remote=True, job_type=job_type, abroad=where,
              warnings=([UNCLEAR] if where == "unclear" else []) + ([NOT_FOR_APPLYING] if emails and not invited else []))
    job.emails, job.phones = emails, []  # any 10-digit number would pass as an Indian mobile
    return job


def too_old(posted: datetime, days: int = MAX_AGE_DAYS) -> bool:
    return posted < datetime.now(timezone.utc) - timedelta(days=days)


# ---------------------------------------------------------------- We Work Remotely

_WWR = "https://weworkremotely.com/categories/remote-{}-programming-jobs.rss"


def parse_wwr(xml: bytes) -> list[Job]:
    jobs = []
    for item in ET.fromstring(xml).iter("item"):
        company, _, title = (item.findtext("title") or "").partition(": ")
        posted = parsedate_to_datetime(item.findtext("pubDate"))
        if not title or not TECH.search(title) or too_old(posted):
            continue
        place, body = item.findtext("region") or "", item.findtext("description") or ""
        where = "closed" if "anywhere" not in place.lower() and "asia" not in place.lower() else site_region(title, f"Remote ({place})", post_text(body))
        if where == "closed":
            continue
        jobs.append(site_job(title=title.strip(), company=company.strip(), location=f"Remote ({place})",
                             url=item.findtext("guid") or item.findtext("link"), source="weworkremotely", html=body,
                             posted=posted, where=where))
    return jobs


def from_weworkremotely() -> list[Job]:
    jobs = []
    for category in ("full-stack", "front-end", "back-end"):
        r = requests.get(_WWR.format(category), headers=_AGENT, timeout=60)
        r.raise_for_status()
        jobs += parse_wwr(r.content)
    return jobs


# ---------------------------------------------------------------- Himalayas

_HIMALAYAS = "https://himalayas.app/jobs/api/search"
_PAGES = 3  # per job type, 20 jobs a page, newest first
_TYPES = {"Full Time": "fulltime", "Contractor": "contract", "Part Time": "part time", "Intern": "internship"}
# Indian companies' work-from-home jobs aren't jobs abroad (the other job sites have those)
_INDIAN = re.compile(r"\b(?:pvt|private limited|llp|india)\b", re.I)


def parse_himalayas(j: dict) -> Job | None:
    places = j.get("locationRestrictions") or []  # empty = worldwide
    posted = datetime.fromtimestamp(j["pubDate"], timezone.utc)
    if too_old(posted) or not TECH.search(j["title"]) or (places and "India" not in places):
        return None
    if places == ["India"] and (j.get("currency") == "INR" or _INDIAN.search(j["companyName"])):
        return None
    where = site_region(j["title"], "Remote (India)" if places else "Remote (worldwide)", post_text(j["description"]))
    if where == "closed":
        return None
    lo, hi = j.get("minSalary"), j.get("maxSalary")
    pay = " - ".join(f"{n:,.0f}" for n in dict.fromkeys((lo, hi)) if n)
    return site_job(title=j["title"].strip(), company=j["companyName"], url=j["applicationLink"], source="himalayas",
                    location="Remote (worldwide)" if not places else "Remote (India)" if places == ["India"] else "Remote (India and others)",
                    html=j["description"], posted=posted, where=where, job_type=_TYPES.get(j.get("employmentType"), ""),
                    salary=f"{j.get('currency') or ''} {pay} /{j.get('salaryPeriod') or 'annual'}".strip() if pay else "")


def from_himalayas(roles: list[str]) -> list[Job]:
    jobs: dict[str, Job] = {}
    for role in roles:
        words = re.sub(r"\b(?:fresher|developer|engineer|stack)\b", "", role, flags=re.I).strip() or role
        for page in range(1, _PAGES + 1):
            r = requests.get(_HIMALAYAS, headers=_AGENT, timeout=60,
                             params={"q": words, "country": "IN", "sort": "recent", "ai_training": "hide", "page": page})
            r.raise_for_status()
            found = r.json().get("jobs") or []
            for j in found:
                job = parse_himalayas(j)
                if job:
                    jobs.setdefault(j["guid"], job)
            if not found or too_old(datetime.fromtimestamp(found[-1]["pubDate"], timezone.utc)):
                break
    return list(jobs.values())
