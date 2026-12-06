# Methodology (version 1)

Everything here is computed per event, per venue, once a day. The code is in
`pipeline/ladder.py` (cleaning) and `pipeline/implied.py` (the math). The tests in
`pipeline/tests/test_math.py` pin every rule below.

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

## 5. Cross-venue comparison

Each venue's ladder is computed on its own. The headline uses the event's
`primary_venue`, which is the venue with the most usable future points (ties go to
volume), provided it clears the volume floor. If the primary venue has no usable curve
that day, the next venue is used and the event is flagged `primary_unavailable`.

Venues usually have different caps, so their raw implied dates aren't comparable. For
the comparison, every venue is recomputed at a **common cap**: the earliest of their
last deadlines. If the implied dates then differ by more than 30 days, the event is
flagged `venues_disagree`.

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

## 10. The paper exchange

Simulated trading with paper money: each account starts with $10,000, and there are no
deposits, withdrawals or prizes. Contracts: `pipeline/contracts.py` and `data/contracts.json`.
Exchange: `supabase/migrations/` (Postgres on Supabase).

- **Contract.** One open contract per active event, symbol `<EVENT-ID>-<YYMONDD>` (e.g.
  `OPENAI-IPO-27SEP30`). Its cap U is the headline ladder's last date on the listing day L
  and never changes. It settles at **S = min(event date, U)**, clamped to [L, U].
- **Payoff and collateral.** $1 per contract per day, fully collateralized like a scalar
  contract: a buy at date P puts up (P − L) and receives (S − L); a sell puts up (U − P) and
  receives (U − S). Buying back a short returns (U − X) and selling a long returns (X − L), so
  nobody can lose more than they put up. Only the part of an order that opens or adds to a
  position needs cash, and it is held while the order rests.
- **Order book.** Limit orders (good until cancelled) and market orders (immediate or
  cancel), matched by best price then time, at the resting order's price. No self-trades.
  At most 1,000 contracts per order and 50 open orders per account.
- **Mark.** today + E[min(τ, U) − today] from the headline curve, the same trapezoid as §4.
  On listing day the mark equals the headline implied date. If the curve later ends before U
  (a market delisted, or the headline moved to a shorter ladder), B is held flat from the
  last point to U (no extra chance in the gap, the latest the data allows) and the contract
  is flagged `extrapolated`.
- **House quotes.** Each day the house offers 50 contracts at the buy price and bids 50 at
  the sell price. Those come from the headline curve rebuilt with executable prices: buying
  (betting later) is like selling each "by date" YES at its **bid** and buying any "beyond"
  bucket at its **ask**; selling is the reverse. Normalization, isotonic cleaning and the
  expected-date formula are unchanged. A quote with no two-sided market, or a spread above
  $0.10, keeps the same last-trade fallback as the mark. Dates are rounded as in §4, then
  buy ≥ mark ≥ sell is enforced. If the headline venue's fetch failed, both sides equal the
  (stale) mark. New house orders match like any other, so resting user orders that cross
  them fill at the user's price.
- **P&L and leaderboard.** Equity = cash + cash held for open orders + positions at the mark
  (long q·(M − L), short |q|·(U − M)). P&L = equity − $10,000. Marks, not last trades, so a few
  self-serving fills can't move the leaderboard. Equity is snapshotted after each daily sync.
- **Settlement.** (1) A date reviewed by hand in `events.yaml` (`resolved: YYYY-MM-DD`)
  settles at min(that date, U) and overrides anything automatic; a change after settlement
  pays the difference. (2) A ladder market resolving YES settles at min(first daily run that
  saw it, that market's deadline, U). (3) If U arrives with no YES, it settles at U, because
  min(τ, U) = U whether or not the event happens on U itself. Open orders are cancelled at
  settlement, and the next contract lists if the event is still active.
- **Limits.** Marks and house quotes change once a day. Between updates, news can make the
  house quote stale; its size is capped at 50 a side per day for that reason.

## Changelog

- **v1 (2026-12-05)**: first version. Same day: added the paper exchange (§10); the
  implied-date math is unchanged.
