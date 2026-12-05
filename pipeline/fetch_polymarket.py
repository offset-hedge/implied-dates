"""Polymarket public market data (no auth, no API key).

Endpoints (docs.polymarket.com, checked 2026-12-05):
  Gamma  GET /events/slug/{slug}            metadata, rules text, volume, lastTradePrice
  CLOB   GET /book?token_id={yes_token}     best bid / best ask for the YES token
  Data   GET /v2/trades?condition=..&limit=1  last-trade timestamp

Notes:
- The CLOB book's `last_trade_price` is the last fill on *either* outcome
  token, so it is not a YES price; we use Gamma's `lastTradePrice` instead.
- The Data API trade feed includes trader wallets/pseudonyms. We read only
  the timestamp and never store anything else from it.
- Volume is in USDC.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

from .deadlines import parse_bucket, parse_cumulative
from .http import Client, FetchError
from .ladder import Quote

GAMMA = "https://gamma-api.polymarket.com"
CLOB = "https://clob.polymarket.com"
DATA = "https://data-api.polymarket.com"


def _f(x) -> float | None:
    if x is None or x == "":
        return None
    return float(x)


def event_url(slug: str) -> str:
    return f"https://polymarket.com/event/{slug}"


def fetch_event(client: Client, slug: str) -> dict:
    return client.get_json(f"{GAMMA}/events/slug/{slug}")


def yes_token(m: dict) -> str | None:
    try:
        outcomes = json.loads(m.get("outcomes") or "[]")
        tokens = json.loads(m.get("clobTokenIds") or "[]")
    except (TypeError, json.JSONDecodeError):
        return None
    if not tokens:
        return None
    idx = outcomes.index("Yes") if "Yes" in outcomes else 0
    return tokens[idx]


def fetch_book_top(client: Client, token_id: str) -> tuple[float | None, float | None]:
    b = client.get_json(f"{CLOB}/book", {"token_id": token_id})
    bids = [float(x["price"]) for x in b.get("bids") or []]
    asks = [float(x["price"]) for x in b.get("asks") or []]
    return (max(bids) if bids else None, min(asks) if asks else None)


def fetch_last_trade_time(client: Client, condition_id: str) -> datetime | None:
    r = client.get_json(f"{DATA}/v2/trades", {"condition": condition_id, "limit": 1})
    data = r.get("data") or []
    if not data or data[0].get("timestamp") is None:
        return None
    return datetime.fromtimestamp(int(data[0]["timestamp"]), tz=timezone.utc)


def resolved_yes(m: dict) -> bool:
    if not m.get("closed"):
        return False
    try:
        prices = [float(x) for x in json.loads(m.get("outcomePrices") or "[]")]
    except (TypeError, json.JSONDecodeError, ValueError):
        return False
    return bool(prices) and prices[0] >= 0.999


def fetch_quotes(client: Client, ladder_key: str, ladder: dict) -> tuple[list[Quote], list[str]]:
    warnings: list[str] = []
    ev = fetch_event(client, ladder["event_slug"])
    by_id = {str(m["id"]): m for m in ev.get("markets") or []}
    quotes: list[Quote] = []
    for cm in ladder["markets"]:
        m = by_id.get(str(cm["id"]))
        if not m:
            warnings.append(f"polymarket market {cm['id']} not found in {ladder['event_slug']}")
            continue
        label = m.get("groupItemTitle") or m.get("question") or ""
        # Re-check the human-reviewed deadline against today's market text.
        if ladder.get("shape") == "buckets":
            parsed = parse_bucket(label, m.get("question", ""))
        else:
            parsed = parse_cumulative(m.get("description", ""), m.get("question", ""))
        if not cm.get("beyond") and parsed and parsed.deadline != cm.get("deadline"):
            warnings.append(f"deadline_mismatch {cm['id']}: yaml={cm.get('deadline')} text={parsed.deadline}")

        bid, ask = _f(m.get("bestBid")), _f(m.get("bestAsk"))
        token = yes_token(m)
        if token and not m.get("closed"):
            try:
                bid, ask = fetch_book_top(client, token)
            except FetchError as e:  # fall back to Gamma's cached top of book
                warnings.append(f"clob book failed for {cm['id']}: {e}")
        volume = _f(m.get("volumeNum")) or _f(m.get("volume")) or 0.0
        last = _f(m.get("lastTradePrice"))
        if not volume or not last:
            last = None
        ltt = None
        if volume and m.get("conditionId"):
            try:
                ltt = fetch_last_trade_time(client, m["conditionId"])
            except FetchError as e:
                warnings.append(f"trade feed failed for {cm['id']}: {e}")
        quotes.append(
            Quote(
                venue=ladder_key,
                platform="polymarket",
                market_id=str(m["id"]),
                label=label,
                deadline=cm.get("deadline"),
                bid=bid,
                ask=ask,
                last=last,
                volume=volume,
                last_trade_time=ltt,
                url=event_url(ladder["event_slug"]),
                status="closed" if m.get("closed") else ("active" if m.get("active") else "inactive"),
                resolved_yes=resolved_yes(m),
                beyond=bool(cm.get("beyond", False)),
            )
        )
    return quotes, warnings
