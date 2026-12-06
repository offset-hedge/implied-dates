"""Sanity checks on the real output in data/ (run after every pipeline run;
a failure here blocks the daily commit). Skipped if no data exists yet."""
import json
import re
from datetime import date
from pathlib import Path

import pytest

from pipeline import build

DATA = build.ROOT / "data"
CURRENT = DATA / "current.json"
pytestmark = pytest.mark.skipif(not CURRENT.exists(), reason="no data/current.json yet")


def load():
    return json.loads(CURRENT.read_text())


def test_every_configured_event_is_present():
    ids = {e["id"] for e in build.load_config(build.ROOT / "pipeline" / "config" / "events.yaml")}
    assert ids == {e["id"] for e in load()["events"]}


def test_headline_numbers_are_sane():
    doc = load()
    today = date.fromisoformat(doc["today"])
    for e in doc["events"]:
        if e["status"] != "active":
            continue
        h = e["headline"]
        cap = date.fromisoformat(h["cap_date"])
        assert today < cap, e["id"]
        assert today <= date.fromisoformat(h["implied_date"]) <= cap, e["id"]
        assert 0.0 <= h["p_beyond_cap"] <= 1.0 and abs(h["p_beyond_cap"] + h["p_by_cap"] - 1) < 1e-3, e["id"]
        if h["median_date"]:
            assert today <= date.fromisoformat(h["median_date"]) <= cap, e["id"]
        for v in e["venues"]:
            bs = [b for _, b in v["curve"]]
            assert bs == sorted(bs) and all(0 <= b <= 1 for b in bs), f"{e['id']}/{v['key']}: curve not monotone in [0,1]"
            for p in v["points"]:
                assert p["source_url"].startswith(("https://kalshi.com/", "https://polymarket.com/")), e["id"]


def test_history_is_ordered_and_unique():
    for path in (DATA / "history").glob("*.json"):
        dates = [r["date"] for r in json.loads(path.read_text())]
        assert dates == sorted(set(dates)), f"{path.name}: history out of order or duplicated"


def test_no_personal_data_in_outputs():
    blob = CURRENT.read_text() + "".join(p.read_text() for p in (DATA / "history").glob("*.json"))
    for key in ("proxy_wallet", "pseudonym", "submitted_by", "transaction_hash"):
        assert key not in blob, key
    assert not re.search(r"[\w.+-]+@[\w-]+\.[a-z]{2,}", blob), "email-like string in outputs"


def test_outputs_carry_no_trading_fields():
    """The site is research only: no contracts, quotes or paper-money fields in the data."""
    doc = load()
    assert "paper_dollars_per_day" not in doc
    assert not any("contract" in e for e in doc["events"])
    for p in (DATA / "history").glob("*.json"):
        assert not any("contract" in r for r in json.loads(p.read_text())), p.name
    assert not (DATA / "contracts.json").exists()


BT = DATA / "backtest"


@pytest.mark.skipif(not (BT / "index.json").exists(), reason="no backtest yet")
def test_backtest_outputs_are_consistent():
    idx = json.loads((BT / "index.json").read_text())
    ids = [e["id"] for e in idx["events"]]
    assert len(ids) == len(set(ids)), "duplicate backtest ids"
    blob = (BT / "index.json").read_text()
    for e in idx["events"]:
        path = BT / "events" / f"{e['id']}.json"
        assert path.exists(), e["id"]
        doc = json.loads(path.read_text())
        blob += path.read_text()
        days = [r[0] for r in doc["headline"]]
        assert days == sorted(set(days)), f"{e['id']}: rows out of order"
        for d, _venue, implied, median, p25, p75, cap, p_beyond, n in doc["headline"]:
            assert d < cap and d <= implied <= cap and n >= 3 and 0 <= p_beyond <= 1, (e["id"], d)
            assert not median or d <= median <= cap, (e["id"], d)
            assert not (p25 and p75) or p25 <= p75, (e["id"], d)
        o = doc["outcome"]
        if o["status"] == "occurred" and days:
            assert days[-1] < o["date"], f"{e['id']}: rows after the event"
    for key in ("proxy_wallet", "pseudonym", "submitted_by", "transaction_hash"):
        assert key not in blob, key
    assert not re.search(r"[\w.+-]+@[\w-]+\.[a-z]{2,}", blob), "email-like string in backtest outputs"
