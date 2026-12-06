"""Integration tests: replay recorded API responses (2026-12-05) through the
whole pipeline. Offline client -> any unrecorded request raises, so these
tests can never touch the network. `run` returns the Kalshi dataset;
`run_all` returns {platform: dataset}."""
import json
import shutil
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from pipeline import build, platforms
from pipeline.http import Client, FetchError

FIX = Path(__file__).parent / "fixtures"
CONFIG = FIX / "events_test.yaml"
TODAY = date(2026, 12, 5)
NOW = datetime(2026, 12, 5, 23, 0, tzinfo=timezone.utc)


def run_all(tmp_path, fixtures=FIX / "recorded", today=TODAY, now=NOW):
    client = Client(cache_dir=fixtures, offline=True)
    return build.run(CONFIG, tmp_path / "data", tmp_path / "out", client, today, now)


def run(tmp_path, **kw):
    return run_all(tmp_path, **kw)["kalshi"]


def by_id(doc):
    return {e["id"]: e for e in doc["events"]}


def test_offline_client_never_hits_network(tmp_path):
    with pytest.raises(FetchError):
        Client(cache_dir=tmp_path, offline=True).get_json("https://example.invalid/x")


def test_full_build_from_fixtures(tmp_path):
    ev = by_id(run(tmp_path))
    assert set(ev) == {"openai-ipo", "gta6-pc", "next-fed-cut"}
    oa = ev["openai-ipo"]
    assert oa["status"] == "active"
    h = oa["headline"]
    assert h["venue"] == "kalshi"
    assert h["cap_date"] == "2027-09-30"
    assert h["n_points"] == 10
    # pinned from the 2026-12-05 recording
    assert h["implied_date"] == "2027-07-31"
    assert h["median_date"] == "2027-09-27"
    assert h["p_beyond_cap"] == pytest.approx(0.495)
    # every ladder point carries provenance, and the Kalshi dataset holds Kalshi only
    for p in oa["ladder_points"]:
        assert p["source_url"].startswith("https://kalshi.com/")
        assert p["price_method"] in ("midpoint", "last_trade")
        assert p["deadline"] > TODAY.isoformat()
    assert [v["key"] for v in oa["venues"]] == ["kalshi"] and oa["cross_venue"] is None


def test_each_venue_gets_its_own_dataset(tmp_path):
    docs = run_all(tmp_path)
    assert set(docs) == {"kalshi", "polymarket"}
    for plat, doc in docs.items():
        assert doc["platform"] == plat
        for e in doc["events"]:
            assert {v["platform"] for v in e["venues"]} == {plat}, (plat, e["id"])
            assert e["headline"]["platform"] == plat
    # the same event, read from Polymarket's ladder alone (its cap is 2027-06-30)
    pm = by_id(docs["polymarket"])["openai-ipo"]
    assert pm["headline_venue"] == "polymarket" and pm["headline"]["cap_date"] == "2027-06-30"
    assert pm["cross_venue"] is None  # venues are never compared with each other
    assert (tmp_path / "data" / "polymarket" / "current.json").exists()
    hist = json.loads((tmp_path / "data" / "polymarket" / "history" / "openai-ipo.json").read_text())
    assert hist[0]["venue"] == "polymarket" and all(p["venue"] == "polymarket" for p in hist[0]["points"])
    k = json.loads((tmp_path / "data" / "history" / "openai-ipo.json").read_text())
    assert all(p["venue"] == "kalshi" for p in k[0]["points"])


def test_per_venue_text_overrides(tmp_path):
    ev = {"id": "x", "description": "both", "notes": "Kalshi and Polymarket differ", "primary_venue": "polymarket",
          "text": {"kalshi": {"notes": None}}, "venues": {"polymarket": {"platform": "polymarket"}, "kalshi": {"platform": "kalshi"}}}
    k = platforms.for_platform(ev, "kalshi")
    assert k["primary_venue"] == "kalshi" and list(k["venues"]) == ["kalshi"] and k["notes"] is None and "text" not in k
    p = platforms.for_platform(ev, "polymarket")
    assert p["notes"] == "Kalshi and Polymarket differ" and list(p["venues"]) == ["polymarket"]
    assert platforms.for_platform({**ev, "venues": {"kalshi": {"platform": "kalshi"}}}, "polymarket") is None


def test_bucket_ladder_from_fixtures(tmp_path):
    pc = by_id(run_all(tmp_path)["polymarket"])["gta6-pc"]
    buckets = next(v for v in pc["venues"] if v["key"] == "polymarket_buckets")
    assert buckets["shape"] == "buckets"
    curve = [b for _, b in buckets["curve"]]
    assert curve == sorted(curve) and len(curve) == 4
    beyond = [p for p in buckets["points"] if p["beyond"]]
    assert len(beyond) == 1
    # normalized: P(beyond) = 1 - B(last bucket end)
    assert buckets["metrics"]["p_beyond_cap"] == pytest.approx(1 - curve[-1], abs=1e-4)


def test_outputs_written(tmp_path):
    run(tmp_path)
    doc = json.loads((tmp_path / "data" / "current.json").read_text())
    assert doc["today"] == "2026-12-05"
    hist = json.loads((tmp_path / "data" / "history" / "openai-ipo.json").read_text())
    assert [r["date"] for r in hist] == ["2026-12-05"]
    assert hist[0]["points"]
    post = (tmp_path / "out" / "daily_post.md").read_text()
    assert "review before posting" in post and "OpenAI IPO" in post


def test_history_is_append_only(tmp_path):
    run(tmp_path)
    run(tmp_path)  # same-day rerun replaces today's record only
    hpath = tmp_path / "data" / "history" / "openai-ipo.json"
    assert len(json.loads(hpath.read_text())) == 1
    # next day: appended, and deltas vs yesterday are computed
    doc = run(tmp_path, today=date(2026, 12, 6), now=datetime(2026, 12, 6, 23, 0, tzinfo=timezone.utc))
    hist = json.loads(hpath.read_text())
    assert [r["date"] for r in hist] == ["2026-12-05", "2026-12-06"]
    assert isinstance(by_id(doc)["openai-ipo"]["delta_1d_days"], int)
    # refuses to write a record dated before the last one
    with pytest.raises(ValueError):
        build.append_history(hpath, {"date": "2026-12-01"})


def test_api_failure_keeps_previous_data_and_flags_stale(tmp_path):
    run(tmp_path)  # day 1 succeeds
    broken = tmp_path / "fixtures"
    shutil.copytree(FIX / "recorded", broken)
    removed = list(broken.glob("api-trade-api-v2-events-KXIPOOPENAI__*.json"))
    assert removed
    for f in removed:
        f.unlink()  # Kalshi event call for openai-ipo now "fails"
    doc = run(tmp_path, fixtures=broken, today=date(2026, 12, 6),
              now=datetime(2026, 12, 6, 23, 0, tzinfo=timezone.utc))
    oa = by_id(doc)["openai-ipo"]
    assert "stale" in oa["flags"] and "fetch_failed" in oa["flags"]
    k = next(v for v in oa["venues"] if v["key"] == "kalshi")
    assert k["status"] == "stale_previous_data" and k["points"]
    assert oa["last_updated"].startswith("2026-12-05")  # still yesterday's data
    hist = json.loads((tmp_path / "data" / "history" / "openai-ipo.json").read_text())
    assert [r["date"] for r in hist] == ["2026-12-05"]  # no fake record for today
    # other events in the same run are unaffected
    assert "fetch_failed" not in by_id(doc)["gta6-pc"]["flags"]


def test_fixtures_contain_no_personal_data():
    blob = "".join(p.read_text() for p in (FIX / "recorded").glob("*.json"))
    for key in ("proxy_wallet", "pseudonym", "submitted_by", "transaction_hash"):
        assert key not in blob


def test_config_validates():
    events = build.load_config(build.ROOT / "pipeline" / "config" / "events.yaml")
    assert 10 <= len(events) <= 20
    for e in events:
        # inclusion rule: on both venues, or one ladder with > 10 points
        platforms = {ladder["platform"] for ladder in e["venues"].values()}
        longest = max(sum(not m.get("beyond") for m in ladder["markets"]) for ladder in e["venues"].values())
        assert platforms == {"kalshi", "polymarket"} or longest > 10, f"{e['id']}: fails inclusion rule"
        for ladder in e["venues"].values():
            ds = [m["deadline"] for m in ladder["markets"] if not m.get("beyond")]
            assert ds == sorted(ds), f"{e['id']}: deadlines out of order"
