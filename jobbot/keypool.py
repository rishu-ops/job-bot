"""A user's search keys (Tavily, Brave), used in the user's order with automatic switching.

A user can save several keys per provider, e.g. Tavily keys from different accounts. For each search:
  * the first key that is on, not used up and still has budget this run does it;
  * when the provider says the key is used up (or rejects it), that key is set aside and the SAME search
    is run again on the next key, so a key running out in the middle of the searches loses nothing;
  * "too many requests right now" waits a moment and tries once more, then moves to the next key;
  * when no key is left, call() returns (None, None) and the caller stops searching: the rest of the
    worker run (jobs, scoring, alerts) goes on as normal.
Network trouble is not the key's fault: it's raised as usual, and the caller counts that one search as failed.

A key set aside is skipped for RETRY_AFTER, then tried again: free plans reset on different days, and a
"used up" answer costs nothing.
"""

import logging
import time
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Callable, TypeVar

log = logging.getLogger("jobbot.keys")
RETRY_AFTER = timedelta(hours=24)
T = TypeVar("T")


class KeyUsedUp(Exception):
    """The provider says this key's plan has no searches left."""


class KeyRejected(Exception):
    """The provider doesn't accept this key (deleted, mistyped, account closed)."""


class KeyBusy(Exception):
    """Too many requests right now: the key is fine, try again in a moment."""


@dataclass
class SearchKey:
    id: int
    provider: str
    secret: str = field(repr=False)
    label: str = ""
    last4: str = ""
    budget: int = 0           # searches it may make this run (its share of the day, within the month)
    requests: int = 0         # searches it made this run
    credits: int = 0          # other paid calls this run (Tavily's page reader)
    out: str | None = None    # why it was set aside this run: "used up" / "rejected"
    remaining: str | None = None  # the provider's own count, when it sends one (Brave)
    limit: str | None = None

    @property
    def name(self) -> str:
        return self.label or f"{self.provider.title()} ••••{self.last4}"


class KeyPool:
    def __init__(self, keys: list[SearchKey]):
        self.keys = keys  # in the user's order
        self._warned = False

    def usable(self, providers: set[str] | None = None, budget: bool = True) -> list[SearchKey]:
        return [k for k in self.keys if k.out is None and (not budget or k.requests < k.budget)
                and (providers is None or k.provider in providers)]

    @property
    def budget(self) -> int:
        """Searches all keys together may still make this run."""
        return sum(max(0, k.budget - k.requests) for k in self.usable())

    def call(self, fn: Callable[[SearchKey], T], providers: set[str] | None = None,
             budget: bool = True, cost: int = 1) -> tuple[T | None, SearchKey | None]:
        """fn(key) on the first usable key, moving to the next one when a key is used up, rejected or busy.
        `budget=False` for calls that aren't searches (the page reader); `cost`: credits such a call uses."""
        for k in self.usable(providers, budget):
            for attempt in (1, 2):
                try:
                    result = fn(k)
                except KeyBusy:
                    if attempt == 1:
                        time.sleep(2)
                        continue
                    log.info("%s is busy, trying the next key", k.name)
                    break
                except KeyUsedUp:
                    k.out = "used up"
                    log.warning("%s is used up, switching to the next key", k.name)
                    break
                except KeyRejected:
                    k.out = "rejected"
                    log.warning("%s was rejected by %s, switching to the next key", k.name, k.provider)
                    break
                if budget:
                    k.requests += 1
                else:
                    k.credits += cost
                return result, k
        if not self.usable(providers, budget) and not self._warned:
            self._warned = True
            log.warning("no search key left for this run (used up, rejected or out of this run's budget)")
        return None, None
