// Shapes returned by the exchange (supabase/migrations). Dates are ISO strings.

export type Side = "buy" | "sell"; // buy = bet later, sell = bet earlier
export type Tif = "gtc" | "ioc";

export type User = { id: string; email: string | null };

export type Summary = {
  display_name: string;
  cash: number;
  reserved: number;
  positions_value: number;
  equity: number;
  pnl: number;
  starting_cash: number;
  created_at: string;
};

export type LiveContract = {
  symbol: string;
  event_id: string;
  event_name: string;
  listed_on: string;
  cap: string;
  status: "open" | "settled";
  tradeable: boolean;
  mark: string | null;
  house_bid: string | null;
  house_ask: string | null;
  marked_on: string | null;
  settlement_date: string | null;
  settlement_reason: string | null;
};

export type BookLevel = { symbol: string; side: Side; price: string; qty: number; house: boolean };
export type PublicFill = { id: number; symbol: string; price: string; qty: number; taker_side: Side; created_at: string };
export type PositionRow = { symbol: string; qty: number; cost: number; realized: number };
export type OrderRow = {
  id: number; symbol: string; side: Side; price: string; qty: number; remaining: number;
  reserved: number; tif: Tif; status: string; created_at: string;
};
export type MyFill = PublicFill & { side: Side };
export type LeaderRow = { rank: number; display_name: string; equity: number; pnl: number; n_fills: number };
export type PlaceResult = { order_id: number; status: string; filled: number; remaining: number; avg_price: string | null };
export type OrderInput = { symbol: string; side: Side; price: string; qty: number; tif: Tif };

export interface ExchangeApi {
  mode: "supabase" | "local";
  getUser(): Promise<User | null>;
  onAuthChange(cb: (u: User | null) => void): () => void;
  /** Supabase: emails a sign-in link (returns "sent"). Local: signs in at once. */
  signIn(email: string): Promise<"sent" | "signed_in">;
  signOut(): Promise<void>;
  summary(): Promise<Summary | null>;
  contracts(): Promise<LiveContract[]>;
  book(symbol: string): Promise<BookLevel[]>;
  recentFills(symbol: string, limit?: number): Promise<PublicFill[]>;
  positions(): Promise<PositionRow[]>;
  openOrders(): Promise<OrderRow[]>;
  myFills(limit?: number): Promise<MyFill[]>;
  placeOrder(o: OrderInput): Promise<PlaceResult>;
  cancelOrder(id: number): Promise<void>;
  setDisplayName(name: string): Promise<void>;
  deleteAccount(): Promise<void>;
  leaderboard(limit?: number): Promise<LeaderRow[]>;
  equityHistory(): Promise<{ day: string; equity: number }[]>;
  resetLocal?(): Promise<void>;
}

/** Seed for the local (in-browser) exchange: the SQL and today's contracts. */
export type LocalSeed = { sql: string[]; payload: unknown };
