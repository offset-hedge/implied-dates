// Development backend: the same migration running in the browser (PGlite, Postgres
// in WebAssembly), stored in IndexedDB. "Sign in" makes a local user at once, no
// email, so you can trade between several local accounts. Build with
// NEXT_PUBLIC_EXCHANGE=local. Never used when Supabase is configured.
import type { ExchangeApi, LocalSeed, User } from "./types";

const DB_NAME = "implied-dates-exchange";
const USER_KEY = "implied-dates:local-user";

export async function createLocalApi(seed: LocalSeed): Promise<ExchangeApi> {
  const { PGlite, types } = await import("@electric-sql/pglite");
  const same = (v: string) => v;
  const db = new PGlite(`idb://${DB_NAME}`, {
    parsers: { [types.DATE]: same, [types.TIMESTAMPTZ]: same, [types.NUMERIC]: Number, [types.INT8]: Number },
  });
  await db.waitReady;
  const installed = (await db.query<{ r: string | null }>("select to_regclass('public.contracts')::text as r")).rows[0].r;
  if (!installed) for (const s of seed.sql) await db.exec(s);
  const today = (seed.payload as { today: string }).today;
  const last = (await db.query<{ d: string | null }>("select max(marked_on)::text as d from contracts")).rows[0].d;
  if (!last || last < today) await db.query("select daily_sync($1::jsonb)", [JSON.stringify(seed.payload)]);

  let user: User | null = null;
  try { user = JSON.parse(window.localStorage.getItem(USER_KEY) ?? "null"); } catch { user = null; }
  if (user && !(await db.query("select 1 from auth.users where id = $1", [user.id])).rows.length) user = null;
  const listeners = new Set<(u: User | null) => void>();
  const setUser = (u: User | null) => {
    user = u;
    if (u) window.localStorage.setItem(USER_KEY, JSON.stringify(u));
    else window.localStorage.removeItem(USER_KEY);
    listeners.forEach((cb) => cb(u));
  };

  // Every client query runs as `authenticated` (or `anon`) with auth.uid() set, so RLS applies as on Supabase.
  async function q<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    return db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user?.id ?? ""]);
      await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  }
  const one = async <T>(sql: string, params: unknown[] = []) => (await q<{ r: T }>(sql, params))[0]?.r ?? null;

  return {
    mode: "local",
    async getUser() { return user; },
    onAuthChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    async signIn(email) {
      const id = (await db.query<{ id: string }>(
        "insert into auth.users (email) values ($1) on conflict (email) do update set email = excluded.email returning id::text",
        [email.trim().toLowerCase()])).rows[0].id;
      setUser({ id, email: email.trim().toLowerCase() });
      return "signed_in";
    },
    async signOut() { setUser(null); },
    summary: () => one("select my_summary() as r"),
    contracts: () => q("select symbol, event_id, event_name, listed_on, cap, status, tradeable, mark, house_bid, house_ask, marked_on, settlement_date, settlement_reason from contracts"),
    book: (symbol) => q("select * from order_book where symbol = $1", [symbol]),
    recentFills: (symbol, limit = 20) => q("select * from recent_fills where symbol = $1 order by created_at desc, id desc limit $2", [symbol, limit]),
    positions: () => q("select symbol, qty, cost, realized from positions where qty <> 0 or realized <> 0"),
    openOrders: () => q("select id, symbol, side, price, qty, remaining, reserved, tif, status, created_at from orders where status = 'open' order by created_at desc"),
    myFills: (limit = 100) => q(
      "select id, symbol, price, qty, taker_side, created_at, case when buyer = auth.uid() then 'buy' else 'sell' end as side from fills order by created_at desc, id desc limit $1",
      [limit]),
    async placeOrder(o) {
      return (await one("select place_order($1, $2, $3::date, $4, $5) as r", [o.symbol, o.side, o.price, o.qty, o.tif]))!;
    },
    async cancelOrder(id) { await q("select cancel_order($1)", [id]); },
    async setDisplayName(name) { await q("select set_display_name($1)", [name]); },
    async deleteAccount() { await q("select delete_my_account()"); setUser(null); },
    leaderboard: (limit = 100) => q("select * from leaderboard order by rank limit $1", [limit]),
    equityHistory: () => q("select day, equity from equity_snapshots order by day"),
    async resetLocal() {
      setUser(null);
      await db.close();
      await new Promise((res) => { const r = indexedDB.deleteDatabase(`/pglite/${DB_NAME}`); r.onsuccess = r.onerror = r.onblocked = res; });
      window.location.reload();
    },
  };
}
