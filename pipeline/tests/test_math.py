"""Unit tests for ladder.py and implied.py. `today` is always injected; no
test reads the system clock or the network."""
from datetime import date, datetime, timedelta, timezone

import pytest

from pipeline.implied import compute, hazard_expected_days, truncate
from pipeline.ladder import Quote, build_curve, choose_price, isotonic

TODAY = date(2026, 12, 5)
NOW = datetime(2026, 12, 5, 13, 0, tzinfo=timezone.utc)

WORKED = [
    (date(2027, 3, 31), 0.15),
    (date(2027, 6, 30), 0.35),
    (date(2027, 12, 31), 0.65),
    (date(2028, 12, 31), 0.85),
]


def q(deadline, bid=None, ask=None, last=None, volume=1000.0, beyond=False, ltt=None):
    return Quote(
        venue="test", platform="test", market_id=str(deadline), label=str(deadline),
        deadline=deadline, bid=bid, ask=ask, last=last, volume=volume,
        last_trade_time=ltt, url="", beyond=beyond,
    )


def mid_quotes(pairs):
    """Quotes whose midpoint equals the given probability (tight spread)."""
    return [q(d, bid=p - 0.005, ask=p + 0.005) for d, p in pairs]


# --- worked example -------------------------------------------------------

def test_worked_example_expected_date():
    r = compute(WORKED, TODAY)
    assert r.expected_days == pytest.approx(359.05, abs=1e-9)
    assert r.expected_date == date(2027, 11, 29)


def test_worked_example_median():
    r = compute(WORKED, TODAY)
    assert r.median_days == pytest.approx(299.0)
    assert r.median_date == date(2027, 9, 30)


def test_worked_example_hazard():
    r = compute(WORKED, TODAY)
    assert r.hazard_expected_days == pytest.approx(350.47, abs=0.01)
    assert r.hazard_expected_date == date(2027, 11, 20)


def test_worked_example_p_beyond_cap_and_quartiles():
    r = compute(WORKED, TODAY)
    assert r.p_beyond_cap == pytest.approx(0.15)
    assert not r.mostly_capped
    assert r.cap_date == date(2028, 12, 31)
    # B=0.25 halfway between day 116 (0.15) and 207 (0.35) -> 161.5
    assert r.p25_days == pytest.approx(161.5)
    # B=0.75 halfway between day 391 (0.65) and 757 (0.85) -> 574
    assert r.p75_days == pytest.approx(574.0)


def test_worked_example_through_full_pipeline():
    curve = build_curve(mid_quotes(WORKED), "cumulative", TODAY, NOW)
    assert [d for d, _ in curve.points] == [d for d, _ in WORKED]
    assert [b for _, b in curve.points] == pytest.approx([b for _, b in WORKED])
    r = compute(curve.points, TODAY)
    assert r.expected_date == date(2027, 11, 29)


# --- price selection -------------------------------------------------------

def test_price_midpoint_when_tight():
    assert choose_price(0.40, 0.50, 0.9) == (pytest.approx(0.45), "midpoint", pytest.approx(0.10))


def test_price_last_trade_when_wide():
    price, method, spread = choose_price(0.30, 0.60, 0.42)
    assert (price, method) == (0.42, "last_trade")
    assert spread == pytest.approx(0.30)


def test_price_dropped_when_nothing_usable():
    assert choose_price(None, 0.5, None)[0] is None
    assert choose_price(0.1, 0.9, 0.0)[0] is None


def test_point_without_price_is_dropped():
    curve = build_curve([q(date(2027, 1, 31), bid=0.1, ask=0.9)], "cumulative", TODAY, NOW)
    assert curve.points == []
    assert [d.reason for d in curve.dropped] == ["no_price"]


# --- buckets ---------------------------------------------------------------

def test_buckets_normalized_then_cumulated():
    # Raw bucket prices sum to 1.10 (spreads); normalize then cumulative-sum.
    quotes = [
        q(date(2027, 3, 31), last=0.22),
        q(date(2027, 6, 30), last=0.33),
        q(date(2027, 9, 30), last=0.22),
        q(None, last=0.33, beyond=True),
    ]
    curve = build_curve(quotes, "buckets", TODAY, NOW)
    assert [b for _, b in curve.points] == pytest.approx([0.2, 0.5, 0.7])
    r = compute(curve.points, TODAY)
    assert r.p_beyond_cap == pytest.approx(0.3)  # the "beyond" bucket's mass


def test_buckets_past_bucket_dropped_before_normalizing():
    quotes = [
        q(date(2026, 11, 30), last=0.10),  # already over -> impossible now
        q(date(2027, 3, 31), last=0.30),
        q(None, last=0.60, beyond=True),
    ]
    curve = build_curve(quotes, "buckets", TODAY, NOW)
    assert curve.points == [(date(2027, 3, 31), pytest.approx(1 / 3))]
    assert any(d.reason == "past_deadline" for d in curve.dropped)


def test_buckets_without_beyond_are_flagged():
    quotes = [q(date(2027, 3, 31), last=0.3), q(date(2027, 6, 30), last=0.3)]
    curve = build_curve(quotes, "buckets", TODAY, NOW)
    assert "buckets_not_exhaustive" in curve.notes
    assert [b for _, b in curve.points] == pytest.approx([0.3, 0.6])


# --- monotonicity ----------------------------------------------------------

def test_isotonic_pools_violators():
    assert isotonic([0.1, 0.3, 0.2, 0.4]) == pytest.approx([0.1, 0.25, 0.25, 0.4])


def test_isotonic_weighted():
    # heavier second point pulls the pooled value toward it
    assert isotonic([0.5, 0.2], [1.0, 3.0]) == pytest.approx([0.275, 0.275])


def test_non_monotone_ladder_fixed_in_curve():
    pairs = [(date(2027, 3, 31), 0.30), (date(2027, 6, 30), 0.20), (date(2027, 12, 31), 0.50)]
    quotes = [q(d, last=p, volume=0) for d, p in pairs]  # equal weights
    curve = build_curve(quotes, "cumulative", TODAY, NOW)
    bs = [b for _, b in curve.points]
    assert bs == pytest.approx([0.25, 0.25, 0.50])
    assert all(a <= b for a, b in zip(bs, bs[1:]))
    assert "isotonic_adjusted" in curve.notes


# --- edge cases ------------------------------------------------------------

def test_single_point_ladder():
    r = compute([(date(2027, 3, 31), 0.40)], TODAY)  # day 116
    assert r.expected_days == pytest.approx(116 * (1 + 0.6) / 2)
    assert r.median_date is None  # B(T)=0.4 < 0.5 -> "after T"
    assert r.p25_days == pytest.approx(116 * 0.25 / 0.40)
    assert r.mostly_capped


def test_b_equals_one_at_first_point():
    pts = [(date(2026, 12, 31), 1.0), (date(2027, 6, 30), 1.0)]  # day 26
    r = compute(pts, TODAY)
    assert r.expected_days == pytest.approx(13.0)
    assert r.median_days == pytest.approx(13.0)
    assert r.p_beyond_cap == 0.0
    assert r.hazard_expected_days == 0.0  # S hits 0: constant-hazard limit


def test_empty_ladder_is_skipped_not_crashed():
    assert compute([], TODAY) is None
    curve = build_curve([], "cumulative", TODAY, NOW)
    assert curve.points == [] and compute(curve.points, TODAY) is None


def test_hazard_handles_s_reaching_zero():
    tb = [(0.0, 0.0), (100.0, 0.5), (200.0, 1.0), (300.0, 1.0)]
    h = hazard_expected_days(tb)
    assert h == pytest.approx(100 * 0.5 / __import__("math").log(2))
    r = compute([(TODAY + timedelta(days=100), 0.5), (TODAY + timedelta(days=200), 1.0)], TODAY)
    assert r.hazard_expected_days == pytest.approx(h)


def test_deadlines_before_or_on_today_dropped():
    quotes = mid_quotes([
        (date(2026, 11, 30), 0.05),
        (TODAY, 0.06),
        (date(2027, 3, 31), 0.15),
        (date(2027, 6, 30), 0.35),
    ])
    curve = build_curve(quotes, "cumulative", TODAY, NOW)
    assert [d for d, _ in curve.points] == [date(2027, 3, 31), date(2027, 6, 30)]
    assert sum(d.reason == "past_deadline" for d in curve.dropped) == 2


def test_median_after_cap():
    r = compute([(date(2027, 3, 31), 0.10), (date(2027, 6, 30), 0.30)], TODAY)
    assert r.median_date is None and r.p75_date is None
    assert r.p25_date is not None
    assert r.p_beyond_cap == pytest.approx(0.70)
    assert r.mostly_capped


def test_common_cap_truncation_interpolates():
    # Cut the worked example at 2027-09-30 (day 299, between 207 and 391).
    cut = truncate(WORKED, TODAY, date(2027, 9, 30))
    assert cut[-1][0] == date(2027, 9, 30)
    assert cut[-1][1] == pytest.approx(0.50)
    r = compute(WORKED, TODAY, cap=date(2027, 9, 30))
    assert r.cap_date == date(2027, 9, 30)
    assert r.p_beyond_cap == pytest.approx(0.50)
    # cap before the first point interpolates from the B(today)=0 anchor
    early = truncate(WORKED, TODAY, date(2027, 1, 23))  # day 49 of 116
    assert early == [(date(2027, 1, 23), pytest.approx(0.15 * 49 / 116))]


def test_stale_last_trade_age():
    old = NOW - timedelta(hours=100)
    curve = build_curve([q(date(2027, 3, 31), bid=0.1, ask=0.5, last=0.3, ltt=old)], "cumulative", TODAY, NOW)
    p = curve.priced[0]
    assert p.price_method == "last_trade"
    assert p.price_age_hours == pytest.approx(100.0)
