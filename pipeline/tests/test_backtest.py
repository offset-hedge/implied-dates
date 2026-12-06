"""Unit tests for the backtest (history.py, backtest.py, backtest_discover.py).
Synthetic inputs only: no network, no clock."""
from datetime import date, timedelta

import pytest

from pipeline import backtest as bt
from pipeline import backtest_discover as bd
from pipeline import history as H

D = date


def cum_ladder(results, start=D(2025, 1, 1)):
    """Monthly cumulative ladder with the given results (None = still open)."""
    ms = []
    for i, r in enumerate(results):
        dl = D(2025, 3 + 3 * i, 1) - timedelta(days=1)
        ms.append({"ticker": f"T{i}", "label": f"Before {dl}", "deadline": dl, "result": r,
                   "opened": start.isoformat() + "T00:00:00Z",
                   "closed": (dl + timedelta(days=1)).isoformat() + "T04:00:00Z" if r else None, "volume": 1000})
    return {"platform": "kalshi", "series": "TEST", "shape": "cumulative", "markets": ms}


def event(*ladders, primary="kalshi"):
    keys = ["kalshi", "polymarket"]
    return {"id": "e", "name": "E", "primary_venue": primary, "venues": dict(zip(keys, ladders))}


# --- history parsing ---------------------------------------------------------

def test_market_day_puts_both_venues_on_the_day_they_describe():
    # Kalshi daily candle ends at midnight ET (05:00 UTC in winter) the next day.
    assert H.market_day(1767502800) == D(2026, 1, 3)  # 2026-01-04T05:00Z
    # Polymarket daily point stamped ~00:00 UTC the next day.
    assert H.market_day(1761955211) == D(2025, 10, 31)  # 2025-11-01T00:00:11Z


def test_kalshi_candles_live_and_archive_field_names():
    live = [{"end_period_ts": 1788235200, "volume_fp": "43.00",
             "price": {"close_dollars": "0.1900", "previous_dollars": "0.1800"},
             "yes_bid": {"close_dollars": "0.1700"}, "yes_ask": {"close_dollars": "0.1800"}},
            {"end_period_ts": 1788235200 + 86400, "volume_fp": "0.00", "price": {"previous_dollars": "0.1900"},
             "yes_bid": {"close_dollars": "0.0000"}, "yes_ask": {"close_dollars": "1.0000"}}]
    obs = H.parse_kalshi_candles(live)
    assert [(o.bid, o.ask, o.last, o.volume) for o in obs] == [(0.17, 0.18, 0.19, 43.0), (0.0, 1.0, 0.19, 43.0)]
    arch = [{"end_period_ts": 1767502800, "volume": "100.00", "price": {"close": "0.8300", "previous": None},
             "yes_bid": {"close": "0.7800"}, "yes_ask": {"close": "0.8500"}}]
    o = H.parse_kalshi_candles(arch)[0]
    assert (o.bid, o.ask, o.last, o.volume) == (0.78, 0.85, 0.83, 100.0)


def test_as_of_carries_prices_over_short_gaps_only():
    obs = [H.DayObs(D(2025, 1, 1), None, None, 0.2, 0), H.DayObs(D(2025, 1, 10), None, None, 0.3, 0)]
    assert H.as_of(obs, D(2024, 12, 31), 7) is None
    assert H.as_of(obs, D(2025, 1, 5), 7).last == 0.2
    assert H.as_of(obs, D(2025, 1, 9), 7) is None  # 8 days stale
    assert H.as_of(obs, D(2025, 2, 1), 30).last == 0.3


def test_one_observation_per_day_keeps_the_last():
    pts = [{"t": 1761955211, "p": 0.4}, {"t": 1761955211 + 3600, "p": 0.5}]
    assert [o.last for o in H.parse_pm_history(pts)] == [0.5]


# --- outcomes ----------------------------------------------------------------

def test_outcome_bracket_and_early_close():
    lad = cum_ladder(["no", "no", "yes", "yes"])
    lad["markets"][2]["closed"] = "2025-07-20T15:00:00Z"  # closed early, when it happened
    lad["markets"][3]["closed"] = "2025-07-20T15:00:00Z"
    o = bt.derive_outcome(event(lad), D(2026, 1, 1))
    assert o["status"] == "occurred" and o["lo"] == "2025-05-31" and o["hi"] == "2025-08-31"
    assert o["date"] == "2025-07-20" and o["precision_days"] == 0


def test_outcome_without_early_close_uses_the_bracket_end():
    o = bt.derive_outcome(event(cum_ladder(["no", "yes", "yes"])), D(2026, 1, 1))
    assert o["date"] == "2025-05-31" and o["precision_days"] == (D(2025, 5, 31) - D(2025, 2, 28)).days


def test_outcome_not_by_cap_and_pending():
    assert bt.derive_outcome(event(cum_ladder(["no", "no", "no"])), D(2026, 1, 1))["status"] == "not_by_cap"
    assert bt.derive_outcome(event(cum_ladder(["no", None, None])), D(2026, 1, 1))["status"] == "pending"
    # All settled NO but the last deadline is still in the future: not final.
    assert bt.derive_outcome(event(cum_ladder(["no", "no"])), D(2025, 4, 1))["status"] == "pending"


def test_outcome_conflicting_venues():
    a = cum_ladder(["no", "no", "yes"])
    b = cum_ladder(["yes", "yes", "yes"])
    b["platform"] = "polymarket"
    assert bt.derive_outcome(event(a, b), D(2026, 1, 1))["status"] == "conflict"


def test_reviewed_outcome_wins():
    ev = event(cum_ladder(["no", "yes", "yes"]))
    ev["outcome"] = {"status": "occurred", "date": D(2025, 4, 2), "source": "press release"}
    o = bt.derive_outcome(ev, D(2026, 1, 1))
    assert o["date"] == "2025-04-02" and o["reviewed"] and o["source"] == "press release"


# --- reconstruction and scoring ------------------------------------------------

def flat_history(lad, prices, days):
    """Constant daily price per market over `days` (Kalshi-style tight books)."""
    start = D(2025, 1, 1)
    return {m["ticker"]: [H.DayObs(start + timedelta(days=i), p - 0.005, p + 0.005, p, 100.0 * i) for i in range(days)]
            for m, p in zip(lad["markets"], prices)}


def test_reconstruct_matches_the_live_math():
    lad = cum_ladder(["no", "no", "yes", "yes"])
    hist = flat_history(lad, [0.1, 0.3, 0.6, 0.8], 40)
    rows, stop = bt.reconstruct_venue("kalshi", lad, hist, D(2025, 1, 1), D(2025, 2, 9))
    assert stop is None and len(rows) == 40
    r = rows[0]
    from pipeline.implied import compute
    ref = compute([(m["deadline"], p) for m, p in zip(lad["markets"], [0.1, 0.3, 0.6, 0.8])], D(2025, 1, 1))
    assert r["implied"] == ref.expected_date and r["median"] == ref.median_date and r["n"] == 4


def test_reconstruct_drops_expired_deadlines_and_needs_three_points():
    lad = cum_ladder(["no", "no", "yes", "yes"])
    hist = flat_history(lad, [0.1, 0.3, 0.6, 0.8], 200)
    rows, _ = bt.reconstruct_venue("kalshi", lad, hist, D(2025, 3, 1), D(2025, 6, 10))
    assert rows[0]["n"] == 3  # Feb 28 deadline has passed
    assert rows[-1]["date"] == D(2025, 5, 30)  # from May 31 only two deadlines are left


def test_reconstruct_reports_the_first_settled_quote_and_keeps_going():
    lad = cum_ladder(["no", "yes", "yes", "yes"])
    hist = flat_history(lad, [0.1, 0.3, 0.6, 0.8], 120)
    for t in ("T1", "T2", "T3"):
        for o in hist[t]:
            if o.day >= D(2025, 3, 20):
                o.bid, o.ask = 0.99, 1.0
    rows, stop = bt.reconstruct_venue("kalshi", lad, hist, D(2025, 1, 1), D(2025, 4, 30), not_before=D(2025, 2, 28))
    assert stop == D(2025, 3, 20) and rows[-1]["date"] > D(2025, 3, 20)  # build() decides what the quote means


def test_b_at_interpolates_from_zero_today():
    curve = [(D(2025, 1, 11), 0.5), (D(2025, 1, 21), 1.0)]
    assert bt.b_at(curve, D(2025, 1, 1), D(2025, 1, 6)) == pytest.approx(0.25)
    assert bt.b_at(curve, D(2025, 1, 1), D(2025, 1, 16)) == pytest.approx(0.75)
    assert bt.b_at(curve, D(2025, 1, 1), D(2025, 2, 1)) is None


def test_scores_use_the_capped_target():
    row = {"date": D(2025, 1, 1), "venue": "kalshi", "implied": D(2025, 3, 1), "median": D(2025, 3, 1),
           "p25": None, "p75": None, "cap": D(2025, 4, 1), "p_beyond": 0.4, "n": 3,
           "curve": [(D(2025, 2, 1), 0.2), (D(2025, 4, 1), 0.6)]}
    # Happened after the cap: the target is the cap.
    o = {"status": "occurred", "date": "2025-07-01"}
    rows = [dict(row, date=D(2025, 7, 1) - timedelta(days=181))]
    s = bt.score_rows(rows, o)
    assert [x["h"] for x in s] == [180] and s[0]["realized"] == "2025-04-01" and s[0]["capped"]
    assert s[0]["error"] == (D(2025, 3, 1) - D(2025, 4, 1)).days
    assert (s[0]["pit_lo"], s[0]["pit_hi"]) == (pytest.approx(0.6), 1.0)


def test_days_with_little_chance_by_the_cap_are_not_scored():
    row = {"date": D(2025, 6, 1), "venue": "kalshi", "implied": D(2025, 9, 1), "median": None, "p25": None, "p75": None,
           "cap": D(2025, 9, 1), "p_beyond": 0.95, "n": 3, "curve": [(D(2025, 9, 1), 0.05)]}
    assert bt.score_rows([row], {"status": "not_by_cap", "cap": "2025-07-01"}) == []


def test_horizon_table_hit_rates_skip_ambiguous_cases():
    s = [{"h": 30, "error": 10, "baseline_error": 40, "pit_lo": 0.4, "pit_hi": 0.4},
         {"h": 30, "error": -20, "baseline_error": -5, "pit_lo": 0.8, "pit_hi": 1.0},
         {"h": 30, "error": -5, "baseline_error": 5, "pit_lo": 0.3, "pit_hi": 1.0}]  # ambiguous for both
    t = bt.horizon_table(s)[0]
    assert t["n"] == 3 and t["mae_days"] == pytest.approx(11.7)
    assert (t["in_p25_p75"], t["n_in_p25_p75"]) == (0.5, 2)
    assert (t["before_median"], t["n_before_median"]) == (0.5, 2)


# --- discovery -----------------------------------------------------------------

def test_subject_key_strips_dates_only():
    a = bd.subject_key("If OpenAI releases GPT-6 before Jan 1, 2027, then the market resolves to Yes.")
    b = bd.subject_key("If OpenAI releases GPT-6 before Jul 1, 2026, then the market resolves to Yes.")
    c = bd.subject_key("If OpenAI releases GPT-7 before Jul 1, 2026, then the market resolves to Yes.")
    assert a == b != c


def test_kalshi_groups_split_when_results_go_yes_then_no():
    def m(ev, dl, res):
        return {"ticker": f"{ev}-{dl}", "event_ticker": ev, "rules_primary": f"If SpaceX launches another Starship before {dl}, Yes.",
                "result": res, "volume_fp": "30000", "close_time": "2025-12-01T00:00:00Z", "open_time": "2025-01-01T00:00:00Z"}
    ms = [m("A", "Feb 1, 2025", "no"), m("A", "Mar 1, 2025", "yes"), m("A", "Apr 1, 2025", "yes"),
          m("B", "May 1, 2025", "no"), m("B", "Jun 1, 2025", "no"), m("B", "Jul 1, 2025", "yes")]
    lads = bd.kalshi_ladders({"ticker": "KXS", "title": "Starship"}, ms)
    assert sorted(len(x["markets"]) for x in lads) == [3, 3] and {tuple(x["events"]) for x in lads} == {("A",), ("B",)}


def test_exclusions():
    assert bd.excluded("Will Russia capture Pokrovsk by...?") and bd.excluded("US x Iran ceasefire by...?")
    assert bd.excluded("Will Bitcoin hit $150k by...?") == ["price"]
    assert not bd.excluded("GPT-5 released by...?")
    assert not bd.excluded("NYC hospital strike ends by...?")
    assert not bd.excluded("Will Hegseth be out as Secretary of War by...?")


def test_label_date_takes_the_first_year_after_creation():
    m = {"groupItemTitle": "June 30", "question": "Will X happen by June 30?", "startDate": "2025-11-02T00:00:00Z"}
    assert bd._label_date(m, "cumulative").deadline == D(2026, 6, 30)
    m["startDate"] = "2026-06-30T10:00:00Z"
    assert bd._label_date(m, "cumulative").deadline == D(2026, 6, 30)
    m["question"] = "Will X happen on June 30?"  # single-day market: not a cumulative ladder
    assert bd._label_date(m, "cumulative") is None
    m.update(groupItemTitle="Sunday, June 22", question="Will X happen on June 22?")
    assert bd._label_date(m, "buckets").deadline == D(2027, 6, 22)


def test_event_names():
    assert bd.event_name("GPT-5 released by…?") == "GPT-5 released?"
    assert bd.event_name("Will Anthropic release Opus 5.6 before Jan 1, 2027?") == "Will Anthropic release Opus 5.6?"
    assert bd.event_name("Anthropic IPO by __?") == "Anthropic IPO?"


def test_kalshi_market_listed_after_the_event_is_its_own_ladder():
    # "Cut rates before ..." listed again in 2026, after the 2024 cut: a new question.
    def m(t, dl, res, opened, closed):
        return {"ticker": t, "event_ticker": t, "rules_primary": f"If the Fed cuts rates before {dl}, Yes.", "result": res,
                "volume_fp": "30000", "open_time": opened, "close_time": closed}
    ms = [m("A", "Jun 1, 2024", "no", "2023-09-01T00:00:00Z", "2024-06-01T00:00:00Z"),
          m("B", "Sep 30, 2024", "yes", "2023-09-01T00:00:00Z", "2024-09-18T00:00:00Z"),
          m("C", "Dec 31, 2024", "yes", "2023-09-01T00:00:00Z", "2024-09-18T00:00:00Z"),
          m("D", "Jun 30, 2026", None, "2026-02-01T00:00:00Z", "2026-06-30T00:00:00Z"),
          m("E", "Sep 30, 2026", None, "2026-02-01T00:00:00Z", "2026-09-30T00:00:00Z"),
          m("F", "Dec 31, 2026", None, "2026-02-01T00:00:00Z", "2026-12-31T00:00:00Z")]
    lads = bd.kalshi_ladders({"ticker": "KXC", "title": "Fed"}, ms)
    assert sorted(tuple(x["events"]) for x in lads) == [("A", "B", "C"), ("D", "E", "F")]


def _lad(platform, ref, title, deadlines, results, opened="2026-01-01T00:00:00Z", shape="cumulative"):
    ms = [{"ticker" if platform == "kalshi" else "id": f"{ref}-{i}", "deadline": d, "result": r, "opened": opened,
           "closed": f"{d.isoformat()}T00:00:00Z" if r else None, "volume": 1000} for i, (d, r) in enumerate(zip(deadlines, results))]
    base = {"platform": platform, "title": title, "shape": shape, "markets": ms, "volume": 1000 * len(ms)}
    return {**base, "series": ref, "series_title": "", "events": [ref]} if platform == "kalshi" else {**base, "slug": ref}


def test_cluster_matches_same_question_and_keeps_different_ones_apart():
    ds = [D(2026, 3, 31), D(2026, 6, 30), D(2026, 9, 30)]
    k = _lad("kalshi", "KXA", "Will Kash Patel be out as FBI Director before Oct 1, 2026?", ds, ["no", "no", None])
    p = _lad("polymarket", "kash-out", "Kash Patel out by...?", ds, ["no", "no", None])
    ann = _lad("kalshi", "KXB", "Will Kash Patel announce their departure as FBI Director before Oct 1, 2026?", ds, ["no", "no", None])
    other = _lad("polymarket", "vance", "Will JD Vance visit Pakistan by...?", ds, ["no", "no", None])
    trump = _lad("polymarket", "trump", "Will Trump visit Pakistan by...?", ds, ["no", "no", None])
    nodes = [k, p, ann, other, trump] + [_lad("polymarket", f"x{i}", f"Filler question number {i} by...?", ds, [None] * 3)
                                         for i in range(40)]
    groups = {tuple(sorted(nodes[i].get("series") or nodes[i]["slug"] for i in c)) for c in bd.cluster(nodes)[0]}
    assert ("KXA", "kash-out") in groups  # same question, different words
    assert ("KXB",) in groups  # "announce it will leave" is a different question
    assert ("vance",) in groups and ("trump",) in groups
    # The review can break a match, and settlements that contradict never match.
    groups = {tuple(sorted(nodes[i].get("series") or nodes[i]["slug"] for i in c)) for c in bd.cluster(nodes, unpair=[("KXA", "kash-out")])[0]}
    assert ("KXA",) in groups and ("kash-out",) in groups
    p2 = _lad("polymarket", "kash-out", "Kash Patel out by...?", ds, ["yes", "yes", "yes"])
    groups = {tuple(sorted(n.get("series") or n["slug"] for n in [[k, p2][i] for i in c])) for c in bd.cluster([k, p2])[0]}
    assert groups == {("KXA",), ("kash-out",)}


def test_inclusion_is_per_venue():
    """Kalshi: every Kalshi ladder, listed elsewhere or not. Polymarket: on both venues, or > 10 points."""
    ds = [D(2026, 3, 31), D(2026, 6, 30), D(2026, 9, 30)]
    k = _lad("kalshi", "KXA", "Will Kash Patel be out as FBI Director before Oct 1, 2026?", ds, ["no", "no", None])
    p = _lad("polymarket", "kash-out", "Kash Patel out by...?", ds, ["no", "no", None])
    k_only = _lad("kalshi", "KXSOLO", "Will Pluto be reclassified as a planet before Oct 1, 2026?", ds, ["no", None, None])
    p_only = _lad("polymarket", "pm-solo", "Will Ceres be reclassified as a planet by...?", ds, ["no", None, None])
    fillers = [_lad("polymarket", f"x{i}", f"Filler question number {i} by...?", ds, [None] * 3) for i in range(40)]
    events, _ = bd.draft([k, k_only], [p, p_only] + fillers, [])
    venues = {tuple(sorted(v.get("series") or v.get("event_slug") for v in e["venues"].values())) for e in events}
    assert venues == {("KXA", "kash-out"), ("KXSOLO",)}


def test_bucket_brackets():
    ds = [D(2026, 6, 30), D(2026, 7, 31), D(2026, 8, 31)]
    b = _lad("polymarket", "b", "X released in what month?", ds, ["no", "yes", "no"], shape="buckets")
    assert bd.bracket(b) == (D(2026, 6, 30), D(2026, 7, 31))
    b["markets"].append({"id": "b-x", "beyond": True, "result": None})
    b["markets"][1]["result"] = "no"
    assert bd.bracket(b) == (D(2026, 8, 31), None)  # NO through the last dated bucket
