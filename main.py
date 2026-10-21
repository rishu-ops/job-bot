"""Job bot worker: search -> store -> score per user -> alert.

Users, their job profiles, notification channels and API keys come from the
website's database. Job sites are searched once for everyone; each user's
LinkedIn-post search uses their own Tavily or Brave key.

    python main.py                  one full run (what the timer calls every 6 hours)
    python main.py --dry-run        same, but print alerts instead of sending them
    python main.py --digest         send each user the top jobs of the last 24 hours
    python main.py --import EMAIL   one-time: move profile.yaml + old jobs.db into the database
"""

import argparse
import logging
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv

from jobbot import collectors
from jobbot.collectors import collect_shared, from_linkedin_posts
from jobbot.config import ROOT, Role, Settings, settings_from_profile
from jobbot.models import Job
from jobbot.notify import send
from jobbot.pgdb import PG, database_url
from jobbot.scoring import reject_reason, score
from jobbot.trust import FLAG_PENALTY, check

log = logging.getLogger("jobbot")


def merged_search(all_settings: list[Settings], boards: dict) -> Settings:
    """One search covering every user's job types and cities."""
    roles: dict[str, Role] = {}
    places: dict[str, str] = {}
    for s in all_settings:
        for r in s.roles:
            roles.setdefault(r.search.lower(), r)
        for p in s.locations:
            places.setdefault(p.lower(), p)
    return replace(all_settings[0], roles=list(roles.values()), locations=list(places.values()),
                   greenhouse=boards.get("greenhouse", {}), lever=boards.get("lever", {}),
                   ashby=boards.get("ashby", {}))


def posts_due(user: dict) -> bool:
    last = user["posts_last_run_at"]
    return not last or datetime.now(timezone.utc) - last >= timedelta(hours=user["posts_every_hours"] - 1)


def match_for_user(pg: PG, user_id: str, s: Settings, found: list[tuple[int, Job]]) -> int:
    """Score every job this user hasn't seen yet. Returns how many matched."""
    known = pg.known_job_ids(user_id)
    unseen: dict[int, Job] = {}
    for job_id, job in found:  # first sighting wins, like scoring them one by one
        if job_id not in known:
            unseen.setdefault(job_id, job)
    reposts = pg.company_reposts([job.fingerprint.split("|")[0] for job in unseen.values()])
    rows, descriptions = [], []
    for job_id, job in unseen.items():
        reason, flags = reject_reason(job, s), []
        if not reason:
            reason, flags = check(job, reposts.get(job.fingerprint.split("|")[0], 0))
        if reason:
            rows.append((job_id, 0, reason, [], "rejected"))
            continue
        points, why = score(job, s)
        points = max(0, points - FLAG_PENALTY * len(flags))
        status = "new" if points >= s.min_score else "rejected"
        rows.append((job_id, points, why, flags, status))
        if status == "new":
            descriptions.append((job_id, job.description))
    pg.add_user_jobs(user_id, rows)
    pg.keep_descriptions(descriptions)
    return len(descriptions)


def channels_for(user: dict) -> tuple[list[str], dict]:
    """Notify-module channel names + env for a user's enabled channels."""
    names, env = [], {}
    for ch in user["channels"]:
        if ch["type"] == "ntfy" and ch["config"].get("topic"):
            names.append("ntfy")
            env["NTFY_TOPIC"] = ch["config"]["topic"]
    return names, env


def run(dry_run: bool) -> None:
    pg = PG(database_url())
    users = pg.active_users()
    if not users:
        log.info("no users with a saved job profile — nothing to do")
        return
    run_id = pg.start_run()
    pg.commit()

    settings = {u["id"]: settings_from_profile(
        u, {"SEARCH_PROVIDER": u["search_provider"] or "", "SEARCH_API_KEY": u["search_key"] or ""}) for u in users}
    boards = pg.company_boards()
    # Never sit in an open transaction during network work: Neon ends sessions idle in one for 5 minutes
    pg.commit()
    shared = collect_shared(merged_search(list(settings.values()), boards))

    # LinkedIn posts: per user, on their own key and schedule
    posts: dict[str, list[Job]] = {}
    for u in users:
        s = settings[u["id"]]
        if s.posts_enabled and u["search_key"] and posts_due(u):
            usage: dict = {}
            posts[u["id"]] = from_linkedin_posts(s, usage)
            pg.add_api_usage(u["id"], u["search_provider"], usage.get("requests", 0),
                             usage.get("remaining"), usage.get("limit"))
            pg.mark_posts_run(u["id"])
            pg.commit()

    # Shared pool: every job once, with all its links
    pool: dict[str, tuple[int, Job]] = {}
    new_jobs = 0
    everything = shared + [j for js in posts.values() for j in js]
    for job, (job_id, is_new) in zip(everything, pg.upsert_jobs(everything)):
        new_jobs += is_new
        pool.setdefault(job.fingerprint, (job_id, job))
    pg.commit()
    shared_found = [pool[f] for f in dict.fromkeys(j.fingerprint for j in shared)]
    log.info("fetched %d jobs (%d new to the pool)", len(shared), new_jobs)

    sent = 0
    for u in users:
        mine = shared_found + [pool[j.fingerprint] for j in posts.get(u["id"], [])]
        matched = match_for_user(pg, u["id"], settings[u["id"]], mine)
        pg.commit()
        log.info("%s: %d new matches", u["email"], matched)
        sent += notify_user(pg, u, settings[u["id"]], dry_run)

    pg.finish_run(run_id, len(shared), new_jobs, sent, collectors.stats)
    pg.commit()
    log.info("done: fetched=%d new=%d sent=%d", len(shared), new_jobs, sent)


def notify_user(pg: PG, user: dict, s: Settings, dry_run: bool) -> int:
    names, env = channels_for(user)
    pending = pg.pending(user["id"], s.min_score, s.max_jobs_per_alert)
    if not pending:
        return 0
    if not names and not dry_run:
        log.info("%s has no notification channel — jobs stay on the dashboard", user["email"])
        return 0
    title = f"{len(pending)} new job{'s' if len(pending) > 1 else ''} for you"
    if send(pending, names, env, title, dry_run=dry_run) and not dry_run:
        pg.mark_notified([j["user_job_id"] for j in pending])
        pg.commit()
        return len(pending)
    return 0


def digest(dry_run: bool) -> None:
    pg = PG(database_url())
    since = datetime.now(timezone.utc) - timedelta(days=1)
    for u in pg.active_users():
        names, env = channels_for(u)
        top = pg.recent_notified(u["id"], since, 10)
        if top and (names or dry_run):
            send(top, names, env, "Daily digest — top jobs from the last 24h", dry_run=dry_run, summary=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--dry-run", action="store_true", help="print alerts instead of sending")
    p.add_argument("--digest", action="store_true", help="send the daily digest")
    p.add_argument("--import", dest="import_email", metavar="EMAIL",
                   help="one-time import of profile.yaml and data/jobs.db for this user")
    args = p.parse_args()

    load_dotenv(ROOT / ".env")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s",
                        datefmt="%Y-%m-%d %H:%M:%S")
    if args.import_email:
        from jobbot.importer import import_user
        import_user(args.import_email)
    elif args.digest:
        digest(args.dry_run)
    else:
        run(args.dry_run)
