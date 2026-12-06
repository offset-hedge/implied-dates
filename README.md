# implied-dates

The **market-implied date** of upcoming events (an IPO, a product release, the
next Fed cut), computed once a day from Kalshi and Polymarket *timing ladders*,
the sets of "X by date?" markets that together say when something happens, and a
**paper exchange** where signed-in users trade timing futures on those dates
(paper money only: no deposits, withdrawals or prizes).

**Site:** https://offset-hedge.github.io/implied-dates/ · **How it works:** [METHODOLOGY.md](METHODOLOGY.md)

> Not investment advice. Not affiliated with Kalshi or Polymarket. Data may be
> delayed or wrong. Prices come from each venue's public API and remain subject
> to their terms.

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
  contracts.py            paper timing futures: listing, marks, bid/ask, settlement
  build.py                fetch -> compute -> write JSON (the daily job)
  exchange_sync.py        push marks, house quotes and settlements to the exchange
  discover.py             event discovery helpers (run by hand)
  tests/                  pytest; recorded fixtures, never touches the network
data/
  current.json            latest snapshot, every event
  history/<event_id>.json append-only, one record per day
  contracts.json          paper contracts, open and settled (marks update daily)
out/
  daily_post.md           movers digest with draft sentences (review before posting)
  checkpoint1_ladders.md  event review document (2026-12-05)
web/                      Next.js static site (GitHub Pages) + exchange client
  tests/                  exchange tests: the migration on PGlite (npm test)
supabase/                 the paper exchange (Postgres migration); setup in supabase/README.md
scripts/daily.sh          local daily runner (pipeline -> tests -> local commit)
.github/workflows/
  daily.yml               13:00 UTC: pipeline -> tests -> commit data -> deploy site + sync exchange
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
throttled), then writes `data/current.json`, appends today's record to
`data/history/`, and writes `out/daily_post.md`. Today's responses are cached in
`.cache/<date>/`, so a same-day rerun makes no new requests and replaces only
today's history record. If a venue can't be reached, that ladder keeps the previous
data and the event is flagged `stale` and `fetch_failed`. The run still succeeds.

Useful flags: `--today YYYY-MM-DD`, `--now <ISO time>`, `--no-cache`,
`--fixtures DIR` (offline replay), `--record DIR` (save sanitized responses as fixtures).

## Test

```bash
.venv/bin/python -m pytest -q
```

- `test_math.py`: the worked example (359.05 days → 2027-11-29, median 2027-09-30,
  hazard ≈ 350.47 days → 2027-11-20, p_beyond 0.15) plus the edge cases.
- `test_deadlines.py`: deadline parsing.
- `test_contracts.py`: paper contracts (listing, bid/ask sides, flat extension, settlement).
- `test_exchange_sync.py`: the exchange sync payload, and that it skips when unconfigured.
- `web/tests/exchange.test.mjs` (`cd web && npm test`): the exchange migration on PGlite:
  matching, collateral, settlement, re-settlement, row-level security, no personal data in
  public views. The Pages workflow runs these before every deploy.
- `test_integration.py`: full pipeline replayed from `pipeline/tests/fixtures/recorded`
  (offline client; any unrecorded request raises).
- `test_data.py`: sanity checks on the real `data/` output (monotone curves, dates
  inside the cap, append-only history, no personal data). The daily job only commits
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

### The paper exchange

Every event has one timing future, quoted as a date, that settles at min(event date, cap)
and pays $1 per contract per day. Signed-in users (email magic link) start with $10,000 of
paper money and trade on a real order book: limit and market orders, price-time matching,
full collateral, plus a house that quotes 50 contracts a side at the venue-derived bid/ask
each day. Positions are marked to the daily implied date; the public leaderboard ranks by
P&L. Rules: METHODOLOGY.md §10. Setup: [supabase/README.md](supabase/README.md).

The exchange runs on Supabase (Postgres + auth); the site itself stays static. Until the
project's URL and keys are set in GitHub, the site shows the quotes and "the exchange isn't
open yet". For development, `NEXT_PUBLIC_EXCHANGE=local npm run build` runs the same
migration in the browser (PGlite) with instant local sign-in.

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

Current inclusion rule: listed on both venues with a matching definition, or one ladder
with more than 10 future points. On top of that: at least 3 usable future points,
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
- The exchange's service-role key lives only in GitHub Actions secrets. The Supabase URL and
  public key are repository variables (public by design; row-level security protects data).
- Exchange accounts store an email for sign-in only. It is never shown or sent anywhere else;
  the leaderboard shows a chosen display name. Users can delete their account.

## Data terms

Kalshi's Developer Agreement and Polymarket's Terms of Use both restrict storing and
redistributing API data without written permission (Kalshi §3.1 and §3.5;
Polymarket §4.2). Neither grants a trademark license, so the site uses no venue logos.
Anyone reusing this data should read those terms first.
