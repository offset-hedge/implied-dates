"""Parse an event deadline out of a market's title/rules text.

Deadlines are *inclusive end-of-day* dates: B(d) = P(event happens by the end
of day d). "Before Jan 1, 2027" -> 2026-12-31; "by June 30, 2027" ->
2027-06-30. We deliberately do NOT trust close_time / endDate, which often
differ from the event deadline (settlement delays, early-close rules, etc.).

These parsers draft events.yaml during discovery and re-check it on every
build (a mismatch is flagged); the human-reviewed YAML is the source of truth.
"""
from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date, timedelta

MONTHS = {m.lower(): i for i, m in enumerate(calendar.month_name) if m}
MONTHS.update({m.lower(): i for i, m in enumerate(calendar.month_abbr) if m})
MONTHS["sept"] = 9
MON = r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?"
DAY_DATE = rf"{MON}\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(20\d\d)"
MONTH_YEAR = rf"{MON},?\s+(20\d\d)"


@dataclass
class Parsed:
    deadline: date | None
    rule: str  # which pattern matched (for audit)
    beyond: bool = False  # "after <last date>" bucket
    intraday: bool = False  # cutoff is a time of day, not midnight


def _d(mon: str, day: str, year: str) -> date:
    return date(int(year), MONTHS[mon.lower().rstrip(".")], int(day))


def _month_end(mon: str, year: str) -> date:
    y, m = int(year), MONTHS[mon.lower().rstrip(".")]
    return date(y, m, calendar.monthrange(y, m)[1])


def _month_start(mon: str, year: str) -> date:
    return date(int(year), MONTHS[mon.lower().rstrip(".")], 1)


INTRADAY = re.compile(r"\bat\s+\d{1,2}(:\d\d)?\s*(am|pm)\b", re.I)

# Ordered: first match wins. "on or before X" must beat "before X".
CUMULATIVE_RULES: list[tuple[str, re.Pattern, callable]] = [
    ("fomc_meeting",
     re.compile(rf"meeting for {MON}\s+(20\d\d),\s+currently scheduled for {MON}\s+\d{{1,2}}\s*(?:to|-|–|and)\s*(?:{MON}\s+)?(\d{{1,2}})", re.I),
     lambda m: _d(m.group(4) or m.group(3), m.group(5), m.group(2))),
    ("on_or_before", re.compile(rf"\bon or before\s+{DAY_DATE}", re.I),
     lambda m: _d(*m.group(1, 2, 3))),
    ("between_and", re.compile(rf"\bbetween\b[^.]*?\band\s+{DAY_DATE}", re.I),
     lambda m: _d(*m.group(1, 2, 3))),
    ("before_day", re.compile(rf"(?<!or )\bbefore\s+{DAY_DATE}", re.I),
     lambda m: _d(*m.group(1, 2, 3)) - timedelta(days=1)),
    ("by_day", re.compile(rf"\bby\s+(?:the\s+end\s+of\s+)?{DAY_DATE}", re.I),
     lambda m: _d(*m.group(1, 2, 3))),
    ("before_month", re.compile(rf"(?<!or )\bbefore\s+{MONTH_YEAR}", re.I),
     lambda m: _month_start(m.group(1), m.group(2)) - timedelta(days=1)),
    ("before_year", re.compile(r"(?<!or )\bbefore\s+(20\d\d)\b", re.I),
     lambda m: date(int(m.group(1)) - 1, 12, 31)),
    ("in_year", re.compile(r"^\s*(?:in\s+)?(20\d\d)\s*$", re.I),
     lambda m: date(int(m.group(1)), 12, 31)),
]


def parse_cumulative(*texts: str) -> Parsed | None:
    """Try each text in order (e.g. rules, then title, then subtitle) and
    return the first deadline found."""
    for text in texts:
        if not text:
            continue
        for name, rx, fn in CUMULATIVE_RULES:
            m = rx.search(text)
            if m:
                return Parsed(fn(m), name, intraday=bool(INTRADAY.search(text[m.start():m.end() + 30])))
    return None


BUCKET_BEFORE = re.compile(rf"^\s*before\s+{MONTH_YEAR}\s*$", re.I)
BUCKET_MONTH = re.compile(rf"^\s*(?:in\s+)?{MONTH_YEAR}\s*$", re.I)
BUCKET_QUARTER = re.compile(r"^\s*(?:in\s+)?q([1-4])\s+(20\d\d)\s*$", re.I)
BUCKET_AFTER = re.compile(r"^\s*(after|not before|later than|no )", re.I)
BUCKET_DAY = re.compile(rf"^\s*(?:on\s+)?{MON}\s+(\d{{1,2}})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?\s*$", re.I)


def parse_bucket(label: str, *context: str) -> Parsed | None:
    """Exclusive-bucket labels -> the bucket's last day.

    Single-day buckets often omit the year ("December 5"); it is then taken
    from the same month/day in the context text (e.g. the market question
    "... released on December 5, 2026?"). No year found -> None.
    """
    if m := BUCKET_DAY.match(label):
        mon, day, year = m.groups()
        if year is None:
            for text in context:
                for c in re.finditer(DAY_DATE, text or "", re.I):
                    if MONTHS[c.group(1).lower().rstrip(".")] == MONTHS[mon.lower().rstrip(".")] and int(c.group(2)) == int(day):
                        year = c.group(3)
                        break
                if year:
                    break
        return Parsed(_d(mon, day, year), "bucket_day") if year else None
    if m := BUCKET_BEFORE.match(label):
        return Parsed(_month_start(m.group(1), m.group(2)) - timedelta(days=1), "bucket_before")
    if m := BUCKET_MONTH.match(label):
        return Parsed(_month_end(m.group(1), m.group(2)), "bucket_month")
    if m := BUCKET_QUARTER.match(label):
        qtr, year = int(m.group(1)), int(m.group(2))
        end_month = qtr * 3
        return Parsed(date(year, end_month, calendar.monthrange(year, end_month)[1]), "bucket_quarter")
    if BUCKET_AFTER.match(label):
        return Parsed(None, "bucket_beyond", beyond=True)
    return None
