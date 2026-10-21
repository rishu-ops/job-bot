"""Postgres access for the worker. The website (Prisma) owns the schema."""

import json
import logging
import os
from datetime import date, datetime, timezone

import psycopg
from psycopg.rows import dict_row

from .models import Job
from .keys import decrypt

log = logging.getLogger("jobbot.db")


def database_url() -> str:
    """Neon's direct address if set: the worker is one long-lived connection, and
    the pooled (PgBouncer) address doesn't keep session state between transactions."""
    return os.environ.get("DATABASE_URL_UNPOOLED") or os.environ["DATABASE_URL"]


def _now() -> datetime:
    return datetime.now(timezone.utc)


class PG:
    def __init__(self, url: str):
        self.conn = psycopg.connect(url, row_factory=dict_row, autocommit=False)

    def commit(self) -> None:
        self.conn.commit()

    def q(self, sql: str, *args) -> list[dict]:
        with self.conn.cursor() as cur:
            cur.execute(sql, args)
            return cur.fetchall() if cur.description else []

    # ------------------------------------------------------------ users

    def active_users(self) -> list[dict]:
        """Users with a saved, un-paused profile, plus their channels and Brave key."""
        users = self.q("""
            SELECT u.id, u.email, p.*
            FROM users u JOIN profiles p ON p.user_id = u.id
            WHERE NOT p.paused""")
        for u in users:
            u["channels"] = self.q(
                "SELECT type, config FROM notification_channels WHERE user_id = %s AND enabled", u["id"])
            # Search key for LinkedIn posts: Tavily preferred (free, no card), else Brave
            key = self.q("""SELECT provider, encrypted FROM api_keys WHERE user_id = %s
                            AND provider IN ('tavily', 'brave') ORDER BY provider = 'tavily' DESC LIMIT 1""", u["id"])
            u["search_provider"], u["search_key"] = (key[0]["provider"], None) if key else (None, None)
            try:
                u["search_key"] = decrypt(key[0]["encrypted"]) if key else None
            except Exception as e:  # wrong ENCRYPTION_KEY etc. — skip posts, keep the rest working
                log.error("can't decrypt %s key for %s: %s", u["search_provider"], u["email"], e)
        return users

    def company_boards(self) -> dict[str, dict[str, str]]:
        boards: dict[str, dict[str, str]] = {"greenhouse": {}, "lever": {}, "ashby": {}}
        for b in self.q("SELECT ats, slug, name FROM company_boards WHERE enabled"):
            boards.setdefault(b["ats"], {})[b["name"]] = b["slug"]
        return boards

    def mark_posts_run(self, user_id: str) -> None:
        self.q("UPDATE profiles SET posts_last_run_at = %s WHERE user_id = %s", _now(), user_id)

    def add_api_usage(self, user_id: str, provider: str, requests: int, remaining: str | None, limit: str | None):
        self.q("""
            INSERT INTO api_usage (user_id, provider, day, requests, last_remaining, last_limit)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (user_id, provider, day) DO UPDATE SET
              requests = api_usage.requests + EXCLUDED.requests,
              last_remaining = COALESCE(EXCLUDED.last_remaining, api_usage.last_remaining),
              last_limit = COALESCE(EXCLUDED.last_limit, api_usage.last_limit)""",
            user_id, provider, _now().date(), requests, remaining, limit)
        self.q("UPDATE api_keys SET last_used_at = %s WHERE user_id = %s AND provider = %s",
               _now(), user_id, provider)

    # ------------------------------------------------------------ shared job pool

    def upsert_job(self, job: Job) -> tuple[int, bool]:
        """Returns (job id, is_new). A known job gets its new link recorded and is
        checked for a repost (post date moved forward by a week or more)."""
        # Same fingerprint, or the same apply link already stored under another job
        row = self.q("""
            SELECT id, date_posted FROM jobs WHERE fingerprint = %s
            UNION ALL
            SELECT j.id, j.date_posted FROM job_links l JOIN jobs j ON j.id = l.job_id WHERE l.url = %s
            LIMIT 1""", job.fingerprint, job.url)
        if row:
            job_id, old = row[0]["id"], row[0]["date_posted"]
            reposted = bool(job.date_posted and old and (job.date_posted - old).days >= 7)
            self.q("""
                UPDATE jobs SET last_seen_at = %s, times_seen = times_seen + 1, reposts = reposts + %s,
                    date_posted = CASE WHEN %s THEN %s ELSE date_posted END,
                    emails = CASE WHEN emails = '' THEN %s ELSE emails END,
                    phones = CASE WHEN phones = '' THEN %s ELSE phones END
                WHERE id = %s""",
                _now(), int(reposted), reposted, job.date_posted, ", ".join(job.emails), ", ".join(job.phones), job_id)
            self.add_link(job_id, job.source, job.url)
            return job_id, False
        job_id = self.q("""
            INSERT INTO jobs (fingerprint, title, company, location, salary, date_posted, is_remote, job_type,
                              emails, phones, company_key, first_seen_at, last_seen_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
            job.fingerprint, job.title[:300], job.company[:200], job.location[:200], job.salary,
            job.date_posted, job.is_remote, job.job_type, ", ".join(job.emails), ", ".join(job.phones),
            job.fingerprint.split("|")[0], _now(), _now())[0]["id"]
        self.add_link(job_id, job.source, job.url)
        return job_id, True

    def add_link(self, job_id: int, source: str, url: str) -> None:
        self.q("INSERT INTO job_links (job_id, source, url) VALUES (%s, %s, %s) ON CONFLICT (url) DO NOTHING",
               job_id, source, url)

    def keep_description(self, job_id: int, description: str) -> None:
        self.q("UPDATE jobs SET description = %s WHERE id = %s AND description IS NULL", description, job_id)

    def company_reposts(self, company_key: str) -> int:
        return self.q("SELECT COALESCE(SUM(reposts), 0)::int AS n FROM jobs WHERE company_key = %s",
                      company_key)[0]["n"]

    # ------------------------------------------------------------ per-user matches

    def known_job_ids(self, user_id: str) -> set[int]:
        return {r["job_id"] for r in self.q("SELECT job_id FROM user_jobs WHERE user_id = %s", user_id)}

    def add_user_job(self, user_id: str, job_id: int, score: int, reason: str, flags: list[str], status: str):
        self.q("""
            INSERT INTO user_jobs (user_id, job_id, score, reason, flags, status)
            VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (user_id, job_id) DO NOTHING""",
            user_id, job_id, score, reason[:300], flags, status)

    def pending(self, user_id: str, min_score: int, limit: int) -> list[dict]:
        rows = self.q("""
            SELECT uj.id AS user_job_id, uj.score, uj.reason AS score_reason, uj.flags, j.*
            FROM user_jobs uj JOIN jobs j ON j.id = uj.job_id
            WHERE uj.user_id = %s AND uj.status = 'new' AND uj.score >= %s
            ORDER BY uj.score DESC, uj.created_at DESC LIMIT %s""", user_id, min_score, limit)
        return [self._for_alert(r) for r in rows]

    def recent_notified(self, user_id: str, since: datetime, limit: int) -> list[dict]:
        rows = self.q("""
            SELECT uj.id AS user_job_id, uj.score, uj.reason AS score_reason, uj.flags, j.*
            FROM user_jobs uj JOIN jobs j ON j.id = uj.job_id
            WHERE uj.user_id = %s AND uj.notified_at >= %s
            ORDER BY uj.score DESC LIMIT %s""", user_id, since, limit)
        return [self._for_alert(r) for r in rows]

    def _for_alert(self, r: dict) -> dict:
        """Shape a row like notify.py expects."""
        r["links"] = self.q("SELECT source, url FROM job_links WHERE job_id = %s ORDER BY id", r["id"])
        r["flags"] = "\n".join(r["flags"] or [])
        r["date_posted"] = r["date_posted"].isoformat() if isinstance(r["date_posted"], date) else r["date_posted"]
        return r

    def mark_notified(self, user_job_ids: list[int]) -> None:
        self.q("UPDATE user_jobs SET status = 'notified', notified_at = %s, updated_at = %s "
               "WHERE id = ANY(%s) AND status = 'new'", _now(), _now(), user_job_ids)

    # ------------------------------------------------------------ runs

    def start_run(self) -> int:
        return self.q("INSERT INTO runs (started_at) VALUES (%s) RETURNING id", _now())[0]["id"]

    def finish_run(self, run_id: int, fetched: int, new_jobs: int, sent: int, sources: dict) -> None:
        self.q("UPDATE runs SET finished_at = %s, fetched = %s, new_jobs = %s, sent = %s, sources = %s WHERE id = %s",
               _now(), fetched, new_jobs, sent, json.dumps(sources), run_id)
