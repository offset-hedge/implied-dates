"""Event discovery helpers (run by hand, not by the daily job).

  python -m pipeline.discover scan  [--min-volume 25000]
      Page through all open events on both venues and list those whose
      markets look like a timing ladder (>= 3 dated, active markets).
      Writes out/discovery/candidates.md.

  python -m pipeline.discover draft pipeline/config/candidates.yaml
      For a short list of chosen venue events, fetch their markets, parse
      each deadline from the title/rules text, and print a draft
      events.yaml (for human review) plus a list of anything ambiguous.
"""
from __future__ import annotations

import argparse
import re
import sys
from datetime import date, datetime, timezone
from pathlib import Path

import yaml

from . import fetch_kalshi as fk
from . import fetch_polymarket as fp
from .deadlines import parse_bucket, parse_cumulative
from .http import Client

ROOT = Path(__file__).resolve().parent.parent

SKIP_KALSHI_CATEGORIES = {"Elections", "Sports", "Mentions", "Climate and Weather"}
SKIP_PM_TAGS = {"sports", "nba", "nfl", "soccer", "mlb", "nhl", "tennis", "esports", "weather", "mentions"}
MON = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?"
DATED = re.compile(
    rf"\b(before|by|in|after|prior to|until|on or before|through)\b.*(\b{MON}\b|\b20\d\d\b|\bq[1-4]\b)"
    rf"|^{MON}(\s+\d{{1,2}})?,?\s*(20\d\d)?$|^q[1-4]\s+20\d\d$|^(in\s+)?20\d\d$",
    re.I,
)

DATE_LABEL = re.compile(rf"\b{MON}\b|\b20\d\d\b|\bq[1-4]\b", re.I)


def scan(client: Client, min_volume: float) -> list[dict]:
    rows = []
    cursor = None
    while True:
        r = client.get_json(f"{fk.BASE}/events", {"status": "open", "limit": 200, "with_nested_markets": "true", "cursor": cursor})
        for e in r.get("events", []):
            if e.get("category") in SKIP_KALSHI_CATEGORIES:
                continue
            ms = [m for m in e.get("markets", []) if m.get("status") == "active" and DATED.search((m.get("yes_sub_title") or "").strip())]
            vol = sum(float(m.get("volume_fp") or 0) for m in ms)
            if len(ms) >= 3 and vol >= min_volume:
                rows.append({"platform": "kalshi", "id": e["event_ticker"], "title": e.get("title"), "n": len(ms), "volume": vol,
                             "exclusive": e.get("mutually_exclusive"), "labels": [m.get("yes_sub_title") for m in ms]})
        cursor = r.get("cursor")
        if not cursor:
            break
    cursor = None
    while True:
        r = client.get_json(f"{fp.GAMMA}/events/keyset", {"closed": "false", "limit": 100, "volume_min": min_volume, "after_cursor": cursor})
        for e in r.get("events", []):
            if {(t.get("slug") or "").lower() for t in e.get("tags") or []} & SKIP_PM_TAGS:
                continue
            ms = [m for m in e.get("markets", []) if m.get("active") and not m.get("closed")
                  and re.search(rf"\b{MON}\b|\b20\d\d\b|\bq[1-4]\b|\bbefore\b|\bafter\b", m.get("groupItemTitle") or "", re.I)]
            vol = sum(float(m.get("volumeNum") or 0) for m in ms)
            if len(ms) >= 3 and vol >= min_volume:
                rows.append({"platform": "polymarket", "id": e["slug"], "title": e.get("title"), "n": len(ms), "volume": vol,
                             "exclusive": e.get("negRisk"), "labels": [m.get("groupItemTitle") for m in ms]})
        cursor = r.get("next_cursor")
        if not cursor:
            break
    rows.sort(key=lambda x: -x["volume"])
    return rows


def draft_ladder(client: Client, platform: str, ident: str, shape: str, today: date) -> tuple[dict, list[str]]:
    """Return (yaml ladder dict, issues) for one venue event."""
    issues: list[str] = []
    markets = []
    if platform == "kalshi":
        ev, ms = fk.fetch_event(client, ident)
        for m in sorted(ms, key=lambda m: m.get("close_time") or ""):
            if m.get("status") != "active":
                continue
            p = parse_cumulative(m.get("rules_primary", ""), m.get("yes_sub_title", ""))
            if p is None:
                issues.append(f"{m['ticker']}: could not parse deadline from {m.get('rules_primary')!r}")
                continue
            if p.deadline <= today:
                continue
            if p.intraday:
                issues.append(f"{m['ticker']}: intraday cutoff ({m.get('rules_primary')[:120]!r}); rounded to {p.deadline}")
            sub = parse_cumulative(m.get("yes_sub_title", ""))
            if sub and sub.deadline != p.deadline:
                issues.append(f"{m['ticker']}: subtitle says {sub.deadline}, rules say {p.deadline} (using rules)")
            markets.append({"ticker": m["ticker"], "label": m.get("yes_sub_title"), "deadline": p.deadline})
        ladder = {"platform": "kalshi", "event_ticker": ident, "shape": shape, "markets": markets}
    else:
        ev = fp.fetch_event(client, ident)
        for m in sorted(ev.get("markets") or [], key=lambda m: m.get("endDate") or ""):
            if m.get("closed") or not m.get("active"):
                continue
            label = m.get("groupItemTitle") or m.get("question")
            if shape == "buckets":
                p = parse_bucket(label, m.get("question", ""))
            elif not DATE_LABEL.search(label):
                # e.g. "Super Heavy booster explodes?" sitting in a dated event
                issues.append(f"{m['id']}: skipped non-date market {label!r}")
                continue
            else:
                p = parse_cumulative(m.get("question", ""), m.get("description", ""))
                # FOMC "by meeting" ladders: the date is the meeting's last day.
                if m.get("description") and "currently scheduled for" in m["description"]:
                    p = parse_cumulative(m["description"])
            if p is None:
                issues.append(f"{m['id']}: could not parse deadline from {label!r} / {m.get('question')!r}")
                continue
            if p.deadline is not None and p.deadline <= today:
                continue
            entry = {"id": str(m["id"]), "label": label, "deadline": p.deadline}
            if p.beyond:
                entry = {"id": str(m["id"]), "label": label, "beyond": True}
            markets.append(entry)
        ladder = {"platform": "polymarket", "event_slug": ident, "shape": shape, "markets": markets}
    return ladder, issues


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.discover")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("scan")
    s.add_argument("--min-volume", type=float, default=25000)
    d = sub.add_parser("draft")
    d.add_argument("candidates", type=Path)
    d.add_argument("--today", type=date.fromisoformat, default=None)
    d.add_argument("--out", type=Path, default=None)
    args = ap.parse_args(argv)
    client = Client(cache_dir=ROOT / ".cache" / "discover" / datetime.now(timezone.utc).strftime("%Y-%m-%d"))

    if args.cmd == "scan":
        rows = scan(client, args.min_volume)
        out = ROOT / "out" / "discovery" / "candidates.md"
        out.parent.mkdir(parents=True, exist_ok=True)
        lines = ["| platform | id | title | n | volume | exclusive | labels |", "|---|---|---|---|---|---|---|"]
        for r in rows:
            lines.append(f"| {r['platform']} | {r['id']} | {r['title']} | {r['n']} | {r['volume']:,.0f} | {r['exclusive']} | {'; '.join(map(str, r['labels'][:6]))} |")
        out.write_text("\n".join(lines) + "\n")
        print(f"{len(rows)} candidates -> {out} ({client.requests_made} requests)")
        return 0

    today = args.today or datetime.now(timezone.utc).date()
    cands = yaml.safe_load(args.candidates.read_text())
    events, all_issues = [], []
    for c in cands:
        ev = {k: c[k] for k in ("id", "name", "description", "category") if k in c}
        ev["venues"] = {}
        for key, v in c["venues"].items():
            ladder, issues = draft_ladder(client, v.get("platform", key), v["id"], v.get("shape", "cumulative"), today)
            ev["venues"][key] = ladder
            all_issues += [f"{c['id']}/{key}: {i}" for i in issues]
        ev["primary_venue"] = c.get("primary_venue", next(iter(c["venues"])))
        events.append(ev)
    text = yaml.safe_dump(events, sort_keys=False, allow_unicode=True, width=120)
    if args.out:
        args.out.write_text(text)
    else:
        sys.stdout.write(text)
    print(f"\n# {len(all_issues)} issues ({client.requests_made} requests):", file=sys.stderr)
    for i in all_issues:
        print(f"#  - {i}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
