"""Free meaning-match between a user's resume and a job, with a small open-source embedding model
(FastEmbed, BAAI/bge-small-en-v1.5, about 65 MB, runs on the CPU, no API key).

If the model can't load (no network on first run, missing package) everything else keeps working:
callers get None and score with the keyword rules alone."""

import logging
import os
from functools import lru_cache

import numpy as np

from .config import ROOT

log = logging.getLogger("jobbot.semantic")

MODEL = "BAAI/bge-small-en-v1.5"
# Similarity this model gives an off-target job and a close fit, measured on real matches against a
# profile summary (range seen: 0.55 for an ML hiring article to 0.87 for a MERN job)
_UNRELATED, _CLOSE = 0.55, 0.82
_RESUME_WORDS = __import__("re").compile(
    r"\b(experience|education|skills|projects?|internship|university|college|b\.?tech|developer|engineer)\b", __import__("re").I)


@lru_cache(maxsize=1)
def _model():
    try:
        from fastembed import TextEmbedding
        return TextEmbedding(MODEL, cache_dir=os.environ.get("FASTEMBED_CACHE", str(ROOT / ".cache" / "fastembed")))
    except Exception as e:  # first run offline, package missing, ...
        log.warning("embedding model unavailable, scoring without it: %s", e)
        return None


def embed(texts: list[str]) -> np.ndarray | None:
    """One unit-length row per text, or None when the model isn't available."""
    model = _model()
    if model is None or not texts:
        return None
    vecs = np.array(list(model.embed(texts)), dtype=np.float32)
    return vecs / np.maximum(np.linalg.norm(vecs, axis=1, keepdims=True), 1e-9)


def job_text(title: str, company: str, description: str | None) -> str:
    return f"{title} at {company}. {(description or '')[:1500]}"


def looks_like_resume(text: str | None) -> bool:
    """Some uploads aren't resumes (a quotation, a cover page): don't match jobs against those."""
    return bool(text) and len(text) >= 500 and len(set(m.lower() for m in _RESUME_WORDS.findall(text))) >= 4


def profile_text(p: dict) -> str:
    """Who the user is, for matching: their job types, experience, skills and notes, which are always
    filled in, plus the start of their resume when it really is one."""
    roles = ", ".join(r.get("search", "") for r in p.get("roles") or [])
    skills = ", ".join(s.split("|")[0] for s in p.get("skills") or [])
    text = f"{roles} with {float(p.get('experience_years') or 0):g} years of experience. Skills: {skills}. {p.get('description') or ''}"
    if looks_like_resume(p.get("resume_text")):
        text += " " + p["resume_text"][:1500]
    return text


def fit_points(similarity: float) -> float:
    """0-100 from a cosine similarity: unrelated -> 0, a close fit -> 100."""
    return float(np.clip((similarity - _UNRELATED) / (_CLOSE - _UNRELATED), 0, 1) * 100)
