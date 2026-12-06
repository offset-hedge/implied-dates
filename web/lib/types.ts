// Shapes of data/current.json and data/history/<id>.json (written by pipeline/build.py).

export type Metrics = {
  implied_date: string | null;
  expected_days: number | null;
  median_date: string | null;
  median_after_cap: boolean;
  p25_date: string | null;
  p75_date: string | null;
  p_beyond_cap: number;
  p_by_cap: number;
  cap_date: string;
  hazard_implied_date: string | null;
  hazard_expected_days: number | null;
  n_points: number;
};

export type Headline = Metrics & {
  venue: string;
  platform: string;
  total_volume: number;
  volume_unit: string;
  max_spread: number | null;
  oldest_price_age_hours: number | null;
};

export type LadderPoint = {
  deadline: string | null;
  beyond: boolean;
  venue: string;
  platform: string;
  market_id: string;
  label: string;
  probability: number;
  cumulative: number | null;
  adjusted: number | null;
  bid: number | null;
  ask: number | null;
  spread: number | null;
  last: number | null;
  volume: number | null;
  price_method: string;
  last_trade_time: string | null;
  price_age_hours: number | null;
  status: string;
  source_url: string;
};

export type VenueBlock = {
  key: string;
  platform: string;
  shape: "cumulative" | "buckets";
  source_id: string;
  status: string;
  fetched_at: string;
  metrics: Metrics | null;
  total_volume: number;
  volume_unit: string;
  max_spread: number | null;
  oldest_price_age_hours: number | null;
  flags: string[];
  curve: [string, number][];
  points: LadderPoint[];
  dropped: { label?: string; reason?: string }[];
  warnings: string[];
};

export type CrossVenue = {
  common_cap: string;
  venues: Record<string, { implied_date: string | null; median_date: string | null; p_beyond_cap: number }>;
  max_diff_days: number;
};

export type EventEntry = {
  id: string;
  name: string;
  description: string;
  category?: string;
  notes?: string | null;
  status: "active" | "resolved" | "insufficient_data";
  primary_venue?: string;
  headline_venue?: string | null;
  headline?: Headline | null;
  delta_1d_days?: number | null;
  delta_7d_days?: number | null;
  flags?: string[];
  cross_venue?: CrossVenue | null;
  ladder_points?: LadderPoint[];
  venues?: VenueBlock[];
  warnings?: string[];
  last_updated?: string;
  resolved_on?: string | null;
  resolved_by_market?: string;
  resolved_by_deadline?: string | null;
};

export type Current = {
  generated_at: string;
  today: string;
  methodology_version: number;
  thresholds: { thin_volume: number; stale_hours: number; wide_spread: number; disagree_days: number };
  events: EventEntry[];
};

export type HistoryRecord = {
  date: string;
  venue: string;
  implied_date: string | null;
  median_date: string | null;
  p25_date: string | null;
  p75_date: string | null;
  p_beyond_cap: number;
  cap_date: string;
  hazard_implied_date: string | null;
  n_points: number;
  flags: string[];
  backfill?: boolean; // reconstructed from price history before the first live run
};

/** data/backtest/index.json and data/backtest/events/<id>.json (pipeline/backtest.py). */
export type BacktestOutcome = {
  status: "occurred" | "not_by_cap" | "pending" | "conflict";
  date: string | null; // best estimate of when it happened
  lo: string | null; // last deadline that resolved NO
  hi: string | null; // first deadline that resolved YES
  cap?: string; // not_by_cap: the last deadline
  precision_days?: number | null;
  method?: string;
  note?: string;
  source?: string;
  reviewed?: boolean;
};

export type HorizonRow = {
  h: number; n: number; mae_days: number; median_ae_days: number; bias_days: number; within_30d: number | null;
  baseline_mae_days: number; in_p25_p75: number | null; n_in_p25_p75: number; before_median: number | null; n_before_median: number;
};

export type CalBin = { lo: number; hi: number; n: number; events: number; mean_forecast: number; observed: number };

export type BacktestEventSummary = {
  id: string;
  name: string;
  category: string | null;
  live_event: string | null;
  venues: string[];
  primary_venue: string;
  outcome: BacktestOutcome;
  first_day: string | null;
  last_day: string | null;
  n_days: number;
  volume: number;
  volume_usdc: number;
  first: { implied: string | null; cap: string; p_beyond: number } | null;
  last: { implied: string | null; cap: string; p_beyond: number } | null;
  error_7d: number | null;
  error_30d: number | null;
  error_90d: number | null;
  implied_30d: string | null;
  realized_30d: string | null;
};

export type BacktestIndex = {
  generated_at: string;
  today: string;
  methodology_version: number;
  start: string;
  rules: { min_points: number; min_p_by_cap: number; horizons: number[]; calibration_stride_days: number; max_carry_days: Record<string, number>; settle_lag_days?: number };
  counts: { events: number; with_rows: number; occurred: number; not_by_cap: number; pending: number; conflict: number; event_days: number; markets: number };
  horizons: HorizonRow[];
  calibration: {
    n: number; events: number; brier: number | null; base_rate: number | null; brier_base_rate: number | null; bins: CalBin[];
    by_days_to_deadline: { from: number; to: number | null; n: number; brier: number; mean_forecast: number; observed: number }[];
  };
  events: BacktestEventSummary[];
};

/** [date, venue, implied, median, p25, p75, cap, p_beyond_cap, n_points] */
export type BacktestRow = [string, string, string | null, string | null, string | null, string | null, string, number, number];

export type BacktestScore = {
  h: number; date: string; venue: string; implied: string; realized: string; capped: boolean; error: number;
  baseline_error: number; pit_lo: number | null; pit_hi: number | null;
};

export type BacktestLadder = {
  key: string; platform: string; shape: "cumulative" | "buckets"; source_id: string; url: string; n_markets: number;
  volume: number; volume_unit: string;
  markets: { id: string; label: string | null; deadline: string | null; beyond: boolean; result: "yes" | "no" | null }[];
};

export type BacktestEvent = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  notes: string | null;
  live_event: string | null;
  primary_venue: string;
  outcome: BacktestOutcome;
  ladders: BacktestLadder[];
  columns: string[];
  headline: BacktestRow[];
  venues: Record<string, BacktestRow[]>;
  scores: BacktestScore[];
};
