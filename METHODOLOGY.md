# Methodology (version 1)

Everything here is computed per event, per venue, once a day. The code is in
`pipeline/ladder.py` (cleaning) and `pipeline/implied.py` (the math). The tests in
`pipeline/tests/test_math.py` pin every rule below.

**One dataset per venue.** Kalshi and Polymarket are never mixed. Each venue's dataset
is built from its own ladders, prices and settlements only: Kalshi in `data/` (what the
site shows), Polymarket in `data/polymarket/` (collected, not shown). An event that has
ladders on both venues appears in both datasets, with its headline taken from that
venue's own primary ladder. The rules below apply to each dataset separately.

## 1. Timing ladders

A **timing ladder** is a set of markets that together describe *when* one event
happens. There are two shapes:

- **Cumulative**: "X by Mar 31?", "X by Jun 30?", … Each YES price is read as
  B(d), the probability that X has happened by the end of day d.
- **Exclusive buckets**: "X in Jan", "X in Feb", …, "after Mar / never". Exactly
  one bucket resolves YES.

**Deadlines** are inclusive end-of-day dates parsed from each market's rules or
title text, never from `close_time` / `endDate`. "Before Jan 1, 2027" → 2026-12-31.
"By December 15, 2026 (11:59 PM ET)" → 2026-12-15. A Kalshi cutoff of "10:00 AM ET on
Jul 8" is rounded to the previous day (Jul 7) and noted in `events.yaml`. Every deadline
was checked by hand. The daily build re-parses the rules text and flags
`deadline_mismatch` if a venue changes it.

## 2. A price for each market

- If both best bid and best ask exist and the spread is at most **$0.10**, use the
  **midpoint**.
- Otherwise use the **last trade price**, if there has been a trade.
- Otherwise drop the market.

We record the method, bid, ask, spread, volume and last-trade time for every point.
A midpoint counts as fresh (age 0). A last-trade price is as old as the trade.

On Kalshi, an empty side of the book shows as bid $0 or ask $1. That gives a spread of
$1, so such markets fall back to the last trade. On Polymarket, bid and ask come from
the CLOB order book for the YES token. The last trade comes from Gamma's
`lastTradePrice` (the CLOB's own field can be a NO-side fill).

## 3. The cumulative curve B(d)

1. **Drop past deadlines.** Points with a deadline today or earlier are dropped. The
   curve is anchored at **B(today) = 0**: the event hasn't happened. If any market in
   the ladder has settled YES, the event is marked **resolved** and no longer updated.
2. **Buckets → cumulative.** Past buckets are dropped. If there is a priced "after /
   never" bucket, the remaining buckets (including it) are rescaled to sum to 1, then
   added up in date order. The "after" bucket's share is the probability beyond the cap.
   Without such a bucket the set can't be normalized; the prices are used as-is and the
   ladder is flagged `buckets_not_exhaustive`.
3. **Same-deadline points** (if a ladder lists two markets for one date) are averaged, weighted
   by volume.
4. **Monotonicity.** B must not decrease as dates get later. Raw prices sometimes do
   (spreads, stale quotes). We fit the closest non-decreasing curve by weighted isotonic
   regression (pool-adjacent-violators). The weight per point is `1 + √volume`, so a
   liquid market moves less than an illiquid one. The result is clipped to [0, 1] and
   the ladder is flagged `isotonic_adjusted`. Raw and cleaned values are both stored.
5. **Cap T** = the last deadline in the ladder.

Between points, B is a straight line (piecewise-linear CDF), starting from (today, 0).

## 4. Outputs

### Implied date (headline): capped expected date

```
E[min(τ, T)] = today + ∫_today^T (1 − B(s)) ds
```

With a piecewise-linear B, the integral is exactly the trapezoid rule over the points.
The result in days is rounded half-up to a calendar date.

Every outcome after T is counted as T, so the implied date can only be **earlier**
than the true expected date. It is a lower bound when there is meaningful probability
past the cap.

### Median, P25, P75

The date where B crosses 0.5 (0.25, 0.75), by linear interpolation. If B(T) is below
the level, the result is reported as **"after T"** (stored as `null` with
`median_after_cap: true`).

### Other numbers

`p_beyond_cap = 1 − B(T)`, the number of points, total volume, max spread, and the
age of the oldest price used.

### Robustness check: hazard method (stored, not headlined)

The same capped expectation, assuming a constant hazard (exponential survival) inside
each segment instead of a straight line. With S = 1 − B and segment length Δt:

```
segment = Δt · (S_i − S_{i+1}) / ln(S_i / S_{i+1})     if S_i ≠ S_{i+1}
        = Δt · S_i                                       if S_i = S_{i+1}
        = 0                                              if S_i = 0
```

If S_{i+1} = 0 and S_i > 0, the formula's limit is used (ln → ∞, so the segment adds 0).
A large gap between the two methods means the answer depends on the interpolation.

### Worked example (a unit test)

today = 2026-12-05, cumulative ladder:

| deadline | B |
|---|---|
| 2027-03-31 | 0.15 |
| 2027-06-30 | 0.35 |
| 2027-12-31 | 0.65 |
| 2028-12-31 | 0.85 |

- Implied date: 359.05 days → **2027-11-29**
- Median: day 299 → **2027-09-30**
- Hazard method: ≈ 350.47 days → **2027-11-20**
- p_beyond_cap = **0.15**

## 5. More than one ladder

Each ladder is computed on its own. The headline uses the event's `primary_venue`
ladder; in a venue's dataset, that is the configured primary if it is on that venue,
otherwise the venue's first listed ladder. If the primary ladder has no usable curve that
day, the next is used and the event is flagged `primary_unavailable`.

Comparisons happen only between ladders in the same dataset (for example, a Polymarket
"by" ladder and its date buckets). Ladders usually have different caps, so their raw
implied dates aren't comparable: each is recomputed at a **common cap**, the earliest of
their last deadlines. If the implied dates then differ by more than 30 days, the event is
flagged `venues_disagree`. Kalshi and Polymarket are not compared with each other.

## 6. Quality flags

| flag | meaning |
|---|---|
| `mostly_capped` | p_beyond_cap > 0.5. The implied date mostly reflects the cap, so the UI leads with the median. |
| `stale` | Any price used is older than 72 h, or today's fetch failed and earlier data is shown. |
| `thin` | Total ladder volume < 100,000 (contracts on Kalshi, USDC on Polymarket). |
| `wide` | Any spread > $0.10, or any point priced from the last trade. |
| `isotonic_adjusted` | Raw prices weren't monotone and were fixed. |
| `buckets_not_exhaustive` | Bucket ladder without an "after" bucket; not normalized. |
| `deadline_mismatch` | A venue's rules text no longer matches the reviewed deadline. |
| `fetch_failed` | A venue's API call failed today; previous data kept. |
| `primary_unavailable` | Headline taken from a fallback venue. |
| `venues_disagree` | Venues differ by > 30 days at the common cap. |

An event's flags are its headline venue's flags plus event-level ones. A secondary
venue's flags appear on its own block in `current.json` and on the event page.

## 7. Which events are tracked

- Listed on **both Kalshi and Polymarket with a matching definition** (checked by
  reading both rules texts), **or** one ladder with **more than 10** future points.
- At least 3 future points with a usable price.
- Headline-ladder volume ≥ 25,000 (venue-native units).
- B(cap) ≥ 0.10. Otherwise the ladder carries almost no timing information and the
  implied date is just the cap.
- Active markets only.
- Excluded: deaths and assassinations (including "X out as …" markets, which can resolve
  via death), war or terrorism outcomes, and anything that needs a model to infer timing.
  For example, first-cut dates are never derived from per-meeting Fed decision markets.

A secondary venue on a cross-listed event is kept even when it's thin (flagged `thin`).
It feeds the cross-venue comparison, not the headline. The full review of candidates and
rejections is in `out/checkpoint1_ladders.md`.

## 8. Daily history and changes

- `data/history/<id>.json` gets one record per UTC day: date, venue, implied date,
  median, P25/P75, p_beyond_cap, cap, hazard date, flags, and the points used.
- Past records are never rewritten. A rerun on the same day replaces only that day's
  record, and a record dated before the latest one is refused.
- No record is written on a day the headline venue's fetch failed (no fake data points).
- **Δ1d / Δ7d** = today's implied date minus the implied date in the latest record 1 or
  7 days ago, looking back up to 3 extra days for gaps. Positive means later. If the
  headline venue changed between the two records, no delta is shown.

## 9. Limitations

- Prices aren't pure probabilities. They include fees, risk premia, and the cost of
  capital locked until settlement, which biases long-dated YES prices.
- Thin ladders move on small trades. Wide spreads make the midpoint uncertain.
- Straight lines between deadlines are an assumption. Some events are lumpy: the Fed
  only acts at meetings, and launches cluster around announced windows.
- Venue definitions can differ slightly. Examples: Kalshi resolves an IPO when the S-1 is
  effective; Polymarket at first trade. Kalshi uses "before X" deadlines, one day earlier
  than Polymarket's "by X". Event notes in `events.yaml` record each case.
- The cap biases the implied date early. Always read it alongside P(by cap) and the median.

## 10. Backtest

How well did the ladders predict? `pipeline/backtest.py` rebuilds the headline numbers for
every relevant ladder since 2024-01-01, one day at a time, from the venues' public daily
price history, and scores them against what happened. Discovery sweeps both venues, but
inclusion is decided per venue and the build runs once per venue on that venue's ladders
and settlements only: Kalshi to `data/backtest/` (the site's Backtest page), Polymarket to
`data/polymarket/backtest/`.

- **Events.** `pipeline/backtest_discover.py` sweeps every Kalshi series (outside Elections,
  Sports, Mentions and Weather, not daily/weekly/monthly/quarterly, volume ≥ 25k, and not
  an award, score, count, KPI, price or rate by title) and every Polymarket event with
  volume ≥ 25k that closed since 2024 or is open. A Kalshi ladder is a set of markets in one
  series whose rules text matches once the dates are removed, with ≥ 3 distinct deadlines
  parsed from the rules (so series with one deadline per event still form a ladder). If the
  results go YES then NO, the group mixes separate events and each event is used alone; a
  market listed after the group's own YES markets closed (the event had happened) asks about
  a later occurrence and starts a ladder of its own ("cut rates before 2027" listed in 2026,
  after the 2024 cut). A Polymarket ladder is one event with ≥ 3 dated markets (negRisk events
  are exclusive date buckets). When a Polymarket market gives its date only as a label
  ("June 30") and its rules say "by the specified date", the label is the date and the year
  is the first one on or after the market was created.
- **One event, several ladders.** Ladders are grouped into events when they ask the same
  question, trade at the same time and their settlements leave a date it could have happened
  on. "Same question" is weighted word overlap (rare words such as names count more; "out",
  "leaves" and "resigns" are the same word), with most of one title found in the other; a
  difference in a word that changes the question (announce, files, confirm, CEO, board,
  chair, governor, …) or a name on each side that the other lacks ("Trump" / "Vance") is never
  matched automatically. A ladder listed after another says the event happened is a later
  question. Kalshi's IPO series settle when the company confirms an IPO, so they are kept
  apart from Polymarket's listing-day ladders. The hand review
  (`pipeline/config/backtest_review.yaml`) breaks or makes matches, drops ladders the keyword
  rules miss and fixes names; `out/backtest/review.md` lists every event, match, exclusion and
  drop for that review. Several ladders of one Kalshi series in one event become one ladder
  (one market per deadline). The headline each day is the ladder listed earliest, falling back
  to the others on days it has no reading.
- **Inclusion, per venue.** Kalshi: every Kalshi ladder (≥ 3 dated markets, volume ≥ 25k),
  whether or not Polymarket lists the event, so nothing in Kalshi's backtest depends on the
  other venue. Polymarket: the live list's rule, on both venues with a matching definition or
  one ladder with more than 10 points; ≥ 3 points; volume ≥ 25k. Both: excluded by
  keyword: deaths and assassinations; war, terrorism, ceasefires and military action, plus
  subjects bound up with an ongoing war (Russia/Ukraine, Israel/Gaza, Iran, Venezuela's
  Maduro); price and level thresholds; elections; mentions; reality-show
  eliminations. The hand review also drops what the keywords miss: war-linked questions
  (Red Sea shipping, a Taiwan travel advisory, Xi in Taiwan), a "leaves office" market that
  resolves mainly on death, a post about a death, and wealth, follower-count and fundraising
  thresholds. The live board's events are always included.
- **Daily prices.** Kalshi daily candles (closing best bid, best ask, last trade, volume) →
  the §2 rule. Polymarket's `prices-history` has one price per day and no book, so it is used
  as a last trade, and its points are weighted equally in the isotonic fix (no volume
  history). A day is the UTC date of (timestamp − 6 h), which puts Kalshi's midnight-ET candle
  and Polymarket's 00:00 UTC point on the day they close. A missing day carries the previous
  price up to 14 days (Kalshi) or 7 (Polymarket).
- **Same math.** Each day goes through `build_curve` and `compute` (§3–4) with that day as
  "today". Days with fewer than 3 usable points are skipped.
- **Outcome.** From the venues' settlements: τ is after the last deadline that settled NO and
  on or before the first that settled YES, intersected across the event's ladders. The date is
  the day the first YES market closed (venues close a market early when the event happens),
  kept inside the bracket. If a market that resolved YES was quoted at 99¢ or more (midpoint)
  at most 3 days before that close, the event had happened and settlement lagged: that day is
  the date. Quoted at 99¢ earlier than that, the outcome was merely certain in advance (a
  scheduled release): the close date stands and those days are still read and scored. If every
  market settled NO and the last deadline has passed, the event did not happen by the cap.
  Contradicting ladders are not scored. A reviewed `outcome:` block (via
  `backtest_review.yaml`) overrides all of this.
- **Scores.** Horizons h = 1, 7, 14, 30, 60, 90, 180, 365 days before the outcome was known
  (the event date, or the last deadline if it never happened); the latest row up to 3 days
  before. The target is min(τ, that day's cap), the quantity a capped implied date
  estimates. Miss = implied − target, in days. Baseline: halfway from that day to its cap.
  "In middle 50%" and "before median" use where τ fell in that day's distribution; cases the
  cap makes undecidable are left out and counted. Days with B(cap) < 0.10 are not scored.
- **Calibration.** Once a week per venue (counting back from its last row), each ladder
  point's cleaned B against that market's own settlement (bucket ladders: whether τ came by
  that bucket's end). Brier score, against the base-rate Brier.
- **Live history.** `python -m pipeline.backtest backfill` adds the rebuilt headline days
  before the first live run to each venue's `history/<id>.json`, marked `backfill: true` and
  without per-point detail. Live records are never changed.
- **Limits.** Daily closes, not intraday. Polymarket history has no spread, so its prices
  are last trades. Outcome dates from settlement can lag the event by a day or two. Events
  still open are shown but not scored, which leaves out slow events: read the scores as
  "events that resolved", not all events.

## Changelog

- **v1 (2026-12-05)**: first version. Same day: added the backtest (§10). A paper exchange
  was added and then removed the same day; the site is research only. The implied-date math
  is unchanged.
- **2026-12-06**: data split by venue. `data/` is Kalshi only and the site shows only Kalshi;
  Polymarket moved to `data/polymarket/` and is still collected daily. The 2026-12-05
  snapshot was split, not re-fetched: each event was re-assembled from its venue blocks
  exactly as fetched (`build.assemble`). Three events now take their headline from their
  Kalshi ladder (Claude Opus 5.6, RSA-2048, RSA-1024), and Gemini Carbon 4.1 (Polymarket
  only) left the Kalshi dataset. The backtest was rebuilt per venue from the cached price
  history: 96 Kalshi events, 98 Polymarket. Its 38 Kalshi-only events came out identical.
  History was rebuilt from each venue's backtest.
- **2026-12-06 (later)**: the Kalshi backtest no longer depends on Polymarket. It now takes
  every Kalshi ladder (≥ 3 dated markets, volume ≥ 25k) instead of those Polymarket also
  listed or with more than 10 points: 340 events (was 96), 2,344 markets, 156 that happened.
  The hand review split 3 Kalshi ladders that had been wrongly merged and dropped 10 more
  (war-linked, death-linked, and wealth, follower and fundraising thresholds). The 96 earlier
  events came out identical (one renamed with its date range, as a second run of the same
  question is now listed). The Polymarket backtest and the live board are unchanged. Errors
  are larger on the wider set, which has more sudden events that the ladders priced far out:
  at 30 days before, mean error 66.7 days against 80.2 for the baseline (was 23.7 against 42.1).
