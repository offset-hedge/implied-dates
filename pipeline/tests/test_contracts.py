"""Paper timing futures: listing, marks, bid/ask sides and settlement."""
import json
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from pipeline import build, contracts
from pipeline.http import Client
from pipeline.implied import compute
from pipeline.ladder import Quote, build_curve

TODAY = date(2026, 12, 5)
NOW = datetime(2026, 12, 5, 23, 0, tzinfo=timezone.utc)
FIX = Path(__file__).parent / "fixtures"


def q(deadline, bid, ask, beyond=False, last=None):
    return Quote(venue="kalshi", platform="kalshi", market_id=f"M-{deadline}", label="", deadline=deadline,
                 bid=bid, ask=ask, last=last, volume=1000.0, last_trade_time=None, url="https://kalshi.com/x",
                 beyond=beyond)


CURVE = [(date(2027, 3, 31), 0.2), (date(2027, 6, 30), 0.5), (date(2027, 12, 31), 0.8)]
EV = {"id": "openai-ipo"}


def entry(cap="2027-12-31", status="active", **kw):
    return dict(status=status, headline={"cap_date": cap}, **kw)


def test_symbol():
    assert contracts.symbol("openai-ipo", date(2027, 9, 30)) == "OPENAI-IPO-27SEP30"


def test_side_quotes_cumulative_and_buckets():
    later = contracts.side_quotes([q(date(2027, 1, 31), 0.40, 0.44), q(None, 0.30, 0.34, beyond=True)], "later")
    assert (later[0].bid, later[0].ask) == (0.40, 0.40)  # dated at the bid
    assert (later[1].bid, later[1].ask) == (0.34, 0.34)  # beyond at the ask
    earlier = contracts.side_quotes([q(date(2027, 1, 31), 0.40, 0.44), q(None, 0.30, 0.34, beyond=True)], "earlier")
    assert (earlier[0].bid, earlier[1].bid) == (0.44, 0.30)
    wide = q(date(2027, 1, 31), 0.10, 0.50, last=0.3)
    assert contracts.side_quotes([wide], "later")[0] is wide  # same last-trade fallback as the mark
    with pytest.raises(ValueError):
        contracts.side_quotes([], "sideways")


def test_later_side_is_later():
    quotes = [q(date(2027, 3, 31), 0.18, 0.22), q(date(2027, 6, 30), 0.48, 0.52), q(date(2027, 12, 31), 0.78, 0.82)]
    pts = {s: build_curve(contracts.side_quotes(quotes, s), "cumulative", TODAY, NOW).points for s in contracts.SIDES}
    mid = build_curve(quotes, "cumulative", TODAY, NOW).points
    cap = date(2027, 12, 31)
    e = {k: contracts.capped_expected_days(v, TODAY, cap)[0] for k, v in dict(pts, mid=mid).items()}
    assert e["earlier"] < e["mid"] < e["later"]


def test_mark_equals_headline_and_extends_flat():
    days, ext = contracts.capped_expected_days(CURVE, TODAY, date(2027, 12, 31))
    assert not ext and days == pytest.approx(compute(CURVE, TODAY).expected_days)
    # shorter cap: truncated, same as the cross-venue comparison
    days, ext = contracts.capped_expected_days(CURVE, TODAY, date(2027, 6, 30))
    assert not ext and days == pytest.approx(compute(CURVE, TODAY, cap=date(2027, 6, 30)).expected_days)
    # longer cap: B held flat at 0.8 for the extra 31 days -> + 31 * 0.2
    days, ext = contracts.capped_expected_days(CURVE, TODAY, date(2028, 1, 31))
    assert ext and days == pytest.approx(compute(CURVE, TODAY).expected_days + 31 * 0.2)
    assert contracts.capped_expected_days([], TODAY, date(2027, 1, 1)) is None


def test_lists_marks_and_quotes_both_sides():
    reg = []
    sides = {"mid": CURVE, "later": [(d, b - 0.05) for d, b in CURVE], "earlier": [(d, b + 0.05) for d, b in CURVE]}
    c = contracts.update(reg, EV, entry(), sides, TODAY)
    assert c["symbol"] == "OPENAI-IPO-27DEC31" and c["status"] == "open" and c["tradeable"]
    assert c["dollars_per_day"] == 1 and len(reg) == 1
    assert c["mark"] == compute(CURVE, TODAY).expected_date.isoformat()
    assert c["sell"] < c["mark"] < c["buy"] and c["spread_days"] > 0
    # next day: same contract, re-marked; a later ladder cap does not relist
    c2 = contracts.update(reg, EV, entry(cap="2028-06-30"), sides, date(2026, 12, 6))
    assert c2["symbol"] == c["symbol"] and c2["marked_on"] == "2026-12-06" and len(reg) == 1


def test_buy_never_below_mark():
    sides = {"mid": CURVE, "later": [(d, b + 0.1) for d, b in CURVE], "earlier": [(d, b - 0.1) for d, b in CURVE]}
    c = contracts.update([], EV, entry(), sides, TODAY)
    assert c["sell"] == c["mark"] == c["buy"] and c["spread_days"] == 0


def test_no_curve_keeps_last_mark():
    reg = []
    contracts.update(reg, EV, entry(), {"mid": CURVE}, TODAY)
    mark = reg[0]["mark"]
    c = contracts.update(reg, EV, {"status": "insufficient_data", "headline": None}, None, date(2026, 12, 6))
    assert c["mark"] == mark and not c["tradeable"] and c["flags"] == ["no_mark_today"]


def test_settles_at_cap_then_relists():
    reg = []
    contracts.update(reg, EV, entry(cap="2026-12-31"), {"mid": [(date(2026, 12, 31), 0.3)]}, TODAY)
    # the ladder has rolled to a later cap; the first contract settles at its own cap
    c = contracts.update(reg, EV, entry(cap="2027-12-31"), {"mid": CURVE}, date(2026, 12, 31))
    first, second = reg
    assert first["status"] == "settled" and first["settlement_date"] == "2026-12-31"
    assert first["settlement_reason"] == "cap_reached" and not first["tradeable"]
    assert second["status"] == "open" and second["cap"] == "2027-12-31" and c["symbol"] == second["symbol"]


def test_settles_when_ladder_resolves_yes():
    reg = []
    contracts.update(reg, EV, entry(), {"mid": CURVE}, TODAY)
    # seen on Apr 2; the earliest Yes market was "by Mar 31" -> settles Mar 31
    res = {"status": "resolved", "resolved_by_deadline": "2027-03-31"}
    c = contracts.update(reg, EV, res, None, date(2027, 4, 2))
    assert c["status"] == "settled" and c["settlement_date"] == "2027-03-31" and c["settlement_reason"] == "event_resolved"
    assert len(reg) == 1  # resolved events don't relist
    # seen the same day it resolves, before the market's deadline -> settles that day
    reg = []
    contracts.update(reg, EV, entry(), {"mid": CURVE}, TODAY)
    c = contracts.update(reg, EV, res, None, date(2027, 2, 10))
    assert c["settlement_date"] == "2027-02-10"


def test_reviewed_date_overrides():
    reg = []
    contracts.update(reg, EV, entry(), {"mid": CURVE}, TODAY)
    contracts.update(reg, EV, {"status": "resolved", "resolved_by_deadline": "2027-03-31"}, None, date(2027, 4, 2))
    c = contracts.update(reg, dict(EV, resolved=date(2027, 3, 3)), {"status": "resolved"}, None, date(2027, 4, 5))
    assert c["settlement_date"] == "2027-03-03" and c["settlement_reason"] == "event_date_reviewed"
    assert c["settled_on"] == "2027-04-02"  # first settlement day kept


def test_build_writes_registry_and_history(tmp_path):
    def run(day):
        client = Client(cache_dir=FIX / "recorded", offline=True)
        now = datetime(day.year, day.month, day.day, 23, 0, tzinfo=timezone.utc)
        return build.run(FIX / "events_test.yaml", tmp_path / "data", tmp_path / "out", client, day, now)

    doc = run(TODAY)
    reg = json.loads((tmp_path / "data" / "contracts.json").read_text())
    assert {c["event_id"] for c in reg} == {e["id"] for e in doc["events"]}
    for e in doc["events"]:
        c = e["contract"]
        assert c["mark"] == e["headline"]["implied_date"]  # lists at the headline cap
        assert c["sell"] <= c["mark"] <= c["buy"]
    hist = json.loads((tmp_path / "data" / "history" / "openai-ipo.json").read_text())
    assert hist[-1]["contract"]["symbol"] == "OPENAI-IPO-27SEP30"
    # same recording replayed a day later: same contracts, no duplicates
    run(date(2026, 12, 6))
    reg2 = json.loads((tmp_path / "data" / "contracts.json").read_text())
    assert [c["symbol"] for c in reg2] == [c["symbol"] for c in reg]
    assert all(c["marked_on"] == "2026-12-06" for c in reg2)
