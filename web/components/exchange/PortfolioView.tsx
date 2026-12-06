"use client";

import Link from "next/link";
import { useState } from "react";
import type { LiveContract, MyFill, OrderRow, PositionRow } from "@/lib/exchange/types";
import { fmtDate, fmtTimestamp, fromDays } from "@/lib/format";
import { avgEntry, fmtPnl, fmtQty, fmtUsd, positionValue } from "@/lib/money";
import { errorText } from "@/lib/exchange/config";
import Roll from "@/components/ui/Roll";
import { useExchange, useLive } from "./ExchangeProvider";
import { SETTLE_TEXT } from "./TradePanel";
import CountUp from "@/components/ui/CountUp";

const pnlClass = (x: number | null | undefined) => (x ?? 0) > 0 ? "pnl-up" : (x ?? 0) < 0 ? "pnl-down" : undefined;

export default function PortfolioView() {
  const { mode, ready, user, summary, api, refresh } = useExchange();
  const contracts = useLive<LiveContract[]>(mode === "off" ? null : (a) => a.contracts(), []);
  const positions = useLive<PositionRow[]>(user ? (a) => a.positions() : null, [user?.id]);
  const orders = useLive<OrderRow[]>(user ? (a) => a.openOrders() : null, [user?.id]);
  const fills = useLive<MyFill[]>(user ? (a) => a.myFills(100) : null, [user?.id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (mode === "off") return <p className="note">The exchange isn&apos;t open yet.</p>;
  if (!ready) return <p className="muted">Loading…</p>;
  if (!user) return <p className="note"><Link href="/account/">Sign in</Link> to see your portfolio. Every new account gets $10,000 in paper money.</p>;

  const bySym = new Map((contracts.data ?? []).map((c) => [c.symbol, c]));
  const rows = (positions.data ?? []).map((p) => {
    const c = bySym.get(p.symbol);
    const at = c ? (c.status === "settled" ? c.settlement_date : c.mark) : null;
    const value = c && at && p.qty ? positionValue(p.qty, at, c.listed_on, c.cap) : 0;
    const avg = c ? avgEntry(p.qty, p.cost, c.listed_on, c.cap) : null;
    return { p, c, at, value, avg, unreal: p.qty ? value - p.cost : 0 };
  }).sort((a, b) => Math.abs(b.p.qty) - Math.abs(a.p.qty) || a.p.symbol.localeCompare(b.p.symbol));

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setErr(null);
    try { await fn(); refresh(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }
  const close = (r: (typeof rows)[number]) => act(`close-${r.p.symbol}`, async () => {
    const side = r.p.qty > 0 ? "sell" : "buy";
    const book = await api!.book(r.p.symbol);
    const other = book.filter((l) => l.side !== side).map((l) => l.price).sort();
    const worst = side === "sell" ? other[0] : other.at(-1); // walk the whole book; IOC fills what it can
    if (!worst) throw new Error("Nothing to trade against right now. Use a limit order on the event page.");
    await api!.placeOrder({ symbol: r.p.symbol, side, price: worst, qty: Math.abs(r.p.qty), tif: "ioc" });
  });

  return (
    <>
      <div className="kpis">
        <div className="kpi lead"><span className="k">Total value</span><strong>{summary ? <CountUp as="usd" to={summary.equity} /> : fmtUsd(undefined)}</strong></div>
        <div className="kpi"><span className="k">P&amp;L</span><strong className={pnlClass(summary?.pnl)}>{summary ? <CountUp as="pnl" to={summary.pnl} /> : fmtPnl(undefined)}</strong></div>
        <div className="kpi"><span className="k">Cash</span><strong>{fmtUsd(summary?.cash)}</strong></div>
        <div className="kpi"><span className="k">In open orders</span><strong>{fmtUsd(summary?.reserved)}</strong></div>
        <div className="kpi"><span className="k">Positions at mark</span><strong>{fmtUsd(summary?.positions_value)}</strong></div>
      </div>
      {err && <p className="error">{err}</p>}

      <div className="section-head" style={{ marginTop: 34 }}><div><span className="eyebrow">Positions</span></div></div>
      {rows.length ? (
        <div className="table-scroll panel">
          <table>
            <thead><tr><th>Market</th><th>Position</th><th>Avg price</th><th>Mark</th><th className="num">Value</th><th className="num">P&amp;L</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.p.symbol}>
                  <td className="wrapcell">
                    {r.c ? <Link href={`/e/${r.c.event_id}/`}>{r.c.event_name}</Link> : r.p.symbol}
                    <div><code>{r.p.symbol}</code></div>
                  </td>
                  <td>{fmtQty(r.p.qty)}</td>
                  <td>{r.avg === null ? "—" : fmtDate(fromDays(Math.round(r.avg)))}</td>
                  <td>{fmtDate(r.at)}{r.c?.status === "settled" && <div className="small muted">settled ({SETTLE_TEXT[r.c.settlement_reason ?? ""] ?? ""})</div>}</td>
                  <td className="num">{r.p.qty ? fmtUsd(r.value) : "—"}</td>
                  <td className={`num ${pnlClass(r.unreal + r.p.realized) ?? ""}`}>{fmtPnl(r.unreal + r.p.realized)}</td>
                  <td>{r.p.qty !== 0 && r.c?.status === "open" && r.c.tradeable && (
                    <button className="btn small-btn" disabled={busy !== null} onClick={() => close(r)}>{busy === `close-${r.p.symbol}` ? "Closing…" : <Roll>Close</Roll>}</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="note">No positions yet. Pick a <Link href="/">market</Link> and buy (later) or sell (earlier).</p>}

      <div className="section-head" style={{ marginTop: 34 }}><div><span className="eyebrow">Open orders</span></div></div>
      {(orders.data ?? []).length ? (
        <div className="table-scroll panel">
          <table>
            <thead><tr><th>Market</th><th>Side</th><th>Price</th><th className="num">Filled</th><th className="num">Cash held</th><th>Placed</th><th /></tr></thead>
            <tbody>
              {orders.data!.map((o) => (
                <tr key={o.id}>
                  <td><code>{o.symbol}</code></td>
                  <td><span className={`tri ${o.side === "buy" ? "later" : "earlier"}`} aria-hidden>{o.side === "buy" ? "▲" : "▼"}</span> {o.side === "buy" ? "Buy · later" : "Sell · earlier"}</td>
                  <td>{fmtDate(o.price)}</td>
                  <td className="num">{o.qty - o.remaining} / {o.qty}</td>
                  <td className="num">{fmtUsd(o.reserved)}</td>
                  <td className="small muted">{fmtTimestamp(o.created_at)}</td>
                  <td><button className="btn small-btn" disabled={busy !== null} onClick={() => act(`cancel-${o.id}`, () => api!.cancelOrder(o.id))}><Roll>Cancel</Roll></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="muted small">No open orders.</p>}

      <div className="section-head" style={{ marginTop: 34 }}><div><span className="eyebrow">Trade history</span></div></div>
      {(fills.data ?? []).length ? (
        <div className="table-scroll panel">
          <table>
            <thead><tr><th>Time</th><th>Market</th><th>Side</th><th className="num">Contracts</th><th>Price</th></tr></thead>
            <tbody>
              {fills.data!.map((f) => (
                <tr key={f.id}>
                  <td className="small">{fmtTimestamp(f.created_at)}</td>
                  <td><code>{f.symbol}</code></td>
                  <td><span className={`tri ${f.side === "buy" ? "later" : "earlier"}`} aria-hidden>{f.side === "buy" ? "▲" : "▼"}</span> {f.side === "buy" ? "Buy · later" : "Sell · earlier"}</td>
                  <td className="num">{f.qty}</td>
                  <td>{fmtDate(f.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="muted small">No trades yet.</p>}
    </>
  );
}
