"""Deadline parsing from market text (no network)."""
from datetime import date

from pipeline.deadlines import parse_bucket, parse_cumulative


def test_cumulative_rules():
    assert parse_cumulative("If X happens before Jan 1, 2027, then ...").deadline == date(2026, 12, 31)
    assert parse_cumulative("released by 11:59 PM ET on ... by December 15, 2026").deadline == date(2026, 12, 15)
    assert parse_cumulative("on or before June 30, 2027").deadline == date(2027, 6, 30)
    assert parse_cumulative("Before 2030").deadline == date(2029, 12, 31)


def test_bucket_month_and_beyond():
    assert parse_bucket("Before January 2027").deadline == date(2026, 12, 31)
    assert parse_bucket("March 2027").deadline == date(2027, 3, 31)
    assert parse_bucket("Q2 2027").deadline == date(2027, 6, 30)
    assert parse_bucket("No release by December 31").beyond


def test_bucket_day_takes_year_from_question():
    q = "Will the next Gemini Carbon model (4.1+) be released on December 5, 2026?"
    p = parse_bucket("December 5", q)
    assert p.deadline == date(2026, 12, 5) and p.rule == "bucket_day"
    assert parse_bucket("Dec 7, 2026").deadline == date(2026, 12, 7)
    # no year anywhere -> refuse to guess
    assert parse_bucket("December 5") is None
    assert parse_bucket("December 5", "released on December 6, 2026?") is None
