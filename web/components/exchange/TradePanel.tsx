"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MAX_ORDER_QTY, errorText } from "@/lib/exchange/config";
import type { BookLevel, LiveContract, PositionRow, Side } from "@/lib/exchange/types";
import { fmtDate, fromDays, toDays } from "@/lib/format";
import { avgEntry, fmtPnl, fmtQty, fmtUsd, positionValue, unitCost } from "@/lib/money";
import type { Contract } from "@/lib/types";
import Roll from "@/components/ui/Roll";
import { useExchange, useLive } from "./ExchangeProvider";

export const SETTLE_TEXT: Record<string, string> = {
  cap_reached: "cap reached",
  event_resolved: "event happened",
  event_date_reviewed: "event date reviewed",
};

type Walk = { filled: number; avg: number | null; worst: string | null };

/** Walk the other side of the book: what `qty` would fill now, and the worst price needed. */
function walk(levels: BookLevel[], side: Side, qty: number, limit: string | null): Walk {
  const other = levels
    .filter((l) => l.side !== side && (limit === null || (side === "buy" ? l.price <= limit : l.price >= limit)))
    .sort((a, b) => (side === "buy" ? a.price.localeCompare(b.price) : b.price.localeCompare(a.price)));
  let left = qty, sum = 0, worst: string | null = null;
  for (const l of other) {
    if (left <= 0) break;
    const f = Math.min(left, l.qty);
    sum += f * toDays(l.price);
    left -= f;
    worst = l.price;
  }
  const filled = qty - left;
  return { filled, avg: filled ? sum / filled : null, worst };
}

export default function TradePanel({ contract: sc, eventName }: { contract: Contract; eventName: string }) {
  const { mode, api, ready, user, summary, refresh, error } = useExchange();
  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<"market" | "limit">("market");
  const [qty, setQty] = useState(10);
  const [limit, setLimit] = useState<string>(sc.mark ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("side");
    if (s === "sell" || s === "buy") setSide(s);
  }, []);

  const live = useLive<LiveContract | null>(mode === "off" ? null : (a) => a.contracts().then((cs) => cs.find((c) => c.symbol === sc.symbol) ?? null), [sc.symbol]);
  const book = useLive<BookLevel[]>(mode === "off" ? null : (a) => a.book(sc.symbol), [sc.symbol], 10_000);
  const pos = useLive<PositionRow | null>(mode === "off" || !user ? null : (a) => a.positions().then((ps) => ps.find((p) => p.symbol === sc.symbol) ?? null), [sc.symbol, user?.id]);

  const c = live.data;
  const listedOn = c?.listed_on ?? sc.listed_on;
  const cap = c?.cap ?? sc.cap;
  const settled = (c?.status ?? sc.status) === "settled";
  const tradeable = mode !== "off" && !settled && (c ? c.tradeable : sc.tradeable);
  const levels = book.data ?? [];
  const bestAsk = levels.filter((l) => l.side === "sell").map((l) => l.price).sort()[0] ?? (mode === "off" ? sc.buy : null);
  const bestBid = levels.filter((l) => l.side === "buy").map((l) => l.price).sort().at(-1) ?? (mode === "off" ? sc.sell : null);

  const preview = useMemo(() => {
    const w = walk(levels, side, qty, type === "limit" ? limit || null : null);
    const position = pos.data?.qty ?? 0;
    const closable = Math.max(0, side === "buy" ? -position : position);
    const opening = Math.max(0, qty - closable);
    const priceForCost = type === "limit" ? limit : w.worst;
    const reserve = priceForCost ? unitCost(side, priceForCost, listedOn, cap) * opening : null;
    const avg = w.avg !== null ? fromDays(Math.round(w.avg)) : null;
    return { ...w, avgDate: avg, opening, reserve };
  }, [levels, side, qty, type, limit, pos.data, listedOn, cap]);

  async function submit() {
    if (!api) return;
    setBusy(true);
    setMsg(null);
    try {
      const price = type === "limit" ? limit : preview.worst;
      if (!price) throw new Error("Nothing to trade against right now. Use a limit order.");
      const r = await api.placeOrder({ symbol: sc.symbol, side, price, qty, tif: type === "market" ? "ioc" : "gtc" });
      const verb = side === "buy" ? "Bought" : "Sold";
      setMsg({
        ok: true,
        text: r.filled
          ? `${verb} ${r.filled} at ${fmtDate(r.avg_price)}${r.remaining && type === "limit" ? `; ${r.remaining} resting at ${fmtDate(price)}` : ""}.`
          : `Order placed: ${qty} at ${fmtDate(price)}, resting in the book.`,
      });
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  const p = pos.data;
  const markAt = settled ? (c?.settlement_date ?? sc.settlement_date) : (c?.mark ?? sc.mark);
  const avg = p ? avgEntry(p.qty, p.cost, listedOn, cap) : null;
  const unreal = p && p.qty && markAt ? positionValue(p.qty, markAt, listedOn, cap) - p.cost : 0;
  const perDay = side === "buy" ? "after" : "before";

  return (
    <section className="panel trade" aria-labelledby="trade-h">
      <div className="panel-head">
        <h2 id="trade-h">Trade.</h2>
        <code className="symbol">{sc.symbol}</code>
      </div>

      {settled ? (
        <p className="settled">
          Settled at <strong>{fmtDate(c?.settlement_date ?? sc.settlement_date)}</strong>
          {" "}({SETTLE_TEXT[(c?.settlement_reason ?? sc.settlement_reason) ?? ""] ?? "settled"}). Trading is closed.
        </p>
      ) : (
        <>
          <div className="seg" role="tablist" aria-label="Side">
            <button role="tab" aria-selected={side === "buy"} className={`later${side === "buy" ? " on" : ""}`} onClick={() => setSide("buy")}>
              <span className="tri later" aria-hidden>▲</span> Buy Later
              <span className="seg-px">{fmtDate(bestAsk)}</span>
            </button>
            <button role="tab" aria-selected={side === "sell"} className={`earlier${side === "sell" ? " on" : ""}`} onClick={() => setSide("sell")}>
              <span className="tri earlier" aria-hidden>▼</span> Sell Earlier
              <span className="seg-px">{fmtDate(bestBid)}</span>
            </button>
          </div>
          <p className="hint">
            {side === "buy"
              ? <>Buy if you think {eventName} happens <strong>after</strong> the price date (or not by {fmtDate(cap)}).</>
              : <>Sell if you think {eventName} happens <strong>before</strong> the price date.</>}
          </p>

          {mode === "off" ? (
            <p className="note">The exchange isn&apos;t open yet. These are today&apos;s quotes from the venue prices.</p>
          ) : (
            <>
              <div className="field-row">
                <div className="pill-toggle" role="radiogroup" aria-label="Order type">
                  {(["market", "limit"] as const).map((t) => (
                    <button key={t} role="radio" aria-checked={type === t} className={type === t ? "on" : ""} onClick={() => setType(t)}>
                      {t === "market" ? "Market" : "Limit"}
                    </button>
                  ))}
                </div>
              </div>
              {type === "limit" && (
                <label className="field">
                  <span>Price (date)</span>
                  <input type="date" value={limit} min={listedOn} max={cap} onChange={(e) => setLimit(e.target.value)} />
                </label>
              )}
              <label className="field">
                <span>Contracts</span>
                <input type="number" inputMode="numeric" min={1} max={MAX_ORDER_QTY} value={qty}
                  onChange={(e) => setQty(Math.max(1, Math.min(MAX_ORDER_QTY, Math.floor(Number(e.target.value) || 1))))} />
              </label>

              <dl className="summary">
                <div><dt>{type === "market" ? "Avg price" : "Fills now"}</dt>
                  <dd>{type === "market"
                    ? (preview.avgDate ? fmtDate(preview.avgDate) : "—")
                    : `${preview.filled} of ${qty}${preview.filled ? ` · avg ${fmtDate(preview.avgDate)}` : ""}`}</dd></div>
                {type === "market" && preview.filled < qty && (
                  <div><dt>Available</dt><dd>{preview.filled} now; the rest is cancelled</dd></div>
                )}
                <div><dt>Cash needed</dt><dd>{preview.opening ? fmtUsd(preview.reserve) : "$0 (closes your position)"}</dd></div>
                <div><dt>Payoff</dt><dd>$1 per contract per day {perDay} the price</dd></div>
              </dl>

              {!ready ? (
                <button className="btn primary block" disabled>Loading…</button>
              ) : error ? (
                <p className="error">Exchange unavailable: {error}</p>
              ) : !user ? (
                <Link className="btn primary block" href="/account/"><Roll>Sign In to Trade</Roll></Link>
              ) : (
                <button className="btn primary block" disabled={busy || !tradeable || (type === "limit" && !limit)} onClick={submit}>
                  {!tradeable ? "Trading Paused Today" : busy ? "Placing…" : <Roll>{`${side === "buy" ? "Buy" : "Sell"} ${qty} · ${side === "buy" ? "Later" : "Earlier"}`}</Roll>}
                </button>
              )}
              {msg && <p className={msg.ok ? "ok" : "error"} role="status">{msg.text}</p>}
              {user && summary && <p className="cash-line">Cash available {fmtUsd(summary.cash)}</p>}
            </>
          )}
        </>
      )}

      {p && (p.qty !== 0 || p.realized !== 0) && (
        <div className="position">
          <div><span className="k">Your position</span><strong>{fmtQty(p.qty)}</strong>{avg !== null && <> at {fmtDate(fromDays(Math.round(avg)))}</>}</div>
          <div><span className="k">P&amp;L</span><strong className={unreal + p.realized > 0 ? "pnl-up" : unreal + p.realized < 0 ? "pnl-down" : undefined}>{fmtPnl(unreal + p.realized)}</strong></div>
          <Link href="/portfolio/" className="small">Portfolio →</Link>
        </div>
      )}

      <p className="fine">
        Paper money only: no deposits, no withdrawals, no prizes. Settles at the date the event happens, or {fmtDate(cap)} if later.
        {" "}<Link href="/methodology/#exchange">Rules</Link>
      </p>
    </section>
  );
}
