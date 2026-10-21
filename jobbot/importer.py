"""One-time move from the single-user setup (profile.yaml, .env, data/jobs.db)
into the website's database for one user."""

import json
import logging
import os
import secrets
import sqlite3
from datetime import datetime, timezone

from .config import ROOT, load_settings
from .pgdb import PG, database_url

log = logging.getLogger("jobbot.import")


def import_user(email: str) -> None:
    pg = PG(database_url())
    s = load_settings()
    now = datetime.now(timezone.utc)

    # 1. The user. Google sign-in with the same email links to this account later.
    user = pg.q("SELECT id FROM users WHERE lower(email) = lower(%s)", email)
    if user:
        user_id = user[0]["id"]
    else:
        user_id = secrets.token_urlsafe(24)
        pg.q("INSERT INTO users (id, name, email, email_verified, created_at, updated_at) "
             "VALUES (%s, %s, %s, true, %s, %s)", user_id, email.split("@")[0], email, now, now)
        log.info("created user %s", email)

    # 2. Job profile
    roles = [{"search": r.search, "titleWords": r.title_words, "main": r.main, "freshersOnly": r.freshers_only}
             for r in s.roles]
    pg.q("""
        INSERT INTO profiles (user_id, roles, locations, skills, experience_years, max_required_years,
            exclude_words, min_score, max_jobs_per_alert, posts_enabled, posts_areas, posts_every_hours, updated_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (user_id) DO UPDATE SET roles = EXCLUDED.roles, locations = EXCLUDED.locations,
            skills = EXCLUDED.skills, experience_years = EXCLUDED.experience_years,
            max_required_years = EXCLUDED.max_required_years, exclude_words = EXCLUDED.exclude_words,
            min_score = EXCLUDED.min_score, max_jobs_per_alert = EXCLUDED.max_jobs_per_alert,
            posts_enabled = EXCLUDED.posts_enabled, posts_areas = EXCLUDED.posts_areas,
            posts_every_hours = EXCLUDED.posts_every_hours, updated_at = EXCLUDED.updated_at""",
        user_id, json.dumps(roles), s.locations, s.skills, s.experience_years, s.max_required_years,
        s.exclude_title_words, s.min_score, s.max_jobs_per_alert, s.posts_enabled, s.posts_areas,
        s.posts_every_hours, now)
    log.info("profile: %d job types, %d cities, %d skills", len(roles), len(s.locations), len(s.skills))

    # 3. ntfy topic (keeps the phone subscription working)
    topic = os.environ.get("NTFY_TOPIC")
    if topic:
        pg.q("""INSERT INTO notification_channels (user_id, type, config, enabled) VALUES (%s, 'ntfy', %s, true)
                ON CONFLICT (user_id, type) DO UPDATE SET config = EXCLUDED.config, enabled = true""",
             user_id, json.dumps({"topic": topic}))
        log.info("ntfy topic %s", topic)

    # 4. Company career pages (shared by all users)
    for ats, boards in (("greenhouse", s.greenhouse), ("lever", s.lever), ("ashby", s.ashby)):
        for name, slug in boards.items():
            pg.q("INSERT INTO company_boards (ats, slug, name) VALUES (%s, %s, %s) "
                 "ON CONFLICT (ats, slug) DO UPDATE SET name = EXCLUDED.name", ats, slug, name)
    log.info("company boards: %d", len(s.greenhouse) + len(s.lever) + len(s.ashby))

    # 5. Jobs already found/sent, so they're on the dashboard and never re-sent
    old = ROOT / "data" / "jobs.db"
    moved = 0
    if old.exists():
        lite = sqlite3.connect(old)
        lite.row_factory = sqlite3.Row
        rows = lite.execute("SELECT * FROM jobs WHERE status IN ('new', 'notified')").fetchall()
        for r in rows:
            keys = r.keys()
            job = pg.q("""
                INSERT INTO jobs (fingerprint, title, company, location, salary, description, date_posted,
                    is_remote, emails, phones, company_key, first_seen_at, last_seen_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (fingerprint) DO UPDATE SET fingerprint = EXCLUDED.fingerprint RETURNING id""",
                r["fingerprint"], r["title"], r["company"] or "", r["location"] or "", r["salary"] or "",
                r["description"], r["date_posted"], bool(r["is_remote"]),
                (r["emails"] if "emails" in keys else "") or "", (r["phones"] if "phones" in keys else "") or "",
                r["fingerprint"].split("|")[0], r["first_seen_at"], r["first_seen_at"])
            job_id = job[0]["id"]
            for link in lite.execute("SELECT source, url FROM job_links WHERE job_id = ?", (r["id"],)):
                pg.add_link(job_id, link["source"], link["url"])
            flags = [f for f in ((r["flags"] if "flags" in keys else "") or "").splitlines() if f]
            pg.q("""
                INSERT INTO user_jobs (user_id, job_id, score, reason, flags, status, notified_at, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT (user_id, job_id) DO NOTHING""",
                user_id, job_id, r["score"], r["score_reason"] or "", flags, r["status"],
                r["notified_at"], r["first_seen_at"], now)
            moved += 1
    log.info("moved %d jobs from data/jobs.db", moved)
    pg.commit()
    print(f"✅ Imported {email}. Sign in on the website with this email.")
