"""The dataset is split by venue.

    data/                 Kalshi only: current.json, history/, backtest/  (the site reads this)
    data/polymarket/      Polymarket only, same layout (collected daily, not shown on the site)

An event config (events.yaml, backtest.yaml) can list ladders on both venues.
`for_platform` cuts it down to one venue's ladders, picks that venue's primary
ladder, and applies the event's per-venue text (`text: {kalshi: {...}}`), so
nothing from one venue leaks into the other's dataset.
"""
from __future__ import annotations

from pathlib import Path

PLATFORMS = ("kalshi", "polymarket")


def platform_of(key: str, ladder: dict) -> str:
    return ladder.get("platform") or key.split("_")[0]


def data_dir(root: Path, platform: str) -> Path:
    """Where one venue's dataset lives: Kalshi at the top of data/, others in a subfolder."""
    return root if platform == "kalshi" else root / platform


def for_platform(ev: dict, platform: str) -> dict | None:
    """The event with only `platform`'s ladders, or None if it has none there."""
    venues = {k: v for k, v in ev["venues"].items() if platform_of(k, v) == platform}
    if not venues:
        return None
    out = {k: v for k, v in ev.items() if k != "text"}
    out.update((ev.get("text") or {}).get(platform) or {})
    out["venues"] = venues
    if out.get("primary_venue") not in venues:
        out["primary_venue"] = next(iter(venues))
    return out
