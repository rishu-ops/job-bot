"""Email HR from the user's own mailbox with their resume attached (auto-send).

The template is filled the same way as web/src/lib/mail.ts, which the website
uses for "Email HR" on the Jobs page.
"""

import logging
import re
import smtplib
import ssl
import time
from email.message import EmailMessage
from email.utils import formataddr

log = logging.getLogger("jobbot.mail")

# Addresses in job posts that aren't a person to apply to
_NOT_APPLY = re.compile(r"privacy|abuse|unsubscribe|donotreply|do-not-reply|support@|feedback@|grievance", re.I)


def _spelled_in(alias: str, text: str) -> str | None:
    """The alias as written in the text (keeps "Node.js" / "React" casing), or None."""
    m = re.search(rf"(?<![a-z0-9.]){re.escape(alias)}(?![a-z0-9])", text, re.I)
    return m.group(0) if m else None


def _join(items: list[str]) -> str:
    return ", ".join(items[:-1]) + f" and {items[-1]}" if len(items) > 1 else "".join(items)


# Longer skills that contain a shorter one: "React Native" in a post doesn't mean React
COMPOUNDS = ["react native", "c++", "c#", "objective-c", "vue native", "node-red"]


def _without_longer(alias: str, text: str, others: list[str]) -> str:
    """The job text without the longer skills (from the user's list and COMPOUNDS) that contain `alias`."""
    for o in others:
        if len(o) > len(alias) and _spelled_in(alias, o):
            text = re.sub(rf"(?<![a-z0-9.]){re.escape(o)}(?![a-z0-9])", " ", text, flags=re.I)
    return text


def skills_for(skills: list[str], job_text: str, resume_text: str) -> str:
    """The user's skills that the job asks for (up to 5). Skills the job doesn't mention are left out;
    if it names none of them, the first 3 skills on the profile are used."""
    every = [a.lower() for s in skills for a in s.split("|")] + COMPOUNDS
    named = []
    for s in skills:
        aliases = s.split("|")
        others = [o for o in every if o not in aliases]
        in_job = any(_spelled_in(a, _without_longer(a, job_text, others)) for a in aliases)
        name = next((n for a in aliases if (n := _spelled_in(a, resume_text) or _spelled_in(a, job_text))),
                    aliases[0][:1].upper() + aliases[0][1:])
        named.append((name, in_job))
    asked = [n for n, j in named if j]
    return _join(list(dict.fromkeys((asked or [n for n, _ in named][:3])[:5])))


def experience_text(years: float) -> str:
    if years < 1:
        return "under 1 year"
    return "1 year" if years == 1 else f"{years:g} years"


def fill(template: str, job: dict, profile: dict, me_name: str, me_email: str) -> str:
    """Fill {placeholders}; unknown ones are left as typed."""
    values = {
        "job_title": job["title"],
        "company": job["company"] or "your company",
        "location": job["location"],
        "my_name": me_name,
        "my_email": me_email,
        "skills": skills_for(profile["skills"], f"{job['title']}\n{job.get('description') or ''}",
                             profile.get("resume_text") or ""),
        "experience": experience_text(profile["experience_years"]),
    }
    return re.sub(r"\{(\w+)\}", lambda m: values.get(m.group(1), m.group(0)), template)


def pick_address(emails: str, skip: set[str]) -> str | None:
    for e in (x.strip().lower() for x in emails.split(",")):
        if e and e not in skip and not _NOT_APPLY.search(e):
            return e
    return None


def build(mail: dict, to: str, subject: str, body: str) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = formataddr((mail["from_name"], mail["from_email"])) if mail["from_name"] else mail["from_email"]
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    maintype, _, subtype = (mail["resume_mime"] or "application/octet-stream").partition("/")
    msg.add_attachment(bytes(mail["resume_data"]), maintype=maintype, subtype=subtype, filename=mail["resume_name"])
    return msg


def send_all(mail: dict, password: str, messages: list[tuple[int, EmailMessage]]) -> list[int]:
    """Send over one connection. Returns the ids of the messages that went out,
    even if the connection fails part-way."""
    host, port = mail["smtp_host"], mail["smtp_port"]
    sent: list[int] = []
    ctx = ssl.create_default_context()
    try:
        smtp = (smtplib.SMTP_SSL(host, port, timeout=30, context=ctx) if port == 465
                else smtplib.SMTP(host, port, timeout=30))
    except OSError as e:
        log.error("can't connect to %s:%s: %s", host, port, e)
        return sent
    try:
        if port != 465:
            smtp.starttls(context=ctx)
        smtp.login(mail["from_email"], password)
        for i, (key, msg) in enumerate(messages):
            if i:
                time.sleep(5)  # a burst of identical-looking mail looks like spam
            try:
                smtp.send_message(msg)
                sent.append(key)
            except smtplib.SMTPRecipientsRefused as e:
                log.warning("mail server refused %s: %s", msg["To"], e)
    except smtplib.SMTPAuthenticationError as e:
        log.error("%s: mail server rejected the login (app password changed?): %s", mail["from_email"], e)
    except (smtplib.SMTPException, OSError) as e:
        log.error("%s: sending stopped after %d email(s): %s", mail["from_email"], len(sent), e)
    finally:
        try:
            smtp.quit()
        except (smtplib.SMTPException, OSError):
            pass
    return sent
