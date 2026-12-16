"""Spot fake, scammy, agency and old/reposted jobs.

check() returns (reject_reason or None, warning flags). Scams are dropped;
everything else is still sent, but with a ⚠️ warning and a lower score.
"""

import re
from datetime import date

from .models import POST_SOURCES, Job

# Real jobs never ask you to pay
_SCAM = re.compile(
    r"registration (fee|charges?)|security deposit|joining (fee|charges?)|training (fee|charges?)"
    r"|(pay|deposit)\s*(rs\.?|inr|₹)\s*\d+|refundable (fee|amount|deposit)|investment required"
    r"|earn\s*(rs\.?|inr|₹)?\s*[\d,]+\s*(per|/|a)\s*day|no interview,? direct joining",
    re.I,
)
_AGENCY_NAME = re.compile(
    r"consult|staffing|recruit|placement|manpower|talent|hr solutions|hr services|resourcing|hiring|search partners",
    re.I,
)
_AGENCY_TEXT = re.compile(r"(for|on behalf of) (one of )?our (esteemed |reputed |leading )?clients?", re.I)
_PERSONAL_MAIL = re.compile(r"@(gmail|yahoo|ymail|hotmail|outlook|rediffmail|live)\.", re.I)

OLD_DAYS = 14          # posted longer ago than this -> "old" warning
FLAG_PENALTY = 8       # score points removed per warning


def check(job: Job, company_reposts: int = 0) -> tuple[str | None, list[str]]:
    text = f"{job.title}\n{job.description}"
    scam = _SCAM.search(text)
    if scam:
        return f"scam: asks for money ('{scam.group(0)}')", []

    flags = list(job.warnings)
    if _AGENCY_NAME.search(job.company or "") or _AGENCY_TEXT.search(job.description):
        flags.append("Recruitment agency — the real company may be hidden")
    # Recruiters on LinkedIn often use Gmail; on other sites and job boards it's worth a second look
    if any(_PERSONAL_MAIL.search(e) for e in job.emails) and job.source != "linkedin_post":
        flags.append("HR uses a personal email (Gmail/Yahoo) — check the company is real")
    if job.date_posted:
        age = (date.today() - job.date_posted).days
        if age > OLD_DAYS:
            flags.append(f"Old post — {age} days ago")
    if company_reposts >= 2:
        flags.append(f"This company has reposted jobs {company_reposts} times — may be a ghost job")
    if job.source not in POST_SOURCES and len(job.description) < 150:
        flags.append("Very little detail in the job post")
    return None, flags
