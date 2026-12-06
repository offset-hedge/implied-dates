"""Daily pipeline: fetch -> compute -> write JSON.

    python -m pipeline.build                       # live run, today = UTC date
    python -m pipeline.build --today 2026-12-05 --fixtures pipeline/tests/fixtures/recorded \\
        --config pipeline/tests/fixtures/events_test.yaml \\
        --data-dir /tmp/data --out-dir /tmp/out    # offline replay (tests)
    python -m pipeline.build --record pipeline/tests/fixtures   # live run that saves responses

Outputs (one dataset per venue; see pipeline/platforms.py)
    data/current.json                 Kalshi: latest snapshot for every event with a Kalshi ladder
    data/history/<event_id>.json      Kalshi: append-only, one record per day
    data/polymarket/...               the same for Polymarket's ladders (not shown on the site)
    out/daily_post.md                 movers digest of the Kalshi dataset (review before posting)

If a venue's API call fails, that ladder's previous data is kept and the event
is flagged `stale` + `fetch_failed`; the run itself does not fail.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

import yaml

from . import fetch_kalshi, fetch_polymarket, platforms
from .http import Client, FetchError
from .implied import Implied, compute
from .ladder import Curve, Point, Quote, build_curve

ROOT = Path(__file__).resolve().parent.parent
METHODOLOGY_VERSION = 1

THIN_VOLUME = 100_000  # total ladder volume below this -> `thin` (venue-native units)
STALE_HOURS = 72  # any price used older than this -> `stale`
WIDE_SPREAD = 0.10  # any spread above this (or a last-trade fallback) -> `wide`
DISAGREE_DAYS = 30  # venues' implied dates (common cap) differ by more -> `venues_disagree`
DELTA_SLACK_DAYS = 3  # use the latest history record within this many days of the target
VOLUME_UNIT = {"kalshi": "contracts", "polymarket": "USDC"}
FETCHERS = {"kalshi": fetch_kalshi.fetch_quotes, "polymarket": fetch_polymarket.fetch_quotes}


# --- helpers ---------------------------------------------------------------

def iso(x) -> str | None:
    return x.isoformat() if x is not None else None


def r(x, n=4):
    return None if x is None else round(float(x), n)


def load_config(path: Path) -> list[dict]:
    events = yaml.safe_load(path.read_text())
    ids = [e["id"] for e in events]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate event ids in events.yaml")
    for e in events:
        if e.get("primary_venue") not in e["venues"]:
            raise ValueError(f"{e['id']}: primary_venue {e.get('primary_venue')!r} is not one of its venues")
        for key, ladder in e["venues"].items():
            ladder.setdefault("platform", key)
            if ladder["platform"] not in FETCHERS:
                raise ValueError(f"{e['id']}/{key}: unknown platform {ladder['platform']!r}")
            for m in ladder["markets"]:
                if not m.get("beyond") and not isinstance(m.get("deadline"), date):
                    raise ValueError(f"{e['id']}/{key}: market {m} needs an ISO deadline")
        for plat in e.get("text") or {}:
            if plat not in platforms.PLATFORMS:
                raise ValueError(f"{e['id']}: text for unknown platform {plat!r}")
    return events


def point_json(p: Point) -> dict:
    q = p.quote
    return {
        "deadline": iso(q.deadline),
        "beyond": q.beyond,
        "venue": q.venue,
        "platform": q.platform,
        "market_id": q.market_id,
        "label": q.label,
        "probability": r(p.probability),
        "cumulative": r(p.cumulative),
        "adjusted": r(p.adjusted),
        "bid": q.bid,
        "ask": q.ask,
        "spread": r(p.spread),
        "last": q.last,
        "volume": r(q.volume, 2),
        "price_method": p.price_method,
        "last_trade_time": iso(q.last_trade_time),
        "price_age_hours": r(p.price_age_hours, 1),
        "status": q.status,
        "source_url": q.url,
    }


def implied_json(res: Implied | None) -> dict | None:
    if res is None:
        return None
    return {
        "implied_date": iso(res.expected_date),
        "expected_days": r(res.expected_days, 2),
        "median_date": iso(res.median_date),
        "median_after_cap": res.median_date is None,
        "p25_date": iso(res.p25_date),
        "p75_date": iso(res.p75_date),
        "p_beyond_cap": r(res.p_beyond_cap),
        "p_by_cap": r(1 - res.p_beyond_cap),
        "cap_date": iso(res.cap_date),
        "hazard_implied_date": iso(res.hazard_expected_date),
        "hazard_expected_days": r(res.hazard_expected_days, 2),
        "n_points": res.n_points,
    }


# --- per-venue ---------------------------------------------------------------

def venue_block(key: str, ladder: dict, curve: Curve, res: Implied | None, warnings: list[str], fetched_at: str) -> dict:
    used = [p for p in curve.priced if p.quote.beyond or p.adjusted is not None]
    total_volume = sum(p.quote.volume for p in used)
    spreads = [p.spread for p in used if p.spread is not None]
    ages = [p.price_age_hours for p in used]
    flags = []
    if res is not None and res.mostly_capped:
        flags.append("mostly_capped")
    if any(a is None or a > STALE_HOURS for a in ages):
        flags.append("stale")
    if total_volume < THIN_VOLUME:
        flags.append("thin")
    if (spreads and max(spreads) > WIDE_SPREAD + 1e-9) or any(p.price_method == "last_trade" for p in used):
        flags.append("wide")
    flags += [n for n in curve.notes if n in ("isotonic_adjusted", "buckets_not_exhaustive")]
    if any(w.startswith("deadline_mismatch") for w in warnings):
        flags.append("deadline_mismatch")
    return {
        "key": key,
        "platform": ladder["platform"],
        "shape": ladder["shape"],
        "source_id": ladder.get("event_ticker") or ladder.get("event_slug"),
        "status": "ok",
        "fetched_at": fetched_at,
        "metrics": implied_json(res),
        "total_volume": r(total_volume, 2),
        "volume_unit": VOLUME_UNIT[ladder["platform"]],
        "max_spread": r(max(spreads)) if spreads else None,
        "oldest_price_age_hours": None if any(a is None for a in ages) else r(max(ages, default=0.0), 1),
        "flags": flags,
        "curve": [[iso(d), r(b)] for d, b in curve.points],
        "points": [point_json(p) for p in sorted(used, key=lambda p: (p.quote.beyond, p.quote.deadline or date.max))],
        "dropped": [{"market_id": d.quote.market_id, "label": d.quote.label, "deadline": iso(d.quote.deadline), "reason": d.reason}
                    for d in curve.dropped],
        "warnings": warnings,
    }


def curve_from_block(block: dict) -> list[tuple[date, float]]:
    return [(date.fromisoformat(d), b) for d, b in block.get("curve") or []]


# --- history -----------------------------------------------------------------

def load_history(path: Path) -> list[dict]:
    return json.loads(path.read_text()) if path.exists() else []


def find_record(history: list[dict], target: date) -> dict | None:
    lo = (target - timedelta(days=DELTA_SLACK_DAYS)).isoformat()
    hits = [h for h in history if lo <= h["date"] <= target.isoformat()]
    return hits[-1] if hits else None


def delta_days(history: list[dict], today: date, back: int, implied: str | None, venue: str) -> int | None:
    rec = find_record(history, today - timedelta(days=back))
    if not rec or not implied or not rec.get("implied_date") or rec.get("venue") != venue:
        return None
    return (date.fromisoformat(implied) - date.fromisoformat(rec["implied_date"])).days


def append_history(path: Path, record: dict) -> None:
    """Append-only. A rerun on the same UTC day replaces only that day's record;
    earlier records are never touched."""
    history = load_history(path)
    if history and history[-1]["date"] > record["date"]:
        raise ValueError(f"{path}: refusing to write {record['date']} before existing {history[-1]['date']}")
    if history and history[-1]["date"] == record["date"]:
        history[-1] = record
    else:
        history.append(record)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(history, indent=1) + "\n")


# --- per-event ---------------------------------------------------------------

def process_event(ev: dict, client: Client, today: date, now: datetime, previous: dict | None,
                  history: list[dict]) -> tuple[dict, dict | None]:
    """Return (current.json entry, history record or None)."""
    base = {k: ev.get(k) for k in ("id", "name", "description", "category", "notes")}
    if ev.get("resolved"):
        entry = dict(previous or base, **base)
        entry.update(status="resolved", resolved_on=iso(ev["resolved"]) if isinstance(ev["resolved"], date) else None)
        return entry, None

    prev_venues = {v["key"]: v for v in (previous or {}).get("venues", [])}
    venues: dict[str, dict] = {}
    curves: dict[str, list[tuple[date, float]]] = {}
    warnings: list[str] = []
    failed: list[str] = []
    resolved_hits: list[Quote] = []
    fetched_at = now.isoformat(timespec="seconds")

    for key, ladder in ev["venues"].items():
        try:
            quotes, w = FETCHERS[ladder["platform"]](client, key, ladder)
        except FetchError as e:
            failed.append(key)
            warnings.append(f"{key}: fetch failed ({e})")
            if key in prev_venues:
                old = dict(prev_venues[key])
                old["status"] = "stale_previous_data"
                old["flags"] = sorted(set(old.get("flags", [])) | {"stale", "fetch_failed"})
                venues[key] = old
                curves[key] = [(d, b) for d, b in curve_from_block(old) if d > today]
            continue
        warnings += [f"{key}: {x}" for x in w]
        resolved_hits += [q for q in quotes if q.resolved_yes]
        curve = build_curve(quotes, ladder["shape"], today, now)
        res = compute(curve.points, today)
        venues[key] = venue_block(key, ladder, curve, res, w, fetched_at)
        curves[key] = curve.points

    if resolved_hits:
        first = min(resolved_hits, key=lambda q: q.deadline or date.max)
        entry = dict(previous or base, **base)
        entry.update(status="resolved", resolved_by_market=first.market_id, resolved_by_deadline=iso(first.deadline),
                     last_checked=fetched_at)
        return entry, None

    return assemble(ev, base, venues, curves, warnings, failed, today, history, previous, fetched_at)


def assemble(ev: dict, base: dict, venues: dict[str, dict], curves: dict[str, list[tuple[date, float]]],
             warnings: list[str], failed: list[str], today: date, history: list[dict], previous: dict | None,
             fetched_at: str) -> tuple[dict, dict | None]:
    """Event-level entry and history record from its venue blocks: headline venue,
    flags, cross-venue comparison, deltas. Kept separate from fetching so a
    snapshot's venue blocks can be re-assembled one venue at a time (how the
    2026-12-05 two-venue snapshot was split; see METHODOLOGY.md changelog)."""
    # Headline venue: the configured primary, unless it has no usable curve.
    primary = ev["primary_venue"]
    headline_key = primary if curves.get(primary) else next((k for k in ev["venues"] if curves.get(k)), None)
    entry = dict(base, status="active", primary_venue=primary, headline_venue=headline_key)
    flags: list[str] = []
    if headline_key is None:
        entry.update(status="insufficient_data", headline=None, flags=["no_usable_ladder"] + (["fetch_failed"] if failed else []),
                     venues=list(venues.values()), warnings=warnings, last_updated=fetched_at)
        return entry, None
    if headline_key != primary:
        flags.append("primary_unavailable")

    hb = venues[headline_key]
    headline_res = compute(curves[headline_key], today)
    headline = dict(implied_json(headline_res), venue=headline_key, platform=hb["platform"],
                    total_volume=hb["total_volume"], volume_unit=hb["volume_unit"], max_spread=hb["max_spread"],
                    oldest_price_age_hours=hb["oldest_price_age_hours"])
    flags += hb["flags"]
    if failed:
        flags += ["fetch_failed"] + (["stale"] if headline_key in failed else [])

    # Cross-venue comparison at the earliest common cap.
    cross = None
    usable = {k: c for k, c in curves.items() if c}
    if len(usable) >= 2:
        common = min(c[-1][0] for c in usable.values())
        per = {}
        for k, c in usable.items():
            cres = compute(c, today, cap=common)
            per[k] = {"implied_date": iso(cres.expected_date), "median_date": iso(cres.median_date),
                      "p_beyond_cap": r(cres.p_beyond_cap)}
        dates = [date.fromisoformat(v["implied_date"]) for v in per.values()]
        cross = {"common_cap": iso(common), "venues": per, "max_diff_days": (max(dates) - min(dates)).days}
        if cross["max_diff_days"] > DISAGREE_DAYS:
            flags.append("venues_disagree")

    entry.update(
        headline=headline,
        delta_1d_days=delta_days(history, today, 1, headline["implied_date"], headline_key),
        delta_7d_days=delta_days(history, today, 7, headline["implied_date"], headline_key),
        flags=sorted(set(flags)),
        cross_venue=cross,
        ladder_points=[p for v in venues.values() for p in v["points"]],
        venues=list(venues.values()),
        warnings=warnings,
        last_updated=fetched_at if headline_key not in failed else (previous or {}).get("last_updated"),
    )
    record = None
    if headline_key not in failed:
        record = {
            "date": today.isoformat(),
            "venue": headline_key,
            "implied_date": headline["implied_date"],
            "median_date": headline["median_date"],
            "p25_date": headline["p25_date"],
            "p75_date": headline["p75_date"],
            "p_beyond_cap": headline["p_beyond_cap"],
            "cap_date": headline["cap_date"],
            "hazard_implied_date": headline["hazard_implied_date"],
            "n_points": headline["n_points"],
            "flags": entry["flags"],
            "points": [{"venue": p["venue"], "market_id": p["market_id"], "deadline": p["deadline"],
                        "p": p["probability"], "b": p["adjusted"], "method": p["price_method"]}
                       for v in venues.values() if v["status"] == "ok" for p in v["points"]],
        }
    return entry, record


# --- digest ------------------------------------------------------------------

def fmt(d: str | None) -> str:
    return date.fromisoformat(d).strftime("%b %-d, %Y") if d else "n/a"


def daily_post(events: list[dict], today: date) -> str:
    lines = [f"# Implied-date movers - {today.isoformat()}", "",
             "_Generated by the pipeline. Draft sentences: review before posting anywhere (see README, Data terms)._", ""]
    movers = []
    for e in events:
        if e.get("status") != "active" or not e.get("headline"):
            continue
        for window, key in (("this week", "delta_7d_days"), ("since yesterday", "delta_1d_days")):
            d = e.get(key)
            if d:
                movers.append((abs(d), window, d, e))
                break
    movers.sort(key=lambda m: (-m[0], m[3]["id"]))
    if not movers:
        lines.append("No 1-day or 7-day changes yet (history starts the first day the pipeline ran).")
    for _, window, d, e in movers[:5]:
        h = e["headline"]
        s = (f"- Market-implied {e['name']} date moved {abs(d)} day{'s' if abs(d) != 1 else ''} "
             f"{'later' if d > 0 else 'earlier'} {window} → {fmt(h['implied_date'])}")
        if h["median_after_cap"]:
            s += f" (median: after {fmt(h['cap_date'])}; {h['p_by_cap']:.0%} chance by then)"
        lines.append(s + ".")
    lines += ["", "## Current snapshot", "", "| event | implied | median | P(by cap) | flags |", "|---|---|---|---|---|"]
    for e in events:
        h = e.get("headline")
        if not h:
            lines.append(f"| {e['name']} | - | - | - | {e.get('status')} |")
            continue
        med = f"after {fmt(h['cap_date'])}" if h["median_after_cap"] else fmt(h["median_date"])
        lines.append(f"| {e['name']} | {fmt(h['implied_date'])} | {med} | {h['p_by_cap']:.0%} by {fmt(h['cap_date'])} | {', '.join(e['flags'])} |")
    return "\n".join(lines) + "\n"


# --- main --------------------------------------------------------------------

def run(config_path: Path, data_dir: Path, out_dir: Path, client: Client, today: date, now: datetime) -> dict[str, dict]:
    """Build each venue's dataset from the same config: {platform: current.json document}."""
    config = load_config(config_path)
    docs = {}
    for platform in platforms.PLATFORMS:
        evs = [e for e in (platforms.for_platform(ev, platform) for ev in config) if e]
        docs[platform] = run_platform(platform, evs, platforms.data_dir(data_dir, platform), client, today, now)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "daily_post.md").write_text(daily_post(docs["kalshi"]["events"], today))
    return docs


def run_platform(platform: str, config: list[dict], data_dir: Path, client: Client, today: date, now: datetime) -> dict:
    current_path = data_dir / "current.json"
    previous = {}
    if current_path.exists():
        previous = {e["id"]: e for e in json.loads(current_path.read_text()).get("events", [])}
    events = []
    for ev in config:
        hpath = data_dir / "history" / f"{ev['id']}.json"
        history = load_history(hpath)
        entry, record = process_event(ev, client, today, now, previous.get(ev["id"]), history)
        events.append(entry)
        if record:
            append_history(hpath, record)
    doc = {
        "generated_at": now.isoformat(timespec="seconds"),
        "today": today.isoformat(),
        "platform": platform,
        "methodology_version": METHODOLOGY_VERSION,
        "thresholds": {"thin_volume": THIN_VOLUME, "stale_hours": STALE_HOURS, "wide_spread": WIDE_SPREAD,
                       "disagree_days": DISAGREE_DAYS},
        "events": events,
    }
    data_dir.mkdir(parents=True, exist_ok=True)
    current_path.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    return doc


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.build")
    ap.add_argument("--today", type=date.fromisoformat, help="override today's date (UTC)")
    ap.add_argument("--now", type=datetime.fromisoformat, help="override the clock used for staleness")
    ap.add_argument("--config", type=Path, default=ROOT / "pipeline" / "config" / "events.yaml")
    ap.add_argument("--data-dir", type=Path, default=ROOT / "data")
    ap.add_argument("--out-dir", type=Path, default=ROOT / "out")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--fixtures", type=Path, help="replay recorded responses; never touch the network")
    g.add_argument("--record", type=Path, help="live run that saves (sanitized) responses as fixtures")
    g.add_argument("--no-cache", action="store_true")
    args = ap.parse_args(argv)

    now = args.now or (datetime.combine(args.today, time(23, 59, 59), timezone.utc) if args.today else datetime.now(timezone.utc))
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    today = args.today or now.date()
    if args.fixtures:
        client = Client(cache_dir=args.fixtures, offline=True)
    elif args.record:
        client = Client(cache_dir=args.record)
    else:
        client = Client(cache_dir=None if args.no_cache else ROOT / ".cache" / today.isoformat())

    docs = run(args.config, args.data_dir, args.out_dir, client, today, now)
    for platform, doc in docs.items():
        print(f"== {platform}: {len(doc['events'])} events")
        w = max((len(e["id"]) for e in doc["events"]), default=0)
        for e in doc["events"]:
            h = e.get("headline") or {}
            med = "after cap" if h.get("median_after_cap") else h.get("median_date")
            print(f"{e['id']:<{w}}  {e['status']:<17} implied={h.get('implied_date')}  median={med}  "
                  f"P(by {h.get('cap_date')})={h.get('p_by_cap')}  [{', '.join(e.get('flags', []))}]")
    print(f"{client.requests_made} HTTP requests", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
