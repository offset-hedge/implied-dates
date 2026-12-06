"use client";

import type { BookLevel, PublicFill } from "@/lib/exchange/types";
import { fmtDate, fmtTimestamp, toDays } from "@/lib/format";
import { useExchange, useLive } from "./ExchangeProvider";

const DEPTH = 6;

export default function OrderBook({ symbol }: { symbol: string }) {
  const { mode } = useExchange();
  const book = useLive<BookLevel[]>(mode === "off" ? null : (a) => a.book(symbol), [symbol], 10_000);
  const fills = useLive<PublicFill[]>(mode === "off" ? null : (a) => a.recentFills(symbol, 12), [symbol], 10_000);
  if (mode === "off") return null;

  const levels = book.data ?? [];
  const asks = levels.filter((l) => l.side === "sell").sort((a, b) => a.price.localeCompare(b.price)).slice(0, DEPTH).reverse();
  const bids = levels.filter((l) => l.side === "buy").sort((a, b) => b.price.localeCompare(a.price)).slice(0, DEPTH);
  const max = Math.max(1, ...asks.map((l) => l.qty), ...bids.map((l) => l.qty));
  const spread = asks.length && bids.length ? toDays(asks.at(-1)!.price) - toDays(bids[0].price) : null;

  const row = (l: BookLevel) => (
    <tr key={`${l.side}-${l.price}`} className={l.side === "sell" ? "ask" : "bid"}>
      <td>
        <span className="depth" style={{ width: `${(100 * l.qty) / max}%` }} aria-hidden />
        <span className="lvl">{fmtDate(l.price)}</span>
      </td>
      <td className="num">{l.qty}</td>
      <td className="small">{l.house ? <span className="tag">House</span> : ""}</td>
    </tr>
  );

  return (
    <div className="grid-2">
      <div>
        <div className="panel">
          <div className="panel-title"><span className="eyebrow">Order book</span><span className="small muted">price is a date</span></div>
          <table className="book">
            <thead><tr><th>Price (date)</th><th className="num">Contracts</th><th /></tr></thead>
            <tbody>
              {asks.length ? asks.map(row) : <tr><td colSpan={3} className="muted small">No offers. Nobody is selling.</td></tr>}
              <tr className="spread"><td colSpan={3}>{spread === null ? "—" : `Spread ${spread} day${spread === 1 ? "" : "s"}`}</td></tr>
              {bids.length ? bids.map(row) : <tr><td colSpan={3} className="muted small">No bids. Nobody is buying.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="book-note">
          Top: offers (you buy, betting later, at these dates). Bottom: bids (you sell, betting earlier).
          The house quotes 50 a side at the venue-derived prices, refreshed daily.
        </p>
      </div>
      <div>
        <div className="panel">
          <div className="panel-title"><span className="eyebrow">Recent trades</span></div>
          <table className="book">
            <thead><tr><th>Price</th><th className="num">Contracts</th><th>Time</th></tr></thead>
            <tbody>
              {(fills.data ?? []).length ? fills.data!.map((f) => (
                <tr key={f.id}>
                  <td><span className={`tri ${f.taker_side === "buy" ? "later" : "earlier"}`} aria-label={f.taker_side === "buy" ? "buyer took" : "seller took"}>{f.taker_side === "buy" ? "▲" : "▼"}</span> {fmtDate(f.price)}</td>
                  <td className="num">{f.qty}</td>
                  <td className="small muted">{fmtTimestamp(f.created_at)}</td>
                </tr>
              )) : <tr><td colSpan={3} className="muted small">No trades yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
