# implied-dates

The **market-implied date** of upcoming events (an IPO, a product release, the
next Fed cut), computed once a day from Kalshi *timing ladders*, the sets of
"X by date?" markets that together say when something happens, plus a **backtest**
of how well those dates called past events since 2024. A research and analysis
site: no trading, accounts or money.

The data is split by venue. `data/` is Kalshi only, and it is all the site reads.
Polymarket's ladders for the same events are still collected daily, but into a
separate dataset, `data/polymarket/`, which nothing on the site uses.

**Site:** https://offset-hedge.github.io/implied-dates/ · **How it works:** [METHODOLOGY.md](METHODOLOGY.md)

> Not investment advice. Not affiliated with Kalshi or Polymarket. Data may be
> delayed or wrong. Prices come from each venue's public API and remain subject
> to its terms.

## Layout

```
pipeline/                 Python 3.11+ (stdlib HTTP + PyYAML)
  config/events.yaml      human-reviewed event -> market mapping (source of truth)
  config/candidates.yaml  short list used to draft events.yaml
  http.py                 polite GET client: cache, backoff, generic User-Agent, response sanitizing
  deadlines.py            deadline parsing from rules/title text
  fetch_kalshi.py         Kalshi public market-data API
  fetch_polymarket.py     Polymarket Gamma + CLOB + Data APIs
  ladder.py               prices, bucket -> cumulative, isotonic fix
  implied.py              implied date, median, P25/P75, hazard check
  build.py                fetch -> compute -> write JSON (the daily job)
  discover.py             event discovery helpers (run by hand)
  config/backtest.yaml    ladders since 2024 for the backtest, with venue settlements (generated)
  config/backtest_review.yaml  hand review applied to it: matches to break or make, drops, names
  backtest_discover.py    sweep both venues for past ladders, write backtest.yaml (by hand)
  history.py              daily price history (Kalshi candles, Polymarket prices-history)
  backtest.py             rebuild each day's implied date, score it, backfill live history
  platforms.py            the split by venue: which ladders and text go into which dataset
  tests/                  pytest; recorded fixtures, never touches the network
data/                     Kalshi only (the site reads this)
  current.json            latest snapshot, every event with a Kalshi ladder
  history/<event_id>.json append-only, one record per day
  backtest/index.json     backtest summary: scores by horizon, calibration, every event
  backtest/events/<id>.json  one event's rebuilt daily series, outcome and scores
  polymarket/             Polymarket only, same layout (current.json, history/, backtest/); not shown
out/
  daily_post.md           movers digest of the Kalshi dataset (review before posting)
  checkpoint1_ladders.md  event review document (2026-12-05)
web/                      Next.js static site (GitHub Pages)
scripts/daily.sh          local daily runner (pipeline -> tests -> local commit)
.github/workflows/
  daily.yml               13:00 UTC: pipeline -> tests -> commit data -> deploy site
  pages.yml               build web/ and publish to GitHub Pages
```

## Setup

```bash
cd implied-dates
python3.11 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

For the site (Node 20.9+):

```bash
cd web && npm install
```

## Run the pipeline

```bash
.venv/bin/python -m pipeline.build
```

This fetches every ladder in `pipeline/config/events.yaml` (about 350 GET requests,
throttled). It writes each venue's dataset from its own ladders: Kalshi to
`data/current.json` and `data/history/`, Polymarket to the same files under
`data/polymarket/`. Then it writes `out/daily_post.md` from the Kalshi dataset. Today's responses are cached in
`.cache/<date>/`, so a same-day rerun makes no new requests and replaces only
today's history record. If a venue can't be reached, that ladder keeps the previous
data and the event is flagged `stale` and `fetch_failed`. The run still succeeds.

Useful flags: `--today YYYY-MM-DD`, `--now <ISO time>`, `--no-cache`,
`--fixtures DIR` (offline replay), `--record DIR` (save sanitized responses as fixtures).

## Backtest

Run by hand, not by the daily job (one-time sweeps, all cached under `.cache/backtest/`). Discovery
sweeps both venues. Inclusion is per venue: Kalshi's backtest takes every Kalshi ladder (≥ 3 dated
markets, volume ≥ 25,000) whether or not Polymarket lists it; Polymarket's keeps the live rule
below. `build` and `backfill` then run once per venue, each on its own ladders and settlements
(`--platform kalshi` for one):

```bash
.venv/bin/python -m pipeline.backtest_discover sweep     # ~6-8k throttled requests the first time
.venv/bin/python -m pipeline.backtest_discover draft     # -> config/backtest.yaml + out/backtest/review.md
# read out/backtest/review.md; fix anything in config/backtest_review.yaml and re-run draft
.venv/bin/python -m pipeline.backtest fetch              # one history request per market (cached)
.venv/bin/python -m pipeline.backtest build              # -> data/backtest/ and data/polymarket/backtest/
.venv/bin/python -m pipeline.backtest backfill           # rebuilt days before the first live run -> each history/
```

See METHODOLOGY.md §10.

## Test

```bash
.venv/bin/python -m pytest -q
```

- `test_math.py`: the worked example (359.05 days → 2027-11-29, median 2027-09-30,
  hazard ≈ 350.47 days → 2027-11-20, p_beyond 0.15) plus the edge cases.
- `test_deadlines.py`: deadline parsing.
- `test_integration.py`: full pipeline replayed from `pipeline/tests/fixtures/recorded`
  (offline client; any unrecorded request raises).
- `test_data.py`: sanity checks on the real `data/` output (monotone curves, dates
  inside the cap, append-only history, no personal data, no trading fields). The daily job only commits
  and deploys if these pass.

## The site

Live at https://offset-hedge.github.io/implied-dates/, rebuilt and deployed by
`.github/workflows/pages.yml`. That runs after every daily refresh, on pushes to
`main` that touch `web/` or `data/`, and by hand (Actions → pages → Run workflow).

To preview locally:

```bash
cd web
npm run build      # reads ../data at build time -> web/out
npm run serve      # http://127.0.0.1:3000
```

Or `npm run dev` for a live-reloading dev server. Build the same way Pages does
(served under `/implied-dates`) with:

```bash
PAGES_BASE_PATH=/implied-dates SITE_URL=https://offset-hedge.github.io/implied-dates npm run build
```

Every event page has Open Graph tags and a generated 1200×630 preview image
(`web/app/e/[id]/og.png/route.tsx`, rendered at build time to `out/e/<id>/og.png`), so
shared links show the event, its headline date and the curve.

## Daily updates

`.github/workflows/daily.yml` runs at 13:00 UTC: pipeline → tests → commit `data/`
and `out/` if the tests pass → deploy the site. API failures don't fail the run;
a failing test stops both the commit and the deploy. Run it by hand from the Actions
tab ("daily" → "Run workflow"). After a run, `git pull` before you edit locally.

`scripts/daily.sh [--web]` does the same pipeline → tests → local commit on your own
machine (it never pushes), if you ever want to run without GitHub.

## Adding or changing events

1. `.venv/bin/python -m pipeline.discover scan` lists ladder-shaped events on both
   venues (`out/discovery/candidates.md`).
2. Add picks to `pipeline/config/candidates.yaml`, then
   `.venv/bin/python -m pipeline.discover draft pipeline/config/candidates.yaml --out draft.yaml`.
   This parses each deadline from the rules text and lists anything ambiguous.
3. Review the draft by hand and copy entries into `events.yaml`. Deadlines are inclusive
   end-of-day dates: "Before Jan 1, 2027" is 2026-12-31. If a venue later edits its rules,
   the daily build flags `deadline_mismatch`.

Current inclusion rule for the live list: listed on both venues with a matching definition, or one ladder
with more than 10 future points (the Kalshi backtest is wider; see above). An event appears in each venue's dataset that has a ladder
for it (19 in Kalshi's, 17 in Polymarket's). Per-venue wording goes under `text:` in
`events.yaml`, so neither dataset's descriptions or notes mention the other venue. On top of that: at least 3 usable future points,
headline-ladder volume of at least 25,000, and B(cap) ≥ 0.10. See METHODOLOGY.md.

## Requests, privacy, secrets

- Only official public, unauthenticated endpoints. No API keys, no HTML scraping.
- User-Agent `implied-dates-bot/0.1`; no names or emails in any request.
- Every response is cached, throttled (≥ 0.25 s between calls), with exponential
  backoff on 429/5xx. One run per day.
- Responses are sanitized before caching. Polymarket's trade feed and event payloads
  contain wallet addresses and pseudonyms; only timestamp and price are kept, and
  creator wallets are stripped.
- No secrets, credentials or personal data in the repo; `test_data.py` checks the outputs.
- The site has no accounts, sign-in or forms, and stores nothing about visitors.

## Data terms

Kalshi's Developer Agreement and Polymarket's Terms of Use both restrict storing and
redistributing API data without written permission (Kalshi §3.1 and §3.5;
Polymarket §4.2). Neither grants a trademark license, so the site uses no venue logos.
Anyone reusing this data should read those terms first.
