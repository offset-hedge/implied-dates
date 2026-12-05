"""The math: implied dates from a cleaned cumulative curve B(d).

B is piecewise-linear between ladder points, anchored at B(today) = 0, and
only defined up to the cap T = last deadline. Pure functions; `today` is
always injected.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date, timedelta


@dataclass
class Implied:
    today: date
    cap_date: date
    n_points: int
    expected_days: float  # E[min(tau, T)] - today, linear CDF
    expected_date: date
    hazard_expected_days: float  # same, piecewise-constant hazard
    hazard_expected_date: date
    median_days: float | None  # None => "after cap"
    median_date: date | None
    p25_days: float | None
    p25_date: date | None
    p75_days: float | None
    p75_date: date | None
    p_beyond_cap: float

    @property
    def mostly_capped(self) -> bool:
        return self.p_beyond_cap > 0.5


def days_to_date(today: date, days: float) -> date:
    """Round half up to a whole day (359.05 -> 359, 161.5 -> 162)."""
    return today + timedelta(days=math.floor(days + 0.5))


def _to_days(points: list[tuple[date, float]], today: date) -> list[tuple[float, float]]:
    """Anchor (0, 0) plus (days since today, B) for each point."""
    out = [(0.0, 0.0)]
    for d, b in points:
        t = float((d - today).days)
        if t <= 0:
            raise ValueError(f"point {d} is not after today {today}")
        out.append((t, b))
    return out


def truncate(points: list[tuple[date, float]], today: date, cap: date) -> list[tuple[date, float]]:
    """Cut a curve at an earlier (common) cap, linearly interpolating B(cap)
    from the neighbouring points (or from the B(today)=0 anchor)."""
    if not points or cap >= points[-1][0]:
        return list(points)
    if cap <= today:
        raise ValueError("cap must be after today")
    anchored = [(today, 0.0)] + list(points)
    out: list[tuple[date, float]] = []
    for (d0, b0), (d1, b1) in zip(anchored, anchored[1:]):
        if d1 < cap:
            out.append((d1, b1))
            continue
        if d1 == cap:
            out.append((d1, b1))
        else:
            frac = (cap - d0).days / (d1 - d0).days
            out.append((cap, b0 + frac * (b1 - b0)))
        break
    return out


def linear_expected_days(tb: list[tuple[float, float]]) -> float:
    """integral_0^T (1 - B(s)) ds by the trapezoid rule over the points."""
    total = 0.0
    for (t0, b0), (t1, b1) in zip(tb, tb[1:]):
        total += (t1 - t0) * ((1 - b0) + (1 - b1)) / 2.0
    return total


def hazard_expected_days(tb: list[tuple[float, float]]) -> float:
    """Same integral assuming a constant hazard (exponential survival) inside
    each segment: dt * (S_i - S_j) / ln(S_i / S_j).

    If S_j = 0 the constant-hazard limit is 0 (survival must collapse
    instantly), so that segment contributes nothing; nor does anything after.
    """
    total = 0.0
    for (t0, b0), (t1, b1) in zip(tb, tb[1:]):
        dt = t1 - t0
        s0, s1 = 1.0 - b0, 1.0 - b1
        if s0 <= 0:
            continue
        if s1 <= 0:
            continue  # limit of dt*(s0-s1)/ln(s0/s1) as s1 -> 0 is 0
        if abs(s0 - s1) < 1e-12:
            total += dt * s0
        else:
            total += dt * (s0 - s1) / math.log(s0 / s1)
    return total


def quantile_days(tb: list[tuple[float, float]], q: float) -> float | None:
    """First time B reaches q (linear interpolation); None if B(T) < q."""
    for (t0, b0), (t1, b1) in zip(tb, tb[1:]):
        if b0 < q <= b1:
            return t0 + (q - b0) / (b1 - b0) * (t1 - t0)
    return None


def compute(points: list[tuple[date, float]], today: date, cap: date | None = None) -> Implied | None:
    """All headline statistics for one venue's curve. Returns None for an
    empty ladder (event is skipped, not crashed)."""
    if not points:
        return None
    if cap is not None:
        points = truncate(points, today, cap)
    tb = _to_days(points, today)
    e = linear_expected_days(tb)
    h = hazard_expected_days(tb)
    med, p25, p75 = (quantile_days(tb, q) for q in (0.5, 0.25, 0.75))
    as_date = lambda x: None if x is None else days_to_date(today, x)  # noqa: E731
    return Implied(
        today=today,
        cap_date=points[-1][0],
        n_points=len(points),
        expected_days=e,
        expected_date=days_to_date(today, e),
        hazard_expected_days=h,
        hazard_expected_date=days_to_date(today, h),
        median_days=med,
        median_date=as_date(med),
        p25_days=p25,
        p25_date=as_date(p25),
        p75_days=p75,
        p75_date=as_date(p75),
        p_beyond_cap=max(0.0, 1.0 - points[-1][1]),
    )
