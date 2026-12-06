"use client";

import { useState } from "react";
import { useWidth } from "./useWidth";
import { horizonLabel } from "@/lib/backtest";
import type { HorizonRow } from "@/lib/types";

const H = 260;
const M = { top: 14, right: 18, bottom: 40, left: 58 };
const SERIES = [
  { k: "mae_days" as const, label: "Market-implied date", color: "var(--series-1)", dash: undefined },
  { k: "baseline_mae_days" as const, label: "No-information guess (halfway to the cap)", color: "var(--text-3)", dash: "5 5" },
];

/** Average miss (days) by how long before the outcome the date was read; ordered horizons, one axis. */
export default function HorizonChart({ rows }: { rows: HorizonRow[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const iw = W - M.left - M.right, ih = H - M.top - M.bottom;
  const n = rows.length;
  const x = (i: number) => M.left + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const maxV = Math.max(10, ...rows.flatMap((r) => [r.mae_days, r.baseline_mae_days]));
  const step = maxV > 300 ? 100 : maxV > 120 ? 50 : maxV > 60 ? 20 : 10;
  const top = Math.ceil(maxV / step) * step;
  const y = (v: number) => M.top + (1 - v / top) * ih;
  const yt = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const hr = hover !== null ? rows[hover] : null;

  return (
    <div className="chart" ref={ref}>
      <div className="legend" aria-hidden>
        {SERIES.map((s) => (
          <span key={s.k}><span className={`key${s.dash ? " dash-key muted-key" : ""}`} style={s.dash ? undefined : { background: s.color }} />{s.label}</span>
        ))}
      </div>
      <svg width={W} height={H} role="img" aria-label="Average error in days by horizon, market against a no-information guess (also in the table below)"
           onPointerLeave={() => setHover(null)}>
        {yt.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--axis)" : "var(--grid)"} strokeWidth={1} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--text-3)">{t}d</text>
          </g>
        ))}
        {rows.map((r, i) => (
          <text key={r.h} x={x(i)} y={H - M.bottom + 18} textAnchor="middle" fontSize={12} fill="var(--text-3)">{horizonLabel(r.h)}</text>
        ))}
        <text x={M.left + iw / 2} y={H - 4} textAnchor="middle" fontSize={12} fill="var(--text-2)">Read this long before the outcome was known</text>
        {hr && <line x1={x(hover!)} x2={x(hover!)} y1={M.top} y2={H - M.bottom} stroke="var(--text-2)" strokeWidth={1} opacity={0.4} />}
        {SERIES.map((s) => (
          <g key={s.k}>
            <path d={rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r[s.k]).toFixed(1)}`).join("")}
                  fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dash} strokeLinejoin="round" />
            {rows.map((r, i) => (
              <circle key={r.h} cx={x(i)} cy={y(r[s.k])} r={hover === i ? 5.5 : 4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
            ))}
          </g>
        ))}
        {rows.map((r, i) => (
          <rect key={r.h} x={x(i) - iw / Math.max(2, n - 1) / 2} y={M.top} width={iw / Math.max(2, n - 1)} height={ih} fill="transparent"
                tabIndex={0} onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                aria-label={`${horizonLabel(r.h)} before: market off by ${r.mae_days} days on average, guess off by ${r.baseline_mae_days}, ${r.n} events`} />
        ))}
      </svg>
      {hr && (
        <div className="tooltip" style={{ top: 30, ...(x(hover!) > W / 2 ? { right: W - x(hover!) + 12 } : { left: x(hover!) + 12 }) }}>
          <div className="t-date">{horizonLabel(hr.h)} before · {hr.n} events</div>
          <div className="row"><span className="key" style={{ background: "var(--series-1)" }} /><strong>{hr.mae_days}d</strong><span className="lbl">market, average miss</span></div>
          <div className="row"><span className="key dash-key muted-key" /><strong>{hr.baseline_mae_days}d</strong><span className="lbl">no-information guess</span></div>
          <div className="row"><strong>{hr.bias_days > 0 ? "+" : ""}{hr.bias_days}d</strong><span className="lbl">bias ({hr.bias_days > 0 ? "too late" : hr.bias_days < 0 ? "too early" : "none"})</span></div>
        </div>
      )}
    </div>
  );
}
