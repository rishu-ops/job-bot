# Job Radar

A personal job-hunting bot with a website. Anyone with a Google account can sign in and gets their own profile and alerts. Three times a day (9 AM, 3 PM, 9 PM IST) it searches
LinkedIn, Indeed, Naukri, Glassdoor, company career pages and (optionally)
LinkedIn hiring posts, scores each job against each user's profile, flags
fake/agency/old jobs, and sends the best matches to the user's phone.

```
web/  (Next.js website)                      Python worker (main.py)
 login · job profile · notifications   ←→     search once for everyone → shared job pool
 API keys & usage · jobs dashboard   Postgres  → score per user → alerts (ntfy)
```

## Running parts

| Part | How it runs | Where |
|---|---|---|
| Database | Docker (`docker compose up -d`), restarts by itself | `127.0.0.1:5433` |
| Website | systemd user service `job-radar-web` | http://localhost:3100 |
| Worker | GitHub Actions, started on time by cron-job.org: 9:00, 15:00, 21:00 IST | GitHub → Actions logs |
| Daily digest | systemd timer `job-bot-digest.timer`: 9:30 | |

```bash
systemctl --user status job-radar-web job-bot.timer   # is everything on?
systemctl --user list-timers job-bot*                 # next runs
./run.sh                                              # run a search right now
./run.sh --dry-run                                    # search, print alerts instead of sending
.venv/bin/python main.py --fix-contacts             # drop junk HR emails, re-read 2 weeks of posts in full
journalctl --user -u job-radar-web -f                 # website logs
```

## Runs on time (outside timer)

GitHub's own schedule often starts runs hours late, or skips them. So a free outside timer starts the
workflow at the right time, and GitHub's schedule is only a backup: it runs 20 minutes later and stops at
once if the search (or digest) already finished (`--skip-if-ran-within`).

1. **A GitHub token that can only start this workflow.** GitHub → Settings → Developer settings →
   Fine-grained tokens → Generate new token. Repository access: *Only select repositories* → `job-bot`.
   Permissions → Repository → **Actions: Read and write** (nothing else). Expiry: up to a year (renew it then).
2. **cron-job.org** (free): create an account, then two cron jobs, time zone **Asia/Kolkata**:
   - *Job Radar search*: every day at **9:00, 15:00, 21:00**
   - *Job Radar digest*: every day at **9:30**

   For both, under *Advanced*: method **POST**, URL
   `https://api.github.com/repos/rishu-ops/job-bot/actions/workflows/bot.yml/dispatches`, headers
   `Authorization: Bearer <the token>`, `Accept: application/vnd.github+json`,
   `X-GitHub-Api-Version: 2022-11-28`, and body `{"ref":"main","inputs":{"mode":"search"}}`
   (`"digest"` for the digest job). A working call answers **204**.
3. Check: GitHub → Actions shows a run started by *workflow_dispatch* at the minute you set.

## Configuration — one `.env` for everything

`job-bot/.env` is used by the worker, Prisma and the website (`web/.env.local` links to it).
`.env.example` lists every setting. The important ones:

- `DATABASE_URL`, `POSTGRES_PASSWORD` — generated; leave as they are
- `BETTER_AUTH_SECRET`, `ENCRYPTION_KEY` — generated. **Never change `ENCRYPTION_KEY`**,
  or the saved API keys can't be decrypted
- `ALLOWED_EMAILS` — optional. Empty = any Google account can sign in; set comma-separated emails to restrict it
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — Google sign-in, see below

### Set up Google sign-in (one time, free)

1. Open https://console.cloud.google.com → create a project (any name).
2. **APIs & Services → OAuth consent screen**: choose *External* and fill in the app name and your email.
   Then click **Publish app** (Audience → In production) so any Google account can sign in. While it
   stays in *Testing*, only the Gmails listed under *Test users* can.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**: type *Web application*.
   - Authorized JavaScript origin: `http://localhost:3100`
   - Authorized redirect URI: `http://localhost:3100/api/auth/callback/google`
4. Put the Client ID and Client secret into `.env`, then run `systemctl --user restart job-radar-web`.

## Website pages

- **Dashboard** — matches this week, applied/interview counts, jobs found per day, top matches, site health
- **Jobs** — every match with score, HR email/phone, ⚠️ warnings and apply links; set
  Applied / Interview / Offer / Not interested
- **Hiring posts** — “we're hiring” posts from LinkedIn, X, Instagram, Telegram and Facebook (pick under Search settings) that match, newest first: who posted, when, the post text,
  HR email/phone, a link to the post and *Email HR with my resume*; filter to the last 24 hours / 3 days / week
- **Job profile** — *what to find*: **only jobs with an HR contact** (email or phone; the rest are hidden
  everywhere and never sent) or **all jobs**; job types (main one, freshers-only), cities, skills, experience, skip words,
  alert settings, LinkedIn post search phrases
  **Remote jobs from abroad** (a switch): see below
- **Notifications** — turn on ntfy, scan the QR code with your phone, send a test
- **Email to HR** — connect your own mailbox (Gmail app password, or any SMTP server), write an email
  template, and send your resume to the HR email found in a job post. Each job with an HR email gets an
  *Email HR with my resume* button on the Jobs page (edit the email before sending; sending marks it Applied).
  Optional **auto-send**: after each search the worker emails HR for new matches above a score, with no ⚠️
  warnings, up to a daily limit and at most once a month per HR address
- **API keys & usage** — any number of Tavily / Brave search keys (also several from one provider, e.g. different
  accounts; checked, then stored encrypted). The bot uses them top to bottom; a key the provider says is used up is
  set aside for a day and the same search moves to the next key, so a key running out mid-run loses nothing
  (`jobbot/keypool.py`). Turn keys on/off and reorder them; searches per key this month; which job sites work

## Remote jobs from abroad

A switch under *Job profile*. With it on, each search also reads (all free, no keys):

| Source | What | Code |
|---|---|---|
| Hacker News | the newest monthly "Ask HN: Who is hiring?" thread; companies post themselves, often with an email | `jobbot/abroad.py` |
| We Work Remotely | its RSS feeds for full-stack, front-end and back-end jobs | `jobbot/abroad_sites.py` |
| Himalayas | its job API, per job type, for jobs open to India | `jobbot/abroad_sites.py` |
| YC startups | the Ashby / Greenhouse / Lever job boards of startups that hire remotely | `jobbot/startups.py` |

- Every job is marked **open** to people in India (says worldwide / anywhere / India), **closed** (only the US,
  Europe …: left out) or **unclear** (kept with a ⚠️ warning). A site's "anywhere" label is checked against the text.
- Cities and work mode don't apply, "contract" in the skip words is ignored, and these jobs show up even with *only
  jobs with an HR contact* on, because most are applied to on the job's page.
- They have their own email (*Email to HR → Jobs abroad*) and their own auto-send switch. Auto-send only goes out for
  **open** jobs whose post asks for applications by email, within the same daily limit.

**Founders page.** The worker takes the list of hiring YC companies from yc-oss.github.io and reads 80 of their own
websites per run (all of them in about 3 days, then once a month) for a job board link and an email they publish.
Addresses are never guessed. The 20 best small startups that can hire in India are suggested, with a draft email.
The user finishes and sends each one; the bot never does. At most 5 a day, and no address twice in 30 days.

**Replies.** Mark *Got a reply?* on a sent email or a job. *Email to HR → Sent* then shows applications, replies and
interviews per source.

Tests: `.venv/bin/python -m unittest discover tests`

## How matching works

Each job gets 0–100 points for each user:

| Part | Points | How |
|---|---|---|
| Title | 40 | title has a job type's title words (full 40 for the *main* type, 34 for others, 14 for a generic "Software Engineer") |
| Skills | 40 | how many of the user's skills appear in the job post |
| Experience | 20 | full points if the job asks for at most the user's experience |

A job is dropped if: its title or job type has a skip word, it asks for more than the allowed years,
it's outside the user's cities, or it asks for money (scam). For *freshers-only* job types, only
0–1 year or "fresher / entry level / junior" jobs are kept. Each ⚠️ warning (recruitment agency,
personal Gmail HR, post older than 14 days, very short post, company that keeps reposting) removes
8 points. Only jobs scoring at least the user's minimum get sent.

On top of those keyword points (all free):

- **Meaning match** (`jobbot/semantic.py`): a small open-source embedding model (FastEmbed,
  BAAI/bge-small-en-v1.5, ~65 MB, CPU, no key) compares each job with the user's profile (job types,
  skills, experience, notes, plus their resume when the upload really is one). The final score is 70%
  keyword points + 30% this. The model is cached between GitHub Actions runs; if it can't load, scoring
  falls back to the keyword points.
- **Learning from 👍 / 👎** (`jobbot/learn.py`): users rate matches on the Jobs page. "Not this company"
  skips that company from then on; new jobs that read like a liked job move up (+10), like a turned-down
  one (wrong kind of job, too senior) move down (−20).
- **Experience**: numbers next to "experience" win (the largest of them), company ages ("15 years ago")
  are ignored, and a stray 10+ beside a smaller figure is taken as a typo.

**Optional AI review** (`jobbot/ai.py`): a user can add their own key on *API keys & usage → AI review*:
Groq, Google Gemini or OpenRouter (free plans), or Claude / OpenAI (paid). After matching, the AI reads
the best new matches, five per request, within the provider's daily limit, and judges the real fit;
that's blended 50/50 into the score and its note shows in the job's details. The model is picked from
what the key can reach when it's saved.

## Developing

```bash
cd web
npm run dev -- -p 3101          # dev server (the service already uses 3100)
npx prisma migrate dev          # after editing prisma/schema.prisma
npm run build && systemctl --user restart job-radar-web   # deploy changes
```
For local testing without Google, set `AUTH_DEV_LOGIN=true` (only works in dev mode).

Python worker: `jobbot/collectors.py` (sources), `scoring.py`, `trust.py` (fake/old checks),
`notify.py`, `mailer.py` (emails to HR), `pgdb.py` (database). `profile.yaml` was the original single-user config; it was
imported once with `python main.py --import EMAIL` and is no longer read.

## Good to know

- Naukri sometimes blocks searches with a captcha; the other sites keep working, and the
  website's "Job sites" table shows it. Update the scraper with `.venv/bin/pip install -U python-jobspy`.
- The website service uses the Node.js from nvm (`~/.nvm/versions/node/v22.23.2`). If you switch
  Node versions, update `~/.config/systemd/user/job-radar-web.service`.
- LinkedIn posts use the user's Tavily key (1,000 free searches/month, no card) or, if no Tavily key, Brave.
  Each search phrase (`we are hiring {role} {city}`) is expanded for every job type and city and searched
  on `linkedin.com/posts` only, over the past week (posts take a few days to be indexed, so "past day"
  finds almost nothing). The worker spends at most ~30 searches a day per user (950 a month); when the
  phrases make more than fit in one run, runs take turns through them (`profiles.posts_cursor`).
  A post's "Location:" line, or a place abroad named in it, is used to filter out other cities.
