"""Sanity checks on the real output in data/ (run after every pipeline run;
a failure here blocks the daily commit). Each venue's dataset is checked on its
own: Kalshi in data/, Polymarket in data/polymarket/. Skipped if no data exists yet."""
import json
import re
from datetime import date
from pathlib import Path

import pytest

from pipeline import build, platforms

DATA = build.ROOT / "data"
pytestmark = pytest.mark.skipif(not (DATA / "current.json").exists(), reason="no data/current.json yet")
PLATFORMS = pytest.mark.parametrize("platform", platforms.PLATFORMS)
OTHER = {"kalshi": "polymarket", "polymarket": "kalshi"}


def root(platform: str) -> Path:
    return platforms.data_dir(DATA, platform)


def load(platform: str) -> dict:
    return json.loads((root(platform) / "current.json").read_text())


@PLATFORMS
def test_every_configured_event_with_a_ladder_there_is_present(platform):
    config = build.load_config(build.ROOT / "pipeline" / "config" / "events.yaml")
    ids = {e["id"] for e in config if platforms.for_platform(e, platform)}
    assert ids == {e["id"] for e in load(platform)["events"]}


@PLATFORMS
def test_each_dataset_holds_one_venue_only(platform):
    """Nothing from the other venue: no ladders, points, history, backtest ladders or text."""
    doc = load(platform)
    assert doc["platform"] == platform
    for e in doc["events"]:
        assert all(v["platform"] == platform for v in e.get("venues", [])), e["id"]
        assert all(p["platform"] == platform for p in e.get("ladder_points", [])), e["id"]
        if e.get("headline"):
            assert e["headline"]["platform"] == platform, e["id"]
        assert OTHER[platform] not in json.dumps(e).lower(), f"{e['id']}: mentions {OTHER[platform]}"
    for p in (root(platform) / "history").glob("*.json"):
        for r in json.loads(p.read_text()):
            assert platforms.platform_of(r["venue"], {}) == platform, p.name
            assert all(platforms.platform_of(pt["venue"], {}) == platform for pt in r.get("points", [])), p.name
    bt = root(platform) / "backtest"
    if (bt / "index.json").exists():
        assert json.loads((bt / "index.json").read_text())["platforms"] == [platform]
        for p in (bt / "events").glob("*.json"):
            assert all(lad["platform"] == platform for lad in json.loads(p.read_text())["ladders"]), p.name
    if platform == "kalshi":
        assert "polymarket" not in (build.ROOT / "out" / "daily_post.md").read_text().lower()


@PLATFORMS
def test_headline_numbers_are_sane(platform):
    doc = load(platform)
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
                assert p["source_url"].startswith(f"https://{platform}.com/"), e["id"]


@PLATFORMS
def test_history_is_ordered_and_unique(platform):
    for path in (root(platform) / "history").glob("*.json"):
        dates = [r["date"] for r in json.loads(path.read_text())]
        assert dates == sorted(set(dates)), f"{path.name}: history out of order or duplicated"


@PLATFORMS
def test_no_personal_data_in_outputs(platform):
    blob = (root(platform) / "current.json").read_text() + "".join(
        p.read_text() for p in (root(platform) / "history").glob("*.json"))
    for key in ("proxy_wallet", "pseudonym", "submitted_by", "transaction_hash"):
        assert key not in blob, key
    assert not re.search(r"[\w.+-]+@[\w-]+\.[a-z]{2,}", blob), "email-like string in outputs"


@PLATFORMS
def test_outputs_carry_no_trading_fields(platform):
    """The site is research only: no contracts, quotes or paper-money fields in the data."""
    doc = load(platform)
    assert "paper_dollars_per_day" not in doc
    assert not any("contract" in e for e in doc["events"])
    for p in (root(platform) / "history").glob("*.json"):
        assert not any("contract" in r for r in json.loads(p.read_text())), p.name
    assert not (root(platform) / "contracts.json").exists()


@PLATFORMS
def test_backtest_outputs_are_consistent(platform):
    bt = root(platform) / "backtest"
    if not (bt / "index.json").exists():
        pytest.skip("no backtest yet")
    idx = json.loads((bt / "index.json").read_text())
    ids = [e["id"] for e in idx["events"]]
    assert len(ids) == len(set(ids)), "duplicate backtest ids"
    blob = (bt / "index.json").read_text()
    for e in idx["events"]:
        path = bt / "events" / f"{e['id']}.json"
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
