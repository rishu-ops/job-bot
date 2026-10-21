"""Turn jobs into messages and send them to WhatsApp / Telegram / the console."""

import logging
import time
from datetime import datetime

import requests

log = logging.getLogger("jobbot.notify")

SOURCE_NAMES = {"linkedin": "LinkedIn", "indeed": "Indeed", "naukri": "Naukri", "glassdoor": "Glassdoor",
                "google": "Google Jobs", "greenhouse": "Company site", "lever": "Company site",
                "ashby": "Company site", "linkedin_post": "LinkedIn post"}


def _contact_lines(job: dict) -> list[str]:
    lines = []
    if job.get("emails"):
        lines.append(f"📧 HR: {job['emails']}")
    if job.get("phones"):
        lines.append(f"📞 {job['phones']}")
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


def _ntfy(jobs: list[dict], env: dict, summary_title: str | None = None) -> bool:
    """One phone notification per job (tap opens the apply link), or with
    summary_title one notification listing them all (used for the digest)."""
    topic = env.get("NTFY_TOPIC")
    if not topic:
        log.error("ntfy: set NTFY_TOPIC in .env")
        return False
    server = env.get("NTFY_SERVER", "https://ntfy.sh")
    if summary_title:
        body = "\n\n".join(format_job(i, j).replace("*", "") for i, j in enumerate(jobs, 1))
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
        # ntfy shows max 3 buttons: apply links first, then "Email HR"
        buttons = [{"action": "view", "label": f"Apply · {SOURCE_NAMES.get(l['source'], l['source'])}",
                    "url": l["url"], "clear": False} for l in job["links"][:3]]
        if job.get("emails"):
            buttons = buttons[:2] + [{"action": "view", "label": "Email HR",
                                      "url": "mailto:" + job["emails"].split(",")[0].strip(), "clear": False}]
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


CHANNELS = {"whatsapp": (_whatsapp, 1500), "telegram": (_telegram, 4000)}


def send(jobs: list[dict], channels: list[str], env: dict, title: str, dry_run: bool = False,
         summary: bool = False) -> bool:
    """Send to every channel. Returns True if at least one channel got everything.
    summary=True sends one combined message even on ntfy (for the digest)."""
    header = f"🔔 {title} ({datetime.now():%d %b, %I:%M %p})"
    if dry_run:
        print("\n" + "\n\n---\n\n".join(build_messages(jobs, header, 4000)) + "\n")
        return True
    delivered = False
    for name in channels:
        if name == "ntfy":
            try:
                delivered |= _ntfy(jobs, env, summary_title=title if summary else None)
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
