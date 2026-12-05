"""Kalshi public market data (no auth, no API key).

Endpoints (docs.kalshi.com, checked 2026-12-05):
  GET /events/{event_ticker}?with_nested_markets=true   markets + rules text
  GET /markets/{ticker}                                 fallback for one market
  GET /markets/trades?ticker=...&limit=1                last-trade timestamp

Prices are fixed-point dollar strings (`*_dollars`); volume is in contracts
(`volume_fp`). An empty book side shows as bid 0.00 / ask 1.00, which the
spread rule handles naturally.
"""
from __future__ import annotations

from datetime import datetime

from .deadlines import parse_cumulative
from .http import Client
from .ladder import Quote

BASE = "https://api.elections.kalshi.com/trade-api/v2"


def _f(x) -> float | None:
    if x is None or x == "":
        return None
    return float(x)


def _ts(s: str | None) -> datetime | None:
    if not s:
        return None
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def market_url(series_ticker: str) -> str:
    return f"https://kalshi.com/markets/{series_ticker.lower()}"


def fetch_event(client: Client, event_ticker: str) -> tuple[dict, list[dict]]:
    r = client.get_json(f"{BASE}/events/{event_ticker}", {"with_nested_markets": "true"})
    ev = r.get("event") or {}
    markets = ev.get("markets") or r.get("markets") or []
    return ev, markets


def fetch_market(client: Client, ticker: str) -> dict | None:
    r = client.get_json(f"{BASE}/markets/{ticker}")
    return r.get("market")


def fetch_last_trade_time(client: Client, ticker: str) -> datetime | None:
    r = client.get_json(f"{BASE}/markets/trades", {"ticker": ticker, "limit": 1})
    trades = r.get("trades") or []
    return _ts(trades[0].get("created_time")) if trades else None


def to_quote(m: dict, ladder_key: str, cfg_market: dict, series_ticker: str, ltt: datetime | None) -> Quote:
    volume = _f(m.get("volume_fp")) or 0.0
    last = _f(m.get("last_price_dollars"))
    if not volume or not last:
        last = None  # never traded
    return Quote(
        venue=ladder_key,
        platform="kalshi",
        market_id=m["ticker"],
        label=m.get("yes_sub_title") or cfg_market.get("label", ""),
        deadline=cfg_market.get("deadline"),
        bid=_f(m.get("yes_bid_dollars")),
        ask=_f(m.get("yes_ask_dollars")),
        last=last,
        volume=volume,
        last_trade_time=ltt,
        url=market_url(series_ticker),
        status=m.get("status", ""),
        resolved_yes=(m.get("result") == "yes"),
        beyond=bool(cfg_market.get("beyond", False)),
    )


def fetch_quotes(client: Client, ladder_key: str, ladder: dict) -> tuple[list[Quote], list[str]]:
    """Quotes for every market listed in one Kalshi ladder of events.yaml,
    plus warnings (missing markets, deadline text that no longer matches)."""
    warnings: list[str] = []
    ev, markets = fetch_event(client, ladder["event_ticker"])
    series = ev.get("series_ticker") or ladder["event_ticker"].split("-")[0]
    by_ticker = {m["ticker"]: m for m in markets}
    quotes: list[Quote] = []
    for cm in ladder["markets"]:
        m = by_ticker.get(cm["ticker"]) or fetch_market(client, cm["ticker"])
        if not m:
            warnings.append(f"kalshi market {cm['ticker']} not found")
            continue
        parsed = parse_cumulative(m.get("rules_primary", ""), m.get("yes_sub_title", ""))
        if not cm.get("beyond") and parsed and parsed.deadline != cm.get("deadline"):
            warnings.append(
                f"deadline_mismatch {cm['ticker']}: yaml={cm.get('deadline')} rules={parsed.deadline}"
            )
        ltt = fetch_last_trade_time(client, cm["ticker"]) if float(m.get("volume_fp") or 0) > 0 else None
        quotes.append(to_quote(m, ladder_key, cm, series, ltt))
    return quotes, warnings
