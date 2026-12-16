"""The one Job shape every source is converted into."""

import re
from dataclasses import dataclass, field
from datetime import date

_COMPANY_SUFFIXES = re.compile(
    r"\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|co|technologies|technology|tech|solutions|software|services|labs|india)\b"
)
_NON_WORD = re.compile(r"[^a-z0-9 ]+")
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
# Indian mobile numbers: optional +91 / 0, then 10 digits starting 6-9 (spaces/dashes allowed)
_PHONE = re.compile(r"(?<![\d+])(?:\+?91[\s-]?|0)?([6-9]\d{4}[\s-]?\d{5})(?!\d)")
_NOT_HR = re.compile(r"\.(png|jpe?g|gif|webp|svg)$|noreply|no-reply|donotreply|example\.com|sentry|wixpress", re.I)
# Addresses big company pages print that aren't a recruiter: "reasonableaccommodations@", "privacy@" ...
# Long words match the start ("privacy.office@"); short ones only the whole name, so priya@ / irfan@ stay.
_NOT_HR_BOX = re.compile(
    r"^(?:[a-z.\-]*(?:accommodat|accessib)[a-z.\-]*|(?:privacy|compliance|whistle|grievance|complaint|unsubscribe)[a-z.\-]*|"
    r"data\.?protection|postmaster|webmaster|dpo|gdpr|legal|ethics|security|abuse|support|help|helpdesk|"
    r"customer\.?care|billing|invoices?|accounts|press|media|pr|marketing|sales|partners?|investors?|ir|feedback)@",
    re.I)


# Hiring posts found through the search keys (collectors.SITES): short, informal, scored a little differently
POST_SOURCES = {"linkedin_post", "x_post", "instagram_post", "telegram_post", "facebook_post"}


def find_emails(text: str) -> list[str]:
    seen = []
    for e in _EMAIL.findall(text or ""):
        e = e.strip(".").lower()
        if not _NOT_HR.search(e) and not _NOT_HR_BOX.match(e) and e not in seen:
            seen.append(e)
    return seen[:3]


def find_phones(text: str) -> list[str]:
    seen = []
    for p in _PHONE.findall(text or ""):
        p = re.sub(r"[\s-]", "", p)
        if p not in seen:
            seen.append(p)
    return seen[:2]


def _norm(text: str) -> str:
    return " ".join(_NON_WORD.sub(" ", (text or "").lower()).split())


@dataclass
class Job:
    title: str
    company: str
    location: str
    url: str
    source: str  # linkedin / indeed / naukri / glassdoor / greenhouse / lever / ashby / hackernews /
    # weworkremotely / himalayas / yc_startup, or one of POST_SOURCES
    description: str = ""
    salary: str = ""
    date_posted: date | None = None
    is_remote: bool = False
    job_type: str = ""  # fulltime / contract / internship ...
    emails: list[str] = field(default_factory=list)  # HR / recruiter contact
    phones: list[str] = field(default_factory=list)
    uid: str = ""  # set when title+company can't identify it (LinkedIn posts)
    abroad: str = ""  # remote job at a company abroad: open / unclear / closed to people in India (abroad.py)
    warnings: list[str] = field(default_factory=list)  # what the collector noticed, added to trust.check's warnings
    found_by: str = ""  # the search that found it (LinkedIn posts), for the per-search counts; not stored on the job

    def __post_init__(self):
        # merge what the site gave us with what's written in the description
        self.emails = find_emails(" ".join(self.emails) + " " + self.description)
        self.phones = find_phones(" ".join(self.phones) + " " + self.description)

    @property
    def fingerprint(self) -> str:
        """Same job on several sites -> same fingerprint.

        Location is left out on purpose: sites write it too differently
        ("Bengaluru, India" vs "KA, India") to compare reliably.
        """
        if self.uid:
            return self.uid
        company = " ".join(_COMPANY_SUFFIXES.sub(" ", _norm(self.company)).split())
        return f"{company}|{_norm(self.title)}"
