# Checkpoint 1 (revised) — events under the new filter (live data, 2026-12-05)

Filter (your rule): listed on **both Kalshi and Polymarket** with a matching definition, **or** one ladder with **more than 10** future points. The earlier quality rules still apply on top (see the end).

Prices are the YES midpoint when the spread is ≤ $0.10, else last trade. Kalshi volume is in contracts (ct), Polymarket in USDC ($). `B` is the cumulative probability after cleaning (normalization for buckets, isotonic fix).

## Summary

| # | event | qualifies via | venues (points) | headline venue | implied date | median | P(by cap) | headline volume | flags |
|---|---|---|---|---|---|---|---|---|---|
| 1 | OpenAI IPO | both venues | kalshi (10), polymarket (3) | kalshi | Jul 29, 2027 | Sep 23, 2027 | 52% by Sep 30, 2027 | 369k ct | — |
| 2 | Databricks IPO | 13 points (> 10) | kalshi (13) | kalshi | Nov 4, 2027 | after Dec 31, 2027 | 38% by Dec 31, 2027 | 26k ct | mostly_capped, thin |
| 3 | Next Fed rate cut | both venues | kalshi (5), polymarket (6) | kalshi | Oct 24, 2027 | Sep 14, 2027 | 92% by Dec 31, 2028 | 33k ct | thin |
| 4 | GTA VI Online release | both venues | kalshi (5), polymarket (3) | kalshi | Jul 22, 2027 | Jul 18, 2027 | 82% by Dec 31, 2027 | 1,361k ct | — |
| 5 | GTA VI PC release | both venues | kalshi (12), polymarket (4), polymarket_buckets (4) | kalshi | May 5, 2027 | Apr 12, 2027 | 90% by Dec 31, 2027 | 76k ct | isotonic_adjusted, thin |
| 6 | iPhone 18 release | both venues | kalshi (4), polymarket (3) | kalshi | Mar 14, 2027 | Mar 17, 2027 | 82% by Mar 31, 2027 | 1,828k ct | — |
| 7 | Claude 6 release | both venues | kalshi (5), polymarket (4) | kalshi | May 3, 2027 | Apr 6, 2027 | 92% by Dec 30, 2027 | 144k ct | — |
| 8 | Tesla–SpaceX merger announced | both venues | kalshi (10), polymarket (5) | kalshi | Jan 31, 2027 | Jan 6, 2027 | 96% by Dec 31, 2027 | 1,160k ct | — |
| 9 | Marijuana rescheduled | 12 points (> 10) | kalshi (12) | kalshi | Oct 12, 2027 | Jun 5, 2027 | 80% by Jan 19, 2029 | 1,160k ct | — |
| 10 | Starship Flight Test 16 launch | both venues | kalshi (6), polymarket (3) | kalshi | Jan 3, 2027 | Dec 29, 2026 | 98% by Mar 31, 2027 | 101k ct | — |
| 11 | Next Claude Opus (5.6+) release | both venues | polymarket (12), kalshi (4) | polymarket | Dec 26, 2026 | Dec 24, 2026 | 96% by Jan 31, 2027 | 124k $ | wide |
| 12 | OpenAI GPT Astra 6.3+ release | both venues | kalshi (5), polymarket (3) | kalshi | Jan 5, 2027 | Dec 27, 2026 | 88% by Feb 27, 2027 | 47k ct | isotonic_adjusted, thin |
| 13 | Next Gemini Carbon (4.1+) release | 26 points (> 10) | polymarket_buckets (26) | polymarket_buckets | Dec 29, 2026 | after Dec 31, 2026 | 15% by Dec 31, 2026 | 56k $ | mostly_capped, thin, wide |
| 14 | A company announces it has achieved AGI | 11 points (> 10) | kalshi (11) | kalshi | Aug 13, 2028 | Dec 24, 2027 | 81% by Dec 31, 2030 | 365k ct | — |
| 15 | RSA-2048 factored | both venues | polymarket (6), kalshi (5) | polymarket | Sep 2, 2028 | after Dec 31, 2028 | 26% by Dec 31, 2028 | 1,217k $ | mostly_capped |
| 16 | Polynomial-time classical factoring algorithm found | both venues | kalshi (5), polymarket (3) | kalshi | Jul 12, 2031 | Sep 18, 2030 | 53% by Dec 31, 2034 | 55k ct | thin |
| 17 | RSA-1024 factored | both venues | polymarket (4), kalshi (5) | polymarket | Mar 27, 2028 | Sep 17, 2028 | 52% by Dec 31, 2028 | 54k $ | thin |
| 18 | House impeaches Trump | both venues | kalshi (10), polymarket (3) | kalshi | Sep 1, 2027 | Oct 11, 2027 | 62% by Dec 31, 2027 | 6,279k ct | — |
| 19 | House impeaches Pete Hegseth | both venues | kalshi (5), polymarket (3) | kalshi | May 3, 2027 | Jun 26, 2027 | 50% by Jun 30, 2027 | 848k ct | — |
| 20 | Trump and Kim Jong Un meet in person | both venues | kalshi (4), polymarket (3) | kalshi | May 15, 2028 | after Dec 31, 2028 | 46% by Dec 31, 2028 | 53k ct | mostly_capped, thin |

## Ladder points

### OpenAI IPO  (`openai-ipo`)

_Date OpenAI completes its IPO (Polymarket: first sale of stock to the public; Kalshi: S-1 effective, IPO priced, or ticker assigned)_

> Venues define the event slightly differently: Kalshi resolves when the S-1 is declared effective, the IPO is priced, or a ticker is assigned (typically 0-2 days before first trade); Polymarket resolves on the first sale of stock to the public. Treated as the same event; expect Kalshi to lead by a day or so.

Cross-venue at common cap Jun 30, 2027: kalshi → Jun 6, 2027 (P beyond 64%); polymarket → Jun 1, 2027 (P beyond 64%) — max difference 5 days.

**kalshi** — `KXIPOOPENAI` (cumulative); implied Jul 29, 2027, median Sep 23, 2027, P(by cap) 52%, volume 369k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXIPOOPENAI-27JAN01 | Before Jan 1, 2027 | 0.5% | midpoint | 0.0 / 0.01 | 0.5% | 169k ct |
| 2027-01-31 | KXIPOOPENAI-27FEB01 | Before Feb 1, 2027 | 2.0% | midpoint | 0.01 / 0.03 | 2.0% | 49k ct |
| 2027-02-28 | KXIPOOPENAI-27MAR01 | Before Mar 1, 2027 | 5.5% | midpoint | 0.04 / 0.07 | 5.5% | 32k ct |
| 2027-03-31 | KXIPOOPENAI-27APR01 | Before Apr 1, 2027 | 14% | midpoint | 0.12 / 0.15 | 14% | 45k ct |
| 2027-04-30 | KXIPOOPENAI-27MAY01 | Before May 1, 2027 | 16% | midpoint | 0.13 / 0.18 | 16% | 26k ct |
| 2027-05-31 | KXIPOOPENAI-27JUN01 | Before Jun 1, 2027 | 23% | midpoint | 0.2 / 0.26 | 23% | 40k ct |
| 2027-06-30 | KXIPOOPENAI-DATE-27JUL01 | Before Jul 1, 2027 | 36% | midpoint | 0.33 / 0.38 | 36% | 4k ct |
| 2027-07-31 | KXIPOOPENAI-DATE-27AUG01 | Before Aug 1, 2027 | 40% | midpoint | 0.37 / 0.44 | 40% | 914 ct |
| 2027-08-31 | KXIPOOPENAI-DATE-27SEP01 | Before Sep 1, 2027 | 45% | midpoint | 0.41 / 0.49 | 45% | 990 ct |
| 2027-09-30 | KXIPOOPENAI-DATE-27OCT01 | Before Oct 1, 2027 | 52% | midpoint | 0.49 / 0.54 | 52% | 3k ct |

**polymarket** — `openai-ipo-by` (cumulative); implied Jun 1, 2027, median after Jun 30, 2027, P(by cap) 36%, volume 1,202k $, flags: mostly_capped

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 656312 | December 31, 2026 | 0.3% | midpoint | 0.002 / 0.004 | 0.3% | 1,143k $ |
| 2027-03-31 | 3956999 | March 31, 2027 | 14% | midpoint | 0.13 / 0.15 | 14% | 22k $ |
| 2027-06-30 | 3957123 | June 30, 2027 | 36% | midpoint | 0.35 / 0.36 | 36% | 38k $ |

### Databricks IPO  (`databricks-ipo`)

_Date Databricks confirms an IPO (S-1 effective, IPO priced, or ticker assigned)_

**kalshi** — `KXDATABRICKS-DATE` (cumulative); implied Nov 4, 2027, median after Dec 31, 2027, P(by cap) 38%, volume 26k ct, flags: mostly_capped, thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXDATABRICKS-DATE-27JAN01 | Before Jan 1, 2027 | 0.5% | midpoint | 0.0 / 0.01 | 0.5% | 7k ct |
| 2027-01-31 | KXDATABRICKS-DATE-27FEB01 | Before Feb 1, 2027 | 2.5% | midpoint | 0.0 / 0.05 | 2.5% | 776 ct |
| 2027-02-28 | KXDATABRICKS-DATE-27MAR01 | Before Mar 1, 2027 | 2.5% | midpoint | 0.0 / 0.05 | 2.5% | 776 ct |
| 2027-03-31 | KXDATABRICKS-DATE-27APR01 | Before Apr 1, 2027 | 8.0% | midpoint | 0.07 / 0.09 | 8.0% | 2k ct |
| 2027-04-30 | KXDATABRICKS-DATE-27MAY01 | Before May 1, 2027 | 8.0% | midpoint | 0.05 / 0.11 | 8.0% | 451 ct |
| 2027-05-31 | KXDATABRICKS-DATE-27JUN01 | Before Jun 1, 2027 | 12% | midpoint | 0.08 / 0.15 | 12% | 327 ct |
| 2027-06-30 | KXDATABRICKS-DATE-27JUL01 | Before Jul 1, 2027 | 14% | midpoint | 0.11 / 0.18 | 14% | 430 ct |
| 2027-07-31 | KXDATABRICKS-DATE-27AUG01 | Before Aug 1, 2027 | 18% | midpoint | 0.16 / 0.21 | 18% | 2k ct |
| 2027-08-31 | KXDATABRICKS-DATE-27SEP01 | Before Sep 1, 2027 | 19% | midpoint | 0.16 / 0.22 | 19% | 951 ct |
| 2027-09-30 | KXDATABRICKS-DATE-27OCT01 | Before Oct 1, 2027 | 24% | midpoint | 0.21 / 0.27 | 24% | 952 ct |
| 2027-10-31 | KXDATABRICKS-DATE-27NOV01 | Before Nov 1, 2027 | 27% | midpoint | 0.24 / 0.3 | 27% | 1k ct |
| 2027-11-30 | KXDATABRICKS-DATE-27DEC01 | Before Dec 1, 2027 | 30% | midpoint | 0.27 / 0.33 | 30% | 2k ct |
| 2027-12-31 | KXDATABRICKS-DATE-28JAN01 | Before Jan 1, 2028 | 38% | midpoint | 0.37 / 0.4 | 38% | 6k ct |

### Next Fed rate cut  (`next-fed-cut`)

_Date the FOMC next announces a cut to the federal funds target range_

> FOMC decisions only happen at scheduled meetings, so the true distribution is lumpy; the linear CDF between ladder points spreads mass across days with no meeting. Polymarket deadlines are the last day of each scheduled FOMC meeting (from its rules text). Kalshi deadlines are calendar half-years.

Cross-venue at common cap Jul 28, 2027: kalshi → Jun 16, 2027 (P beyond 60%); polymarket → Jun 23, 2027 (P beyond 69%) — max difference 7 days.

**kalshi** — `KXFEDCUT-31DEC28` (cumulative); implied Oct 24, 2027, median Sep 14, 2027, P(by cap) 92%, volume 33k ct, flags: thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXFEDCUT-31DEC28-31DEC26 | Before 2027 | 1.0% | midpoint | 0.0 / 0.02 | 1.0% | 5k ct |
| 2027-06-30 | KXFEDCUT-31DEC28-30JUN27 | Before July 2027 | 34% | midpoint | 0.33 / 0.34 | 34% | 21k ct |
| 2027-12-31 | KXFEDCUT-31DEC28-31DEC27 | Before 2028 | 74% | midpoint | 0.72 / 0.75 | 74% | 5k ct |
| 2028-06-30 | KXFEDCUT-31DEC28-30JUN28 | Before July 2028 | 84% | midpoint | 0.81 / 0.86 | 84% | 2k ct |
| 2028-12-31 | KXFEDCUT-31DEC28-31DEC28 | Before 2029 | 92% | midpoint | 0.88 / 0.95 | 92% | 900 ct |

**polymarket** — `fed-rate-cut-by-629` (cumulative); implied Jun 23, 2027, median after Jul 28, 2027, P(by cap) 31%, volume 586k $, flags: mostly_capped, stale, wide, isotonic_adjusted

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-09 | 1439555 | December 2026 Meeting | 0.4% | midpoint | 0.003 / 0.005 | 0.4% | 565k $ |
| 2027-01-27 | 4617380 | January 2027 Meeting | 3.0% | midpoint | 0.024 / 0.037 | 3.0% | 11k $ |
| 2027-03-17 | 4617381 | March 2027 Meeting | 8.5% | midpoint | 0.08 / 0.09 | 8.5% | 9k $ |
| 2027-04-28 | 4617384 | April 2027 Meeting | 19% | last_trade | 0.13 / 0.38 | 19% | 806 $ |
| 2027-06-09 | 4617383 | June 2027 Meeting | 49% | last_trade | 0.14 / 0.48 | 31% | 43 $ |
| 2027-07-28 | 4617382 | July 2027 Meeting | 21% | last_trade | 0.18 / 0.74 | 31% | 162 $ |

### GTA VI Online release  (`gta6-online`)

_Date Rockstar releases GTA VI's online multiplayer to the public_

Cross-venue at common cap Jun 30, 2027: kalshi → May 18, 2027 (P beyond 54%); polymarket → May 14, 2027 (P beyond 50%) — max difference 4 days.

**kalshi** — `KXGTAONLINE-GTA6ONLINE` (cumulative); implied Jul 22, 2027, median Jul 18, 2027, P(by cap) 82%, volume 1,361k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXGTAONLINE-GTA6ONLINE-27 | Before 2027 | 3.5% | midpoint | 0.03 / 0.04 | 3.5% | 1,148k ct |
| 2027-01-31 | KXGTAONLINE-GTA6ONLINE-27FEB | Before February 2027 | 9.5% | midpoint | 0.09 / 0.1 | 9.5% | 38k ct |
| 2027-04-30 | KXGTAONLINE-GTA6ONLINE-27MAY | Before May 2027 | 30% | midpoint | 0.29 / 0.3 | 30% | 38k ct |
| 2027-06-30 | KXGTAONLINE-GTA6ONLINE-27B | Before July 2027 | 46% | midpoint | 0.46 / 0.47 | 46% | 99k ct |
| 2027-12-31 | KXGTAONLINE-GTA6ONLINE-28 | Before 2028 | 82% | midpoint | 0.82 / 0.83 | 82% | 39k ct |

**polymarket** — `gta-vi-online-released-by` (cumulative); implied May 14, 2027, median Jun 30, 2027, P(by cap) 50%, volume 212k $, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 6919933 | December 31, 2026 | 3.6% | midpoint | 0.03 / 0.043 | 3.6% | 57k $ |
| 2027-03-31 | 7003889 | March 31, 2027 | 24% | midpoint | 0.24 / 0.25 | 24% | 95k $ |
| 2027-06-30 | 6919935 | June 30, 2027 | 50% | midpoint | 0.49 / 0.51 | 50% | 60k $ |

### GTA VI PC release  (`gta6-pc`)

_Date Rockstar releases the PC version of GTA VI to the public_

> polymarket_buckets is Polymarket's exclusive 'which month' market (Before Jan / Jan / Feb / Mar / After Mar 2027) - kept as a cross-check on the cumulative ladders.

Cross-venue at common cap Mar 31, 2027: kalshi → Mar 8, 2027 (P beyond 61%); polymarket → Mar 13, 2027 (P beyond 62%); polymarket_buckets → Mar 11, 2027 (P beyond 59%) — max difference 5 days.

**kalshi** — `KXGTAPCRELEASE-GTA6PC` (cumulative); implied May 5, 2027, median Apr 12, 2027, P(by cap) 90%, volume 76k ct, flags: thin, isotonic_adjusted

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2027-01-31 | KXGTAPCRELEASE-GTA6PC-27FEB | Before February 2027 | 18% | midpoint | 0.15 / 0.2 | 18% | 16k ct |
| 2027-02-28 | KXGTAPCRELEASE-GTA6PC-27MAR | Before March 2027 | 32% | midpoint | 0.31 / 0.33 | 32% | 7k ct |
| 2027-03-31 | KXGTAPCRELEASE-GTA6PC-27APR | Before April 2027 | 39% | midpoint | 0.38 / 0.4 | 39% | 12k ct |
| 2027-04-30 | KXGTAPCRELEASE-GTA6PC-27MAY | Before May 2027 | 66% | midpoint | 0.65 / 0.67 | 66% | 5k ct |
| 2027-05-31 | KXGTAPCRELEASE-GTA6PC-27JUN | Before June 2027 | 75% | midpoint | 0.73 / 0.77 | 75% | 4k ct |
| 2027-06-30 | KXGTAPCRELEASE-GTA6PC-27JUL | Before July 2027 | 76% | midpoint | 0.76 / 0.77 | 76% | 9k ct |
| 2027-07-31 | KXGTAPCRELEASE-GTA6PC-27AUG | Before August 2027 | 84% | midpoint | 0.81 / 0.87 | 83% | 2k ct |
| 2027-08-31 | KXGTAPCRELEASE-GTA6PC-27SEP | Before September 2027 | 81% | midpoint | 0.78 / 0.84 | 83% | 2k ct |
| 2027-09-30 | KXGTAPCRELEASE-GTA6PC-27OCT | Before October 2027 | 86% | midpoint | 0.84 / 0.89 | 86% | 3k ct |
| 2027-10-31 | KXGTAPCRELEASE-GTA6PC-27NOV | Before November 2027 | 88% | midpoint | 0.86 / 0.89 | 88% | 2k ct |
| 2027-11-30 | KXGTAPCRELEASE-GTA6PC-27DEC | Before December 2027 | 91% | midpoint | 0.89 / 0.93 | 90% | 2k ct |
| 2027-12-31 | KXGTAPCRELEASE-GTA6PC-28 | Before 2028 | 90% | midpoint | 0.89 / 0.9 | 90% | 14k ct |

**polymarket** — `rockstar-releases-pc-version-of-gta-vi-by` (cumulative); implied Jun 4, 2027, median May 2, 2027, P(by cap) 83%, volume 162k $, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 6264970 | December 31, 2026 | 1.6% | midpoint | 0.014 / 0.017 | 1.6% | 70k $ |
| 2027-03-31 | 6264969 | March 31, 2027 | 38% | midpoint | 0.38 / 0.39 | 38% | 46k $ |
| 2027-06-30 | 5144353 | June 30, 2027 | 71% | midpoint | 0.68 / 0.74 | 71% | 29k $ |
| 2027-12-31 | 5144354 | December 31, 2027 | 83% | midpoint | 0.82 / 0.84 | 83% | 16k $ |

**polymarket_buckets** — `gta-vi-on-pc-in-what-month-20261021185317733` (buckets); implied Mar 11, 2027, median after Mar 31, 2027, P(by cap) 41%, volume 169k $, flags: mostly_capped

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 6264956 | Before January 2027 | 2.3% | midpoint | 0.016 / 0.03 | 2.3% | 19k $ |
| 2027-01-31 | 6264957 | January 2027 | 12% | midpoint | 0.122 / 0.125 | 15% | 32k $ |
| 2027-02-28 | 6264958 | February 2027 | 15% | midpoint | 0.14 / 0.152 | 29% | 14k $ |
| 2027-03-31 | 6264959 | March 2027 | 12% | midpoint | 0.117 / 0.118 | 41% | 31k $ |
| beyond | 6264960 | After March 2027 | 60% | midpoint | 0.59 / 0.6 | — | 73k $ |

### iPhone 18 release  (`iphone-18`)

_Date Apple releases the base iPhone 18 to the public (US availability)_

> Kalshi's 'iPhone 18' ladder is in practice the base model: its 'Before Oct 1, 2026' market settled No after the Sept 2026 iPhone 18 Pro launch. Polymarket's 'Base iPhone 18' ladder states the same scope explicitly (excludes Pro, Pro Max, 18e, Air, foldable). Release = available for purchase and delivery/pickup in the US. Polymarket ladder is thin (~$6k).

Cross-venue at common cap Mar 31, 2027: kalshi → Mar 14, 2027 (P beyond 18%); polymarket → Mar 9, 2027 (P beyond 20%) — max difference 5 days.

**kalshi** — `KXIPHONERELEASE-IPHONE18` (cumulative); implied Mar 14, 2027, median Mar 17, 2027, P(by cap) 82%, volume 1,828k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXIPHONERELEASE-IPHONE18-27JAN01 | Before 2027 | 1.5% | midpoint | 0.01 / 0.02 | 1.5% | 1,662k ct |
| 2027-01-31 | KXIPHONERELEASE-IPHONE18-27FEB01 | Before February 2027 | 2.5% | midpoint | 0.02 / 0.03 | 2.5% | 83k ct |
| 2027-02-28 | KXIPHONERELEASE-IPHONE18-27MAR01 | Before March 2027 | 10% | midpoint | 0.09 / 0.12 | 10% | 61k ct |
| 2027-03-31 | KXIPHONERELEASE-IPHONE18-27APR01 | Before April 2027 | 82% | midpoint | 0.82 / 0.83 | 82% | 21k ct |

**polymarket** — `base-iphone-18-released-by` (cumulative); implied Mar 14, 2027, median Mar 16, 2027, P(by cap) 89%, volume 6k $, flags: stale, thin, wide

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2027-02-28 | 4710028 | February 28, 2027 | 16% | midpoint | 0.11 / 0.21 | 16% | 755 $ |
| 2027-03-31 | 4710029 | March 31, 2027 | 80% | last_trade | 0.81 / 0.92 | 80% | 1k $ |
| 2027-04-30 | 4710030 | April 30, 2027 | 89% | midpoint | 0.85 / 0.93 | 89% | 4k $ |

### Claude 6 release  (`claude-6`)

_Date Anthropic makes a Claude 6 (or higher) model publicly available_

> Kalshi markets are 'before Dec 31' style, so their deadlines fall one day before Polymarket's 'by Dec 31' deadlines.

Cross-venue at common cap Dec 30, 2027: kalshi → May 3, 2027 (P beyond 8.5%); polymarket → May 15, 2027 (P beyond 8.6%) — max difference 12 days.

**kalshi** — `KXCLAUDE-CLAUDE6` (cumulative); implied May 3, 2027, median Apr 6, 2027, P(by cap) 92%, volume 144k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-30 | KXCLAUDE-CLAUDE6-26DEC31 | Before Dec 31, 2026 | 24% | midpoint | 0.22 / 0.25 | 24% | 96k ct |
| 2027-03-30 | KXCLAUDE-CLAUDE6-27MAR31 | Before Mar 31, 2027 | 48% | midpoint | 0.46 / 0.5 | 48% | 44k ct |
| 2027-06-29 | KXCLAUDE-CLAUDE6-27JUN30 | Before Jun 30, 2027 | 74% | midpoint | 0.71 / 0.78 | 74% | 3k ct |
| 2027-09-29 | KXCLAUDE-CLAUDE6-27SEP30 | Before Sep 30, 2027 | 80% | midpoint | 0.78 / 0.83 | 80% | 946 ct |
| 2027-12-30 | KXCLAUDE-CLAUDE6-27DEC31 | Before Dec 31, 2027 | 92% | midpoint | 0.88 / 0.95 | 92% | 195 ct |

**polymarket** — `claude-6-released-byptptpt` (cumulative); implied May 15, 2027, median Apr 24, 2027, P(by cap) 92%, volume 109k $, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 6907487 | December 31, 2026 | 16% | midpoint | 0.139 / 0.186 | 16% | 23k $ |
| 2027-03-31 | 4215003 | March 31, 2027 | 42% | midpoint | 0.42 / 0.43 | 42% | 57k $ |
| 2027-06-30 | 4215004 | June 30, 2027 | 71% | midpoint | 0.7 / 0.72 | 71% | 17k $ |
| 2027-12-31 | 4215005 | December 31, 2027 | 92% | midpoint | 0.91 / 0.92 | 92% | 12k $ |

### Tesla–SpaceX merger announced  (`tesla-spacex-merger`)

_Date Tesla or SpaceX officially announces a definitive merger/acquisition agreement_

Cross-venue at common cap Dec 31, 2027: kalshi → Jan 31, 2027 (P beyond 4.5%); polymarket → Feb 14, 2027 (P beyond 8.5%) — max difference 14 days.

**kalshi** — `KXCOMPANYACTIONMERGER-27` (cumulative); implied Jan 31, 2027, median Jan 6, 2027, P(by cap) 96%, volume 1,160k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-10 | KXCOMPANYACTIONMERGER-27-26DEC11 | Before Dec 11, 2026 | 9.0% | midpoint | 0.08 / 0.1 | 9.0% | 5k ct |
| 2026-12-17 | KXCOMPANYACTIONMERGER-27-26DEC18 | Before Dec 18, 2026 | 12% | midpoint | 0.11 / 0.14 | 12% | 15k ct |
| 2026-12-24 | KXCOMPANYACTIONMERGER-27-26DEC25 | Before Dec 25, 2026 | 38% | midpoint | 0.38 / 0.39 | 38% | 20k ct |
| 2026-12-31 | KXCOMPANYACTIONMERGER-27-27JAN01 | Before Jan 1, 2027 | 40% | midpoint | 0.39 / 0.4 | 40% | 468k ct |
| 2027-01-15 | KXCOMPANYACTIONMERGER-27-27JAN16 | Before Jan 16, 2027 | 66% | midpoint | 0.64 / 0.67 | 66% | 18k ct |
| 2027-01-31 | KXCOMPANYACTIONMERGER-27-27FEB01 | Before Feb 1, 2027 | 72% | midpoint | 0.71 / 0.72 | 72% | 127k ct |
| 2027-02-28 | KXCOMPANYACTIONMERGER-27-27MAR01 | Before Mar 1, 2027 | 86% | midpoint | 0.85 / 0.87 | 86% | 119k ct |
| 2027-03-31 | KXCOMPANYACTIONMERGER-27-27APR01 | Before Apr 1, 2027 | 90% | midpoint | 0.9 / 0.91 | 90% | 124k ct |
| 2027-04-30 | KXCOMPANYACTIONMERGER-27-27MAY01 | Before May 1, 2027 | 94% | midpoint | 0.94 / 0.95 | 94% | 164k ct |
| 2027-12-31 | KXCOMPANYACTIONMERGER-27-28JAN01 | Before 2028 | 96% | midpoint | 0.95 / 0.96 | 96% | 101k ct |

**polymarket** — `tesla-and-spacex-merger-officially-announced-by-june-30` (cumulative); implied Feb 14, 2027, median Jan 10, 2027, P(by cap) 92%, volume 1,004k $, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 2252540 | December 31, 2026 | 41% | midpoint | 0.4 / 0.42 | 41% | 520k $ |
| 2027-01-31 | 3585429 | January 31, 2027 | 69% | midpoint | 0.67 / 0.71 | 69% | 113k $ |
| 2027-02-28 | 3585431 | February 28, 2027 | 84% | midpoint | 0.82 / 0.87 | 84% | 86k $ |
| 2027-06-30 | 3585432 | June 30, 2027 | 92% | midpoint | 0.9 / 0.93 | 92% | 122k $ |
| 2027-12-31 | 3585430 | December 31, 2027 | 92% | midpoint | 0.91 / 0.92 | 92% | 162k $ |

### Marijuana rescheduled  (`marijuana-rescheduling`)

_Date marijuana is moved from Schedule I to a lower schedule under the Controlled Substances Act_

**kalshi** — `KXMJSCHEDULE` (cumulative); implied Oct 12, 2027, median Jun 5, 2027, P(by cap) 80%, volume 1,160k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXMJSCHEDULE-27 | Before Jan 1, 2027 | 1.1% | midpoint | 0.009 / 0.013 | 1.1% | 903k ct |
| 2027-01-31 | KXMJSCHEDULE-27FEB | Before Feb 1, 2027 | 8.5% | midpoint | 0.06 / 0.11 | 8.5% | 141 ct |
| 2027-02-28 | KXMJSCHEDULE-27MAR | Before Mar 1, 2027 | 18% | midpoint | 0.16 / 0.2 | 18% | 365 ct |
| 2027-03-31 | KXMJSCHEDULE-27APR | Before Apr 1, 2027 | 38% | midpoint | 0.36 / 0.41 | 38% | 8k ct |
| 2027-04-30 | KXMJSCHEDULE-27MAY | Before May 1, 2027 | 43% | midpoint | 0.38 / 0.48 | 43% | 75 ct |
| 2027-05-31 | KXMJSCHEDULE-27JUN | Before Jun 1, 2027 | 49% | midpoint | 0.45 / 0.53 | 49% | 62 ct |
| 2027-06-30 | KXMJSCHEDULE-27JUL | Before Jul 1, 2027 | 56% | midpoint | 0.53 / 0.58 | 56% | 10k ct |
| 2027-07-31 | KXMJSCHEDULE-27AUG | Before Aug 1, 2027 | 58% | midpoint | 0.54 / 0.63 | 58% | 1 ct |
| 2027-08-31 | KXMJSCHEDULE-27SEP | Before Sep 1, 2027 | 62% | midpoint | 0.57 / 0.66 | 62% | 1 ct |
| 2027-09-30 | KXMJSCHEDULE-27OCT | Before Oct 1, 2027 | 64% | midpoint | 0.61 / 0.67 | 64% | 3k ct |
| 2027-12-31 | KXMJSCHEDULE-28 | Before Jan 1, 2028 | 71% | midpoint | 0.7 / 0.72 | 71% | 146k ct |
| 2029-01-19 | KXMJSCHEDULE-29 | Before Jan 20, 2029 | 80% | midpoint | 0.78 / 0.83 | 80% | 89k ct |

### Starship Flight Test 16 launch  (`starship-flight-16`)

_Date SpaceX launches Starship flight test 16 (liftoff date)_

> Liftoff of Starship flight test 16. Kalshi uses the launch site's local date and 'before X' deadlines (one day earlier than Polymarket's 'by X'). Polymarket's event also lists outcome markets (booster explodes, splashdown, chopsticks catches); those are not timing markets and are excluded.

Cross-venue at common cap Jan 31, 2027: kalshi → Jan 2, 2027 (P beyond 6.0%); polymarket → Jan 1, 2027 (P beyond 9.5%) — max difference 1 days.

**kalshi** — `KXSPACEXSTARSHIP-16` (cumulative); implied Jan 3, 2027, median Dec 29, 2026, P(by cap) 98%, volume 101k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-14 | KXSPACEXSTARSHIP-16-26DEC15 | Before Dec 15, 2026 | 0.5% | midpoint | 0.0 / 0.01 | 0.5% | 35k ct |
| 2026-12-31 | KXSPACEXSTARSHIP-16-27JAN01 | Before Jan 1, 2027 | 55% | midpoint | 0.54 / 0.56 | 55% | 28k ct |
| 2027-01-14 | KXSPACEXSTARSHIP-16-27JAN15 | Before Jan 15, 2027 | 80% | midpoint | 0.78 / 0.83 | 80% | 20k ct |
| 2027-01-31 | KXSPACEXSTARSHIP-16-27FEB01 | Before Feb 1, 2027 | 94% | midpoint | 0.92 / 0.96 | 94% | 3k ct |
| 2027-02-28 | KXSPACEXSTARSHIP-16-27MAR01 | Before Mar 1, 2027 | 98% | midpoint | 0.98 / 0.99 | 98% | 7k ct |
| 2027-03-31 | KXSPACEXSTARSHIP-16-27APR01 | Before Apr 1, 2027 | 98% | midpoint | 0.98 / 0.99 | 98% | 8k ct |

**polymarket** — `spacex-starship-flight-test-16` (cumulative); implied Jan 1, 2027, median Dec 26, 2026, P(by cap) 90%, volume 10k $, flags: thin, wide

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-15 | 7182938 | December 15, 2026 | 0.1% | midpoint | 0.001 / 0.002 | 0.1% | 3k $ |
| 2026-12-31 | 7182939 | December 31, 2026 | 70% | last_trade | 0.67 / 0.81 | 70% | 4k $ |
| 2027-01-31 | 7182940 | January 31, 2027 | 90% | midpoint | 0.89 / 0.92 | 90% | 3k $ |

### Next Claude Opus (5.6+) release  (`claude-opus-5-6`)

_Date Anthropic makes a Claude Opus model versioned 5.6 or higher publicly available_

> Both venues require a model named Claude Opus with version 5.6 or higher to be publicly available. Polymarket is primary (12 points vs Kalshi's 4); Kalshi's ladder is thin (~20k contracts) and uses 'before X' deadlines.

Cross-venue at common cap Dec 31, 2026: polymarket → Dec 22, 2026 (P beyond 34%); kalshi → Dec 22, 2026 (P beyond 38%) — max difference 0 days.

**polymarket** — `next-claude-opus-released-byptptpt-20260923144500000` (cumulative); implied Dec 26, 2026, median Dec 24, 2026, P(by cap) 96%, volume 124k $, flags: wide

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-07 | 7399058 | December 7 | 4.0% | midpoint | 0.03 / 0.05 | 4.0% | 6k $ |
| 2026-12-08 | 7399054 | December 8 | 6.0% | midpoint | 0.04 / 0.08 | 6.0% | 2k $ |
| 2026-12-09 | 7399052 | December 9 | 8.0% | midpoint | 0.07 / 0.09 | 8.0% | 2k $ |
| 2026-12-10 | 7399059 | December 10 | 10% | midpoint | 0.09 / 0.12 | 10% | 6k $ |
| 2026-12-11 | 7399060 | December 11 | 12% | midpoint | 0.11 / 0.12 | 12% | 15k $ |
| 2026-12-14 | 7399053 | December 14 | 22% | midpoint | 0.22 / 0.23 | 22% | 12k $ |
| 2026-12-15 | 7181819 | December 15 | 30% | midpoint | 0.3 / 0.31 | 30% | 35k $ |
| 2026-12-16 | 7504075 | December 16 | 32% | midpoint | 0.3 / 0.33 | 32% | 2k $ |
| 2026-12-31 | 4895505 | December 31 | 66% | midpoint | 0.66 / 0.67 | 66% | 42k $ |
| 2027-01-08 | 7578193 | January 8 | 86% | last_trade | 0.61 / 0.95 | 86% | 2 $ |
| 2027-01-15 | 7578192 | January 15 | 88% | last_trade | 0.82 / 0.93 | 88% | 18 $ |
| 2027-01-31 | 7504076 | January 31 | 96% | midpoint | 0.947 / 0.976 | 96% | 2k $ |

**kalshi** — `KXCLAUDE-OPUS56` (cumulative); implied Dec 22, 2026, median Dec 22, 2026, P(by cap) 62%, volume 20k ct, flags: thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-10 | KXCLAUDE-OPUS56-26DEC11 | Before Dec 11, 2026 | 15% | midpoint | 0.14 / 0.16 | 15% | 2k ct |
| 2026-12-15 | KXCLAUDE-OPUS56-26DEC16 | Before Dec 16, 2026 | 31% | midpoint | 0.3 / 0.32 | 31% | 8k ct |
| 2026-12-24 | KXCLAUDE-OPUS56-26DEC25 | Before Dec 25, 2026 | 55% | midpoint | 0.5 / 0.59 | 55% | 390 ct |
| 2026-12-31 | KXCLAUDE-OPUS56-27JAN01 | Before Jan 1, 2027 | 62% | midpoint | 0.59 / 0.65 | 62% | 9k ct |

### OpenAI GPT Astra 6.3+ release  (`gpt-astra-6-3`)

_Date OpenAI makes a GPT Astra model versioned 6.3 or higher publicly available_

> Both venues require a GPT Astra model versioned 6.3 or higher to be publicly available. Kalshi's ladder is not monotone as quoted (the isotonic fix applies); Polymarket's is thin (~$15k).

Cross-venue at common cap Feb 27, 2027: kalshi → Jan 5, 2027 (P beyond 12%); polymarket → Jan 12, 2027 (P beyond 19%) — max difference 7 days.

**kalshi** — `KXGPT-ASTRA63` (cumulative); implied Jan 5, 2027, median Dec 27, 2026, P(by cap) 88%, volume 47k ct, flags: thin, isotonic_adjusted

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-30 | KXGPT-ASTRA63-26DEC31 | Before Dec 31, 2026 | 57% | midpoint | 0.56 / 0.59 | 57% | 23k ct |
| 2027-01-15 | KXGPT-ASTRA63-27JAN16 | Before Jan 16, 2027 | 72% | midpoint | 0.71 / 0.74 | 72% | 6k ct |
| 2027-01-30 | KXGPT-ASTRA63-27JAN31 | Before Jan 31, 2027 | 78% | midpoint | 0.75 / 0.8 | 78% | 3k ct |
| 2027-02-15 | KXGPT-ASTRA63-27FEB16 | Before Feb 16, 2027 | 90% | midpoint | 0.89 / 0.91 | 88% | 4k ct |
| 2027-02-27 | KXGPT-ASTRA63-27FEB28 | Before Feb 28, 2027 | 88% | midpoint | 0.86 / 0.89 | 88% | 10k ct |

**polymarket** — `gpt-astra-6pt3-released-byptptpt` (cumulative); implied Jan 12, 2027, median Dec 28, 2026, P(by cap) 82%, volume 15k $, flags: thin, wide

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 7182951 | December 31 | 56% | midpoint | 0.55 / 0.58 | 56% | 13k $ |
| 2027-01-31 | 7182952 | January 31 | 65% | last_trade | 0.63 / 0.82 | 65% | 1k $ |
| 2027-02-28 | 7182953 | February 28 | 82% | midpoint | 0.8 / 0.83 | 82% | 1k $ |

### Next Gemini Carbon (4.1+) release  (`gemini-carbon-4-1`)

_Date Google makes a Gemini Carbon model versioned 4.1 or higher publicly available_

> Single venue: Polymarket's mutually exclusive daily buckets (calendar date in ET) for December 2026, plus 'No release by December 31' as the beyond bucket. Day labels carry no year; it is taken from each market's question. Gemini 4 Carbon (released Nov 10, 2026) and modality variants (image, TTS, Live) do not qualify.

**polymarket_buckets** — `next-gemini-carbon-4pt1-released-onptptpt-20261113` (buckets); implied Dec 29, 2026, median after Dec 31, 2026, P(by cap) 15%, volume 56k $, flags: mostly_capped, thin, wide

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-06 | 7029448 | December 6 | 0.4% | midpoint | 0.001 / 0.008 | 0.5% | 704 $ |
| 2026-12-07 | 7029449 | December 7 | 0.5% | midpoint | 0.003 / 0.008 | 1.0% | 605 $ |
| 2026-12-08 | 7029450 | December 8 | 0.4% | midpoint | 0.002 / 0.007 | 1.5% | 629 $ |
| 2026-12-09 | 7029451 | December 9 | 0.5% | midpoint | 0.002 / 0.009 | 2.1% | 499 $ |
| 2026-12-10 | 7029452 | December 10 | 0.9% | midpoint | 0.002 / 0.017 | 3.1% | 715 $ |
| 2026-12-11 | 7029453 | December 11 | 5.1% | last_trade | 0.02 / 0.138 | 8.3% | 1k $ |
| 2026-12-12 | 7029454 | December 12 | 0.1% | midpoint | 0.001 / 0.002 | 8.5% | 899 $ |
| 2026-12-13 | 7029455 | December 13 | 0.5% | midpoint | 0.002 / 0.009 | 9.1% | 524 $ |
| 2026-12-14 | 7029456 | December 14 | 0.1% | midpoint | 0.001 / 0.002 | 9.2% | 461 $ |
| 2026-12-15 | 7029457 | December 15 | 0.1% | midpoint | 0.001 / 0.002 | 9.4% | 660 $ |
| 2026-12-16 | 7029458 | December 16 | 0.1% | midpoint | 0.001 / 0.002 | 9.5% | 569 $ |
| 2026-12-17 | 7029459 | December 17 | 0.5% | midpoint | 0.002 / 0.009 | 10% | 534 $ |
| 2026-12-18 | 7029460 | December 18 | 0.1% | midpoint | 0.001 / 0.002 | 10% | 461 $ |
| 2026-12-19 | 7029462 | December 19 | 0.4% | midpoint | 0.001 / 0.006 | 11% | 745 $ |
| 2026-12-20 | 7029464 | December 20 | 0.1% | midpoint | 0.001 / 0.002 | 11% | 621 $ |
| 2026-12-21 | 7029466 | December 21 | 0.5% | midpoint | 0.002 / 0.009 | 11% | 628 $ |
| 2026-12-22 | 7029468 | December 22 | 0.1% | midpoint | 0.001 / 0.002 | 12% | 664 $ |
| 2026-12-23 | 7029471 | December 23 | 0.5% | midpoint | 0.002 / 0.009 | 12% | 703 $ |
| 2026-12-24 | 7029474 | December 24 | 0.5% | midpoint | 0.001 / 0.009 | 13% | 725 $ |
| 2026-12-25 | 7029478 | December 25 | 0.5% | midpoint | 0.001 / 0.009 | 13% | 749 $ |
| 2026-12-26 | 7029484 | December 26 | 0.1% | midpoint | 0.001 / 0.002 | 13% | 662 $ |
| 2026-12-27 | 7029486 | December 27 | 0.6% | midpoint | 0.003 / 0.009 | 14% | 623 $ |
| 2026-12-28 | 7029488 | December 28 | 0.3% | midpoint | 0.001 / 0.005 | 14% | 1k $ |
| 2026-12-29 | 7029490 | December 29 | 0.1% | midpoint | 0.001 / 0.002 | 14% | 669 $ |
| 2026-12-30 | 7029492 | December 30 | 0.4% | midpoint | 0.001 / 0.007 | 15% | 725 $ |
| 2026-12-31 | 7029494 | December 31 | 0.1% | midpoint | 0.001 / 0.002 | 15% | 923 $ |
| beyond | 7029497 | No release by December 31 | 82% | midpoint | 0.79 / 0.85 | — | 38k $ |

### A company announces it has achieved AGI  (`agi-announced`)

_Date any company officially and explicitly announces it has achieved AGI_

> Single venue (Kalshi), 11 points. Resolves only on an explicit, official company announcement that it has achieved AGI - no judgment of capability is involved.

**kalshi** — `KXAGICO-COMP` (cumulative); implied Aug 13, 2028, median Dec 24, 2027, P(by cap) 81%, volume 365k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXAGICO-COMP-26Q4 | Before Jan 1, 2027 | 2.5% | midpoint | 0.02 / 0.03 | 2.5% | 78k ct |
| 2027-03-31 | KXAGICO-COMP-27Q1 | Before Apr 1, 2027 | 14% | midpoint | 0.13 / 0.14 | 14% | 43k ct |
| 2027-06-30 | KXAGICO-COMP-27Q2 | Before Jul 1, 2027 | 22% | midpoint | 0.21 / 0.22 | 22% | 54k ct |
| 2027-09-30 | KXAGICO-COMP-27Q3 | Before Oct 1, 2027 | 32% | midpoint | 0.31 / 0.32 | 32% | 51k ct |
| 2027-12-31 | KXAGICO-COMP-27Q4 | Before Jan 1, 2028 | 52% | midpoint | 0.51 / 0.52 | 52% | 40k ct |
| 2028-03-31 | KXAGICO-COMP-28Q1 | Before Apr 1, 2028 | 62% | midpoint | 0.61 / 0.62 | 62% | 23k ct |
| 2028-06-30 | KXAGICO-COMP-28Q2 | Before Jul 1, 2028 | 62% | midpoint | 0.62 / 0.63 | 62% | 15k ct |
| 2028-09-30 | KXAGICO-COMP-28Q3 | Before Oct 1, 2028 | 62% | midpoint | 0.62 / 0.63 | 62% | 22k ct |
| 2028-12-31 | KXAGICO-COMP-28Q4 | Before Jan 1, 2029 | 70% | midpoint | 0.69 / 0.7 | 70% | 8k ct |
| 2029-12-31 | KXAGICO-COMP-29 | Before Jan 1, 2030 | 78% | midpoint | 0.77 / 0.78 | 78% | 15k ct |
| 2030-12-31 | KXAGICO-COMP-30 | Before Jan 1, 2031 | 81% | midpoint | 0.8 / 0.82 | 81% | 16k ct |

### RSA-2048 factored  (`rsa-2048-factored`)

_Date verifiable prime factors of the RSA-2048 challenge number are first publicly released_

> Both venues: verifiable prime factors of the RSA-2048 challenge number publicly released. Polymarket is primary (6 points, ~$1.2M); Kalshi's ladder runs to 2034, so the cross-venue comparison uses Polymarket's 2028-12-31 cap.

Cross-venue at common cap Dec 31, 2028: polymarket → Sep 2, 2028 (P beyond 74%); kalshi → Aug 19, 2028 (P beyond 67%) — max difference 14 days.

**polymarket** — `will-rsa-2048-be-factored-by` (cumulative); implied Sep 2, 2028, median after Dec 31, 2028, P(by cap) 26%, volume 1,217k $, flags: mostly_capped

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 7468164 | December 31, 2026 | 2.4% | midpoint | 0.023 / 0.025 | 2.4% | 382k $ |
| 2027-01-31 | 7560525 | January 31, 2027 | 3.4% | midpoint | 0.03 / 0.037 | 3.4% | 3k $ |
| 2027-03-31 | 7468165 | March 31, 2027 | 7.4% | midpoint | 0.072 / 0.076 | 7.4% | 355k $ |
| 2027-06-30 | 7560526 | June 30, 2027 | 14% | midpoint | 0.13 / 0.14 | 14% | 1k $ |
| 2027-12-31 | 7468166 | December 31, 2027 | 16% | midpoint | 0.16 / 0.17 | 16% | 315k $ |
| 2028-12-31 | 7475983 | December 31, 2028 | 26% | midpoint | 0.26 / 0.27 | 26% | 161k $ |

**kalshi** — `KXRSA2048-RSAB` (cumulative); implied May 1, 2031, median Oct 19, 2030, P(by cap) 70%, volume 65k ct, flags: thin, wide

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXRSA2048-RSAB-27JAN01 | Before 2027 | 2.5% | midpoint | 0.02 / 0.03 | 2.5% | 26k ct |
| 2027-12-31 | KXRSA2048-RSAB-28JAN01 | Before 2028 | 19% | midpoint | 0.18 / 0.2 | 19% | 38k ct |
| 2029-12-31 | KXRSA2048-RSAB-30JAN01 | Before 2030 | 46% | midpoint | 0.42 / 0.5 | 46% | 623 ct |
| 2031-12-31 | KXRSA2048-RSAB-32JAN01 | Before 2032 | 56% | midpoint | 0.55 / 0.57 | 56% | 280 ct |
| 2034-12-31 | KXRSA2048-RSAB-35JAN01 | Before 2035 | 70% | last_trade | 0.71 / 0.99 | 70% | 303 ct |

### Polynomial-time classical factoring algorithm found  (`poly-time-factoring`)

_Date a polynomial-time classical (non-quantum) integer factoring algorithm is publicly found_

> Both venues: a polynomial-time classical (non-quantum) factoring algorithm is publicly found. Kalshi is primary (5 points); its ladder runs to 2034.

Cross-venue at common cap Dec 31, 2027: kalshi → Oct 25, 2027 (P beyond 77%); polymarket → Oct 25, 2027 (P beyond 76%) — max difference 0 days.

**kalshi** — `KXFACTORP-35` (cumulative); implied Jul 12, 2031, median Sep 18, 2030, P(by cap) 53%, volume 55k ct, flags: thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXFACTORP-35-27JAN01 | Before Jan 1, 2027 | 3.5% | midpoint | 0.03 / 0.04 | 3.5% | 36k ct |
| 2027-06-30 | KXFACTORP-35-27JUL01 | Before Jul 1, 2027 | 23% | midpoint | 0.22 / 0.24 | 23% | 5k ct |
| 2027-12-31 | KXFACTORP-35-28JAN01 | Before Jan 1, 2028 | 23% | midpoint | 0.22 / 0.24 | 23% | 14k ct |
| 2029-12-31 | KXFACTORP-35-30JAN01 | Before Jan 1, 2030 | 50% | midpoint | 0.49 / 0.5 | 50% | 939 ct |
| 2034-12-31 | KXFACTORP-35-35JAN01 | Before Jan 1, 2035 | 53% | midpoint | 0.5 / 0.56 | 53% | 225 ct |

**polymarket** — `will-a-polynomial-time-classical-factoring-algorithm-be-found-byptptpt` (cumulative); implied Oct 25, 2027, median after Dec 31, 2027, P(by cap) 24%, volume 55k $, flags: mostly_capped, thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 7492401 | December 31, 2026 | 5.0% | midpoint | 0.046 / 0.054 | 5.0% | 17k $ |
| 2027-03-31 | 7492402 | March 31, 2027 | 16% | midpoint | 0.16 / 0.17 | 16% | 21k $ |
| 2027-12-31 | 7492403 | December 31, 2027 | 24% | midpoint | 0.24 / 0.25 | 24% | 17k $ |

### RSA-1024 factored  (`rsa-1024-factored`)

_Date verifiable prime factors of the RSA-1024 challenge number are first publicly released_

> Both venues: verifiable prime factors of the RSA-1024 challenge number publicly released. Polymarket is primary (Kalshi's ladder has ~6k contracts, two points with zero volume, and runs to 2031).

Cross-venue at common cap Dec 31, 2028: polymarket → Mar 27, 2028 (P beyond 48%); kalshi → Apr 5, 2028 (P beyond 41%) — max difference 9 days.

**polymarket** — `will-rsa-1024-be-factored-by` (cumulative); implied Mar 27, 2028, median Sep 17, 2028, P(by cap) 52%, volume 54k $, flags: thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 7477571 | December 31, 2026 | 2.3% | midpoint | 0.015 / 0.031 | 2.3% | 18k $ |
| 2027-03-31 | 7477573 | March 31, 2027 | 21% | midpoint | 0.19 / 0.23 | 21% | 12k $ |
| 2027-12-31 | 7477575 | December 31, 2027 | 45% | midpoint | 0.44 / 0.46 | 45% | 16k $ |
| 2028-12-31 | 7477577 | December 31, 2028 | 52% | midpoint | 0.5 / 0.54 | 52% | 8k $ |

**kalshi** — `KXRSA1024-RSAB` (cumulative); implied Mar 3, 2029, median Jul 1, 2028, P(by cap) 78%, volume 6k ct, flags: thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXRSA1024-RSAB-27JAN01 | Before 2027 | 6.0% | midpoint | 0.05 / 0.07 | 6.0% | 3k ct |
| 2027-12-31 | KXRSA1024-RSAB-28JAN01 | Before 2028 | 41% | midpoint | 0.4 / 0.42 | 41% | 3k ct |
| 2028-12-31 | KXRSA1024-RSAB-29JAN01 | Before 2029 | 59% | midpoint | 0.55 / 0.63 | 59% | 489 ct |
| 2029-12-31 | KXRSA1024-RSAB-30JAN01 | Before 2030 | 68% | midpoint | 0.63 / 0.72 | 68% | 0 ct |
| 2031-12-31 | KXRSA1024-RSAB-32JAN01 | Before 2032 | 78% | midpoint | 0.74 / 0.83 | 78% | 0 ct |

### House impeaches Trump  (`trump-impeached-house`)

_Date the US House passes articles of impeachment against President Trump (Senate trial or removal not required)_

> Both venues: the House passes at least one article of impeachment against President Trump; Senate trial, conviction or removal not needed. Kalshi also requires that he still holds office when it passes. Kalshi is primary (10 points). Both ladders jump in early 2027, when the new Congress is seated.

Cross-venue at common cap Dec 31, 2027: kalshi → Sep 1, 2027 (P beyond 38%); polymarket → Aug 30, 2027 (P beyond 42%) — max difference 2 days.

**kalshi** — `KXIMPEACH` (cumulative); implied Sep 1, 2027, median Oct 11, 2027, P(by cap) 62%, volume 6,279k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXIMPEACH-27-JAN01 | Before Jan 1, 2027 | 0.6% | midpoint | 0.005 / 0.007 | 0.6% | 3,043k ct |
| 2027-01-31 | KXIMPEACH-27-FEB01 | Before Feb 1, 2027 | 5.5% | midpoint | 0.05 / 0.06 | 5.5% | 267k ct |
| 2027-02-28 | KXIMPEACH-27-MAR01 | Before Mar 1, 2027 | 8.5% | midpoint | 0.08 / 0.09 | 8.5% | 743k ct |
| 2027-03-31 | KXIMPEACH-27-APR01 | Before Apr 1, 2027 | 15% | midpoint | 0.14 / 0.16 | 15% | 122k ct |
| 2027-04-30 | KXIMPEACH-27-MAY01 | Before May 1, 2027 | 24% | midpoint | 0.23 / 0.24 | 24% | 97k ct |
| 2027-05-31 | KXIMPEACH-27-JUN01 | Before Jun 1, 2027 | 30% | midpoint | 0.29 / 0.3 | 30% | 89k ct |
| 2027-06-30 | KXIMPEACH-27-JUL01 | Before Jul 1, 2027 | 34% | midpoint | 0.34 / 0.35 | 34% | 115k ct |
| 2027-07-31 | KXIMPEACH-27-AUG01 | Before Aug 1, 2027 | 42% | midpoint | 0.42 / 0.43 | 42% | 129k ct |
| 2027-09-30 | KXIMPEACH-27-OCT01 | Before Oct 1, 2027 | 48% | midpoint | 0.48 / 0.49 | 48% | 99k ct |
| 2027-12-31 | KXIMPEACH-28-JAN01 | Before Jan 1, 2028 | 62% | midpoint | 0.61 / 0.62 | 62% | 1,575k ct |

**polymarket** — `will-trump-be-impeached-by-december-31-2026` (cumulative); implied Aug 30, 2027, median Oct 18, 2027, P(by cap) 58%, volume 1,514k $, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 568116 | December 31, 2026 | 0.7% | midpoint | 0.006 / 0.008 | 0.7% | 1,192k $ |
| 2027-06-30 | 4595916 | June 30, 2027 | 38% | midpoint | 0.37 / 0.38 | 38% | 203k $ |
| 2027-12-31 | 4595915 | December 31, 2027 | 58% | midpoint | 0.58 / 0.59 | 58% | 118k $ |

### House impeaches Pete Hegseth  (`hegseth-impeached`)

_Date the US House adopts at least one article of impeachment against Pete Hegseth_

> Both venues: the House adopts at least one article of impeachment against Pete Hegseth. Difference: Polymarket resolves No at once if he permanently leaves office first; Kalshi's rules don't say. Kalshi is primary (5 points).

Cross-venue at common cap Jun 30, 2027: kalshi → May 3, 2027 (P beyond 50%); polymarket → Apr 30, 2027 (P beyond 49%) — max difference 3 days.

**kalshi** — `KXHEGSETHIMPEACH-27JUL01` (cumulative); implied May 3, 2027, median Jun 26, 2027, P(by cap) 50%, volume 848k ct, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXHEGSETHIMPEACH-27JUL01-27JAN01 | Before Jan 1, 2027 | 0.5% | midpoint | 0.0 / 0.01 | 0.5% | 605k ct |
| 2027-01-31 | KXHEGSETHIMPEACH-27JUL01-27FEB01 | Before Feb 1, 2027 | 14% | midpoint | 0.12 / 0.16 | 14% | 7k ct |
| 2027-02-28 | KXHEGSETHIMPEACH-27JUL01-27MAR01 | Before Mar 1, 2027 | 24% | midpoint | 0.23 / 0.25 | 24% | 18k ct |
| 2027-03-31 | KXHEGSETHIMPEACH-27JUL01-27APR01 | Before Apr 1, 2027 | 38% | midpoint | 0.38 / 0.39 | 38% | 113k ct |
| 2027-06-30 | KXHEGSETHIMPEACH-27JUL01-27JUL01 | Before Jul 1, 2027 | 50% | midpoint | 0.5 / 0.51 | 50% | 105k ct |

**polymarket** — `pete-hegseth-impeached-by-june-30` (cumulative); implied Apr 30, 2027, median Jun 21, 2027, P(by cap) 51%, volume 837k $, flags: —

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 2724048 | December 31, 2026 | 1.5% | midpoint | 0.009 / 0.02 | 1.5% | 703k $ |
| 2027-03-31 | 5608146 | March 31, 2027 | 40% | midpoint | 0.4 / 0.41 | 40% | 75k $ |
| 2027-06-30 | 5608145 | June 30, 2027 | 51% | midpoint | 0.49 / 0.53 | 51% | 59k $ |

### Trump and Kim Jong Un meet in person  (`trump-kim-meeting`)

_Date Donald Trump and Kim Jong Un next meet and interact in person_

> Both venues: Trump and Kim Jong Un are physically together and directly interact (handshake, conversation); calls, letters, intermediaries or mere co-attendance don't count. Kalshi is primary (4 points); its later points are thin (under 4k contracts).

Cross-venue at common cap Dec 31, 2027: kalshi → Oct 13, 2027 (P beyond 64%); polymarket → Oct 12, 2027 (P beyond 62%) — max difference 1 days.

**kalshi** — `KXTRUMPKIMMEET-29JAN01` (cumulative); implied May 15, 2028, median after Dec 31, 2028, P(by cap) 46%, volume 53k ct, flags: mostly_capped, thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | KXTRUMPKIMMEET-29JAN01-27JAN01 | Before Jan 1, 2027 | 1.5% | midpoint | 0.01 / 0.02 | 1.5% | 47k ct |
| 2027-06-30 | KXTRUMPKIMMEET-29JAN01-27JUL01 | Before Jul 1, 2027 | 24% | midpoint | 0.23 / 0.26 | 24% | 3k ct |
| 2027-12-31 | KXTRUMPKIMMEET-29JAN01-28JAN01 | Before Jan 1, 2028 | 36% | midpoint | 0.34 / 0.38 | 36% | 2k ct |
| 2028-12-31 | KXTRUMPKIMMEET-29JAN01-29JAN01 | Before Jan 1, 2029 | 46% | midpoint | 0.42 / 0.51 | 46% | 460 ct |

**polymarket** — `trump-meets-with-kim-jong-un-by` (cumulative); implied Oct 12, 2027, median after Dec 31, 2027, P(by cap) 38%, volume 74k $, flags: mostly_capped, thin

| deadline | market | label | price | method | bid / ask | B | volume |
|---|---|---|---|---|---|---|---|
| 2026-12-31 | 6946448 | December 31, 2026 | 1.9% | midpoint | 0.019 / 0.02 | 1.9% | 65k $ |
| 2027-06-30 | 6946449 | June 30, 2027 | 24% | midpoint | 0.22 / 0.26 | 24% | 5k $ |
| 2027-12-31 | 6946450 | December 31, 2027 | 38% | midpoint | 0.37 / 0.38 | 38% | 4k $ |

## Not included under the new filter

| candidate | venue | reason |
|---|---|---|
| Anduril IPO | Kalshi only (6 points) | Single venue, ≤ 10 points. Was in the first list. |
| Kraken IPO | Polymarket only (4) | Single venue, ≤ 10 points. Was in the first list. |
| Nscale IPO | Polymarket only (3) | Single venue, ≤ 10 points. Was in the first list. |
| Bitcoin first hits $100k / $150k; Ethereum first hits $4k | Polymarket only (5 each) | Single venue, ≤ 10 points. Were in the first list. |
| Bitcoin first crosses $130k | Kalshi only (8) | Single venue, ≤ 10 points. Was in the first list. |
| CLARITY Act becomes law | Kalshi only (5) | Single venue, ≤ 10 points. Was in the first list. |
| Congressional stock-trading ban | Kalshi only (6) | Single venue, ≤ 10 points. Was in the first list. |
| GPU compute futures on a US exchange | Polymarket only (3) | Single venue, ≤ 10 points. Was in the first list. |
| CoreWeave bankruptcy | Polymarket only (3) | Single venue, ≤ 10 points. Was in the first list. |
| Next Millennium Prize | Kalshi `KXMILLENNIUM-25` + Polymarket CMI market | Definitions differ: Kalshi needs the prize to be *awarded*; Polymarket also counts an official CMI statement that a problem is solved (which comes earlier). Prices reflect the gap (by end-2028: Kalshi ~11%, Polymarket ~38%). |
| CIRG announces RSA-2048 factored | Polymarket (3) | Narrower definition (one named group) than the RSA-2048 markets; ~$14k. |
| Bloomberg IPO | both | Below 25k volume on both venues (Kalshi 11k ct, Polymarket $14k). |
| Canva, Skims, Waymo IPOs; Bitcoin below $40k | Kalshi (12–13 points) | More than 10 points but below 25k volume. |
| Data-center moratoriums | Kalshi (national / any state) vs Polymarket (per state) | Different definitions; no single-venue ladder > 10 points. |
| Trump impeached *and removed*; Trump impeached before his term ends; Hegseth impeached and removed | Polymarket | Single markets or 2-point ladders, not timing ladders; removal is a different event from House impeachment. |
| Strait of Hormuz traffic normal (15 points), US–Iran deal / meetings, Putin–Zelenskyy meetings | both | Excluded by rule: war/conflict outcomes. |
| "X out as …" (Jensen Huang, Netanyahu, Merz, Hegseth, …) | both | Excluded by rule: can resolve via death. |
| Venezuela election call, Israeli government formation | both | Elections / government formation: outside the topic list. |
| SpaceX IPO; GTA VI base game | — | Already happened. |
| Fed rate hike; Fed per-meeting markets | Kalshi | Hike ladder is one meeting (Dec 9 priced ~96%); per-meeting derivation excluded by rule. |

## Inclusion rules and thresholds used

- **New filter:** both venues with a matching definition (checked by reading each venue's rules text), **or** one ladder with > 10 future points.
- ≥ 3 future deadlines with a usable price; headline-ladder volume ≥ 25,000 (contracts on Kalshi, USDC on Polymarket); B(cap) ≥ 0.10.
- On cross-listed events, the second venue is kept even when thin (it's flagged `thin`); it feeds the cross-venue comparison, not the headline.
- Headline venue: the one with more usable future points (ties → volume), provided it clears the 25k volume floor. Exception: RSA-1024 uses Polymarket because Kalshi's ladder (5 points) has only ~6k contracts.
- Deadlines parsed from rules/title text and checked by hand (`pipeline/config/events.yaml`). Non-date markets inside a dated event (Starship outcome markets) are skipped.
- Political cross-listings (House impeaches Trump, House impeaches Hegseth, Trump–Kim meeting) were added at your request on 2026-12-05 after checking that both venues' rules match.
- AGI: in the first pass I set AGI markets aside as subjective. Kalshi's `KXAGICO-COMP` resolves only on an explicit, official company announcement, so it is objective and now included (11 points).
- `thin`: ladder volume < 100,000. `stale`: any price used older than 72h. `wide`: any spread > $0.10 or any point priced from the last trade. `mostly_capped`: P(beyond cap) > 50%. `isotonic_adjusted`: raw prices weren't monotone and were fixed.
