"""Postgres access for the worker. The website (Prisma) owns the schema."""

import json
import logging
import os
from datetime import date, datetime, timedelta, timezone

import psycopg
from psycopg.rows import dict_row

from .models import Job
from .keypool import RETRY_AFTER, SearchKey
from .keys import decrypt

log = logging.getLogger("jobbot.db")


def database_url() -> str:
    """Neon's direct address if set: the worker is one long-lived connection, and
    the pooled (PgBouncer) address doesn't keep session state between transactions."""
    return os.environ.get("DATABASE_URL_UNPOOLED") or os.environ["DATABASE_URL"]


def _contact(contact_only: bool) -> str:
    """SQL condition for users who only want jobs with an HR email or phone (jobs table as `j`). Jobs abroad
    always pass: they have their own switch, and most are applied to on the job's page."""
    return " AND (j.emails <> '' OR j.phones <> '' OR j.abroad <> '')" if contact_only else ""


def _now() -> datetime:
    return datetime.now(timezone.utc)


class PG:
    def __init__(self, url: str):
        self.url = url
        self._conn: psycopg.Connection | None = None

    @property
    def conn(self) -> psycopg.Connection:
        """Opened on first use, and again after release()."""
        if self._conn is None or self._conn.closed:
            self._conn = psycopg.connect(self.url, row_factory=dict_row, autocommit=False)
        return self._conn

    def commit(self) -> None:
        self.conn.commit()

    def release(self) -> None:
        """Commit and disconnect before long network work. Neon suspends a database after
        5 idle minutes and drops open connections; the next query reconnects."""
        if self._conn is not None and not self._conn.closed:
            self._conn.commit()
            self._conn.close()
        self._conn = None

    def q(self, sql: str, *args) -> list[dict]:
        with self.conn.cursor() as cur:
            cur.execute(sql, args)
            return cur.fetchall() if cur.description else []

    # ------------------------------------------------------------ users

    def active_users(self) -> list[dict]:
        """Users with a saved, un-paused profile, plus their channels and Brave key."""
        users = self.q("""
            SELECT u.id, u.email, u.name, p.*
            FROM users u JOIN profiles p ON p.user_id = u.id
            WHERE NOT p.paused""")
        for u in users:
            u["channels"] = self.q(
                "SELECT type, config FROM notification_channels WHERE user_id = %s AND enabled", u["id"])
            # Search keys for hiring posts: loaded with search_keys() when the user's posts are due
            u["has_search_key"] = bool(self.q(
                "SELECT 1 FROM api_keys WHERE user_id = %s AND provider IN ('tavily', 'brave') AND enabled LIMIT 1", u["id"]))
            # Optional AI key for reviewing matches (jobbot/ai.py): the one saved last
            ai = self.q("""SELECT provider, encrypted, model FROM api_keys WHERE user_id = %s AND model IS NOT NULL
                           AND provider IN ('groq', 'gemini', 'openrouter', 'openai', 'anthropic')
                           ORDER BY created_at DESC LIMIT 1""", u["id"])
            u["ai"] = None
            if ai:
                try:
                    u["ai"] = {"provider": ai[0]["provider"], "model": ai[0]["model"], "key": decrypt(ai[0]["encrypted"])}
                except Exception as e:
                    log.error("can't decrypt %s key for %s: %s", ai[0]["provider"], u["email"], e)
        return users

    def company_boards(self) -> dict[str, dict[str, str]]:
        boards: dict[str, dict[str, str]] = {"greenhouse": {}, "lever": {}, "ashby": {}}
        for b in self.q("SELECT ats, slug, name FROM company_boards WHERE enabled"):
            boards.setdefault(b["ats"], {})[b["name"]] = b["slug"]
        return boards

    def search_keys(self, user_id: str) -> list[SearchKey]:
        """The user's search keys that are on, in their order, skipping ones set aside (used up or rejected)
        until their retry time. `budget` holds this month's searches so far; the caller turns it into this
        run's budget."""
        keys = []
        for k in self.q("""
                SELECT k.id, k.provider, k.encrypted, k.label, k.last4,
                       COALESCE((SELECT SUM(requests) FROM key_usage u WHERE u.key_id = k.id AND u.day >= %s), 0) AS used
                FROM api_keys k
                WHERE k.user_id = %s AND k.provider IN ('tavily', 'brave') AND k.enabled
                  AND (k.exhausted_until IS NULL OR k.exhausted_until <= %s)
                ORDER BY k.priority, k.id""", _now().date().replace(day=1), user_id, _now()):
            try:
                secret = decrypt(k["encrypted"])
            except Exception as e:  # wrong ENCRYPTION_KEY etc. — skip this key, keep the rest working
                log.error("can't decrypt search key %s: %s", k["id"], e)
                continue
            keys.append(SearchKey(id=k["id"], provider=k["provider"], secret=secret, label=k["label"],
                                  last4=k["last4"], budget=int(k["used"])))
        return keys

    def save_key_run(self, user_id: str, keys: list[SearchKey]) -> None:
        """What each key did this run: its searches (per key and per provider, for the usage pages), and
        keys that ran out or were rejected are set aside until RETRY_AFTER from now."""
        today, now = _now().date(), _now()
        with self.conn.cursor() as cur:
            for k in keys:
                used = k.requests + k.credits
                if used:
                    cur.execute("""INSERT INTO key_usage (key_id, day, requests) VALUES (%s, %s, %s)
                                   ON CONFLICT (key_id, day) DO UPDATE SET requests = key_usage.requests + EXCLUDED.requests""",
                                (k.id, today, used))
                if k.out:
                    cur.execute("""UPDATE api_keys SET exhausted_until = %s, last_error = %s, last_error_at = %s
                                   WHERE id = %s""", (now + RETRY_AFTER, k.out, now, k.id))
                elif used:
                    cur.execute("""UPDATE api_keys SET last_used_at = %s, exhausted_until = NULL, last_error = NULL
                                   WHERE id = %s""", (now, k.id))
        for provider in {k.provider for k in keys}:
            n = sum(k.requests + k.credits for k in keys if k.provider == provider)
            last = next((k for k in reversed(keys) if k.provider == provider and k.remaining), None)
            if n:
                self.add_api_usage(user_id, provider, n, last.remaining if last else None, last.limit if last else None)

    def post_search_stats(self, user_id: str) -> dict[str, dict]:
        """Lowercased search -> {runs, found, fresh, contacts, last_run_at}: how each LinkedIn post search did."""
        return {r["query"]: r for r in self.q(
            "SELECT query, runs, found, fresh, contacts, last_run_at FROM post_searches WHERE user_id = %s", user_id)}

    def record_post_searches(self, user_id: str, rows: list[tuple[str, int, int, int]]) -> None:
        """(search, posts found, posts new to us, new posts with an HR contact) for each search this run.
        After 20 runs the counts are halved, so what a search did lately counts most."""
        with self.conn.cursor() as cur:
            cur.executemany("""
                INSERT INTO post_searches AS p (user_id, query, runs, found, fresh, contacts, last_run_at)
                VALUES (%s, %s, 1, %s, %s, %s, %s)
                ON CONFLICT (user_id, query) DO UPDATE SET
                    runs = (CASE WHEN p.runs >= 20 THEN p.runs / 2 ELSE p.runs END) + 1,
                    found = (CASE WHEN p.runs >= 20 THEN p.found / 2 ELSE p.found END) + EXCLUDED.found,
                    fresh = (CASE WHEN p.runs >= 20 THEN p.fresh / 2 ELSE p.fresh END) + EXCLUDED.fresh,
                    contacts = (CASE WHEN p.runs >= 20 THEN p.contacts / 2 ELSE p.contacts END) + EXCLUDED.contacts,
                    last_run_at = EXCLUDED.last_run_at""",
                [(user_id, q.lower(), found, fresh, contacts, _now()) for q, found, fresh, contacts in rows])

    def mark_posts_run(self, user_id: str, cursor: int) -> None:
        self.q("UPDATE profiles SET posts_last_run_at = %s, posts_cursor = %s WHERE user_id = %s",
               _now(), cursor, user_id)

    def api_usage_this_month(self, user_id: str, provider: str) -> int:
        today = _now().date()
        rows = self.q("SELECT COALESCE(SUM(requests), 0) AS n FROM api_usage WHERE user_id = %s AND provider = %s "
                      "AND day >= %s", user_id, provider, today.replace(day=1))
        return int(rows[0]["n"])

    def api_usage_today(self, user_id: str, provider: str) -> int:
        rows = self.q("SELECT COALESCE(SUM(requests), 0) AS n FROM api_usage WHERE user_id = %s AND provider = %s "
                      "AND day = %s", user_id, provider, _now().date())
        return int(rows[0]["n"])

    def add_api_usage(self, user_id: str, provider: str, requests: int, remaining: str | None, limit: str | None):
        self.q("""
            INSERT INTO api_usage (user_id, provider, day, requests, last_remaining, last_limit)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (user_id, provider, day) DO UPDATE SET
              requests = api_usage.requests + EXCLUDED.requests,
              last_remaining = COALESCE(EXCLUDED.last_remaining, api_usage.last_remaining),
              last_limit = COALESCE(EXCLUDED.last_limit, api_usage.last_limit)""",
            user_id, provider, _now().date(), requests, remaining, limit)
        if provider not in ("tavily", "brave"):  # search keys are marked one by one in save_key_run
            self.q("UPDATE api_keys SET last_used_at = %s WHERE user_id = %s AND provider = %s",
                   _now(), user_id, provider)

    # ------------------------------------------------------------ shared job pool

    def upsert_jobs(self, jobs: list[Job]) -> list[tuple[int, bool]]:
        """(job id, is_new) for each job, in order. A known job (same fingerprint, or the
        same apply link stored under another job) gets its new link recorded and is
        checked for a repost (post date moved forward by a week or more).

        Done in a handful of batched queries: the worker runs far from the database,
        so one query per job would make a run take most of its time on round trips."""
        if not jobs:
            return []
        by_fp = {r["fingerprint"]: r for r in self.q(
            "SELECT id, fingerprint, date_posted FROM jobs WHERE fingerprint = ANY(%s)",
            list({j.fingerprint for j in jobs}))}
        by_url = {r["url"]: r for r in self.q(
            "SELECT l.url, j.id, j.date_posted FROM job_links l JOIN jobs j ON j.id = l.job_id WHERE l.url = ANY(%s)",
            list({j.url for j in jobs}))}

        # Walk the jobs in order, as if saving one at a time. Jobs new in this batch get
        # a placeholder ("new", n) until the insert returns their real id.
        fp_target: dict[str, int | tuple] = {fp: r["id"] for fp, r in by_fp.items()}
        url_target: dict[str, int | tuple] = {u: r["id"] for u, r in by_url.items()}
        posted: dict[int | tuple, date | None] = {r["id"]: r["date_posted"] for r in [*by_fp.values(), *by_url.values()]}
        inserts: list[Job] = []
        seen: dict[int | tuple, dict] = {}  # known job -> combined update
        links: dict[str, tuple[int | tuple, str]] = {}
        targets: list[tuple[int | tuple, bool]] = []
        for job in jobs:
            target = fp_target.get(job.fingerprint) or url_target.get(job.url)
            if target is None:
                target = ("new", len(inserts))
                inserts.append(job)
                fp_target[job.fingerprint] = target
                posted[target] = job.date_posted
                targets.append((target, True))
            else:
                old = posted.get(target)
                reposted = bool(job.date_posted and old and (job.date_posted - old).days >= 7)
                u = seen.setdefault(target, {"n": 0, "reposts": 0, "emails": "", "phones": ""})
                u["n"] += 1
                u["reposts"] += int(reposted)
                if reposted:
                    posted[target] = job.date_posted
                u["emails"] = u["emails"] or ", ".join(job.emails)
                u["phones"] = u["phones"] or ", ".join(job.phones)
                targets.append((target, False))
            url_target.setdefault(job.url, target)
            links.setdefault(job.url, (target, job.source))

        ids: dict[int | tuple, int] = {}

        def real(t: int | tuple) -> int:
            return t if isinstance(t, int) else ids[t]

        with self.conn.cursor() as cur:
            if inserts:
                now = _now()
                cur.executemany("""
                    INSERT INTO jobs (fingerprint, title, company, location, salary, date_posted, is_remote, job_type,
                                      emails, phones, abroad, company_key, first_seen_at, last_seen_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                    [(j.fingerprint, j.title[:300], j.company[:200], j.location[:200], j.salary, j.date_posted,
                      j.is_remote, j.job_type, ", ".join(j.emails), ", ".join(j.phones), j.abroad, j.fingerprint.split("|")[0],
                      now, now) for j in inserts], returning=True)
                for n in range(len(inserts)):
                    ids[("new", n)] = cur.fetchone()["id"]
                    cur.nextset()
            if seen:
                cur.executemany("""
                    UPDATE jobs SET last_seen_at = %s, times_seen = times_seen + %s, reposts = reposts + %s,
                        date_posted = CASE WHEN %s > 0 THEN %s ELSE date_posted END,
                        emails = CASE WHEN emails = '' THEN %s ELSE emails END,
                        phones = CASE WHEN phones = '' THEN %s ELSE phones END
                    WHERE id = %s""",
                    [(_now(), u["n"], u["reposts"], u["reposts"], posted[t], u["emails"], u["phones"], real(t))
                     for t, u in seen.items()])
            cur.executemany(
                "INSERT INTO job_links (job_id, source, url) VALUES (%s, %s, %s) ON CONFLICT (url) DO NOTHING",
                [(real(t), source, url) for url, (t, source) in links.items()])
        return [(real(t), is_new) for t, is_new in targets]

    def known_urls(self, urls: list[str]) -> set[str]:
        """Which of these links are stored already."""
        return {r["url"] for r in self.q("SELECT url FROM job_links WHERE url = ANY(%s)", list(set(urls)))}

    def posts_without_contact(self, days: int) -> list[dict]:
        """LinkedIn posts from the last `days` days with no email or phone yet (to read them in full)."""
        return self.q("""
            SELECT DISTINCT ON (j.id) j.id, j.title, j.company, j.location, j.is_remote, j.date_posted,
                   coalesce(j.description, '') AS description, l.url
            FROM jobs j JOIN job_links l ON l.job_id = j.id AND l.source = 'linkedin_post'
            WHERE j.emails = '' AND j.phones = '' AND j.first_seen_at >= %s
            ORDER BY j.id DESC""", _now() - timedelta(days=days))

    def set_contacts(self, rows: list[tuple[int, str, str, str | None, str | None]]) -> None:
        """(job id, emails, phones, full text, location) for jobs whose contacts were found or cleaned.
        None keeps the stored text / location. The text is only stored where one was kept already (matches)."""
        with self.conn.cursor() as cur:
            cur.executemany("""
                UPDATE jobs SET emails = %s, phones = %s,
                    description = CASE WHEN %s::text IS NOT NULL AND description IS NOT NULL THEN %s ELSE description END,
                    location = coalesce(%s, location)
                WHERE id = %s""", [(e, p, text, text, loc, job_id) for job_id, e, p, text, loc in rows])

    def jobs_with_emails(self) -> list[dict]:
        return self.q("SELECT id, emails, phones FROM jobs WHERE emails <> ''")

    def add_link(self, job_id: int, source: str, url: str) -> None:
        self.q("INSERT INTO job_links (job_id, source, url) VALUES (%s, %s, %s) ON CONFLICT (url) DO NOTHING",
               job_id, source, url)

    def keep_descriptions(self, rows: list[tuple[int, str]]) -> None:
        """(job id, description) for matched jobs; only fills ones that have none yet."""
        with self.conn.cursor() as cur:
            cur.executemany("UPDATE jobs SET description = %s WHERE id = %s AND description IS NULL",
                            [(d, job_id) for job_id, d in rows])

    def company_reposts(self, company_keys: list[str]) -> dict[str, int]:
        return {r["company_key"]: r["n"] for r in self.q(
            "SELECT company_key, COALESCE(SUM(reposts), 0)::int AS n FROM jobs WHERE company_key = ANY(%s) GROUP BY 1",
            list(set(company_keys)))}

    # ------------------------------------------------------------ per-user matches

    def known_job_ids(self, user_id: str) -> set[int]:
        return {r["job_id"] for r in self.q("SELECT job_id FROM user_jobs WHERE user_id = %s", user_id)}

    def add_user_jobs(self, user_id: str, rows: list[tuple[int, int, str, list[str], str, float | None]]) -> None:
        """(job id, score, reason, flags, status, resume similarity) for each newly scored job."""
        with self.conn.cursor() as cur:
            cur.executemany("""
                INSERT INTO user_jobs (user_id, job_id, score, reason, flags, status, similarity)
                VALUES (%s, %s, %s, %s, %s, %s, %s) ON CONFLICT (user_id, job_id) DO NOTHING""",
                [(user_id, job_id, score, reason[:300], flags, status, sim)
                 for job_id, score, reason, flags, status, sim in rows])

    def to_review(self, user_id: str, limit: int, contact_only: bool = False) -> list[dict]:
        """Best new matches from the last 2 days the AI hasn't reviewed yet."""
        return self.q(f"""
            SELECT uj.id, uj.score, j.title, j.company, j.location, j.description
            FROM user_jobs uj JOIN jobs j ON j.id = uj.job_id
            WHERE uj.user_id = %s AND uj.status = 'new' AND uj.ai_score IS NULL AND uj.created_at >= %s{_contact(contact_only)}
            ORDER BY uj.score DESC LIMIT %s""", user_id, _now() - timedelta(days=2), limit)

    def save_reviews(self, rows: list[tuple[int, int, dict, int, str]]) -> None:
        """(user job id, AI fit, verdict, new score, new status) for each reviewed job."""
        with self.conn.cursor() as cur:
            cur.executemany(
                "UPDATE user_jobs SET ai_score = %s, ai_verdict = %s, score = %s, status = %s, updated_at = %s "
                "WHERE id = %s AND status = 'new'",
                [(fit, json.dumps(verdict), score, status, _now(), uj_id) for uj_id, fit, verdict, score, status in rows])

    def feedback(self, user_id: str) -> list[dict]:
        """The user's thumbs up / down, with what each job was (for learn.py)."""
        return self.q("""
            SELECT uj.feedback, uj.feedback_reason, j.company_key, j.title, j.company, j.description
            FROM user_jobs uj JOIN jobs j ON j.id = uj.job_id
            WHERE uj.user_id = %s AND uj.feedback IS NOT NULL""", user_id)

    def pending(self, user_id: str, min_score: int, limit: int, contact_only: bool = False) -> list[dict]:
        """New matches not sent yet. Only from the last week: a job that waited longer (e.g. it got an HR
        email only later, or the user switched to all jobs) is stale news for a phone alert."""
        rows = self.q(f"""
            SELECT uj.id AS user_job_id, uj.score, uj.reason AS score_reason, uj.flags, j.*
            FROM user_jobs uj JOIN jobs j ON j.id = uj.job_id
            WHERE uj.user_id = %s AND uj.status = 'new' AND uj.score >= %s AND uj.created_at >= %s{_contact(contact_only)}
            ORDER BY uj.score DESC, uj.created_at DESC LIMIT %s""", user_id, min_score, _now() - timedelta(days=7), limit)
        return [self._for_alert(r) for r in rows]

    def recent_notified(self, user_id: str, since: datetime, limit: int, contact_only: bool = False) -> list[dict]:
        rows = self.q(f"""
            SELECT uj.id AS user_job_id, uj.score, uj.reason AS score_reason, uj.flags, j.*
            FROM user_jobs uj JOIN jobs j ON j.id = uj.job_id
            WHERE uj.user_id = %s AND uj.notified_at >= %s{_contact(contact_only)}
            ORDER BY uj.score DESC LIMIT %s""", user_id, since, limit)
        return [self._for_alert(r) for r in rows]

    def _for_alert(self, r: dict) -> dict:
        """Shape a row like notify.py expects."""
        r["links"] = self.q("SELECT source, url FROM job_links WHERE job_id = %s ORDER BY id", r["id"])
        r["flags"] = "\n".join(r["flags"] or [])
        r["date_posted"] = r["date_posted"].isoformat() if isinstance(r["date_posted"], date) else r["date_posted"]
        return r

    # ------------------------------------------------------------ emails to HR

    def mail_settings(self, user_id: str) -> dict | None:
        """Auto-send settings with the resume file, if the user turned auto-send on (for jobs at home, abroad
        or both) and is all set up. Jobs abroad also need their own email saved."""
        rows = self.q("""
            SELECT m.*, r.file_name AS resume_name, r.mime_type AS resume_mime, r.data AS resume_data
            FROM mail_settings m JOIN resume_files r ON r.user_id = m.user_id
            WHERE m.user_id = %s AND (m.auto_send OR (m.auto_send_abroad AND m.abroad_body IS NOT NULL)) AND m.from_email IS NOT NULL AND m.password_encrypted IS NOT NULL""",
            user_id)
        return rows[0] if rows else None

    def emailed_since(self, user_id: str, since: datetime) -> list[str]:
        """Addresses this user emailed since then (HR and startups), one entry per email."""
        return [r["emailed_to"] for r in self.q("""
            SELECT emailed_to FROM user_jobs WHERE user_id = %s AND emailed_at >= %s
            UNION ALL SELECT emailed_to FROM user_startups WHERE user_id = %s AND emailed_at >= %s""",
            user_id, since, user_id, since)]

    def emailed_jobs(self, user_id: str, since: datetime) -> list[dict]:
        """The emails sent to HR since then, newest first: title, company and the address (as `to`)."""
        return self.q("""
            SELECT j.title, j.company, uj.emailed_to AS to
            FROM user_jobs uj JOIN jobs j ON j.id = uj.job_id
            WHERE uj.user_id = %s AND uj.emailed_at >= %s ORDER BY uj.emailed_at DESC""", user_id, since)

    def to_email(self, user_id: str, min_score: int, since: datetime, limit: int,
                 home: bool = True, abroad: bool = False) -> list[dict]:
        """Recent matches worth emailing HR about: an HR email, no warnings, not handled yet. `home` / `abroad`:
        which jobs auto-send is on for; jobs abroad only if they say they're open to India."""
        return self.q("""
            SELECT uj.id AS user_job_id, j.title, j.company, j.location, j.description, j.emails, j.abroad
            FROM user_jobs uj JOIN jobs j ON j.id = uj.job_id
            WHERE uj.user_id = %s AND ((%s AND j.abroad = '') OR (%s AND j.abroad = 'open')) AND uj.status IN ('new', 'notified') AND uj.emailed_at IS NULL
              AND uj.score >= %s AND cardinality(uj.flags) = 0 AND j.emails <> '' AND uj.created_at >= %s
            ORDER BY uj.score DESC, uj.created_at DESC LIMIT %s""",
            user_id, home, abroad, min_score, since, limit)

    def mark_emailed(self, rows: list[tuple[int, str]]) -> None:
        """(user job id, address) for each email sent; the job counts as applied."""
        with self.conn.cursor() as cur:
            cur.executemany("""
                UPDATE user_jobs SET emailed_at = %s, emailed_to = %s, updated_at = %s,
                    status = CASE WHEN status IN ('new', 'notified') THEN 'applied' ELSE status END
                WHERE id = %s""", [(_now(), to, _now(), uj_id) for uj_id, to in rows])

    def mark_notified(self, user_job_ids: list[int]) -> None:
        self.q("UPDATE user_jobs SET status = 'notified', notified_at = %s, updated_at = %s "
               "WHERE id = ANY(%s) AND status = 'new'", _now(), _now(), user_job_ids)

    # ------------------------------------------------------------ startups (startups.py)

    def startups_stale(self, hours: float) -> bool:
        newest = self.q("SELECT max(listed_at) AS t FROM startups")[0]["t"]
        return newest is None or newest.replace(tzinfo=timezone.utc) < _now() - timedelta(hours=hours)

    def save_startups(self, rows: list[dict]) -> None:
        """Add or refresh the listed startups. One that left the list keeps its old listed_at and is no longer used."""
        with self.conn.cursor() as cur:
            cur.executemany("""
                INSERT INTO startups (slug, name, website, one_liner, description, tags, regions, team_size, batch, listed_at)
                VALUES (%(slug)s, %(name)s, %(website)s, %(one_liner)s, %(description)s, %(tags)s, %(regions)s, %(team_size)s, %(batch)s, %(now)s)
                ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, website = EXCLUDED.website, one_liner = EXCLUDED.one_liner,
                    description = EXCLUDED.description, tags = EXCLUDED.tags, regions = EXCLUDED.regions,
                    team_size = EXCLUDED.team_size, batch = EXCLUDED.batch, listed_at = EXCLUDED.listed_at""",
                [{**r, "now": _now()} for r in rows])

    # Still on the list: refreshed in the last week
    _LISTED = "listed_at > now() AT TIME ZONE 'UTC' - interval '7 days'"

    def startups_to_check(self, limit: int, days: int) -> list[dict]:
        """Never read first (fully remote ones before the others), then the ones read longest ago."""
        return self.q(f"""
            SELECT id, slug, name, website FROM startups WHERE {self._LISTED} AND (checked_at IS NULL OR checked_at < %s)
            ORDER BY checked_at NULLS FIRST, ('Fully Remote' = ANY(regions) OR 'India' = ANY(regions)) DESC, id DESC LIMIT %s""",
            _now() - timedelta(days=days), limit)

    def save_startup_checks(self, rows: list[tuple[int, dict]]) -> None:
        with self.conn.cursor() as cur:
            cur.executemany("UPDATE startups SET ats = %s, board = %s, email = %s, email_page = %s, checked_at = %s WHERE id = %s",
                            [(f["ats"], f["board"], f["email"], f["email_page"], _now(), i) for i, f in rows])

    def startups_with_board(self) -> list[dict]:
        return self.q(f"SELECT id, name, ats, board FROM startups WHERE board <> '' AND {self._LISTED}")

    def save_open_jobs(self, rows: dict[int, list[str]]) -> None:
        with self.conn.cursor() as cur:
            cur.executemany("UPDATE startups SET open_jobs = %s WHERE id = %s", [(titles, i) for i, titles in rows.items()])

    def startups_to_suggest(self, user_id: str) -> list[dict]:
        """Startups with an email that this user hasn't written to or skipped."""
        return self.q(f"""
            SELECT s.* FROM startups s WHERE s.email <> '' AND s.{self._LISTED}
              AND NOT EXISTS (SELECT 1 FROM user_startups us WHERE us.startup_id = s.id AND us.user_id = %s AND us.status <> 'suggested')""", user_id)

    def set_suggested_startups(self, user_id: str, rows: list[tuple[int, int, str]]) -> None:
        """(startup id, score, why): these become the user's suggestions. Sent and skipped ones stay as they are."""
        self.q("DELETE FROM user_startups WHERE user_id = %s AND status = 'suggested' AND NOT (startup_id = ANY(%s))",
               user_id, [i for i, *_ in rows])
        with self.conn.cursor() as cur:
            cur.executemany("""
                INSERT INTO user_startups (user_id, startup_id, score, reason, created_at) VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (user_id, startup_id) DO UPDATE SET score = EXCLUDED.score, reason = EXCLUDED.reason
                WHERE user_startups.status = 'suggested'""", [(user_id, i, score, why, _now()) for i, score, why in rows])

    # ------------------------------------------------------------ clean-up

    def purge_old_jobs(self, days: int = 30) -> int:
        """Delete jobs posted (or first seen) more than `days` ago: by then the application has closed.
        Their links and matches go with them. Kept: jobs any user applied to, interviewed for, got an
        offer for, emailed HR about or rated (their history, and what learn.py learns from)."""
        return self.q(f"""
            WITH gone AS (
              DELETE FROM jobs j
              WHERE COALESCE(j.date_posted, j.first_seen_at::date) < CURRENT_DATE - %s
                AND NOT EXISTS (SELECT 1 FROM user_jobs uj WHERE uj.job_id = j.id
                  AND (uj.status IN ('applied', 'interview', 'offer') OR uj.emailed_at IS NOT NULL OR uj.feedback IS NOT NULL))
              RETURNING 1)
            SELECT count(*)::int AS n FROM gone""", days)[0]["n"]

    # ------------------------------------------------------------ runs

    def start_run(self, kind: str = "search") -> int:
        return self.q("INSERT INTO runs (started_at, kind) VALUES (%s, %s) RETURNING id", _now(), kind)[0]["id"]

    def ran_within(self, kind: str, hours: float) -> datetime | None:
        """When a run of this kind ("search" / "digest") that finished started in the last `hours`, else None.
        A run that crashed doesn't count, so the backup timer can still do it."""
        rows = self.q("SELECT started_at FROM runs WHERE kind = %s AND finished_at IS NOT NULL AND started_at >= %s "
                      "ORDER BY started_at DESC LIMIT 1", kind, _now() - timedelta(hours=hours))
        return rows[0]["started_at"] if rows else None

    def finish_run(self, run_id: int, fetched: int, new_jobs: int, sent: int, sources: dict) -> None:
        self.q("UPDATE runs SET finished_at = %s, fetched = %s, new_jobs = %s, sent = %s, sources = %s WHERE id = %s",
               _now(), fetched, new_jobs, sent, json.dumps(sources), run_id)
