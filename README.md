# implied-dates

The **market-implied date** of upcoming events (an IPO, a product release, the
next Fed cut), computed once a day from Kalshi and Polymarket *timing ladders*,
the sets of "X by date?" markets that together say when something happens.

> **Private use only.** Kalshi's Developer Agreement (§3, §3.1) limits API use
> to a member's own trading and bars storing or sharing the data without written
> authorization. Polymarket's Terms (§4.2) bar data redistributors and capital-market
> clients from using API data without a written agreement. This repo is therefore a
> personal research copy: **no public repo, no public deploy, no posting**. Keep
> any GitHub repo **private**.

How the number is computed: [METHODOLOGY.md](METHODOLOGY.md).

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
  tests/                  pytest; recorded fixtures, never touches the network
data/
  current.json            latest snapshot, every event
  history/<event_id>.json append-only, one record per day
out/
  daily_post.md           private movers digest (never posted)
  checkpoint1_ladders.md  event review document (2026-12-05)
web/                      Next.js static viewer (local only)
scripts/daily.sh          local daily runner (pipeline -> tests -> local commit)
.github/workflows/daily.yml  same thing on GitHub Actions (private repo only)
```

## Setup

```bash
cd implied-dates
python3.11 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

For the viewer (Node 20.9+):

```bash
cd web && npm install
```

## Run the pipeline

```bash
.venv/bin/python -m pipeline.build
```

This fetches every ladder in `pipeline/config/events.yaml` (about 300 GET requests,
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

- `test_math.py`: the worked example from the spec (359.05 days → 2027-11-29, median
  2027-09-30, hazard ≈ 350.47 days → 2027-11-20, p_beyond 0.15) plus the edge cases.
- `test_deadlines.py`: deadline parsing.
- `test_integration.py`: full pipeline replayed from `pipeline/tests/fixtures/recorded`
  (offline client; any unrecorded request raises).
- `test_data.py`: sanity checks on the real `data/` output (monotone curves, dates
  inside the cap, append-only history, no personal data). The daily job only commits
  if these pass.

## View locally

```bash
cd web
npm run build      # reads ../data at build time -> web/out
npm run serve      # http://127.0.0.1:3000 (bound to localhost only)
```

Or `npm run dev` for a live-reloading dev server, also on 127.0.0.1. Rebuild after each
pipeline run to see new data. The pages carry `noindex` and there are no Open Graph
tags, since nothing is meant to be shared.

## Daily updates

Pick one.

**A. Local (simplest, nothing leaves your machine).** Make an initial commit first
(`git add -A && git commit -m "initial"`), then:

```bash
scripts/daily.sh --web
```

This runs the pipeline, then the tests, and makes a local commit of `data/` and `out/`
only if the tests pass. It never pushes. To schedule it, add a crontab line (`crontab -e`):

```
0 13 * * * "/path/to/implied-dates/scripts/daily.sh" --web >> "$HOME/implied-dates.log" 2>&1
```

macOS may block cron from reading `~/Desktop`. If the log shows "Operation not
permitted", either move the repo out of Desktop or give `cron` Full Disk Access
(System Settings → Privacy & Security).

**B. GitHub Actions, private repo only.** `.github/workflows/daily.yml` runs at 13:00 UTC:
pipeline → tests → commit `data/` and `out/` if the tests pass. To use it:

1. Create a **private** GitHub repository (never public) and push this repo to it.
2. Settings → Actions → General → Workflow permissions: "Read and write permissions".
3. Actions tab → "daily" → "Run workflow" once to check it.

Data then lives on GitHub's servers. That is still storage under Kalshi §3.1, the
same as storing it locally; it is not sharing as long as the repo stays private.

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
  backoff on 429/5xx. Run once a day.
- Responses are sanitized before caching. Polymarket's trade feed and event payloads
  contain wallet addresses and pseudonyms; only timestamp and price are kept, and
  creator wallets are stripped.
- No secrets, credentials or personal data in the repo; `test_data.py` checks the outputs.

## Public deploy: intentionally not set up

The spec called for Vercel. It is not configured because both venues' terms restrict
redistribution. Only with written authorization from **both** Kalshi and Polymarket would a
deploy make sense, and then the steps are short: in Vercel, import the repo, set Root
Directory `web`, Build Command `npm run build`, Output Directory `out`, and auto-deploy on
push. Add the required attribution, Open Graph tags, and remove `noindex` at that point.
Don't do any of this without the authorization in hand.
