"""Learn from a user's thumbs up / down on their matches (set on the website).

- "Not this company" skips that company's jobs from then on.
- New jobs that read like ones the user liked move up; like ones they turned down
  (wrong kind of job, too senior, other) move down. Location, salary and company
  reasons are about that one job, not its kind, so they don't count against similar jobs."""

from dataclasses import dataclass, field

import numpy as np

from . import semantic

# How far a near-copy of a liked / turned-down job moves, in score points
LIKE_BONUS, DISLIKE_PENALTY = 10, 20
# Similarity from which a job counts as "like that one" (near-copies are ~0.95)
_ALIKE_FROM, _ALIKE_FULL = 0.80, 0.95
_KIND_REASONS = {"wrong_role", "too_senior", "other", None}


@dataclass
class Taste:
    blocked_companies: set[str] = field(default_factory=set)
    liked: np.ndarray | None = None
    disliked: np.ndarray | None = None

    def adjust(self, job_vecs: np.ndarray | None) -> np.ndarray:
        """Score points to add to each job (rows of job_vecs) from the user's feedback."""
        n = 0 if job_vecs is None else len(job_vecs)
        out = np.zeros(n, dtype=np.float32)
        if not n:
            return out
        for vecs, points in ((self.liked, LIKE_BONUS), (self.disliked, -DISLIKE_PENALTY)):
            if vecs is not None and len(vecs):
                closest = (job_vecs @ vecs.T).max(axis=1)
                out += points * np.clip((closest - _ALIKE_FROM) / (_ALIKE_FULL - _ALIKE_FROM), 0, 1)
        return out


def taste(rows: list[dict]) -> Taste:
    """rows: the user's feedback with each job's company_key, title, company and description."""
    t = Taste(blocked_companies={r["company_key"] for r in rows if r["feedback"] == "down" and r["feedback_reason"] == "company"})
    liked = [r for r in rows if r["feedback"] == "up"]
    disliked = [r for r in rows if r["feedback"] == "down" and r["feedback_reason"] in _KIND_REASONS]
    texts = [semantic.job_text(r["title"], r["company"], r["description"]) for r in liked + disliked]
    vecs = semantic.embed(texts)
    if vecs is not None:
        t.liked, t.disliked = vecs[:len(liked)], vecs[len(liked):]
    return t
