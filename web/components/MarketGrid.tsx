"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Delta, QualityBadge } from "./Badges";
import EventTable, { type Row } from "./EventTable";
import { CATEGORY_LABEL } from "@/lib/categories";
import { fmtDate } from "@/lib/format";

export type Card = {
  id: string;
  name: string;
  symbol: string | null;
  category: string;
  big: string; // headline date text
  bigLabel: string; // "Expected" | "Median"
  sub: string;
  delta7: number | null;
  curve: [number, number][]; // (0..1 x, B)
  color: string;
  buy: string | null;
  sell: string | null;
  venueLine: string;
  flags: string[];
  active: boolean;
};

/** The headline probability curve, today to the last deadline (no axes: the event page has the full chart). */
export function Spark({ curve, color }: { curve: [number, number][]; color: string }) {
  if (curve.length < 2) return <div className="spark" />;
  const d = curve.map(([x, b], i) => `${i ? "L" : "M"}${(x * 100).toFixed(2)},${(40 - b * 38).toFixed(2)}`).join("");
  return (
    <svg className="spark" viewBox="0 0 100 42" preserveAspectRatio="none" aria-hidden>
      <line x1="0" x2="100" y1="40" y2="40" stroke="var(--axis)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <path d={`${d}L100,40L0,40Z`} fill={color} opacity="0.1" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export default function MarketGrid({ cards, rows }: { cards: Card[]; rows: Row[] }) {
  const [cat, setCat] = useState("all");
  const [view, setView] = useState<"cards" | "table">("cards");
  const cats = useMemo(() => {
    const n = new Map<string, number>();
    cards.forEach((c) => n.set(c.category, (n.get(c.category) ?? 0) + 1));
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [cards]);
  const shown = cat === "all" ? cards : cards.filter((c) => c.category === cat);
  const ids = new Set(shown.map((c) => c.id));

  return (
    <>
      <div className="toolbar">
        <div className="pills" role="tablist" aria-label="Category">
          <button role="tab" aria-selected={cat === "all"} className={cat === "all" ? "on" : ""} onClick={() => setCat("all")}>All <span>{cards.length}</span></button>
          {cats.map(([k, n]) => (
            <button key={k} role="tab" aria-selected={cat === k} className={cat === k ? "on" : ""} onClick={() => setCat(k)}>
              {CATEGORY_LABEL[k] ?? k} <span>{n}</span>
            </button>
          ))}
        </div>
        <div className="pill-toggle" role="radiogroup" aria-label="View">
          {(["cards", "table"] as const).map((v) => (
            <button key={v} role="radio" aria-checked={view === v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
              {v === "cards" ? "Cards" : "Table"}
            </button>
          ))}
        </div>
      </div>

      {view === "table" ? (
        <EventTable rows={rows.filter((r) => ids.has(r.id))} />
      ) : (
        <div className="cards" key={cat}>
          {shown.map((c, i) => (
            <article key={c.id} className="mcard" style={{ "--i": i } as React.CSSProperties}>
              <Link href={`/e/${c.id}/`} className="mcard-link" aria-label={c.name} />
              <div className="mcard-top">
                <span className="eyebrow">{CATEGORY_LABEL[c.category] ?? c.category}</span>
                {c.delta7 ? <Delta days={c.delta7} /> : c.symbol ? <code>{c.symbol}</code> : null}
              </div>
              <h3>{c.name}</h3>
              <div className="mcard-big">
                <span className="lbl">{c.bigLabel}</span>
                <strong>{c.big}</strong>
              </div>
              <div className="mcard-sub">{c.sub}</div>
              <Spark curve={c.curve} color={c.color} />
              {c.active && c.buy && c.sell ? (
                <div className="quotes">
                  <Link href={`/e/${c.id}/?side=buy`} className="q later"><span><span className="tri later" aria-hidden>▲</span> Buy Later</span><strong>{fmtDate(c.buy)}</strong></Link>
                  <Link href={`/e/${c.id}/?side=sell`} className="q earlier"><span><span className="tri earlier" aria-hidden>▼</span> Sell Earlier</span><strong>{fmtDate(c.sell)}</strong></Link>
                </div>
              ) : <div className="quotes none">Not trading today</div>}
              <div className="mcard-foot">
                <span>{c.venueLine}</span>
                <QualityBadge flags={c.flags} />
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
