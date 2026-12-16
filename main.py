"""Job bot worker: search -> store -> score per user -> alert.

Users, their job profiles, notification channels and API keys come from the
website's database. Job sites are searched once for everyone; each user's
LinkedIn-post search uses their own Tavily or Brave key.

    python main.py                  one full run (what GitHub Actions runs 3 times a day)
    python main.py --dry-run        same, but print alerts instead of sending them
    python main.py --digest         send each user the top jobs of the last 24 hours
    python main.py --fix-contacts   drop junk HR emails, and read the last 2 weeks' contact-less posts in full

    --skip-if-ran-within HOURS      with a search or --digest: do nothing if one already finished in the last HOURS.
                                    GitHub's own (often hours late) schedule is only a backup for the outside timer
                                    that starts runs on time, so it passes this and never runs a second search.
    python main.py --import EMAIL   one-time: move profile.yaml + old jobs.db into the database
"""

import argparse
import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv

from jobbot import ai, collectors, learn, semantic
from jobbot import mailer, startups
from jobbot.collectors import (SITES, collect_shared, from_posts, plan_posts, post_queries, posts_budget,
                               read_full_posts, search_label)
from jobbot.keypool import KeyPool
from jobbot.config import ROOT, Role, Settings, settings_from_profile
from jobbot.keys import decrypt
from jobbot.models import Job, find_emails, find_phones
from jobbot.notify import emailed_lines, send, send_note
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
                   ashby=boards.get("ashby", {}), abroad=any(s.abroad for s in all_settings))


def posts_due(user: dict) -> bool:
    last = user["posts_last_run_at"]
    if last and last.tzinfo is None:  # Prisma's timestamp columns hold UTC without a zone
        last = last.replace(tzinfo=timezone.utc)
    return not last or datetime.now(timezone.utc) - last >= timedelta(hours=user["posts_every_hours"] - 1)


def match_for_user(pg: PG, user: dict, s: Settings, found: list[tuple[int, Job]]) -> int:
    """Score every job this user hasn't seen yet. Returns how many matched.

    Score = 70% keyword rules (title, skills, experience) + 30% how well the job reads like the
    user's resume (free embedding model), moved up or down by what they liked and turned down
    before, minus the warnings. Without the model it's the keyword rules alone, as before."""
    user_id = user["id"]
    known = pg.known_job_ids(user_id)
    unseen: dict[int, Job] = {}
    for job_id, job in found:  # first sighting wins, like scoring them one by one
        if job_id not in known:
            unseen.setdefault(job_id, job)
    reposts = pg.company_reposts([job.fingerprint.split("|")[0] for job in unseen.values()])
    taste = learn.taste(pg.feedback(user_id))
    rows, descriptions, candidates = [], [], []
    for job_id, job in unseen.items():
        company = job.fingerprint.split("|")[0]
        reason, flags = reject_reason(job, s), []
        if not reason and company in taste.blocked_companies:
            reason = "a company you said no to"
        if not reason:
            reason, flags = check(job, reposts.get(company, 0))
        if reason:
            rows.append((job_id, 0, reason, [], "rejected", None))
            continue
        points, why = score(job, s)
        candidates.append((job_id, job, points, why, flags))

    # The meaning match and the learned taste, for all candidates in one batch
    vecs = semantic.embed([semantic.profile_text(user)]
                          + [semantic.job_text(j.title, j.company, j.description) for _, j, *_ in candidates]) if candidates else None
    sims = vecs[1:] @ vecs[0] if vecs is not None else None
    moves = taste.adjust(vecs[1:] if vecs is not None else None)
    for i, (job_id, job, points, why, flags) in enumerate(candidates):
        sim = None
        if sims is not None:
            sim = float(sims[i])
            points = 0.7 * points + 0.3 * semantic.fit_points(sim) + float(moves[i])
        points = int(max(0, min(100, round(points - FLAG_PENALTY * len(flags)))))
        status = "new" if points >= s.min_score else "rejected"
        rows.append((job_id, points, why, flags, status, sim))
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


def already_ran(pg: PG, kind: str, hours: float | None) -> bool:
    if hours is None:
        return False
    started = pg.ran_within(kind, hours)
    pg.release()
    if started:
        log.info("a %s already ran at %s UTC (within %g h): nothing to do", kind, f"{started:%Y-%m-%d %H:%M}", hours)
    return bool(started)


def run(dry_run: bool, skip_within: float | None = None) -> None:
    pg = PG(database_url())
    if already_ran(pg, "search", skip_within):
        return
    users = pg.active_users()
    if not users:
        log.info("no users with a saved job profile — nothing to do")
        return
    run_id = pg.start_run("dry-run" if dry_run else "search")  # a dry run doesn't count as done
    purged = pg.purge_old_jobs()
    pg.commit()
    if purged:
        log.info("removed %d job(s) older than a month", purged)

    settings = {u["id"]: settings_from_profile(u) for u in users}
    boards = pg.company_boards()
    # Don't hold a connection through minutes of scraping: Neon drops it once the database goes idle
    pg.release()
    shared = collect_shared(merged_search(list(settings.values()), boards))
    if any(s.abroad for s in settings.values()):
        try:
            shared += startup_jobs(pg)
        except Exception as e:  # startups are extra: the other jobs must still go out
            log.exception("startups failed")
            collectors.record("yc_startup", error=e)
            pg.release()

    # Hiring posts: per user, on their own search keys and schedule
    posts: dict[str, list[Job]] = {}
    read: set[str] = set()  # posts opened in full this run (two users can find the same post)
    for u in users:
        s = settings[u["id"]]
        if s.posts_enabled and u["has_search_key"] and posts_due(u):
            try:
                posts[u["id"]] = search_posts(pg, u, s, read)
            except Exception:  # a post-search problem must never stop the jobs, scoring and alerts
                log.exception("%s: post search failed", u["email"])
                pg.release()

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
        # Jobs abroad only for who wants them. Others don't get them as "filtered out" either, so turning the
        # setting on later still brings this month's jobs.
        mine = [(i, j) for i, j in shared_found if settings[u["id"]].abroad or not j.abroad] + [pool[j.fingerprint] for j in posts.get(u["id"], [])]
        matched = match_for_user(pg, u, settings[u["id"]], mine)
        pg.commit()
        log.info("%s: %d new matches", u["email"], matched)
        if u["ai"]:
            try:
                review_matches(pg, u, settings[u["id"]])
            except Exception:  # the AI review is extra: a problem there must not stop alerts
                log.exception("%s: AI review failed", u["email"])
                pg.release()
        sent += notify_user(pg, u, settings[u["id"]], dry_run)
        if settings[u["id"]].abroad:
            try:
                suggest_startups(pg, u)
            except Exception:
                log.exception("%s: suggesting startups failed", u["email"])
                pg.release()
        try:
            emailed = email_hr(pg, u, dry_run)
        except Exception:  # a mail problem must not stop the other users' alerts
            log.exception("%s: emailing HR failed", u["email"])
            pg.release()
            emailed = []
        if emailed:
            names, env = channels_for(u)
            send_note(f"Emailed HR for {len(emailed)} job{'s' if len(emailed) > 1 else ''}",
                      emailed_lines(emailed) + ["Your resume was attached. Replies come to your inbox."], names, env, dry_run)

    pg.finish_run(run_id, len(shared), new_jobs, sent, collectors.stats)
    pg.commit()
    log.info("done: fetched=%d new=%d sent=%d", len(shared), new_jobs, sent)


def startup_jobs(pg: PG) -> list[Job]:
    """Keep the list of startups fresh, read some more of their websites, and collect the jobs on their boards."""
    if pg.startups_stale(hours=20):
        pg.save_startups(startups.listed())
        pg.commit()
    todo = pg.startups_to_check(startups.CHECKS_PER_RUN, startups.RECHECK_DAYS)
    pg.release()  # minutes of reading websites
    if todo:
        def check(s: dict) -> dict:
            try:
                return startups.check(s)
            except Exception as e:  # a broken website: try again next month
                log.info("website of %s failed: %s", s["name"], e)
                return {"ats": "", "board": "", "email": "", "email_page": ""}
        with ThreadPoolExecutor(10) as pool:
            found = list(pool.map(check, todo))
        pg.save_startup_checks([(s["id"], f) for s, f in zip(todo, found)])
        pg.commit()
        log.info("read %d startup websites: %d job boards, %d emails", len(todo), sum(bool(f["board"]) for f in found),
                 sum(bool(f["email"]) for f in found))
    boards = pg.startups_with_board()
    pg.release()
    jobs, open_jobs = startups.from_startups(boards)
    pg.save_open_jobs(open_jobs)
    pg.commit()
    collectors.record("yc_startup", jobs=len(jobs))
    log.info("yc_startup: %d jobs on %d boards", len(jobs), len(boards))
    return jobs


def suggest_startups(pg: PG, user: dict) -> None:
    """The best startups for the user to write to (Founders page), ranked again each run as more are read.
    They send each email themselves."""
    rows = startups.suggest(user, pg.startups_to_suggest(user["id"]))[:startups.MAX_SUGGESTED]
    pg.set_suggested_startups(user["id"], rows)
    pg.commit()
    log.info("%s: %d startups to write to", user["email"], len(rows))


def search_posts(pg: PG, user: dict, s: Settings, read: set[str]) -> list[Job]:
    """This user's hiring-post searches for this run: the most useful (site, phrase) searches (plan_posts),
    run on their search keys in their order. A key that runs out hands over to the next one, mid-run
    (keypool.py). Posts new to us are read in full; each search's counts are saved.
    `read`: posts already opened in full this run (by another user's searches)."""
    keys = pg.search_keys(user["id"])
    for k in keys:  # search_keys() put this month's use in .budget: turn it into this run's share
        k.budget = posts_budget(s.posts_every_hours, k.budget)
    pool = KeyPool(keys)
    # phrase by phrase, each on every chosen site: new searches get tried on all sites early, not site after site
    labels = {search_label(site, q): (site, q) for q in post_queries(s) for site in s.posts_sites if site in SITES}
    stats = pg.post_search_stats(user["id"])
    pg.release()
    batch = plan_posts(list(labels), stats, pool.budget)
    if not batch:
        log.warning("%s: no post searches left (every key used up, off or over this month's plan)", user["email"])
        collectors.record("linkedin_post", error="no search key left (used up, off or over the monthly plan)")
        return []

    found, ran, fresh = [], [], []
    try:
        found, ran = from_posts(s, [labels[b] for b in batch], pool)
        # Posts new to us and without a contact in the short search snippet: read the whole post
        fresh = [j for j in found if j.url not in read]
        known = pg.known_urls([j.url for j in fresh]) if fresh else set()
        pg.release()
        fresh = [j for j in fresh if j.url not in known]
        read.update(j.url for j in fresh)
        read_full_posts(fresh, s, pool)
    finally:  # whatever happened, keep what the keys did (usage, used-up keys) for the next run
        pg.save_key_run(user["id"], pool.keys)
        pg.commit()

    # per search: posts found, posts new to us, new posts with an HR contact (only searches that really ran)
    counts = {search_label(site, q): [0, 0, 0] for site, q in ran}
    new = {j.url for j in fresh}
    for j in found:
        if j.found_by in counts:
            c = counts[j.found_by]
            c[0] += 1
            c[1] += j.url in new
            c[2] += j.url in new and bool(j.emails or j.phones)
    pg.record_post_searches(user["id"], [(q, *c) for q, c in counts.items()])
    pg.mark_posts_run(user["id"], 0)
    pg.commit()
    best = sorted(((c[2], q) for q, c in counts.items() if c[2]), reverse=True)[:3]
    switched = [k.name for k in pool.keys if k.out]
    log.info("%s: %d of %d post searches ran, %d new posts, %d with a contact; best: %s%s", user["email"], len(ran),
             len(batch), len(fresh), sum(c[2] for c in counts.values()),
             ", ".join(f"'{q}' ({n})" for n, q in best) or "none",
             f"; set aside: {', '.join(switched)}" if switched else "")
    return found


def review_matches(pg: PG, user: dict, s: Settings) -> None:
    """With the user's own AI key: review their best new matches and blend the AI's fit into the score.
    Stays within the provider's daily limit (counted like the search keys)."""
    key = user["ai"]
    limits = ai.PROVIDERS[key["provider"]]
    used = pg.api_usage_today(user["id"], key["provider"])
    budget = min(limits["per_day"] - used, ai.MAX_PER_RUN)  # spread over the day's runs, and keep runs short
    if budget <= 0:
        return
    jobs = pg.to_review(user["id"], budget * ai.PER_REQUEST, s.contact_only)
    pg.release()
    if not jobs:
        return
    person = (f"{semantic.profile_text(user)} Wants jobs asking for at most {float(user['max_required_years']):g} years. "
              f"Cities: {', '.join(user['locations'])}. Work modes: {', '.join(s.work_modes)}."
              + (" Also wants remote jobs at companies abroad that hire people in India, contract or full-time; "
                 "for those the cities don't matter." if s.abroad else ""))
    verdicts, made = ai.review(key["provider"], key["key"], key["model"], person, jobs, budget)
    pg.add_api_usage(user["id"], key["provider"], made, None, None)
    rows = []
    for j in jobs:
        v = verdicts.get(j["id"])
        if v:
            score = round((1 - ai.WEIGHT) * j["score"] + ai.WEIGHT * v["fit"])
            rows.append((j["id"], v["fit"], v, score, "new" if score >= s.min_score else "rejected"))
    pg.save_reviews(rows)
    pg.commit()
    log.info("%s: AI reviewed %d job(s) in %d request(s) with %s", user["email"], len(rows), made, key["provider"])


def notify_user(pg: PG, user: dict, s: Settings, dry_run: bool) -> int:
    names, env = channels_for(user)
    pending = pg.pending(user["id"], s.min_score, s.max_jobs_per_alert, s.contact_only)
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


def email_hr(pg: PG, user: dict, dry_run: bool) -> list[dict]:
    """Auto-send: email the user's resume to HR for their best new matches, within their daily limit.
    Each HR address gets at most one email a month, so a company posting many jobs isn't spammed.
    Returns what was sent (title, company, to) for the note to the user's phone."""
    mail = pg.mail_settings(user["id"])
    if not mail:
        return []
    now = datetime.now(timezone.utc)
    recent = pg.emailed_since(user["id"], now - timedelta(days=30))
    today = len(pg.emailed_since(user["id"], now - timedelta(days=1)))
    room = mail["daily_limit"] - today
    if room <= 0:
        return []
    # Only jobs found in the last 3 days: turning auto-send on shouldn't email the whole backlog
    candidates = pg.to_email(user["id"], mail["auto_min_score"], now - timedelta(days=3), room * 3,
                             home=mail["auto_send"], abroad=mail["auto_send_abroad"])
    pg.release()

    name = mail["from_name"] or user["name"]
    skip = set(recent)
    picked: list[tuple[int, str, str, str]] = []
    jobs_by_id = {j["user_job_id"]: j for j in candidates}
    for job in candidates:
        to = mailer.pick_address(job["emails"], skip)
        if not to:
            continue
        skip.add(to)
        # Jobs abroad get their own email (remote from India, contract is fine, links to your work)
        subject, body = (mail["abroad_subject"], mail["abroad_body"]) if job["abroad"] else (mail["subject"], mail["body"])
        picked.append((job["user_job_id"], to, mailer.fill(subject, job, user, name, mail["from_email"]),
                       mailer.fill(body, job, user, name, mail["from_email"])))
        if len(picked) == room:
            break
    if not picked:
        return []
    if dry_run:
        for _, to, subject, body in picked:
            print(f"\n--- email to {to} (attached: {mail['resume_name']})\nSubject: {subject}\n\n{body}\n")
        return []

    try:
        password = decrypt(mail["password_encrypted"])
    except Exception as e:
        log.error("%s: can't decrypt the mailbox password: %s", user["email"], e)
        return []
    messages = [(uj_id, mailer.build(mail, to, subject, body)) for uj_id, to, subject, body in picked]
    sent_ids = set(mailer.send_all(mail, password, messages))
    pg.mark_emailed([(uj_id, to) for uj_id, to, _, _ in picked if uj_id in sent_ids])
    pg.commit()
    log.info("%s: emailed HR for %d job(s)", user["email"], len(sent_ids))
    return [{"title": jobs_by_id[uj_id]["title"], "company": jobs_by_id[uj_id]["company"], "to": to}
            for uj_id, to, _, _ in picked if uj_id in sent_ids]


def digest(dry_run: bool, skip_within: float | None = None) -> None:
    pg = PG(database_url())
    if already_ran(pg, "digest", skip_within):
        return
    run_id = pg.start_run("dry-run digest" if dry_run else "digest")  # a dry run doesn't count as done
    pg.commit()
    since = datetime.now(timezone.utc) - timedelta(days=1)
    for u in pg.active_users():
        names, env = channels_for(u)
        top = pg.recent_notified(u["id"], since, 10, u.get("job_focus") == "contact")
        emailed = pg.emailed_jobs(u["id"], since)
        extra = "\n".join([f"Emailed HR for {len(emailed)} job{'s' if len(emailed) > 1 else ''}:"] + emailed_lines(emailed)) if emailed else ""
        if (top or emailed) and (names or dry_run):
            send(top, names, env, "Daily digest — top jobs from the last 24h", dry_run=dry_run, summary=True, extra=extra)
    pg.finish_run(run_id, 0, 0, 0, {})
    pg.commit()


def fix_contacts(days: int = 14) -> None:
    """One-off clean-up: (1) drop the junk addresses the HR-email filter now skips (e.g. accommodations@)
    from stored jobs, (2) read the last `days` days' LinkedIn posts that have no contact in full."""
    pg = PG(database_url())
    cleaned = []
    for r in pg.jobs_with_emails():
        emails = ", ".join(find_emails(r["emails"].replace(",", " ")))
        if emails != r["emails"]:
            cleaned.append((r["id"], emails, r["phones"], None, None))
    pg.set_contacts(cleaned)
    pg.commit()
    log.info("removed junk HR emails from %d job(s)", len(cleaned))

    rows, users = pg.posts_without_contact(days), pg.active_users()
    if not rows or not users:
        pg.release()
        return
    # Tavily's page reader is only the fallback if LinkedIn blocks us: the first user with Tavily keys pays for it
    pool, owner = KeyPool([]), None
    for u in users:
        if keys := [k for k in pg.search_keys(u["id"]) if k.provider == "tavily"]:
            pool, owner = KeyPool(keys), u["id"]
            break
    pg.release()
    s = settings_from_profile(users[0])
    jobs = {r["id"]: Job(title=r["title"], company=r["company"], location=r["location"], url=r["url"],
                         source="linkedin_post", description=r["description"], date_posted=r["date_posted"],
                         is_remote=r["is_remote"]) for r in rows}
    try:
        found = read_full_posts(list(jobs.values()), s, pool, limit=len(jobs))
    finally:
        if owner:
            pg.save_key_run(owner, pool.keys)
    pg.set_contacts([(job_id, ", ".join(j.emails), ", ".join(j.phones), j.description, j.location[:200] or None)
                     for job_id, j in jobs.items() if j.emails or j.phones])
    pg.commit()
    log.info("read %d post(s) in full: %d now have an HR email or phone", len(jobs), found)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--dry-run", action="store_true", help="print alerts instead of sending")
    p.add_argument("--digest", action="store_true", help="send the daily digest")
    p.add_argument("--fix-contacts", action="store_true", help="clean junk HR emails and re-read recent posts in full")
    p.add_argument("--skip-if-ran-within", type=float, metavar="HOURS",
                   help="do nothing if the same kind of run (search / digest) already finished within HOURS")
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
        digest(args.dry_run, args.skip_if_ran_within)
    elif args.fix_contacts:
        fix_contacts()
    else:
        run(args.dry_run, args.skip_if_ran_within)
