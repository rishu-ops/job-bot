"""Optional AI review of a user's best new matches, with their own key (added on the website's
API keys page). Without a key nothing here runs and matching works as before.

Groq, Google Gemini and OpenRouter have free plans; Claude and OpenAI are paid. Five jobs go in one
request, so the free daily limits go five times as far, and each job is reviewed once."""

import json
import logging
import re
import time

import requests

log = logging.getLogger("jobbot.ai")

# provider -> OpenAI-style chat endpoint (Claude uses the Anthropic SDK instead), requests per day we
# allow ourselves (under each free plan), and the pause between requests (per-minute limits)
PROVIDERS = {
    "groq": {"url": "https://api.groq.com/openai/v1/chat/completions", "per_day": 300, "pause": 2.5},
    "gemini": {"url": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "per_day": 150, "pause": 7.0},
    "openrouter": {"url": "https://openrouter.ai/api/v1/chat/completions", "per_day": 40, "pause": 3.5},
    "openai": {"url": "https://api.openai.com/v1/chat/completions", "per_day": 150, "pause": 1.0},
    "anthropic": {"url": None, "per_day": 150, "pause": 1.0},
}
NAMES = {"groq": "Groq", "gemini": "Gemini", "openrouter": "OpenRouter", "openai": "OpenAI", "anthropic": "Claude"}
PER_REQUEST = 5
# At most this many requests per user per run (50 jobs): keeps each run short on GitHub's minutes
MAX_PER_RUN = 10
# Share of the final score that comes from the AI's fit (the rest: keyword rules + meaning match)
WEIGHT = 0.5

_SYSTEM = """You screen job posts for one job seeker. For each job, judge how well it fits this person, as a \
recruiter would: the kind of work, the seniority and years it really asks for, and the must-have skills.

Return JSON: {"results": [{"id": <job id>, "fit": <0-100>, "years": <years of experience the job requires, \
or null>, "seniority": "intern" | "junior" | "mid" | "senior" | "lead" | "unknown", "missing": [<must-have \
skills or requirements this person lacks, at most 4>], "why": "<one plain sentence, at most 25 words, \
addressed to the person>"}]}, one entry per job, in any order.

fit: 85-100 a strong fit they should apply to; 60-84 worth a look; below 60 not a fit (wrong kind of work, \
far too senior, or missing several must-haves). A post that is not a job opening (an article, a course) is 0."""

_SCHEMA = {
    "type": "object",
    "properties": {"results": {"type": "array", "items": {
        "type": "object",
        "properties": {
            "id": {"type": "integer"},
            "fit": {"type": "integer"},
            "years": {"type": ["integer", "null"]},
            "seniority": {"type": "string", "enum": ["intern", "junior", "mid", "senior", "lead", "unknown"]},
            "missing": {"type": "array", "items": {"type": "string"}},
            "why": {"type": "string"},
        },
        "required": ["id", "fit", "years", "seniority", "missing", "why"],
        "additionalProperties": False,
    }}},
    "required": ["results"],
    "additionalProperties": False,
}


def _prompt(person: str, jobs: list[dict]) -> str:
    posts = "\n\n".join(
        f"<job id=\"{j['id']}\">\n{j['title']} at {j['company']} ({j['location'] or 'location not given'})\n"
        f"{(j['description'] or '')[:2500]}\n</job>" for j in jobs)
    return f"<person>\n{person}\n</person>\n\n{posts}"


def _parse(text: str) -> list[dict]:
    m = re.search(r"\{.*\}", text or "", re.S)  # some models wrap the JSON in prose or a code fence
    return json.loads(m.group(0)).get("results", []) if m else []


def _ask_openai_style(provider: str, key: str, model: str, prompt: str) -> list[dict]:
    r = requests.post(PROVIDERS[provider]["url"], timeout=90,
                      headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                      json={"model": model, "response_format": {"type": "json_object"},
                            "messages": [{"role": "system", "content": _SYSTEM}, {"role": "user", "content": prompt}]})
    if r.status_code == 429:
        raise RateLimited(r.text[:200])
    r.raise_for_status()
    return _parse(r.json()["choices"][0]["message"]["content"])


def _ask_claude(key: str, model: str, prompt: str) -> list[dict]:
    import anthropic
    client = anthropic.Anthropic(api_key=key)
    try:
        response = client.messages.create(
            model=model, max_tokens=16000, system=_SYSTEM,
            messages=[{"role": "user", "content": prompt}],
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": _SCHEMA}},
        )
    except anthropic.RateLimitError as e:
        raise RateLimited(str(e)) from e
    if response.stop_reason == "refusal":
        return []
    return _parse(next((b.text for b in response.content if b.type == "text"), ""))


class RateLimited(Exception):
    """The provider's limit for now is used up: stop for this run, try again next run."""


def review(provider: str, key: str, model: str, person: str, jobs: list[dict], budget: int) -> tuple[dict[int, dict], int]:
    """Verdicts by job id for up to `budget` requests' worth of jobs (PER_REQUEST each), and how many
    requests were made. jobs: dicts with id, title, company, location, description."""
    verdicts: dict[int, dict] = {}
    made = 0
    for start in range(0, len(jobs), PER_REQUEST):
        if made >= budget:
            break
        batch = jobs[start:start + PER_REQUEST]
        try:
            prompt = _prompt(person, batch)
            results = _ask_claude(key, model, prompt) if provider == "anthropic" else _ask_openai_style(provider, key, model, prompt)
        except RateLimited as e:
            log.warning("%s: rate limited, stopping for this run (%s)", provider, e)
            made += 1
            break
        except Exception as e:  # one bad batch shouldn't stop the run
            log.warning("%s: review failed: %s", provider, e)
            made += 1
            continue
        made += 1
        ids = {j["id"] for j in batch}
        for r in results:
            if isinstance(r, dict) and r.get("id") in ids and isinstance(r.get("fit"), (int, float)):
                verdicts[int(r["id"])] = {
                    "fit": int(max(0, min(100, r["fit"]))),
                    "years": r.get("years") if isinstance(r.get("years"), int) else None,
                    "seniority": str(r.get("seniority") or "unknown")[:20],
                    "missing": [str(x)[:60] for x in (r.get("missing") or [])][:4],
                    "why": str(r.get("why") or "")[:300],
                    "provider": NAMES.get(provider, provider),
                }
        time.sleep(PROVIDERS[provider]["pause"])
    return verdicts, made
