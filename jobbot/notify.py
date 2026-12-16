"""Turn jobs into messages and send them to WhatsApp / Telegram / the console."""

import hashlib
import hmac
import logging
import os
import time
from datetime import datetime

import requests

log = logging.getLogger("jobbot.notify")

SOURCE_NAMES = {"linkedin": "LinkedIn", "indeed": "Indeed", "naukri": "Naukri", "glassdoor": "Glassdoor",
                "google": "Google Jobs", "greenhouse": "Company site", "lever": "Company site",
                "ashby": "Company site", "linkedin_post": "LinkedIn post",
                "x_post": "X post", "instagram_post": "Instagram post", "telegram_post": "Telegram post",
                "facebook_post": "Facebook post", "hackernews": "Hacker News",
                "weworkremotely": "We Work Remotely", "himalayas": "Himalayas", "yc_startup": "YC startup"}


# The website, for the Interested / Not for me buttons (they call its /api/job-feedback)
SITE_URL = os.environ.get("SITE_URL", "https://job-radar-pink-six.vercel.app").rstrip("/")


def feedback_token(user_job_id: int, value: str) -> str:
    """Signs a feedback button so it works without signing in; the website checks it with the same key
    (web/src/lib/feedback.ts, feedbackToken)."""
    key = os.environ.get("ENCRYPTION_KEY", "").encode()
    return hmac.new(key, f"job-feedback:{user_job_id}:{value}".encode(), hashlib.sha256).hexdigest()[:32]


def _feedback_buttons(job: dict) -> list[dict]:
    """Interested / Not for me: saved on the website in the background, and the notification clears."""
    if not job.get("user_job_id") or not os.environ.get("ENCRYPTION_KEY"):
        return []
    return [{"action": "http", "label": label, "method": "POST", "clear": True,
             "url": f"{SITE_URL}/api/job-feedback?id={job['user_job_id']}&v={value}&t={feedback_token(job['user_job_id'], value)}"}
            for label, value in (("👍 Interested", "up"), ("👎 Not for me", "down"))]


def whatsapp_link(phones: str) -> str:
    """wa.me link for the first number (stored as 10-digit Indian mobiles, see models.find_phones)."""
    return "https://wa.me/91" + phones.split(",")[0].strip()[-10:]


def _contact_lines(job: dict) -> list[str]:
    lines = []
    if job.get("emails"):
        lines.append(f"📧 HR: {job['emails']}")
    if job.get("phones"):
        lines.append(f"📞 {job['phones']}")
        lines.append(f"💬 WhatsApp: {whatsapp_link(job['phones'])}")
    lines += [f"⚠️ {f}" for f in (job.get("flags") or "").splitlines() if f]
    return lines


def format_job(n: int, job: dict) -> str:
    where = job["location"] or ("Remote" if job["is_remote"] else "")
    meta = " · ".join(p for p in (where, job["salary"], f"posted {job['date_posted']}" if job["date_posted"] else "") if p)
    lines = [f"{n}. *{job['title']}* — {job['company'] or 'Unknown company'}"]
    if meta:
        lines.append(f"📍 {meta}")
    lines.append(f"✅ Match {job['score']}% — {job['score_reason']}")
    lines += _contact_lines(job)
    for link in job["links"][:3]:
        lines.append(f"🔗 {SOURCE_NAMES.get(link['source'], link['source'])}: {link['url']}")
    return "\n".join(lines)


def build_messages(jobs: list[dict], header: str, max_chars: int) -> list[str]:
    """Split into several messages so none is too long for the channel."""
    messages, current = [], header
    for i, job in enumerate(jobs, 1):
        block = "\n\n" + format_job(i, job)
        if len(current) + len(block) > max_chars:
            messages.append(current)
            current = block.lstrip()
        else:
            current += block
    messages.append(current)
    return messages


def _whatsapp(text: str, env: dict) -> bool:
    phone, key = env.get("CALLMEBOT_PHONE"), env.get("CALLMEBOT_APIKEY")
    if not phone or not key:
        log.error("WhatsApp: set CALLMEBOT_PHONE and CALLMEBOT_APIKEY in .env")
        return False
    r = requests.get("https://api.callmebot.com/whatsapp.php",
                     params={"phone": phone, "text": text, "apikey": key}, timeout=60)
    ok = r.ok and "error" not in r.text.lower()
    if not ok:
        log.error("WhatsApp send failed (%s): %s", r.status_code, r.text[:200])
    return ok


def _telegram(text: str, env: dict) -> bool:
    token, chat = env.get("TELEGRAM_BOT_TOKEN"), env.get("TELEGRAM_CHAT_ID")
    if not token or not chat:
        log.error("Telegram: set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env")
        return False
    r = requests.post(f"https://api.telegram.org/bot{token}/sendMessage",
                      json={"chat_id": chat, "text": text.replace("*", ""), "disable_web_page_preview": True},
                      timeout=60)
    if not r.ok:
        log.error("Telegram send failed (%s): %s", r.status_code, r.text[:200])
    return r.ok


def _ntfy(jobs: list[dict], env: dict, summary_title: str | None = None, extra: str = "") -> bool:
    """One phone notification per job (tap opens the apply link), or with
    summary_title one notification listing them all (used for the digest)."""
    topic = env.get("NTFY_TOPIC")
    if not topic:
        log.error("ntfy: set NTFY_TOPIC in .env")
        return False
    server = env.get("NTFY_SERVER", "https://ntfy.sh")
    if summary_title:
        body = "\n\n".join(format_job(i, j).replace("*", "") for i, j in enumerate(jobs, 1))
        if extra:
            body = f"{extra}\n\n{body}" if body else extra
        r = requests.post(server, timeout=30, json={
            "topic": topic, "title": summary_title, "message": body[:3900], "tags": ["calendar"]})
        if not r.ok:
            log.error("ntfy send failed (%s): %s", r.status_code, r.text[:200])
        return r.ok
    ok = True
    for job in jobs:
        where = job["location"] or ("Remote" if job["is_remote"] else "")
        lines = [" · ".join(p for p in (job["company"] or "Unknown company", where) if p)]
        if job["salary"]:
            lines.append(f"💰 {job['salary']}")
        lines.append(f"✅ Match {job['score']}% — {job['score_reason']}")
        lines += _contact_lines(job)
        lines.append("Sources: " + ", ".join(SOURCE_NAMES.get(l["source"], l["source"]) for l in job["links"]))
        # ntfy shows at most 3 buttons: Interested and Not for me, then Email HR or the apply link
        # (tapping the notification itself opens the apply link)
        feedback = _feedback_buttons(job)
        buttons = [{"action": "view", "label": f"Apply · {SOURCE_NAMES.get(l['source'], l['source'])}",
                    "url": l["url"], "clear": False} for l in job["links"][:3]]
        if job.get("emails"):
            buttons = [{"action": "view", "label": "Email HR",
                        "url": "mailto:" + job["emails"].split(",")[0].strip(), "clear": False}] + buttons
        elif job.get("phones"):
            buttons = [{"action": "view", "label": "WhatsApp HR", "url": whatsapp_link(job["phones"]), "clear": False}] + buttons
        buttons = feedback + buttons[:3 - len(feedback)]
        r = requests.post(server, timeout=30, json={
            "topic": topic,
            "title": f"{job['score']}% · {job['title']}",
            "message": "\n".join(lines),
            "click": job["links"][0]["url"] if job["links"] else None,
            "actions": buttons,
            "tags": ["warning" if job.get("flags") else "briefcase"],
            "priority": 4 if job["score"] >= 85 else 3,
        })
        if not r.ok:
            log.error("ntfy send failed (%s): %s", r.status_code, r.text[:200])
            ok = False
        time.sleep(1)
    return ok


def emailed_lines(rows: list[dict]) -> list[str]:
    """One line per email sent to HR: "Frontend Developer at Acme → hr@acme.com"."""
    return [f"{r['title']} at {r['company'] or 'unknown company'} → {r['to']}" for r in rows]


def send_note(title: str, lines: list[str], channels: list[str], env: dict, dry_run: bool = False) -> bool:
    """A plain note (no job buttons), e.g. which HR emails auto-send just sent."""
    text = "\n".join(lines)
    if dry_run:
        print(f"\n{title}\n{text}\n")
        return True
    delivered = False
    for name in channels:
        try:
            if name == "ntfy" and env.get("NTFY_TOPIC"):
                r = requests.post(env.get("NTFY_SERVER", "https://ntfy.sh"), timeout=30, json={
                    "topic": env["NTFY_TOPIC"], "title": title, "message": text[:3900], "tags": ["email"],
                    "click": f"{SITE_URL}/email?tab=sent"})
                delivered |= r.ok
            elif name in CHANNELS:
                delivered |= CHANNELS[name][0](f"{title}\n\n{text}", env)
        except requests.RequestException as e:
            log.error("%s note error: %s", name, e)
    return delivered


CHANNELS = {"whatsapp": (_whatsapp, 1500), "telegram": (_telegram, 4000)}


def send(jobs: list[dict], channels: list[str], env: dict, title: str, dry_run: bool = False,
         summary: bool = False, extra: str = "") -> bool:
    """Send to every channel. Returns True if at least one channel got everything.
    summary=True sends one combined message even on ntfy (for the digest); `extra` goes at its top."""
    header = f"🔔 {title} ({datetime.now():%d %b, %I:%M %p})" + (f"\n\n{extra}" if extra else "")
    if dry_run:
        print("\n" + "\n\n---\n\n".join(build_messages(jobs, header, 4000)) + "\n")
        return True
    delivered = False
    for name in channels:
        if name == "ntfy":
            try:
                delivered |= _ntfy(jobs, env, summary_title=title if summary else None, extra=extra)
            except requests.RequestException as e:
                log.error("ntfy send error: %s", e)
            continue
        if name not in CHANNELS:
            log.error("unknown channel '%s' (use ntfy, telegram or whatsapp)", name)
            continue
        sender, limit = CHANNELS[name]
        results = []
        for msg in build_messages(jobs, header, limit):
            try:
                results.append(sender(msg, env))
            except requests.RequestException as e:
                log.error("%s send error: %s", name, e)
                results.append(False)
            time.sleep(3)  # CallMeBot rejects rapid-fire messages
        delivered |= all(results)
    return delivered
