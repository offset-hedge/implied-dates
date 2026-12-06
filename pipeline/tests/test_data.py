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


def test_paper_contracts_are_consistent():
    path = DATA / "contracts.json"
    if not path.exists():
        pytest.skip("no data/contracts.json yet")
    reg = json.loads(path.read_text())
    doc = load()
    syms = [c["symbol"] for c in reg]
    assert len(syms) == len(set(syms)), "duplicate contract symbols"
    for e in doc["events"]:
        mine = [c for c in reg if c["event_id"] == e["id"]]
        assert sum(c["status"] == "open" for c in mine) <= 1, e["id"]
        if e["status"] == "active":
            assert e["contract"] and e["contract"]["status"] == "open", f"{e['id']}: active event without an open contract"
    for c in reg:
        if c["status"] == "open" and c["mark"]:
            assert c["listed_on"] <= c["marked_on"] <= doc["today"], c["symbol"]
            assert c["sell"] <= c["mark"] <= c["buy"] <= c["cap"], c["symbol"]
        if c["status"] == "settled":
            assert c["settlement_date"] <= c["cap"] and not c["tradeable"], c["symbol"]
