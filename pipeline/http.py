"""Minimal polite HTTP client: generic User-Agent, throttling, retries with
exponential backoff, and an optional on-disk cache so a day's run never hits
the same URL twice.

Standard library only (no `requests`) to keep dependencies minimal.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import random
import time
import urllib.error
import urllib.parse
import re
import urllib.request
from pathlib import Path
from typing import Any, Callable

USER_AGENT = "implied-dates-bot/0.1"  # generic; never put personal info here
RETRYABLE_STATUS = {429, 500, 502, 503, 504}


class FetchError(RuntimeError):
    pass


PERSONAL_KEYS = {"submitted_by", "proxy_wallet", "pseudonym", "name", "bio", "profile_image",
                 "profile_image_optimized", "transaction_hash"}


def _strip(obj: Any, keys: set[str]) -> Any:
    if isinstance(obj, dict):
        return {k: _strip(v, keys) for k, v in obj.items() if k not in keys}
    if isinstance(obj, list):
        return [_strip(v, keys) for v in obj]
    return obj


def sanitize(url: str, body: Any) -> Any:
    """Drop data we don't need that could identify people before anything is
    cached or returned. Polymarket's trade feed carries wallets/pseudonyms
    (keep only timestamp + price); Gamma metadata carries the market
    creator's wallet (`submitted_by`)."""
    if "data-api.polymarket.com" in url and isinstance(body, dict) and "data" in body:
        return {"data": [{"timestamp": t.get("timestamp"), "price": t.get("price")} for t in body.get("data") or []]}
    if "gamma-api.polymarket.com" in url:
        return _strip(body, {"submitted_by"})
    return body


class Client:
    """GET-only JSON client.

    cache_dir: responses are stored here and reused (a day's run never hits the
    same URL twice). offline=True turns the cache into a fixture store: a
    miss raises FetchError instead of touching the network (used by tests).
    """

    def __init__(
        self,
        cache_dir: Path | None = None,
        min_interval: float = 0.25,
        max_retries: int = 5,
        base_delay: float = 1.0,
        timeout: float = 30.0,
        offline: bool = False,
        sanitizer: Callable[[str, Any], Any] = sanitize,
    ) -> None:
        self.cache_dir = Path(cache_dir) if cache_dir else None
        self.offline = offline
        self.sanitizer = sanitizer
        self.min_interval = min_interval
        self.max_retries = max_retries
        self.base_delay = base_delay
        self.timeout = timeout
        self._last_request = 0.0
        self.requests_made = 0

    @staticmethod
    def build_url(url: str, params: dict[str, Any] | None = None) -> str:
        if not params:
            return url
        clean = {k: v for k, v in params.items() if v is not None}
        return f"{url}?{urllib.parse.urlencode(clean, doseq=True)}"

    def _cache_path(self, full_url: str) -> Path | None:
        if not self.cache_dir:
            return None
        parsed = urllib.parse.urlsplit(full_url)
        readable = re.sub(r"[^A-Za-z0-9]+", "-", parsed.netloc.split(".")[0] + parsed.path).strip("-")[:80]
        key = hashlib.sha256(full_url.encode()).hexdigest()[:12]
        return self.cache_dir / f"{readable}__{key}.json"

    def get_json(self, url: str, params: dict[str, Any] | None = None) -> Any:
        full_url = self.build_url(url, params)
        cache_path = self._cache_path(full_url)
        if cache_path and cache_path.exists():
            return json.loads(cache_path.read_text())["body"]
        if self.offline:
            raise FetchError(f"offline: no recorded response for {full_url}")

        last_err: Exception | None = None
        for attempt in range(self.max_retries + 1):
            wait = self.min_interval - (time.monotonic() - self._last_request)
            if wait > 0:
                time.sleep(wait)
            self._last_request = time.monotonic()
            req = urllib.request.Request(
                full_url, headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "application/json",
                    "Accept-Encoding": "gzip",
                }
            )
            try:
                self.requests_made += 1
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    raw = resp.read()
                    if resp.headers.get("Content-Encoding", "").lower() == "gzip":
                        raw = gzip.decompress(raw)
                    body = self.sanitizer(full_url, json.loads(raw.decode("utf-8")))
                if cache_path:
                    cache_path.parent.mkdir(parents=True, exist_ok=True)
                    cache_path.write_text(json.dumps({"url": full_url, "body": body}))
                return body
            except urllib.error.HTTPError as e:
                last_err = e
                if e.code not in RETRYABLE_STATUS:
                    raise FetchError(f"HTTP {e.code} for {full_url}") from e
            except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError) as e:
                last_err = e
            if attempt < self.max_retries:
                delay = self.base_delay * (2**attempt) + random.uniform(0, 0.5)
                time.sleep(delay)
        raise FetchError(f"giving up on {full_url}: {last_err}")
