"""Daily price history for one market, from each venue's public API (no auth).

  Kalshi      GET /series/{series}/markets/{ticker}/candlesticks      live tier
              GET /historical/markets/{ticker}/candlesticks           archived tier
              (markets settled before /historical/cutoff move to the archive)
  Polymarket  GET clob /prices-history?market={yes_token}&interval=max&fidelity=1440

Every observation is put on a *market day*: the UTC date of (timestamp - 6h).
A Kalshi daily candle ends at midnight US Eastern (04:00-05:00 UTC the next
day) and a Polymarket daily point is stamped about 00:00 UTC the next day, so
both land on the day whose close they describe.

Kalshi candles carry the closing best bid / best ask and the last trade, so
the daily price follows the live rule (midpoint if the spread is <= $0.10,
else the last trade). Polymarket's history is a single price per day (no
book), so it is used as a last-trade price.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from .fetch_kalshi import BASE as KALSHI
from .fetch_polymarket import CLOB
from .http import Client, FetchError

DAY_SHIFT = timedelta(hours=6)


@dataclass
class DayObs:
    day: date
    bid: float | None
    ask: float | None
    last: float | None
    volume: float  # cumulative volume traded up to and including this day (0 if unknown)


def market_day(ts: int | float) -> date:
    return (datetime.fromtimestamp(ts, tz=timezone.utc) - DAY_SHIFT).date()


def _f(x) -> float | None:
    if x is None or x == "":
        return None
    return float(x)


def _pick(d: dict | None, key: str) -> float | None:
    """Kalshi's live tier names fields `close_dollars`; the archive names them `close`."""
    if not d:
        return None
    v = d.get(f"{key}_dollars")
    return _f(v if v is not None else d.get(key))


def kalshi_cutoff(client: Client) -> datetime:
    r = client.get_json(f"{KALSHI}/historical/cutoff")
    return datetime.fromisoformat(r["market_settled_ts"].replace("Z", "+00:00"))


def parse_kalshi_candles(candles: list[dict]) -> list[DayObs]:
    out: list[DayObs] = []
    cum = 0.0
    last = None
    for c in sorted(candles, key=lambda c: c["end_period_ts"]):
        vol = _f(c.get("volume_fp") if c.get("volume_fp") is not None else c.get("volume")) or 0.0
        cum += vol
        price = c.get("price") or {}
        close = _pick(price, "close")
        if close is not None and vol > 0:
            last = close
        elif last is None:
            last = _pick(price, "previous")
        bid = _pick(c.get("yes_bid"), "close")
        ask = _pick(c.get("yes_ask"), "close")
        out.append(DayObs(market_day(c["end_period_ts"]), bid, ask, last if (last or 0) > 0 else None, cum))
    return _one_per_day(out)


def kalshi_history(client: Client, series: str, ticker: str, opened: datetime, closed: datetime,
                   archived: bool) -> list[DayObs]:
    """Daily candles from open to close (at most 5,000 periods per request, ~13 years)."""
    params = {"start_ts": int(opened.timestamp()) - 86400, "end_ts": int(closed.timestamp()) + 86400,
              "period_interval": 1440}
    live = f"{KALSHI}/series/{series}/markets/{ticker}/candlesticks"
    arch = f"{KALSHI}/historical/markets/{ticker}/candlesticks"
    first, second = (arch, live) if archived else (live, arch)
    try:
        candles = client.get_json(first, params).get("candlesticks") or []
    except FetchError:
        candles = []
    if not candles:  # the market moved tiers (or the guess was wrong)
        candles = client.get_json(second, params).get("candlesticks") or []
    return parse_kalshi_candles(candles)


def parse_pm_history(points: list[dict]) -> list[DayObs]:
    out = [DayObs(market_day(p["t"]), None, None, float(p["p"]), 0.0) for p in sorted(points, key=lambda p: p["t"])]
    return _one_per_day(out)


def pm_history(client: Client, token: str) -> list[DayObs]:
    r = client.get_json(f"{CLOB}/prices-history", {"market": token, "interval": "max", "fidelity": 1440})
    return parse_pm_history(r.get("history") or [])


def _one_per_day(obs: list[DayObs]) -> list[DayObs]:
    """Keep the last observation of each market day."""
    by_day: dict[date, DayObs] = {}
    for o in obs:
        by_day[o.day] = o
    return [by_day[d] for d in sorted(by_day)]


def as_of(obs: list[DayObs], day: date, max_carry_days: int) -> DayObs | None:
    """The latest observation on or before `day`, if it is no older than
    `max_carry_days` (candles skip days with no activity)."""
    lo, hi = 0, len(obs)
    while lo < hi:
        mid = (lo + hi) // 2
        if obs[mid].day <= day:
            lo = mid + 1
        else:
            hi = mid
    if lo == 0:
        return None
    o = obs[lo - 1]
    return o if (day - o.day).days <= max_carry_days else None
