"""Find every timing ladder since 2024 for the backtest (run by hand).

  python -m pipeline.backtest_discover sweep     page through the venues (cached; ~6-8k requests once)
  python -m pipeline.backtest_discover draft     detect ladders, pair venues, apply the rules,
                                                 write pipeline/config/backtest.draft.yaml + out/backtest/review.md

Sources (public, no auth):
  Kalshi      /series?include_volume=true, then per series /historical/markets and /markets
  Polymarket  Gamma /events/keyset (closed since 2024, and open), volume >= 25k

Detection is mechanical; the draft is then reviewed by hand into
pipeline/config/backtest.yaml (exclusions and the venue pairing need a human).
  - A Kalshi ladder is a set of markets in one series whose rules text is
    identical once the dates are removed, with >= 3 distinct deadlines parsed
    from the rules text (so one-deadline-per-event series still form a ladder).
  - A Polymarket ladder is one event with >= 3 date-labelled markets
    (negRisk events are exclusive date buckets; the rest are cumulative "by" ladders).
  - Inclusion is per venue. Kalshi: every Kalshi ladder (>= 3 dated markets,
    volume >= 25,000), whether or not Polymarket lists it. Polymarket: the live
    rule, on both venues with a matching definition or one ladder with more than
    10 points; >= 3 points; volume >= 25,000.
  - Excluded: elections, sports, mentions, weather (by category/tag), and by
    keyword: deaths, assassinations, war/terrorism/ceasefires (and subjects bound
    up with an ongoing war), prices and financial thresholds, posts/mentions, and
    reality-show eliminations.
"""
from __future__ import annotations

import argparse
import json
import math
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import yaml

from . import fetch_kalshi as fk
from . import fetch_polymarket as fp
from .deadlines import DAY_DATE, MON as DMON, MONTH_YEAR, parse_bucket, parse_cumulative
from .discover import SKIP_KALSHI_CATEGORIES, SKIP_PM_TAGS
from .http import Client, FetchError

ROOT = Path(__file__).resolve().parent.parent
KCACHE = ROOT / ".cache" / "backtest" / "kalshi"
PCACHE = ROOT / ".cache" / "backtest" / "polymarket"
SINCE = "2024-01-01T00:00:00Z"
MIN_VOLUME = 25000
SKIP_FREQ = {"daily", "weekly", "hourly", "fifteen_min", "monthly", "quarterly"}
# Kalshi series whose title alone says they are not a timing question (awards,
# scores, counts, KPIs, prices, rates); not swept.
SKIP_SERIES_TITLE = re.compile(
    r"\b(?:oscars?|grammys?|emmys?|golden globes?|sag|critics|cannes|espys?|billboard|rotten tomatoes|rt|scores?|kpis?|"
    r"prices?|exchange rate|approval|votes?|awards?|best|album cover|attend|attendance|ranking|rank|most|how many|how much|"
    r"how low|how high|max|min|high|low|yearly|spotify|youtube|twitch|box office|ratings?|nominations?|nominees?|winner|"
    r"who will win|percent|rates?|cpi|gdp|unemployment|inflation|jobs|payrolls?|yields?|ust|index|s&p|nasdaq|dow|bitcoin|"
    r"btc|eth|ethereum|xrp|solana|doge|crypto|gold|oil|gas|downloads|spend|subscribers|followers|views|streams|exit polls?|"
    r"voters)\b|#1|%|top ?10|top ten", re.I)

EXCLUDE = [
    ("death", re.compile(r"\bdie[sd]?\b|\bdeath|\bdead\b|assassinat|\bkilled\b|pass(?:es)? away|\balive\b|funeral", re.I)),
    ("war", re.compile(r"(?<!department of )(?<!secretary of )\bwar\b|ceasefire|cease-fire|truce|invad|invasion|military|troops|"
                       r"missile|\b(?:air|missile|drone|boat|military|nuclear) ?strikes?\b|\bstrikes? (?:on|against)\b|"
                       r"\bstrikes (?:iran|nigeria|afghanistan|india|pakistan|venezuela|yemen|syria|iraq|lebanon|somalia|mexico)\b|\bbomb|\battack|terror|hostage|nuclear weapon|\bnuke|annex|offensive|"
                       r"\bcoup\b|\bhamas\b|hezbollah|\bisis\b|\bhouthi|hormuz|blockade|\bcapture\b", re.I)),
    # Subjects whose timing is bound up with an ongoing war or military operation: excluded wholesale.
    ("war-linked", re.compile(r"ukrain|zelensk|\bputin|russia|kremlin|israel|netanyahu|\bgaza|\biran|khamenei|tehran|maduro", re.I)),
    # Price and level thresholds ("hits $150k by ...") are paths of a price, not events.
    ("price", re.compile(r"\bprices?\b|\b(?:hits?|reach(?:es)?|dips? to|above|below|over|under)\b[^.]{0,25}(?:\$\s?\d|\b\d+(?:\.\d+)?k\b)|"
                         r"market cap|all[- ]time high|\bath\b|\b(?:close|closes|trade|trades|settle|settles) (?:above|below)|"
                         r"\byields?\b|inflation|\bcpi\b|\bgdp\b|unemployment|\bfdv\b|\bflip\b", re.I)),
    ("election", re.compile(r"\b(?:win|wins|won|elected|re-elected)\b[^.]{0,60}\b(?:election|primary|race|nomination|seat)\b|"
                            r"electoral votes|\bvote share\b|\bpolls?\b", re.I)),
    ("mentions", re.compile(r"\btweets?\b|\bmentions?\b|\bsay the word\b", re.I)),
    # Contest results on a broadcast schedule (like sports and elections).
    ("contest", re.compile(r"\beliminated\b|love island|big brother|survivor\b|bachelor(?:ette)?\b|the voice\b|american idol|"
                           r"dancing with the stars|\bdrag race\b|\btraitors\b", re.I)),
]

_DATE_SUBS = [
    re.compile(DAY_DATE, re.I),
    re.compile(MONTH_YEAR, re.I),
    re.compile(rf"\b{DMON}\s+\d{{1,2}}(?:st|nd|rd|th)?\b", re.I),
    re.compile(r"\b\d{1,2}:\d\d\s*(?:am|pm)?(?:\s*(?:et|est|edt|utc))?", re.I),
    re.compile(r"\b\d{1,2}\s*(?:am|pm)\b(?:\s*(?:et|est|edt|utc))?", re.I),
    re.compile(r"\b20\d\d\b"),
    re.compile(rf"\b{DMON}\b", re.I),
]


def subject_key(text: str) -> str:
    t = text or ""
    for rx in _DATE_SUBS:
        t = rx.sub("<d>", t)
    t = re.sub(r"(<d>[\s,]*)+", "<d> ", t)
    return re.sub(r"\s+", " ", t).strip().lower()


def _safe(fn, *args):
    try:
        return fn(*args)
    except (ValueError, KeyError):  # e.g. "February 30" in a market's text
        return None


def excluded(text: str) -> list[str]:
    return [name for name, rx in EXCLUDE if rx.search(text or "")]


# --- sweep -------------------------------------------------------------------

def _kalshi_pages(c: Client, url: str, params: dict) -> list[dict]:
    out, cursor = [], None
    while True:
        r = c.get_json(url, {**params, "cursor": cursor})
        out += r.get("markets") or []
        cursor = r.get("cursor")
        if not cursor:
            return out


# ...unless the title also reads as a timing question ("When will ...", "Next Fed rate cut").
TIMING_CUE = re.compile(r"\bwhen\b|\bbefore\b|\bby\b|\bnext\b|releas|launch|\bout\b|\bcut\b|\bhike\b|nomination", re.I)


def kalshi_series(c: Client, always: set[str] = frozenset()) -> list[dict]:
    """Series to sweep. `always`: series behind the live board, swept regardless."""
    ser = c.get_json(f"{fk.BASE}/series", {"include_volume": "true"}).get("series") or []
    def ok(s):
        t = s.get("title") or ""
        return (s.get("category") not in SKIP_KALSHI_CATEGORIES and s.get("frequency") not in SKIP_FREQ
                and float(s.get("volume_fp") or 0) >= MIN_VOLUME and (not SKIP_SERIES_TITLE.search(t) or TIMING_CUE.search(t)))
    return [s for s in ser if ok(s) or s["ticker"] in always]


def live_series(live: list[dict]) -> set[str]:
    return {m["ticker"].split("-")[0] for ev in live for lad in ev["venues"].values() if lad["platform"] == "kalshi"
            for m in lad["markets"]}


def kalshi_markets(c: Client, series: str) -> list[dict]:
    """Archived and live markets of a series (live wins on duplicates)."""
    by = {}
    for url in (f"{fk.BASE}/historical/markets", f"{fk.BASE}/markets"):
        for m in _kalshi_pages(c, url, {"series_ticker": series, "limit": 1000}):
            by[m["ticker"]] = dict(m, _archived=url.endswith("historical/markets"))
    return list(by.values())


def pm_events(c: Client, closed: bool):
    """Yield events page by page (the closed sweep is ~250k events)."""
    cursor, pages = None, 0
    params = {"closed": "true", "limit": 100, "volume_min": MIN_VOLUME, "end_date_min": SINCE} if closed else \
        {"closed": "false", "limit": 100, "volume_min": MIN_VOLUME}
    while True:
        r = c.get_json(f"{fp.GAMMA}/events/keyset", {**params, "after_cursor": cursor})
        yield from r.get("events") or []
        cursor = r.get("next_cursor")
        pages += 1
        if not cursor or pages > 5000:
            return


# --- detection ---------------------------------------------------------------

def _ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00").replace(" ", "T").replace("+00T", "+00")) if s else None


def _pm_time(s: str | None) -> str | None:
    if not s:
        return None
    s = s.strip().replace(" ", "T")
    if re.search(r"[+-]\d\d$", s):
        s += ":00"
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def kalshi_ladders(series: dict, markets: list[dict], split: bool = True) -> list[dict]:
    groups: dict[str, list[tuple[dict, date]]] = defaultdict(list)
    for m in markets:
        p = _safe(parse_cumulative, m.get("rules_primary", ""), m.get("yes_sub_title", ""))
        if not p or p.deadline is None:
            continue
        groups[subject_key(m.get("rules_primary") or m.get("title") or "")].append((m, p.deadline))
    out = []
    for subj, ms in groups.items():
        # A market listed after the event already happened (by the group's own YES
        # settlements, which close when it happens) asks about a later occurrence,
        # e.g. "cut rates before 2027" listed in 2026 after the 2024 cut: its own ladder.
        first_yes = min((m["close_time"] for m, _ in ms if m.get("result") == "yes" and m.get("close_time")), default=None)
        if first_yes:
            later = [m for m, _ in ms if (m.get("open_time") or "") > first_yes]
            if later:
                ms = [(m, d) for m, d in ms if not (m.get("open_time") or "") > first_yes]
                out += kalshi_ladders(series, later, split)
        # One market per deadline (keep the most traded).
        best: dict[date, tuple[dict, date]] = {}
        for m, d in ms:
            if d not in best or float(m.get("volume_fp") or 0) > float(best[d][0].get("volume_fp") or 0):
                best[d] = (m, d)
        ms = [best[d] for d in sorted(best)]
        res = "".join({"yes": "Y", "no": "n"}.get(m.get("result"), "") for m, _ in ms)
        if "Yn" in res:
            # Results go YES then NO: the group mixes separate events (e.g. "another
            # launch by ..." re-listed after each launch). Use each event alone.
            by_ev: dict[str, list] = defaultdict(list)
            for m, d in ms:
                by_ev[m["event_ticker"]].append((m, d))
            subs = [v for v in by_ev.values() if len({d for _, d in v}) >= 3]
            out += [x for v in subs for x in kalshi_ladders(series, [m for m, _ in v], split=False)] if split else []
            continue
        if len(ms) < 3:
            continue
        last_close = max((m.get("close_time") or "") for m, _ in ms)
        if last_close < SINCE and any(m.get("result") for m, _ in ms):
            continue
        vol = sum(float(m.get("volume_fp") or 0) for m, _ in ms)
        if vol < MIN_VOLUME:
            continue
        markets_cfg = []
        for m, d in ms:
            markets_cfg.append({
                "ticker": m["ticker"], "label": m.get("yes_sub_title") or m.get("title"), "deadline": d,
                "result": m["result"] if m.get("result") in ("yes", "no") else None, "opened": m.get("open_time"),
                "closed": m.get("close_time") if m.get("result") else None,
                "volume": round(float(m.get("volume_fp") or 0)),
            })
        title = ms[-1][0].get("title") or series.get("title")
        out.append({
            "platform": "kalshi", "series": series["ticker"], "series_title": series.get("title"),
            "category": series.get("category"), "title": title, "subject": subj,
            "rules": ms[-1][0].get("rules_primary"), "shape": "cumulative", "volume": vol,
            "markets": markets_cfg, "events": sorted({m["event_ticker"] for m, _ in ms}),
        })
    return out


DATE_LABEL = re.compile(rf"\b{DMON}\b|\b20\d\d\b|\bq[1-4]\b|\bbefore\b|\bafter\b", re.I)


def pm_result(m: dict) -> str | None:
    if not m.get("closed"):
        return None
    try:
        prices = [float(x) for x in json.loads(m.get("outcomePrices") or "[]")]
    except (TypeError, ValueError, json.JSONDecodeError):
        return None
    if len(prices) < 2:
        return None
    if prices[0] >= 0.99:
        return "yes"
    if prices[1] >= 0.99:
        return "no"
    return None  # voided / 50-50


_WEEKDAY = re.compile(r"\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b,?", re.I)
_LABEL_MD = re.compile(rf"^\s*{DMON}\s+(\d{{1,2}})(?:st|nd|rd|th)?\s*(?:\(.*\))?\s*$", re.I)


def _label_date(m: dict, shape: str):
    """Many Polymarket ladders give the deadline only as a label ("June 30") and
    say "by the specified date" in the rules. The label is the date; the year is
    the first one on or after the market was created (a deadline can't precede
    its own market). Cumulative ladders must say "by"/"before" in the question
    ("on <day>" questions are independent single-day markets, not a ladder)."""
    label = _WEEKDAY.sub("", (m.get("groupItemTitle") or "").replace("\u202f", " ")).strip()
    mm = _LABEL_MD.match(label)
    created = m.get("startDate") or m.get("createdAt")
    if not mm or not created:
        return None
    q = m.get("question") or ""
    if shape == "cumulative" and not re.search(r"\b(?:by|before|through|until)\b", q, re.I):
        return None
    from .deadlines import MONTHS, Parsed
    c = datetime.fromisoformat(created.replace("Z", "+00:00")).date()
    mon, day = MONTHS[mm.group(1).lower().rstrip(".")], int(mm.group(2))
    for y in (c.year, c.year + 1):
        try:
            d = date(y, mon, day)
        except ValueError:
            return None
        if d >= c:
            return Parsed(d, "label_month_day+created_year")
    return None


def pm_ladder(e: dict) -> dict | None:
    tags = {(t.get("slug") or "").lower() for t in e.get("tags") or []}
    if tags & (SKIP_PM_TAGS | {"elections", "us-election", "global-elections", "world-elections"}):
        return None
    ms = [m for m in e.get("markets") or [] if DATE_LABEL.search(m.get("groupItemTitle") or "")]
    if len(ms) < 3:
        return None
    shape = "buckets" if e.get("negRisk") else "cumulative"
    cfg = []
    for m in ms:
        label = m.get("groupItemTitle") or ""
        if shape == "buckets":
            p = _safe(parse_bucket, label, m.get("question", ""))
        else:
            p = _safe(parse_cumulative, m.get("question", ""), m.get("description", ""))
        if p is None:
            p = _label_date(m, shape)
        if p is None:
            continue
        tok = fp.yes_token(m)
        if not tok:
            continue
        entry = {"id": str(m["id"]), "label": label}
        if p.beyond:
            entry["beyond"] = True
        else:
            entry["deadline"] = p.deadline
        entry.update({"result": pm_result(m), "opened": _pm_time(m.get("startDate") or m.get("createdAt")),
                      "closed": _pm_time(m.get("closedTime")) if m.get("closed") else None,
                      "volume": round(float(m.get("volumeNum") or 0)), "token": tok})
        cfg.append(entry)
    dated = [x for x in cfg if not x.get("beyond")]
    if len({x["deadline"] for x in dated}) < 3:
        return None
    # Same deadline twice in one cumulative event: keep the most traded.
    if shape == "cumulative":
        best = {}
        for x in dated:
            if x["deadline"] not in best or x["volume"] > best[x["deadline"]]["volume"]:
                best[x["deadline"]] = x
        cfg = [best[d] for d in sorted(best)]
    else:
        cfg = sorted(dated, key=lambda x: x["deadline"]) + [x for x in cfg if x.get("beyond")]
    vol = sum(x["volume"] for x in cfg)
    if vol < MIN_VOLUME:
        return None
    desc = (ms[0].get("description") or e.get("description") or "")
    return {"platform": "polymarket", "slug": e["slug"], "title": e.get("title"), "tags": sorted(tags),
            "subject": subject_key(e.get("title") or ""), "rules": desc[:600], "shape": shape,
            "neg_risk": bool(e.get("negRisk")), "volume": vol, "markets": cfg}


# --- matching ----------------------------------------------------------------
# Ladders are clustered into events: the same question (weighted word overlap),
# listed at the same time, and settlements that agree. Each cluster is one
# event. config/backtest_review.yaml holds the hand review: matches to break,
# ladders to drop, names and outcomes to fix.

STOP = set("will the a an of by to in be on before after released release launch launches is are for and or "
           "officially happen happens when what which month year date d ? ...? new any public "
           "between creation market listed specified as his her their s it its this that at upon results no all set from "
           "with has have been being becoming".split())
# Same meaning, different words ("out as" / "leave" / "resign").
SYN = {w: "exit" for w in ("out", "leave", "leaves", "leaving", "resign", "resigns", "resignation", "removed", "removal",
                           "departure", "depart", "departs", "retire", "retires", "retirement", "fired", "ousted", "steps")}
SYN.update({"jerome": "powell", "chairman": "chair", "nominee": "nominate", "nominated": "nominate", "nominates": "nominate",
            "nomination": "nominate", "names": "nominate", "nom": "nominate", "confirmed": "confirm", "confirms": "confirm", "ipos": "ipo",
            "federal": "fed", "reserve": "", "rates": "rate", "cuts": "cut", "u.s": "us", "usa": "us",
            "airdrops": "airdrop", "conduct": "", "tokens": "token", "visits": "visit", "enters": "visit", "enter": "visit",
            "returns": "visit", "return": "visit", "officially": "", "announces": "announce", "announced": "announce",
            "announcement": "announce", "launched": "", "become": "", "becomes": ""})
# Words that change the question: "announce it will leave" is not "be out", "IPO" is not "files for an
# IPO", "out as CEO" is not "off the board". A match that differs in one of these needs the review.
DEFINING = {"announce", "files", "filing", "confidentially", "again", "nominate", "confirm", "ceo", "board", "chair",
            "governor", "impeach", "testify", "arrested", "indicted", "sign", "pass", "vote"}
NORMALIZE = [
    (re.compile(r"\bgta[ -]?(?:6|vi)\b|\bgrand theft auto (?:6|vi)\b"), "gta6"),
    (re.compile(r"\b(\d+)\.0\b"), r"\1"),  # "Gemini 3.0" = "Gemini 3"
    (re.compile(r"\bu\.s\.(?=\W|$)|\bunited states\b"), "us"),
    (re.compile(r"\bunited kingdom\b"), "uk"),
]


def words(text: str) -> set[str]:
    t = subject_key(text)
    for rx, rep in NORMALIZE:
        t = rx.sub(rep, t)
    out = set()
    for w in re.sub(r"[^a-z0-9.]+", " ", t).split():
        w = w.strip(".")
        w = SYN.get(w, w)
        if w and w not in STOP:
            out.add(w)
    return out


def ladder_words(l: dict) -> set[str]:
    return words(f"{l['title']} {l.get('series_title') or ''}" if l["platform"] == "kalshi" else l["title"])


def similarity(a: set[str], b: set[str], idf: dict[str, float]) -> tuple[float, float]:
    """Weighted containment both ways: the share of a's weight found in b, and of b's in a."""
    if not a or not b:
        return 0.0, 0.0
    w = lambda s: sum(idf.get(x, 1.0) for x in s)
    sh = w(a & b)
    return sh / w(a), sh / w(b)


def span(lad: dict) -> tuple[date, date]:
    ds = [m["deadline"] for m in lad["markets"] if m.get("deadline")]
    return min(ds), max(ds)


def _mday(s) -> date | None:
    return _ts(s).date() if isinstance(s, str) and s else None


def window(lad: dict) -> tuple[date, date]:
    """When the ladder was trading: first listing to its last deadline or close."""
    a, b = span(lad)
    opened = [d for d in (_mday(m.get("opened")) for m in lad["markets"]) if d]
    closed = [d for d in (_mday(m.get("closed")) for m in lad["markets"]) if d]
    return min(opened + [a]), max(closed + [b])


def bracket(lad: dict) -> tuple[date | None, date | None]:
    """(lo, hi]: what the ladder's own settlements say about when the event happened."""
    dated = sorted((m for m in lad["markets"] if m.get("deadline")), key=lambda m: m["deadline"])
    if lad["shape"] == "buckets":
        k = 0
        while k < len(dated) and dated[k].get("result") == "no":
            k += 1
        lo, hi = (dated[k - 1]["deadline"] if k else None), None
        hit = [m for m in lad["markets"] if m.get("result") == "yes"]
        if len(hit) == 1 and not hit[0].get("beyond"):
            i = dated.index(hit[0])
            lo, hi = (dated[i - 1]["deadline"] if i else None), hit[0]["deadline"]
        elif len(hit) == 1:
            lo = dated[-1]["deadline"] if dated else None
        return lo, hi
    lo = max((m["deadline"] for m in dated if m.get("result") == "no"), default=None)
    hi = min((m["deadline"] for m in dated if m.get("result") == "yes"), default=None)
    return lo, hi


def consistent(lads: list[dict]) -> bool:
    """Do these ladders' settlements leave a date the event could have happened on?"""
    bs = [bracket(l) for l in lads]
    lo = max((b[0] for b in bs if b[0]), default=None)
    hi = min((b[1] for b in bs if b[1]), default=None)
    return not (lo and hi and lo >= hi)


def first_yes_close(lad: dict) -> date | None:
    """When the ladder says the event happened (an "after the last date" bucket resolving YES says it hadn't)."""
    return min((d for d in (_mday(m.get("closed")) for m in lad["markets"] if m.get("result") == "yes" and not m.get("beyond"))
                if d), default=None)


def listed_after(a: dict, b: dict) -> bool:
    """Was some market of `a` listed after `b` says the event happened? Then `a` asks about a later one."""
    f = first_yes_close(b)
    return bool(f) and any((_mday(m.get("opened")) or date.min) > f + timedelta(days=1) for m in a["markets"])


def refs(l: dict) -> set[str]:
    """Names a review entry can use for a ladder: Kalshi series/event/market tickers, Polymarket slug."""
    if l["platform"] == "polymarket":
        return {l["slug"]}
    return {l["series"], *(l.get("events") or []), *(m["ticker"] for m in l["markets"])}


def cluster(nodes: list[dict], unpair: list[tuple[str, str]] = (), pair: list[tuple[str, str]] = ()) -> tuple[list[list[int]], list[tuple]]:
    """Group ladders into events. Returns (clusters as index lists, the edges used).
    `unpair`/`pair`: (ref, ref) matches the review breaks or makes (a made match still
    has to pass the timing and settlement checks)."""
    toks = [ladder_words(l) for l in nodes]
    df = defaultdict(int)
    for t in toks:
        for w in t:
            df[w] += 1
    n = len(nodes)
    idf = {w: math.log((n + 1) / (c + 1)) + 0.1 for w, c in df.items()}
    rs = [refs(l) for l in nodes]
    wins = [window(l) for l in nodes]
    blocked = [(a, b) for a, b in unpair]
    forced_pairs = [(a, b) for a, b in pair]
    inv = defaultdict(set)
    for i, t in enumerate(toks):
        for w in t:
            if idf[w] > 1.5:  # candidate pairs share at least one uncommon word
                inv[w].add(i)
    edges = []
    for i in range(n):
        cands = set().union(*(inv[w] for w in toks[i] if w in inv)) if toks[i] else set()
        cands |= {j for x, y in forced_pairs for j in range(n) if (x in rs[i] and y in rs[j]) or (y in rs[i] and x in rs[j])}
        for j in cands:
            if j <= i:
                continue
            a, b = nodes[i], nodes[j]
            if a["platform"] == b["platform"] == "polymarket" and a["slug"] == b["slug"]:
                continue
            s1, s2 = similarity(toks[i], toks[j], idf)
            forced = any((x in rs[i] and y in rs[j]) or (x in rs[j] and y in rs[i]) for x, y in forced_pairs)
            if not forced and (max(s1, s2) < 0.8 or min(s1, s2) < 0.4 or (toks[i] ^ toks[j]) & DEFINING
                               # each side names something the other doesn't ("Trump" vs "Vance")
                               or (any(idf[w] >= 3.5 for w in toks[i] - toks[j]) and any(idf[w] >= 3.5 for w in toks[j] - toks[i]))):
                continue
            (a0, a1), (b0, b1) = wins[i], wins[j]
            if a0 > b1 or b0 > a1 or listed_after(a, b) or listed_after(b, a) or not consistent([a, b]):
                continue
            if any((x in rs[i] and y in rs[j]) or (x in rs[j] and y in rs[i]) for x, y in blocked):
                continue
            edges.append((round(min(s1, s2) + max(s1, s2), 3), i, j))
    edges.sort(key=lambda e: -e[0])
    comp = {i: [i] for i in range(n)}
    root = list(range(n))
    used = []
    for score, i, j in edges:
        ri, rj = root[i], root[j]
        if ri == rj:
            continue
        a, b = comp[ri], comp[rj]
        lads = [nodes[k] for k in a + b]
        if not consistent(lads) or any(listed_after(nodes[x], nodes[y]) or listed_after(nodes[y], nodes[x]) for x in a for y in b):
            continue
        if any((x in rs[p] and y in rs[q]) or (x in rs[q] and y in rs[p]) for p in a for q in b for x, y in blocked):
            continue
        comp[ri] = a + b
        for k in b:
            root[k] = ri
        del comp[rj]
        used.append((score, i, j))
    return [sorted(v) for v in comp.values()], used


def combine_kalshi(lads: list[dict]) -> dict:
    """Several detected ladders of one Kalshi series in one event (e.g. the rules
    were reworded mid-way): one ladder, one market per deadline (most traded)."""
    lads = sorted(lads, key=lambda l: span(l)[1])
    best: dict[date, dict] = {}
    for l in lads:
        for m in l["markets"]:
            if m["deadline"] not in best or (m.get("volume") or 0) > (best[m["deadline"]].get("volume") or 0):
                best[m["deadline"]] = m
    out = dict(lads[-1], markets=[best[d] for d in sorted(best)])
    out["events"] = sorted({e for l in lads for e in l.get("events") or []})
    out["volume"] = sum(m.get("volume") or 0 for m in out["markets"])
    return out


def slug_id(text: str) -> str:
    t = re.sub(r"[^a-z0-9.]+", "-", text.lower()).replace(".", "-")
    return re.sub(r"-+", "-", t).strip("-")[:56].strip("-")


CATEGORY_RULES = [
    ("ipo", r"\bipo\b|go(?:es)? public|direct listing"),
    ("fed", r"\bfed\b|fomc|federal reserve|rate (?:cut|hike)|interest rates?|\becb\b|bank of (?:england|japan|canada)"),
    ("ai", r"\bgpt|\bclaude|anthropic|openai|gemini|\bgrok|deepseek|llama|mythos|\bfable\b|\bopus\b|\bsonnet\b|"
           r"\bastra\b|\bagi\b|\bai model|\bllm\b|qwen|mistral|xai\b|sora|veo\b"),
    ("crypto", r"\btoken\b|airdrop|\bcoin\b|\bcrypto|\betf\b|stablecoin|blockchain|\bmainnet|\btge\b"),
    ("politics", r"\bout as\b|\bout by\b|\bleaves?\b|\bresign|\bfired\b|impeach|confirm|nominat|\bvisit|\bmeet|"
                 r"\bpardon|indict|arrest|jail|prime minister|president|governor|secretary|senator|speaker|cabinet|"
                 r"\btrump\b|\bmusk\b.*party|snap election|shutdown"),
    ("policy", r"\bbill\b|\blaw\b|legislat|tariff|\bban(?:ned)?\b|executive order|executive action|supreme court|\bscotus|"
               r"\bcourt\b|\bfda\b|approv|regulat|reschedul|funding|appropriat|reconciliation|debt ceiling|declassif"),
    ("corporate", r"acqui|merger|\bceo\b|\bboard\b|\bdeal\b|\bsale\b|\bsells?\b|settle|lawsuit|layoffs?|bankrupt"),
    ("product", r"releas|launch|starship|rocket|iphone|\bgta\b|nintendo|switch|tesla|spacex|album|trailer|season|"
                r"episode|movie|film|game|app\b|device|vehicle|robotaxi|fsd|flight|mission|landing"),
]


def category_of(text: str) -> str:
    for cat, rx in CATEGORY_RULES:
        if re.search(rx, text or "", re.I):
            return cat
    return "other"


_TAIL = re.compile(rf"\s*(?:\b(?:by|before|in|on|prior to|until)\b\s*)*(?:(?:{DAY_DATE}|{MONTH_YEAR}|{DMON}\s+\d{{1,2}}|\b{DMON}\b|20\d\d|"
                   r"(?:\.\.\.|…|_+|\s)+)\s*)*\??\s*$", re.I)


def event_name(title: str) -> str:
    t = re.sub(r"\s+", " ", title or "").strip()
    t = _TAIL.sub("", t).strip(" ,.-_…")
    t = re.sub(r"\bthis year$|\bby a given date$", "", t).strip()
    return (t[:1].upper() + t[1:] + "?") if t else title


def live_links(live: list[dict]) -> dict[tuple[str, str], tuple[str, str]]:
    """(platform, market id or slug) -> (live event id, ladder key)."""
    out = {}
    for ev in live:
        for key, lad in ev["venues"].items():
            if lad["platform"] == "polymarket":
                out[("polymarket", lad["event_slug"])] = (ev["id"], key)
            else:
                for m in lad["markets"]:
                    out[("kalshi", m["ticker"])] = (ev["id"], key)
    return out


class Flow(dict):
    pass


yaml.SafeDumper.add_representer(Flow, lambda d, v: d.represent_mapping("tag:yaml.org,2002:map", v.items(), flow_style=True))


def ladder_cfg(lad: dict) -> dict:
    keep = ("ticker", "id", "series", "label", "deadline", "beyond", "result", "opened", "closed", "volume", "token")
    ms = [Flow((k, m[k]) for k in keep if k in m and m[k] is not None or k == "result" and k in m) for m in lad["markets"]]
    if lad["platform"] == "kalshi":
        return {"platform": "kalshi", "series": lad["series"], "shape": "cumulative", "markets": ms}
    return {"platform": "polymarket", "event_slug": lad["slug"], "shape": lad["shape"], "markets": ms}


REVIEW = ROOT / "pipeline" / "config" / "backtest_review.yaml"


def load_review(path: Path = REVIEW) -> dict:
    r = yaml.safe_load(path.read_text()) if path.exists() else {}
    r = r or {}
    return {"unpair": [tuple(x) for x in r.get("unpair") or []], "pair": [tuple(x) for x in r.get("pair") or []],
            "drop": r.get("drop") or [],
            "events": r.get("events") or {}}


def draft(kl: list[dict], pl: list[dict], live: list[dict], rv: dict | None = None) -> tuple[list[dict], list[str]]:
    rv = rv or {"unpair": [], "pair": [], "drop": [], "events": {}}
    review: list[str] = []
    links = live_links(live)
    live_by_id = {e["id"]: e for e in live}
    dropped_by_hand = {d["ref"]: d.get("why", "") for d in rv["drop"]}

    def ex(l):
        why = [f"review: {dropped_by_hand[r]}" for r in refs(l) if r in dropped_by_hand]
        return why or excluded(f"{l['title']} {l.get('rules') or ''}")

    def link_of(l):
        if l["platform"] == "polymarket":
            return links.get(("polymarket", l["slug"]))
        hits = {links[("kalshi", m["ticker"])] for m in l["markets"] if ("kalshi", m["ticker"]) in links}
        return next(iter(hits)) if hits else None

    excluded_rows, nodes = [], []
    groups: dict[str, list[tuple[str, dict]]] = defaultdict(list)  # event key -> [(venue key, ladder)]
    for l in kl + pl:
        lk = link_of(l)
        if lk:  # 1) ladders behind the live board's events
            groups[f"live:{lk[0]}"].append((lk[1], l))
            continue
        reasons = ex(l)
        if reasons:
            excluded_rows.append((",".join(reasons), l))
        else:
            nodes.append(l)

    # 2) Everything else: cluster into events, then apply the inclusion rule, which is per venue.
    #    Kalshi: every Kalshi ladder (each already has >= 3 dated markets and volume >= 25k).
    #    Polymarket: listed on both venues, or a ladder with more than 10 points (unchanged).
    #    Kalshi-only events go after the rest, so existing ids never shift.
    clusters, used = cluster(nodes, rv["unpair"], rv["pair"])
    dropped, edge_rows, kalshi_only = [], [], {}
    for c in clusters:
        lads = [nodes[i] for i in c]
        by_series = defaultdict(list)
        for l in lads:
            if l["platform"] == "kalshi":
                by_series[l["series"]].append(l)
        lads = [l for l in lads if l["platform"] == "polymarket"] + \
               [combine_kalshi(v) if len(v) > 1 else v[0] for v in by_series.values()]
        target = groups
        if len({l["platform"] for l in lads}) < 2 and not any(len(l["markets"]) > 10 for l in lads):
            if lads[0]["platform"] != "kalshi":
                dropped += lads
                continue
            target = kalshi_only
        members = []
        for l in sorted(lads, key=lambda l: (l["platform"] != "kalshi", l["shape"], -len(l["markets"]))):
            members.append(("kalshi" if l["platform"] == "kalshi" else
                            "polymarket_buckets" if l["shape"] == "buckets" else "polymarket", l))
        target[f"cluster:{c[0]}"] = members
    groups.update(kalshi_only)
    for score, i, j in used:
        a, b = nodes[i], nodes[j]
        if a["platform"] != b["platform"]:
            edge_rows.append((score, a, b))

    events, ids = [], set()
    for gk, members in groups.items():
        venues = {}
        if gk.startswith("live:"):
            # A live ladder can span several detected groups (e.g. a second Kalshi event
            # listed later with new rules wording): merge them under the live key.
            merged: dict[str, dict] = {}
            for key, l in members:
                if key not in merged:
                    merged[key] = dict(l, markets=list(l["markets"]))
                    continue
                have = {m["deadline"]: i for i, m in enumerate(merged[key]["markets"]) if m.get("deadline")}
                for m in l["markets"]:
                    m = dict(m, series=l["series"]) if l.get("series") and l["series"] != merged[key].get("series") else m
                    i = have.get(m.get("deadline"))
                    if i is None:
                        merged[key]["markets"].append(m)
                    elif m.get("volume", 0) > merged[key]["markets"][i].get("volume", 0):
                        merged[key]["markets"][i] = m
                merged[key]["markets"].sort(key=lambda m: (m.get("beyond", False), m.get("deadline") or date.max))
            members = list(merged.items())
        for key, l in members:
            k, n = key, 2
            while k in venues:
                k, n = f"{key}_{n}", n + 1
            venues[k] = ladder_cfg(l)
            l["_key"] = k
        if gk.startswith("live:"):
            lv = live_by_id[gk[5:]]
            ev = {"id": lv["id"], "name": lv["name"], "category": lv.get("category"), "description": lv.get("description"),
                  "live_event": lv["id"], "primary_venue": lv["primary_venue"] if lv["primary_venue"] in venues else next(iter(venues))}
            if lv.get("text"):  # per-venue wording, applied when the dataset is split by venue
                ev["text"] = lv["text"]
        else:
            lads = [l for _, l in members]
            # Name from a Polymarket "by" ladder if there is one (the plainest titles), else Kalshi.
            base = next((l for l in lads if l["platform"] == "polymarket" and l["shape"] == "cumulative"),
                        next((l for l in lads if l["platform"] == "kalshi"), lads[0]))
            name = event_name(base["title"])
            last = max(m["deadline"] for l in lads for m in l["markets"] if m.get("deadline"))
            rid = slug_id(name)
            if rid in ids:
                rid = f"{rid}-{last.year}"
            n = 2
            while rid in ids:
                rid = f"{slug_id(name)}-{last.year}-{n}"
                n += 1
            text = " ".join(f"{l['title']} {l.get('series_title') or ''}" for l in lads)
            rules = next((l.get("rules") for l in lads if l["platform"] == "kalshi" and l.get("rules")), None) or \
                next((l.get("rules") for l in lads if l.get("rules")), "") or ""
            # Headline ladder: the one listed earliest (the longest history), then the most dates.
            prim = min(lads, key=lambda l: (window(l)[0], -len(l["markets"]), l["platform"] != "kalshi"))
            ev = {"id": rid, "name": name, "category": category_of(text),
                  "description": re.split(r"(?<=\.)\s", rules.strip())[0][:240], "primary_venue": prim["_key"]}
        ids.add(ev["id"])
        ev["venues"] = venues
        events.append(ev)
    # Same question listed again later (e.g. "Fed rate cut by...?" each year): say which run it is.
    by_name = defaultdict(list)
    for ev in events:
        by_name[ev["name"]].append(ev)
    for same in by_name.values():
        if len(same) > 1 and not all(e.get("live_event") for e in same):
            for ev in same:
                if ev.get("live_event"):
                    continue
                ds = [m["deadline"] for v in ev["venues"].values() for m in v["markets"] if m.get("deadline")]
                a, b = min(ds), max(ds)
                sp = a.strftime("%b %Y") if (a.year, a.month) == (b.year, b.month) else f"{a.strftime('%b %Y')} – {b.strftime('%b %Y')}"
                ev["name"] = f"{ev['name']} ({sp})"
    # Hand review: names, categories, notes, reviewed outcomes; or drop the event.
    keep = []
    for ev in events:
        fix = rv["events"].get(ev["id"]) or {}
        if fix.get("drop"):
            excluded_rows.append((f"review: {fix['drop']}", {"platform": "event", "slug": ev["id"], "title": ev["name"],
                                                             "volume": sum(m.get('volume') or 0 for v in ev['venues'].values() for m in v['markets'])}))
            continue
        for k in ("name", "category", "description", "notes", "outcome", "primary_venue"):
            if k in fix:
                ev[k] = fix[k]
        keep.append(ev)
    events = sorted(keep, key=lambda e: e["id"])

    def lab(l):
        return f"{l['platform'][:2]}:`{l.get('series') or l.get('slug')}`[{len(l['markets'])}]"

    review += [f"# Backtest discovery review", "",
               f"- Kalshi ladders: {len(kl)}; Polymarket ladders: {len(pl)}",
               f"- Excluded (keyword or review): {len(excluded_rows)}",
               f"- Live-board events: {sum(1 for g in groups if g.startswith('live:'))}",
               f"- Other events (both venues, or a ladder with more than 10 points): {sum(1 for g in groups if g.startswith('cluster:')) - len(kalshi_only)}",
               f"- Kalshi only, 10 points or fewer (Kalshi-only rule): {len(kalshi_only)}",
               f"- Dropped (Polymarket only, 10 points or fewer): {len(dropped)}",
               f"- Events written: {len(events)}", "",
               "## Events", "",
               "`*` = on both venues but no ladder has more than 10 points (the match decides inclusion).", ""]
    for ev in events:
        vs = ev["venues"]
        flag = "*" if len({v["platform"] for v in vs.values()}) > 1 and all(len(v["markets"]) <= 10 for v in vs.values()) else " "
        parts = []
        for k, v in vs.items():
            res = "".join({"yes": "Y", "no": "n", None: "."}[m.get("result")] for m in v["markets"])
            parts.append(f"{k}={v.get('series') or v.get('event_slug')}[{len(v['markets'])}:{res[:24]}]")
        review.append(f"- {flag} `{ev['id']}` {ev['name']} — {'; '.join(parts)}")
    review += ["", "## Cross-venue matches (score, Kalshi | Polymarket)", ""]
    review += [f"- {s:.2f} {lab(a)} {a['title']} | {lab(b)} {b['title']}" for s, a, b in sorted(edge_rows, key=lambda r: r[0])]
    review += ["", "## Excluded", ""]
    review += [f"- [{why}] {l['platform']} `{l.get('series') or l.get('slug')}` {l['title']} ({l['volume']:,.0f})"
               for why, l in sorted(excluded_rows, key=lambda r: -r[1]["volume"])]
    review += ["", "## Dropped: Polymarket only, 10 points or fewer", ""]
    review += [f"- {lab(l)} {l['title']} ({l['volume']:,.0f})" for l in sorted(dropped, key=lambda l: -l["volume"])]
    return events, review


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.backtest_discover")
    ap.add_argument("cmd", choices=["sweep", "draft"])
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--venue", choices=["kalshi", "polymarket"], help="sweep only one venue")
    args = ap.parse_args(argv)
    kc = Client(cache_dir=KCACHE, min_interval=0.4, offline=args.offline or args.cmd == "draft")
    pc = Client(cache_dir=PCACHE, min_interval=0.4, offline=args.offline or args.cmd == "draft")
    live = yaml.safe_load((ROOT / "pipeline" / "config" / "events.yaml").read_text())
    series = kalshi_series(kc, live_series(live)) if args.venue != "polymarket" else []
    kl, missing = [], 0
    for s in series:
        try:
            ms = kalshi_markets(kc, s["ticker"])
        except FetchError:
            missing += 1
            continue
        kl += kalshi_ladders(s, ms)
    pl = []
    for closed in ((True, False) if args.venue != "kalshi" else ()):
        try:
            for e in pm_events(pc, closed):
                lad = pm_ladder(e)
                if lad:
                    pl.append(lad)
        except FetchError:
            missing += 1
    # The same PM event can appear in both the closed and open sweeps.
    pl = list({p["slug"]: p for p in pl}.values())
    print(f"{len(series)} Kalshi series ({missing} not swept), {len(kl)} Kalshi ladders, {len(pl)} Polymarket ladders,"
          f" {kc.requests_made + pc.requests_made} requests")
    if args.cmd == "sweep":
        return 0
    out = ROOT / "out" / "backtest"
    out.mkdir(parents=True, exist_ok=True)
    events, review = draft(kl, pl, live, load_review())
    dest = ROOT / "pipeline" / "config" / "backtest.yaml"
    header = ("# Written by `python -m pipeline.backtest_discover draft` from the venue sweep and the hand review in\n"
              "# backtest_review.yaml. Don't edit by hand: change the review file and re-run draft.\n"
              "# Market results/dates come from the venues; deadlines are parsed from each market's rules/title text.\n")
    dest.write_text(header + yaml.safe_dump(events, sort_keys=False, allow_unicode=True, width=140))
    (out / "review.md").write_text("\n".join(review) + "\n")
    print(f"{len(events)} events -> {dest}; review -> {out / 'review.md'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
