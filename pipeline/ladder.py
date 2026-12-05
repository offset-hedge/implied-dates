"""Ladder cleaning: per-market price selection, bucket -> cumulative conversion,
dropping expired points, and monotonicity (isotonic regression).

Everything here is pure (no I/O, no clock): `today` is always passed in.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, datetime

MAX_MID_SPREAD = 0.10  # use the bid/ask midpoint only if spread <= $0.10


@dataclass
class Quote:
    """One market's raw observation from a venue (after fetch, before math)."""

    venue: str  # ladder key in events.yaml, e.g. "kalshi", "polymarket"
    platform: str  # "kalshi" | "polymarket"
    market_id: str
    label: str
    deadline: date | None  # inclusive end-of-day; None only for the "beyond" bucket
    bid: float | None
    ask: float | None
    last: float | None  # last trade price (None if the market never traded)
    volume: float  # lifetime volume, venue-native units
    last_trade_time: datetime | None
    url: str
    status: str = "active"
    resolved_yes: bool = False
    beyond: bool = False  # exclusive-bucket ladders: "after the last date / never"


@dataclass
class Point:
    """A priced ladder point."""

    quote: Quote
    probability: float  # raw price used (0-1)
    price_method: str  # "midpoint" | "last_trade"
    spread: float | None
    price_age_hours: float | None  # 0 for live quotes; None if unknown
    cumulative: float | None = None  # B(deadline) before monotonicity fix
    adjusted: float | None = None  # B(deadline) after isotonic fix + clip


@dataclass
class Dropped:
    quote: Quote
    reason: str


@dataclass
class Curve:
    today: date
    points: list[tuple[date, float]]  # sorted (deadline, B), deadlines > today
    priced: list[Point] = field(default_factory=list)  # points used
    dropped: list[Dropped] = field(default_factory=list)
    shape: str = "cumulative"
    notes: list[str] = field(default_factory=list)

    @property
    def cap(self) -> date | None:
        return self.points[-1][0] if self.points else None


def choose_price(
    bid: float | None,
    ask: float | None,
    last: float | None,
    max_spread: float = MAX_MID_SPREAD,
) -> tuple[float | None, str | None, float | None]:
    """Return (price, method, spread).

    Midpoint of best bid/ask if both exist and spread <= max_spread; otherwise
    the last trade price; otherwise None (point is dropped).
    """
    spread = None
    if bid is not None and ask is not None:
        spread = round(ask - bid, 6)
        if 0 <= spread <= max_spread + 1e-9:
            return (bid + ask) / 2.0, "midpoint", spread
    if last is not None and last > 0:
        return float(last), "last_trade", spread
    return None, None, spread


def price_age_hours(method: str, last_trade_time: datetime | None, now: datetime) -> float | None:
    """Age of the price actually used. A midpoint is a live quote (age 0);
    a last-trade price is as old as the trade."""
    if method == "midpoint":
        return 0.0
    if last_trade_time is None:
        return None
    return max(0.0, (now - last_trade_time).total_seconds() / 3600.0)


def isotonic(values: list[float], weights: list[float] | None = None) -> list[float]:
    """Weighted pool-adjacent-violators: the closest non-decreasing sequence
    (weighted least squares)."""
    if weights is None:
        weights = [1.0] * len(values)
    blocks: list[list[float]] = []  # [sum(w*v), sum(w), count]
    for v, w in zip(values, weights):
        if w <= 0:
            raise ValueError("isotonic weights must be positive")
        blocks.append([v * w, w, 1])
        while len(blocks) > 1 and blocks[-2][0] / blocks[-2][1] > blocks[-1][0] / blocks[-1][1] + 1e-12:
            s, ww, c = blocks.pop()
            blocks[-1][0] += s
            blocks[-1][1] += ww
            blocks[-1][2] += c
    out: list[float] = []
    for s, ww, c in blocks:
        out.extend([s / ww] * int(c))
    return out


def volume_weight(volume: float) -> float:
    """Isotonic weight for a point: sqrt-dampened lifetime volume, floored at 1
    so zero-volume (quote-only) points still count."""
    return 1.0 + math.sqrt(max(0.0, volume or 0.0))


def price_quotes(
    quotes: list[Quote], now: datetime
) -> tuple[list[Point], list[Dropped]]:
    points, dropped = [], []
    for q in quotes:
        price, method, spread = choose_price(q.bid, q.ask, q.last)
        if price is None:
            dropped.append(Dropped(q, "no_price"))
            continue
        points.append(
            Point(
                quote=q,
                probability=min(1.0, max(0.0, price)),
                price_method=method,
                spread=spread,
                price_age_hours=price_age_hours(method, q.last_trade_time, now),
            )
        )
    return points, dropped


def build_curve(
    quotes: list[Quote],
    shape: str,
    today: date,
    now: datetime,
    weighted: bool = True,
) -> Curve:
    """Quotes -> cleaned cumulative curve B(d) = P(event by end of day d).

    shape="cumulative": each market is "X by deadline?"; prices used directly.
    shape="buckets": markets are mutually exclusive date buckets; the bucket
    whose `beyond` is true holds "after the last date / never".
    """
    if shape not in ("cumulative", "buckets"):
        raise ValueError(f"unknown ladder shape {shape!r}")
    priced, dropped = price_quotes(quotes, now)
    curve = Curve(today=today, points=[], shape=shape, dropped=dropped)

    # Expired points carry no information about the future. A deadline equal
    # to today has zero length at day resolution, so it is dropped too.
    live: list[Point] = []
    for p in priced:
        if not p.quote.beyond and p.quote.deadline is not None and p.quote.deadline <= today:
            curve.dropped.append(Dropped(p.quote, "past_deadline"))
        else:
            live.append(p)

    dated = sorted((p for p in live if not p.quote.beyond), key=lambda p: p.quote.deadline)
    beyond = [p for p in live if p.quote.beyond]

    if shape == "cumulative":
        for p in dated:
            p.cumulative = p.probability
    else:
        total = sum(p.probability for p in dated) + sum(p.probability for p in beyond)
        if beyond and total > 0:
            scale = 1.0 / total  # exhaustive set: normalize to sum to 1
        else:
            # No priced "beyond" bucket: we cannot know the remainder, so only
            # scale down if the buckets over-sum, and say so.
            scale = 1.0 / total if total > 1 else 1.0
            curve.notes.append("buckets_not_exhaustive")
        running = 0.0
        for p in dated:
            running += p.probability * scale
            p.cumulative = running

    if not dated:
        curve.priced = live
        return curve

    # Several markets with the same deadline (rare): treat as one point.
    by_deadline: dict[date, list[Point]] = {}
    for p in dated:
        by_deadline.setdefault(p.quote.deadline, []).append(p)
    deadlines = sorted(by_deadline)
    vals, wts = [], []
    for d in deadlines:
        group = by_deadline[d]
        ws = [volume_weight(p.quote.volume) if weighted else 1.0 for p in group]
        vals.append(sum(w * p.cumulative for w, p in zip(ws, group)) / sum(ws))
        wts.append(sum(ws))
    fixed = [min(1.0, max(0.0, v)) for v in isotonic(vals, wts)]
    if any(abs(a - b) > 1e-9 for a, b in zip(vals, fixed)):
        curve.notes.append("isotonic_adjusted")
    for d, b in zip(deadlines, fixed):
        for p in by_deadline[d]:
            p.adjusted = b
    curve.points = list(zip(deadlines, fixed))
    curve.priced = live
    return curve
