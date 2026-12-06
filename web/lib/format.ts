// Formatting helpers shared by server and client components. Dates are
// ISO calendar dates (YYYY-MM-DD) and are handled in UTC so they never shift.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 86_400_000;

export function toDays(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
}

export function fromDays(days: number): string {
  return new Date(Math.round(days) * DAY).toISOString().slice(0, 10);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function fmtShort(iso: string, withYear = false): string {
  const [y, m, d] = iso.split("-").map(Number);
  return withYear ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${d}`;
}

export function fmtMonth(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function fmtTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(iso);
  const hh = String(t.getUTCHours()).padStart(2, "0");
  const mm = String(t.getUTCMinutes()).padStart(2, "0");
  return `${fmtDate(t.toISOString())} ${hh}:${mm} UTC`;
}

export function pct(p: number | null | undefined): string {
  if (p === null || p === undefined) return "—";
  const v = 100 * p;
  if (v > 0 && v < 1) return `${v.toFixed(1)}%`;
  return v < 10 ? `${v.toFixed(1).replace(/\.0$/, "")}%` : `${Math.round(v)}%`;
}

export function fmtVolume(v: number | null | undefined, unit: string): string {
  const u = unit === "contracts" ? "contracts" : "USDC";
  if (v === null || v === undefined) return "—";
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M ${u}`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}k ${u}`;
  return `${Math.round(v)} ${u}`;
}

export function fmtPrice(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : `$${v.toFixed(v < 0.1 && v > 0 ? 3 : 2)}`;
}

export function deltaText(d: number | null | undefined): string {
  if (d === null || d === undefined) return "—";
  if (d === 0) return "no change";
  return `${Math.abs(d)}d ${d > 0 ? "later" : "earlier"}`;
}

/** Median for display: a date, or "after <cap>" when B never reaches 0.5. */
export function medianText(m: { median_date: string | null; median_after_cap?: boolean; cap_date: string }): string {
  return m.median_date && !m.median_after_cap ? fmtDate(m.median_date) : `after ${fmtDate(m.cap_date)}`;
}

export function quantileText(d: string | null, cap: string): string {
  return d ? fmtDate(d) : `after ${fmtDate(cap)}`;
}

export const VENUE_LABEL: Record<string, string> = {
  kalshi: "Kalshi",
  polymarket: "Polymarket",
  polymarket_buckets: "Polymarket (buckets)",
};

/** A second ladder on the same venue is keyed "<venue>_2", "<venue>_3", ... */
function splitKey(key: string): [string, number] {
  const m = /^(.*)_(\d+)$/.exec(key);
  return m && VENUE_LABEL[m[1]] ? [m[1], +m[2]] : [key, 1];
}

export function venueLabel(key: string): string {
  const [base, n] = splitKey(key);
  const label = VENUE_LABEL[base] ?? base;
  return n > 1 ? `${label} #${n}` : label;
}

/** Fixed venue -> categorical slot (color follows the venue, never its rank). */
export const VENUE_SLOT: Record<string, number> = { kalshi: 1, polymarket: 2, polymarket_buckets: 3 };
export function venueColor(key: string): string {
  return `var(--series-${VENUE_SLOT[splitKey(key)[0]] ?? 1})`;
}
