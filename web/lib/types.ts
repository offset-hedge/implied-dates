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

/** A paper timing future (data/contracts.json; pipeline/contracts.py). Dates are ISO. */
export type Contract = {
  symbol: string;
  event_id: string;
  cap: string;
  listed_on: string;
  status: "open" | "settled";
  tradeable: boolean;
  marked_on: string | null;
  mark: string | null;
  buy: string | null; // bet later at this date
  sell: string | null; // bet earlier at this date
  spread_days: number | null;
  flags: string[];
  settled_on: string | null;
  settlement_date: string | null;
  settlement_reason: "cap_reached" | "event_resolved" | "event_date_reviewed" | null;
  dollars_per_day?: number;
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
  contract?: Contract | null;
};

export type Current = {
  generated_at: string;
  today: string;
  methodology_version: number;
  thresholds: { thin_volume: number; stale_hours: number; wide_spread: number; disagree_days: number };
  paper_dollars_per_day?: number;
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
};
