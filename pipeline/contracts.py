"""Paper timing futures: one listed contract per event, for simulated trading only.

A contract on event E with cap T settles at S = min(event date, T). It is quoted
as a date: the mark is today + E[min(tau, T) - today] from the headline curve,
the same capped implied date as the headline (identical on the day it lists).
Paper P&L is $1 per day per contract: buying gains when S is later than the
entry date, selling gains when S is earlier. On the exchange (supabase/) each
contract is fully collateralized over [listed_on, cap]: a buy at P puts up
P - listed_on, a sell puts up cap - P.

Buy ("later") and sell ("earlier") prices come from the same curve rebuilt with
executable quotes instead of midpoints. Betting later means selling "by date"
Yes contracts (at the bid) and, for bucket ladders, buying the "beyond" bucket
(at the ask); betting earlier is the reverse. Where a quote's spread is too wide
for a midpoint, the side curves use the same last-trade fallback as the mark.

Registry (data/contracts.json): every contract ever listed. One open contract per
event; when it settles and the event is still active, the next one lists with
the headline curve's current cap.

Settlement:
  - events.yaml `resolved: YYYY-MM-DD` (reviewed by hand): min(that date, cap).
    Overrides any automatic settlement.
  - a ladder market resolves Yes: min(first run that saw it, that market's
    deadline, cap). The run is daily, so this is within about a day of the
    venue's resolution.
  - today >= cap without a Yes: cap (min(tau, T) = T whether or not it happens on T).
Paper money only: no deposits, withdrawals or prizes. pipeline/exchange_sync.py
pushes the registry to the exchange each day (house quotes, marks, settlement).
"""
from __future__ import annotations

import json
from dataclasses import replace
from datetime import date
from pathlib import Path

from .implied import compute, days_to_date
from .ladder import MAX_MID_SPREAD, Quote

DOLLARS_PER_DAY = 1  # paper P&L per contract per day of settlement difference
SIDES = ("later", "earlier")


def symbol(event_id: str, cap: date) -> str:
    """OPENAI-IPO-27SEP30: event id plus the cap (YYMONDD)."""
    return f"{event_id.upper()}-{cap.strftime('%y%b%d').upper()}"


def side_quotes(quotes: list[Quote], side: str) -> list[Quote]:
    """Copies of the quotes priced at the bid or ask instead of the midpoint.

    "later": dated markets at the bid, the beyond bucket at the ask.
    "earlier": dated markets at the ask, the beyond bucket at the bid.
    A quote with no two-sided market, or a spread too wide for a midpoint,
    is left as is (so it takes the same last-trade fallback as the mark).
    """
    if side not in SIDES:
        raise ValueError(f"unknown side {side!r}")
    out = []
    for q in quotes:
        if q.bid is None or q.ask is None or not (0 <= q.ask - q.bid <= MAX_MID_SPREAD + 1e-9):
            out.append(q)
            continue
        low = (side == "later") != q.beyond  # later: dated at bid; beyond at ask
        px = q.bid if low else q.ask
        out.append(replace(q, bid=px, ask=px))
    return out


def capped_expected_days(points: list[tuple[date, float]], today: date, cap: date) -> tuple[float, bool] | None:
    """E[min(tau, cap)] - today in days, and whether the curve had to be extended.

    If the curve stops before the contract's cap (a venue delisted its last
    market, or the headline moved to a shorter ladder), B is held flat from the
    last point to the cap: no extra chance of the event in the gap, which is the
    latest date the data allows. Such marks are flagged `extrapolated`."""
    pts = [(d, b) for d, b in points if d > today]
    if not pts or cap <= today:
        return None
    extended = pts[-1][0] < cap
    if extended:
        pts.append((cap, pts[-1][1]))
    res = compute(pts, today, cap=cap)
    return res.expected_days, extended


def load(path: Path) -> list[dict]:
    return json.loads(path.read_text()) if path.exists() else []


def save(path: Path, registry: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(registry, indent=1) + "\n")


def _settle(c: dict, today: date, when: date, reason: str) -> None:
    c.update(status="settled", settled_on=today.isoformat(), settlement_date=when.isoformat(),
             settlement_reason=reason, tradeable=False)


def update(registry: list[dict], ev: dict, entry: dict, sides: dict[str, list[tuple[date, float]]] | None,
           today: date, stale: bool = False) -> dict | None:
    """Settle, list and mark this event's contract in place; return the block
    for current.json (the open contract, else the latest settled one)."""
    mine = [c for c in registry if c["event_id"] == ev["id"]]
    manual = ev.get("resolved") if isinstance(ev.get("resolved"), date) else None

    # Settlement. A reviewed event date re-settles every contract listed before it.
    if manual:
        for c in mine:
            if date.fromisoformat(c["listed_on"]) <= manual:
                _settle(c, today if c["status"] == "open" else date.fromisoformat(c["settled_on"]),
                        min(manual, date.fromisoformat(c["cap"])), "event_date_reviewed")
    for c in mine:
        if c["status"] != "open":
            continue
        cap = date.fromisoformat(c["cap"])
        if entry.get("status") == "resolved":
            by = entry.get("resolved_by_deadline")
            when = min(today, cap, date.fromisoformat(by) if by else today)
            _settle(c, today, when, "event_resolved")
        elif today >= cap:
            _settle(c, today, cap, "cap_reached")

    # Listing: the event is active and has no open contract.
    h = entry.get("headline")
    if entry.get("status") == "active" and h and not manual and not any(c["status"] == "open" for c in mine):
        cap = date.fromisoformat(h["cap_date"])
        sym = symbol(ev["id"], cap)
        if cap > today and all(c["symbol"] != sym for c in registry):
            c = {"symbol": sym, "event_id": ev["id"], "cap": cap.isoformat(), "listed_on": today.isoformat(),
                 "status": "open", "tradeable": False, "marked_on": None, "mark": None, "buy": None, "sell": None,
                 "spread_days": None, "flags": [], "settled_on": None, "settlement_date": None,
                 "settlement_reason": None}
            registry.append(c)
            mine.append(c)

    # Mark the open contract.
    for c in mine:
        if c["status"] != "open":
            continue
        cap = date.fromisoformat(c["cap"])
        mid = capped_expected_days(sides["mid"], today, cap) if sides and entry.get("status") == "active" else None
        if mid is None:
            c.update(tradeable=False, flags=["no_mark_today"])  # keep the last mark
            continue
        mid_days, extended = mid
        later = capped_expected_days(sides.get("later") or sides["mid"], today, cap)
        earlier = capped_expected_days(sides.get("earlier") or sides["mid"], today, cap)
        m = days_to_date(today, mid_days)
        buy = max(m, days_to_date(today, later[0]) if later else m)
        sell = min(m, days_to_date(today, earlier[0]) if earlier else m)
        flags = (["extrapolated"] if extended else []) + (["stale"] if stale else [])
        c.update(tradeable=True, marked_on=today.isoformat(), mark=m.isoformat(), buy=buy.isoformat(),
                 sell=sell.isoformat(), spread_days=(buy - sell).days, flags=flags)

    if not mine:
        return None
    latest = next((c for c in reversed(mine) if c["status"] == "open"), mine[-1])
    return dict(latest, dollars_per_day=DOLLARS_PER_DAY)
