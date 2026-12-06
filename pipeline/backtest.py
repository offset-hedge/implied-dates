"""Backtest: rebuild each day's market-implied date from the venues' daily
price history, with the same math as the daily build, and score it against
what actually happened.

  python -m pipeline.backtest fetch      download daily price histories (cached under .cache/backtest/hist)
  python -m pipeline.backtest build      reconstruct, score, write each venue's backtest/
  python -m pipeline.backtest backfill   add reconstructed days before the first live run to each venue's history/

Each venue is backtested on its own ladders only, outcomes included (see
pipeline/platforms.py): Kalshi to data/backtest/, Polymarket to
data/polymarket/backtest/. `--platform` limits a run to one venue.

The event list is pipeline/config/backtest.yaml (drafted by
`python -m pipeline.backtest_discover`, then reviewed by hand). Each market
carries its venue result, so outcomes come from the venues' own settlements.

What is reconstructed, per day D (a "market day"; see history.py):
  - each market's closing price on D (Kalshi: midpoint if spread <= $0.10,
    else last trade; Polymarket: its daily history price, used as a last trade),
  - the curve B(d) from build_curve (deadlines <= D dropped, isotonic fix
    weighted by volume traded so far; Polymarket's history has no volume, so
    its points are weighted equally),
  - implied date, median, P25/P75 and P(beyond cap) from compute().

Raw responses stay in .cache/ (gitignored); only derived daily statistics are
written to data/.
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

import yaml

from . import history as H, platforms
from .http import Client, FetchError
from .implied import compute
from .ladder import Quote, build_curve

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "pipeline" / "config" / "backtest.yaml"
CACHE = ROOT / ".cache" / "backtest" / "hist"
METHODOLOGY_VERSION = 1

START = date(2024, 1, 1)  # rows before this are not reconstructed
MIN_POINTS = 3  # same as the live inclusion rule
MIN_P_BY_CAP = 0.10  # days with B(cap) below this are shown but not scored
MAX_CARRY = {"kalshi": 14, "polymarket": 7}  # days a price is carried over a gap in the history
DONE_PRICE = 0.99  # a YES-resolving market priced this high is "settled" in price
SETTLE_LAG_DAYS = 3  # settled in price this soon before the recorded close: the event had happened
HORIZONS = [1, 7, 14, 30, 60, 90, 180, 365]  # days before the outcome was known
CAL_STRIDE = 7  # sample ladder points once a week for calibration
CAL_BINS = 10
TTM_BUCKETS = [(1, 7), (8, 30), (31, 90), (91, 180), (181, 100000)]  # days to a market's deadline


# --- config ------------------------------------------------------------------

def _day(x) -> date | None:
    if x is None or x == "":
        return None
    if isinstance(x, datetime):
        return x.date()
    if isinstance(x, date):
        return x
    return date.fromisoformat(str(x)[:10])


def _dt(x) -> datetime | None:
    if x is None or x == "":
        return None
    if isinstance(x, datetime):
        return x if x.tzinfo else x.replace(tzinfo=timezone.utc)
    if isinstance(x, date):
        return datetime.combine(x, time(), timezone.utc)
    return datetime.fromisoformat(str(x).replace("Z", "+00:00"))


def mid(m: dict) -> str:
    return str(m.get("ticker") or m["id"])


def load_config(path: Path = CONFIG) -> list[dict]:
    events = yaml.safe_load(path.read_text()) or []
    seen = set()
    for ev in events:
        if ev["id"] in seen:
            raise ValueError(f"duplicate backtest id {ev['id']}")
        seen.add(ev["id"])
        if ev["primary_venue"] not in ev["venues"]:
            raise ValueError(f"{ev['id']}: primary_venue {ev['primary_venue']} is not one of its venues")
        for key, lad in ev["venues"].items():
            if lad["shape"] not in ("cumulative", "buckets"):
                raise ValueError(f"{ev['id']}/{key}: bad shape {lad['shape']}")
            for m in lad["markets"]:
                if not m.get("beyond") and not isinstance(m.get("deadline"), date):
                    raise ValueError(f"{ev['id']}/{key}/{mid(m)}: deadline must be an ISO date")
                if m.get("result") not in ("yes", "no", None):
                    raise ValueError(f"{ev['id']}/{key}/{mid(m)}: result must be yes, no or empty")
    return events


# --- history -----------------------------------------------------------------

def fetch_histories(client: Client, ev: dict, today: date, cutoff: datetime | None,
                    open_client: Client | None = None) -> tuple[dict, list[str]]:
    """{venue key: {market id: [DayObs]}} and a list of problems. A settled
    market's history never changes, so it is cached for good (`client`); an open
    market's is cached per day (`open_client`)."""
    out: dict[str, dict[str, list[H.DayObs]]] = {}
    problems = []
    now = datetime.combine(today, time(), timezone.utc)
    for key, lad in ev["venues"].items():
        out[key] = {}
        for m in lad["markets"]:
            c = client if m.get("result") is not None or open_client is None else open_client
            try:
                if lad["platform"] == "kalshi":
                    closed = _dt(m.get("closed")) or now
                    closed = min(closed, now)
                    archived = cutoff is not None and m.get("result") is not None and closed < cutoff
                    obs = H.kalshi_history(c, m.get("series") or lad["series"], m["ticker"], _dt(m["opened"]), closed, archived)
                else:
                    obs = H.pm_history(c, m["token"])
            except FetchError as e:
                problems.append(f"{ev['id']}/{key}/{mid(m)}: {e}")
                obs = []
            out[key][mid(m)] = obs
    return out, problems


# --- outcome -----------------------------------------------------------------

def derive_outcome(ev: dict, today: date) -> dict:
    """What happened, from the markets' own results.

    status: occurred      tau in (lo, hi]; `date` is the best point estimate
            not_by_cap    every market resolved NO: tau is after `cap`
            pending       markets still open and nothing has resolved YES
            conflict      venues' results contradict each other (not scored)
    A reviewed `outcome:` block in backtest.yaml (date/status/source) wins.
    """
    lo, hi, yes_close, last_deadline, open_left = None, None, [], None, False
    contradictions = []
    for key, lad in ev["venues"].items():
        ms = lad["markets"]
        dated = sorted((m for m in ms if not m.get("beyond")), key=lambda m: m["deadline"])
        if lad["shape"] == "cumulative":
            no = [m["deadline"] for m in dated if m.get("result") == "no"]
            yes = [m["deadline"] for m in dated if m.get("result") == "yes"]
            if no and yes and max(no) >= min(yes):
                contradictions.append(f"{key}: NO at {max(no)} but YES at {min(yes)}")
            v_lo = max(no) if no else None
            v_hi = min(yes) if yes else None
            yes_close += [_day(m.get("closed")) for m in dated if m.get("result") == "yes" and m.get("closed")]
        else:
            hit = [m for m in ms if m.get("result") == "yes"]
            if len(hit) > 1:
                contradictions.append(f"{key}: {len(hit)} buckets resolved YES")
            v_lo = v_hi = None
            if hit and not hit[0].get("beyond"):
                i = dated.index(hit[0])
                v_hi = hit[0]["deadline"]
                v_lo = dated[i - 1]["deadline"] if i > 0 else None
                yes_close += [_day(hit[0].get("closed"))] if hit[0].get("closed") else []
            elif hit:  # the "after the last date" bucket
                v_lo = dated[-1]["deadline"] if dated else None
        if any(m.get("result") is None for m in ms):
            open_left = True
        if dated:
            last_deadline = max(last_deadline or dated[-1]["deadline"], dated[-1]["deadline"])
        if v_lo is not None:
            lo = max(lo or v_lo, v_lo)
        if v_hi is not None:
            hi = min(hi or v_hi, v_hi)

    o: dict = {"lo": lo.isoformat() if lo else None, "hi": hi.isoformat() if hi else None}
    if contradictions or (lo and hi and lo >= hi):
        o.update(status="conflict", date=None, note="; ".join(contradictions) or f"NO through {lo}, YES by {hi}")
    elif hi:
        # The first YES market usually closes early, when the event happens.
        est = min([d for d in yes_close if d] + [hi])
        if lo and est <= lo:
            est = lo + timedelta(days=1)
        o.update(status="occurred", date=est.isoformat(),
                 precision_days=0 if est < hi else ((hi - lo).days if lo else None))
    elif not open_left and last_deadline and last_deadline < today:
        o.update(status="not_by_cap", date=None, cap=last_deadline.isoformat())
    else:
        o.update(status="pending", date=None)
    if ev.get("outcome"):
        rev = dict(ev["outcome"])
        for k in ("date", "cap"):
            if isinstance(rev.get(k), date):
                rev[k] = rev[k].isoformat()
        o.update(rev, reviewed=True)
    return o


def resolution_day(o: dict) -> date | None:
    if o["status"] == "occurred":
        return date.fromisoformat(o["date"])
    if o["status"] == "not_by_cap":
        return date.fromisoformat(o["cap"])
    return None


# --- reconstruction ----------------------------------------------------------

def reconstruct_venue(key: str, lad: dict, hist: dict[str, list[H.DayObs]], start: date, end: date,
                      not_before: date | None = None) -> tuple[list[dict], date | None]:
    """One row per market day from `start` to `end` (inclusive) with >= MIN_POINTS usable points.

    `not_before`: the last deadline that resolved NO (the event had not happened
    by then). Also returns the first day after it on which a market that resolved
    YES was quoted as settled (None if never): either the event had happened and
    settlement lagged, or the outcome was certain in advance (build() decides)."""
    platform = lad["platform"]
    carry = MAX_CARRY[platform]
    opened = {mid(m): _day(m.get("opened")) for m in lad["markets"]}
    yes_ids = {mid(m) for m in lad["markets"] if m.get("result") == "yes" and not m.get("beyond")}
    rows, settled = [], None
    d = start
    while d <= end:
        quotes = []
        for m in lad["markets"]:
            i = mid(m)
            obs = hist.get(i) or []
            if not obs or (opened[i] and opened[i] > d):
                continue
            o = H.as_of(obs, d, carry)
            if o is None:
                continue
            quotes.append(Quote(venue=key, platform=platform, market_id=i, label=m.get("label", ""),
                                deadline=m.get("deadline"), bid=o.bid, ask=o.ask, last=o.last, volume=o.volume,
                                last_trade_time=None, url="", beyond=bool(m.get("beyond"))))
        curve = build_curve(quotes, lad["shape"], d, datetime.combine(d, time(23, 59), timezone.utc))
        if settled is None and (not_before is None or d > not_before) and any(
                p.quote.market_id in yes_ids and p.price_method == "midpoint" and p.probability >= DONE_PRICE
                for p in curve.priced if p.quote.deadline and p.quote.deadline > d):
            settled = d
        if len(curve.points) >= MIN_POINTS:
            res = compute(curve.points, d)
            rows.append({
                "date": d, "venue": key, "implied": res.expected_date, "median": res.median_date,
                "p25": res.p25_date, "p75": res.p75_date, "cap": res.cap_date,
                "p_beyond": res.p_beyond_cap, "n": res.n_points, "hazard": res.hazard_expected_date,
                "curve": curve.points,
            })
        d += timedelta(days=1)
    return rows, settled


def headline_rows(ev: dict, per_venue: dict[str, list[dict]]) -> list[dict]:
    """The configured primary venue each day, else the first other venue with a row (as the live build)."""
    order = [ev["primary_venue"]] + [k for k in ev["venues"] if k != ev["primary_venue"]]
    by_day: dict[date, dict] = {}
    for k in reversed(order):
        for r in per_venue.get(k, []):
            by_day[r["date"]] = r
    return [by_day[d] for d in sorted(by_day)]


# --- scoring -----------------------------------------------------------------

def b_at(curve: list[tuple[date, float]], today: date, d: date) -> float | None:
    """B(d) on a curve (linear between points, B(today) = 0); None beyond the cap."""
    pts = [(today, 0.0)] + list(curve)
    if d > pts[-1][0]:
        return None
    for (d0, b0), (d1, b1) in zip(pts, pts[1:]):
        if d <= d1:
            return b0 + (b1 - b0) * (d - d0).days / max(1, (d1 - d0).days)
    return pts[-1][1]


def pit(row: dict, o: dict) -> tuple[float | None, float | None]:
    """Where the outcome fell in that day's forecast distribution, as a range
    [lo, hi] of B: a point if it happened before the cap, else (B(cap), 1]."""
    cap, bcap = row["cap"], 1 - row["p_beyond"]
    if o["status"] == "occurred":
        tau = date.fromisoformat(o["date"])
        if tau <= cap:
            v = b_at(row["curve"], row["date"], tau)
            return v, v
    return bcap, 1.0


def score_rows(rows: list[dict], o: dict) -> list[dict]:
    """Per-horizon errors for one event's headline rows."""
    rday = resolution_day(o)
    if rday is None:
        return []
    by_day = {r["date"]: r for r in rows}
    out = []
    for h in HORIZONS:
        target_day = rday - timedelta(days=h)
        row = None
        for back in range(0, 4):  # nearest earlier row within 3 days
            r = by_day.get(target_day - timedelta(days=back))
            if r and 1 - r["p_beyond"] >= MIN_P_BY_CAP:
                row = r
                break
        if not row:
            continue
        cap = row["cap"]
        tau = date.fromisoformat(o["date"]) if o["status"] == "occurred" else None
        realized = min(tau, cap) if tau else cap
        err = (row["implied"] - realized).days
        base = row["date"] + timedelta(days=round((cap - row["date"]).days / 2))  # "no idea": uniform to the cap
        lo, hi = pit(row, o)
        out.append({
            "h": h, "date": row["date"].isoformat(), "venue": row["venue"], "implied": row["implied"].isoformat(),
            "realized": realized.isoformat(), "capped": tau is None or tau > cap, "error": err,
            "baseline_error": (base - realized).days, "pit_lo": lo, "pit_hi": hi,
        })
    return out


def _share(xs: list[bool]) -> float | None:
    return round(sum(xs) / len(xs), 3) if xs else None


def horizon_table(scored: list[dict]) -> list[dict]:
    rows = []
    for h in HORIZONS:
        s = [x for x in scored if x["h"] == h]
        if not s:
            continue
        e = [x["error"] for x in s]
        be = [x["baseline_error"] for x in s]
        # Hit rates use only the cases the cap doesn't make ambiguous.
        in50 = [0.25 <= x["pit_lo"] and x["pit_hi"] <= 0.75 for x in s if x["pit_lo"] == x["pit_hi"] or x["pit_lo"] >= 0.75]
        before_med = [x["pit_hi"] <= 0.5 for x in s if x["pit_lo"] == x["pit_hi"] or x["pit_lo"] >= 0.5]
        rows.append({
            "h": h, "n": len(s),
            "mae_days": round(statistics.fmean(abs(v) for v in e), 1),
            "median_ae_days": round(statistics.median(abs(v) for v in e), 1),
            "bias_days": round(statistics.fmean(e), 1),
            "within_30d": _share([abs(v) <= 30 for v in e]),
            "baseline_mae_days": round(statistics.fmean(abs(v) for v in be), 1),
            "in_p25_p75": _share(in50), "n_in_p25_p75": len(in50),
            "before_median": _share(before_med), "n_before_median": len(before_med),
        })
    return rows


def calibration_samples(ev_id: str, per_venue: dict[str, list[dict]], ladders: dict, o: dict) -> list[dict]:
    """(forecast B at a market's deadline, that market's result), once a week
    per venue, counting back from the venue's last row. Markets with no result
    yet are skipped."""
    out = []
    for key, rows in per_venue.items():
        results = {m["deadline"]: m.get("result") for m in ladders[key]["markets"]
                   if not m.get("beyond") and m.get("result") in ("yes", "no")}
        if ladders[key]["shape"] == "buckets":
            # B(d) is "by d": YES iff the event happened by that bucket's end.
            if o["status"] in ("occurred", "not_by_cap"):
                tau = date.fromisoformat(o["date"]) if o["status"] == "occurred" else None
                results = {m["deadline"]: ("yes" if tau and tau <= m["deadline"] else "no")
                           for m in ladders[key]["markets"] if not m.get("beyond")}
            else:
                results = {}
        for r in rows[::-1][::CAL_STRIDE]:
            for d, b in r["curve"]:
                res = results.get(d)
                if res:
                    out.append({"event": ev_id, "venue": key, "b": b, "y": 1 if res == "yes" else 0,
                                "ttm": (d - r["date"]).days})
    return out


def calibration_table(samples: list[dict]) -> dict:
    bins = []
    for i in range(CAL_BINS):
        lo, hi = i / CAL_BINS, (i + 1) / CAL_BINS
        s = [x for x in samples if lo <= x["b"] < hi or (i == CAL_BINS - 1 and x["b"] == 1.0)]
        if s:
            bins.append({"lo": lo, "hi": hi, "n": len(s), "events": len({x["event"] for x in s}),
                         "mean_forecast": round(statistics.fmean(x["b"] for x in s), 4),
                         "observed": round(statistics.fmean(x["y"] for x in s), 4)})
    brier = lambda s: round(statistics.fmean((x["b"] - x["y"]) ** 2 for x in s), 4) if s else None  # noqa: E731
    base_rate = statistics.fmean(x["y"] for x in samples) if samples else None
    by_ttm = []
    for a, b in TTM_BUCKETS:
        s = [x for x in samples if a <= x["ttm"] <= b]
        if s:
            by_ttm.append({"from": a, "to": b if b < 100000 else None, "n": len(s), "brier": brier(s),
                           "mean_forecast": round(statistics.fmean(x["b"] for x in s), 4),
                           "observed": round(statistics.fmean(x["y"] for x in s), 4)})
    return {
        "n": len(samples), "events": len({x["event"] for x in samples}), "brier": brier(samples),
        "base_rate": round(base_rate, 4) if base_rate is not None else None,
        "brier_base_rate": round(base_rate * (1 - base_rate), 4) if base_rate is not None else None,
        "bins": bins, "by_days_to_deadline": by_ttm,
    }


# --- output ------------------------------------------------------------------

def _iso(d):
    return d.isoformat() if d else None


def compact(rows: list[dict]) -> list[list]:
    return [[r["date"].isoformat(), r["venue"], _iso(r["implied"]), _iso(r["median"]), _iso(r["p25"]), _iso(r["p75"]),
             r["cap"].isoformat(), round(r["p_beyond"], 4), r["n"]] for r in rows]


COLUMNS = ["date", "venue", "implied_date", "median_date", "p25_date", "p75_date", "cap_date", "p_beyond_cap", "n_points"]


def ladder_summary(key: str, lad: dict) -> dict:
    ms = lad["markets"]
    return {
        "key": key, "platform": lad["platform"], "shape": lad["shape"],
        "source_id": lad.get("event_slug") or lad.get("series") or lad.get("event_ticker"),
        "url": (f"https://polymarket.com/event/{lad['event_slug']}" if lad["platform"] == "polymarket"
                else f"https://kalshi.com/markets/{lad['series'].lower()}"),
        "n_markets": len(ms), "volume": round(sum(float(m.get("volume") or 0) for m in ms)),
        "volume_unit": "USDC" if lad["platform"] == "polymarket" else "contracts",
        "markets": [{"id": mid(m), "label": m.get("label"), "deadline": _iso(m.get("deadline")),
                     "beyond": bool(m.get("beyond")), "result": m.get("result")} for m in ms],
    }


def build(events: list[dict], client: Client, today: date, out_dir: Path, cutoff: datetime | None,
          open_client: Client | None = None) -> dict:
    index, scored_all, cal_all, problems = [], [], [], []
    (out_dir / "events").mkdir(parents=True, exist_ok=True)
    for ev in events:
        hist, probs = fetch_histories(client, ev, today, cutoff, open_client)
        problems += probs
        o = derive_outcome(ev, today)
        rday = resolution_day(o)
        end = min(today - timedelta(days=1), (rday - timedelta(days=1)) if rday else today)
        if o["status"] == "not_by_cap":
            end = min(end, date.fromisoformat(o["cap"]) - timedelta(days=1))
        per_venue, settled = {}, []
        lo = date.fromisoformat(o["lo"]) if o.get("lo") else None
        for key, lad in ev["venues"].items():
            firsts = [obs[0].day for obs in hist[key].values() if obs]
            if not firsts:
                per_venue[key] = []
                continue
            per_venue[key], stop = reconstruct_venue(key, lad, hist[key], max(START, min(firsts)), end, lo)
            if stop:
                settled.append(stop)
        if o["status"] == "occurred" and not o.get("reviewed"):
            o["method"] = "first YES market's close"
            # A YES market quoted as settled a day or two before the recorded close:
            # the event happened then and settlement lagged. Much earlier than that, the
            # outcome was only certain in advance (a scheduled release priced at 99c
            # weeks ahead): keep the close date, and keep those days' readings.
            q, od = (min(settled) if settled else None), date.fromisoformat(o["date"])
            if q and od - timedelta(days=SETTLE_LAG_DAYS) <= q < od:
                o.update(date=q.isoformat(), precision_days=1, method="first settled quote of a YES market")
            rd = resolution_day(o)
            for key in per_venue:
                per_venue[key] = [r for r in per_venue[key] if r["date"] < rd]
        head = headline_rows(ev, per_venue)
        scored = score_rows(head, o) if o["status"] in ("occurred", "not_by_cap") else []
        for s in scored:
            s["event"] = ev["id"]
        scored_all += scored
        cal_all += calibration_samples(ev["id"], per_venue, ev["venues"], o)
        doc = {
            "id": ev["id"], "name": ev["name"], "category": ev.get("category"), "description": ev.get("description"),
            "notes": ev.get("notes"), "live_event": ev.get("live_event"), "primary_venue": ev["primary_venue"],
            "outcome": o, "ladders": [ladder_summary(k, lad) for k, lad in ev["venues"].items()],
            "columns": COLUMNS, "headline": compact(head),
            "venues": {k: compact(rows) for k, rows in per_venue.items()}, "scores": scored,
        }
        (out_dir / "events" / f"{ev['id']}.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False) + "\n")
        at = {s["h"]: s for s in scored}
        index.append({
            "id": ev["id"], "name": ev["name"], "category": ev.get("category"), "live_event": ev.get("live_event"),
            "venues": list(ev["venues"]), "primary_venue": ev["primary_venue"], "outcome": o,
            "first_day": head[0]["date"].isoformat() if head else None,
            "last_day": head[-1]["date"].isoformat() if head else None, "n_days": len(head),
            "volume": sum(ladder_summary(k, lad)["volume"] for k, lad in ev["venues"].items() if lad["platform"] == "kalshi"),
            "volume_usdc": sum(ladder_summary(k, lad)["volume"] for k, lad in ev["venues"].items() if lad["platform"] == "polymarket"),
            "first": {"implied": _iso(head[0]["implied"]), "cap": head[0]["cap"].isoformat(), "p_beyond": round(head[0]["p_beyond"], 3)} if head else None,
            "last": {"implied": _iso(head[-1]["implied"]), "cap": head[-1]["cap"].isoformat(), "p_beyond": round(head[-1]["p_beyond"], 3)} if head else None,
            "error_30d": at.get(30, {}).get("error"), "error_7d": at.get(7, {}).get("error"),
            "error_90d": at.get(90, {}).get("error"), "implied_30d": at.get(30, {}).get("implied"),
            "realized_30d": at.get(30, {}).get("realized"),
        })
    resolved = [e for e in index if e["outcome"]["status"] in ("occurred", "not_by_cap") and e["n_days"]]
    summary = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "today": today.isoformat(), "methodology_version": METHODOLOGY_VERSION, "start": START.isoformat(),
        "platforms": sorted({lad["platform"] for ev in events for lad in ev["venues"].values()}),
        "rules": {"min_points": MIN_POINTS, "min_p_by_cap": MIN_P_BY_CAP, "horizons": HORIZONS,
                  "calibration_stride_days": CAL_STRIDE, "max_carry_days": MAX_CARRY, "settle_lag_days": SETTLE_LAG_DAYS},
        "counts": {
            "events": len(index), "with_rows": sum(1 for e in index if e["n_days"]),
            "occurred": sum(1 for e in resolved if e["outcome"]["status"] == "occurred"),
            "not_by_cap": sum(1 for e in resolved if e["outcome"]["status"] == "not_by_cap"),
            "pending": sum(1 for e in index if e["outcome"]["status"] == "pending"),
            "conflict": sum(1 for e in index if e["outcome"]["status"] == "conflict"),
            "event_days": sum(e["n_days"] for e in index),
            "markets": sum(len(lad["markets"]) for ev in events for lad in ev["venues"].values()),
        },
        "horizons": horizon_table(scored_all),
        "calibration": calibration_table(cal_all),
        "events": sorted(index, key=lambda e: (e["outcome"].get("date") or e["outcome"].get("cap") or e["last_day"] or ""), reverse=True),
    }
    (out_dir / "index.json").write_text(json.dumps(summary, indent=1, ensure_ascii=False) + "\n")
    return {"summary": summary, "problems": problems}


# --- backfill the live events' history ----------------------------------------

def backfill(events: list[dict], data_dir: Path, bt_dir: Path, live_ids: set[str] | None = None) -> list[str]:
    """Prepend reconstructed headline days to <data_dir>/history/<live id>.json for
    days before its first live run. Rows are marked `backfill: true`, carry
    no per-point detail, and never overwrite a live row. `live_ids`: the live
    events in this venue's dataset (others are skipped)."""
    done = []
    for ev in events:
        live = ev.get("live_event")
        if not live or (live_ids is not None and live not in live_ids):
            continue
        doc = json.loads((bt_dir / "events" / f"{ev['id']}.json").read_text())
        hpath = data_dir / "history" / f"{live}.json"
        hist = json.loads(hpath.read_text()) if hpath.exists() else []
        live_rows = [r for r in hist if not r.get("backfill")]
        first_live = min((r["date"] for r in live_rows), default="9999-12-31")
        new = []
        for row in doc["headline"]:
            r = dict(zip(COLUMNS, row))
            if r["date"] >= first_live:
                continue
            new.append({"date": r["date"], "venue": r["venue"], "implied_date": r["implied_date"],
                        "median_date": r["median_date"], "p25_date": r["p25_date"], "p75_date": r["p75_date"],
                        "p_beyond_cap": r["p_beyond_cap"], "cap_date": r["cap_date"], "n_points": r["n_points"],
                        "flags": ["backfill"], "backfill": True})
        hpath.parent.mkdir(parents=True, exist_ok=True)
        hpath.write_text(json.dumps(new + live_rows, indent=1, ensure_ascii=False) + "\n")
        done.append(f"{live}: {len(new)} backfilled days before {first_live}")
    return done


# --- main --------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.backtest")
    ap.add_argument("cmd", choices=["fetch", "build", "backfill"])
    ap.add_argument("--config", type=Path, default=CONFIG)
    ap.add_argument("--today", type=date.fromisoformat, default=None)
    ap.add_argument("--data-dir", type=Path, default=ROOT / "data")
    ap.add_argument("--offline", action="store_true", help="use cached histories only")
    ap.add_argument("--only", nargs="*", help="event ids")
    ap.add_argument("--platform", choices=platforms.PLATFORMS, help="one venue only (default: each in turn)")
    args = ap.parse_args(argv)
    today = args.today or datetime.now(timezone.utc).date()
    events = load_config(args.config)
    if args.only:
        events = [e for e in events if e["id"] in set(args.only)]
    plats = [args.platform] if args.platform else list(platforms.PLATFORMS)
    if args.cmd == "backfill":
        live = yaml.safe_load((ROOT / "pipeline" / "config" / "events.yaml").read_text())
        for plat in plats:
            evs = [e for e in (platforms.for_platform(ev, plat) for ev in events) if e]
            ids = {e["id"] for e in (platforms.for_platform(ev, plat) for ev in live) if e}
            d = platforms.data_dir(args.data_dir, plat)
            for line in backfill(evs, d, d / "backtest", ids):
                print(f"{plat}: {line}")
        return 0
    client = Client(cache_dir=CACHE, min_interval=0.4, offline=args.offline)
    open_client = Client(cache_dir=CACHE.parent / "hist-open" / today.isoformat(), min_interval=0.4, offline=args.offline)
    try:
        cutoff = H.kalshi_cutoff(open_client)
    except FetchError:
        cutoff = None
    if args.cmd == "fetch":
        n_bad = 0
        for i, ev in enumerate(events):
            _, probs = fetch_histories(client, ev, today, cutoff, open_client)
            n_bad += len(probs)
            for p in probs:
                print("WARN", p, file=sys.stderr)
            if i % 20 == 0:
                print(f"{i}/{len(events)} events, {client.requests_made + open_client.requests_made} requests", file=sys.stderr, flush=True)
        print(f"fetched {len(events)} events, {client.requests_made + open_client.requests_made} requests, {n_bad} problems")
        return 0
    for plat in plats:
        evs = [e for e in (platforms.for_platform(ev, plat) for ev in events) if e]
        print(f"== {plat}: {len(evs)} events")
        report(build(evs, client, today, platforms.data_dir(args.data_dir, plat) / "backtest", cutoff, open_client))
    print(f"{client.requests_made + open_client.requests_made} HTTP requests", file=sys.stderr)
    return 0


def report(res: dict) -> None:
    s = res["summary"]
    print(json.dumps(s["counts"]))
    for h in s["horizons"]:
        print(f"h={h['h']:>3}d n={h['n']:>4} MAE={h['mae_days']:>6}  medAE={h['median_ae_days']:>6}  bias={h['bias_days']:>6}  "
              f"baseline MAE={h['baseline_mae_days']:>6}  in P25-P75={h['in_p25_p75']} (n={h['n_in_p25_p75']})  "
              f"before median={h['before_median']} (n={h['n_before_median']})")
    c = s["calibration"]
    print(f"calibration n={c['n']} brier={c['brier']} (base-rate brier {c['brier_base_rate']})")
    for b in c["bins"]:
        print(f"  {b['lo']:.1f}-{b['hi']:.1f}: n={b['n']:>5} forecast={b['mean_forecast']:.3f} observed={b['observed']:.3f}")
    for p in res["problems"]:
        print("WARN", p, file=sys.stderr)


if __name__ == "__main__":
    raise SystemExit(main())
