// Money and date-offset formatting for the exchange.
import { DOLLARS_PER_DAY } from "./exchange/config";
import { toDays } from "./format";

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const USD2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtUsd(v: number | null | undefined, cents = false): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return (cents ? USD2 : USD).format(v);
}

/** +$1,200 / −$300 / $0 */
export function fmtPnl(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const r = Math.round(v);
  if (r === 0) return "$0";
  return `${r > 0 ? "+" : "−"}${USD.format(Math.abs(r))}`;
}

export function signedDays(d: number): string {
  return d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "0";
}

export function fmtQty(qty: number): string {
  if (qty === 0) return "Flat";
  return `${qty > 0 ? "Long" : "Short"} ${Math.abs(qty)}`;
}

/** Cash to open one contract: a buy at P puts up P - L, a sell U - P. */
export function unitCost(side: "buy" | "sell", price: string, listedOn: string, cap: string): number {
  return (side === "buy" ? toDays(price) - toDays(listedOn) : toDays(cap) - toDays(price)) * DOLLARS_PER_DAY;
}

/** Value of a position at a date (the mark or settlement): long q(M - L), short |q|(U - M). */
export function positionValue(qty: number, at: string, listedOn: string, cap: string): number {
  return qty > 0 ? qty * (toDays(at) - toDays(listedOn)) * DOLLARS_PER_DAY : -qty * (toDays(cap) - toDays(at)) * DOLLARS_PER_DAY;
}

/** Average entry date of an open position from its collateral. */
export function avgEntry(qty: number, cost: number, listedOn: string, cap: string): number | null {
  if (!qty) return null;
  const per = cost / Math.abs(qty) / DOLLARS_PER_DAY;
  return qty > 0 ? toDays(listedOn) + per : toDays(cap) - per;
}
