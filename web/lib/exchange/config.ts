// Which exchange backend this build talks to.
//   supabase: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY are set (public by design; RLS protects data)
//   local:    NEXT_PUBLIC_EXCHANGE=local, an in-browser Postgres (PGlite) for development
//   off:      neither; trading UI shows "opening soon"
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export type Mode = "supabase" | "local" | "off";
export const EXCHANGE_MODE: Mode =
  SUPABASE_URL && SUPABASE_ANON_KEY ? "supabase" : process.env.NEXT_PUBLIC_EXCHANGE === "local" ? "local" : "off";

export const STARTING_CASH = 10_000;
export const DOLLARS_PER_DAY = 1;
export const MAX_ORDER_QTY = 1000;

/** Error text for people: network failures get a plain explanation. */
export function errorText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return /failed to fetch|networkerror|load failed/i.test(m) ? "Couldn't reach the exchange. Check your connection and try again." : m;
}
