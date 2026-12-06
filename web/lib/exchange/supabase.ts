// Exchange backend on Supabase: email magic-link sign-in, reads through RLS and
// the public views, writes only through the database functions.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { BASE_PATH, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";
import type { BookLevel, ExchangeApi, LeaderRow, LiveContract, MyFill, OrderRow, PositionRow, PublicFill, User } from "./types";

type Res = { data: unknown; error: { message: string } | null };

function check<T>({ data, error }: Res): T {
  if (error) throw new Error(error.message);
  return data as T;
}
const list = <T>(r: Res): T[] => check<T[] | null>(r) ?? [];

export function createSupabaseApi(): ExchangeApi {
  const sb: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
  });
  let uid: string | null = null;
  const toUser = (u: { id: string; email?: string | null } | null | undefined): User | null => {
    uid = u?.id ?? null;
    return u ? { id: u.id, email: u.email ?? null } : null;
  };

  return {
    mode: "supabase",
    async getUser() {
      const { data } = await sb.auth.getSession();
      return toUser(data.session?.user);
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, session) => cb(toUser(session?.user)));
      return () => data.subscription.unsubscribe();
    },
    async signIn(email) {
      const redirect = `${window.location.origin}${BASE_PATH}/account/`;
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect, shouldCreateUser: true } });
      if (error) throw new Error(error.message);
      return "sent";
    },
    async signOut() {
      await sb.auth.signOut();
    },
    async summary() {
      return check(await sb.rpc("my_summary"));
    },
    async contracts() {
      return list<LiveContract>(await sb.from("contracts").select("*"));
    },
    async book(symbol) {
      return list<BookLevel>(await sb.from("order_book").select("*").eq("symbol", symbol));
    },
    async recentFills(symbol, limit = 20) {
      return list<PublicFill>(await sb.from("recent_fills").select("*").eq("symbol", symbol).order("created_at", { ascending: false }).limit(limit));
    },
    async positions() {
      return list<PositionRow>(await sb.from("positions").select("symbol, qty, cost, realized").or("qty.neq.0,realized.neq.0"));
    },
    async openOrders() {
      return list<OrderRow>(await sb.from("orders").select("*").eq("status", "open").order("created_at", { ascending: false }));
    },
    async myFills(limit = 100) {
      const rows = list<PublicFill & { buyer: string | null; seller: string | null }>(await sb.from("fills")
        .select("id, symbol, price, qty, taker_side, created_at, buyer, seller").order("created_at", { ascending: false }).limit(limit));
      return rows.map(({ buyer, seller: _s, ...f }): MyFill => ({ ...f, side: buyer === uid ? "buy" : "sell" }));
    },
    async placeOrder(o) {
      return check(await sb.rpc("place_order", { p_symbol: o.symbol, p_side: o.side, p_price: o.price, p_qty: o.qty, p_tif: o.tif }));
    },
    async cancelOrder(id) {
      check(await sb.rpc("cancel_order", { p_id: id }));
    },
    async setDisplayName(name) {
      check(await sb.rpc("set_display_name", { p_name: name }));
    },
    async deleteAccount() {
      check(await sb.rpc("delete_my_account"));
      await sb.auth.signOut();
    },
    async leaderboard(limit = 100) {
      return list<LeaderRow>(await sb.from("leaderboard").select("*").order("rank").limit(limit));
    },
    async equityHistory() {
      return list<{ day: string; equity: number }>(await sb.from("equity_snapshots").select("day, equity").order("day"));
    },
  };
}
