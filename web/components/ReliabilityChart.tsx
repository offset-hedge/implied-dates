"use client";

import { useState } from "react";
import { useWidth } from "./useWidth";
import type { CalBin } from "@/lib/types";
import { pct } from "@/lib/format";

const M = { top: 14, right: 18, bottom: 40, left: 52 };

/**
 * Reliability diagram: ladder probabilities, binned, against how often those
 * markets actually resolved YES. Points on the diagonal are well calibrated;
 * above it, the market was too pessimistic (things happened more often than priced).
 */
export default function ReliabilityChart({ bins }: { bins: CalBin[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = Math.min(380, Math.max(260, W * 0.72));
  const iw = W - M.left - M.right, ih = H - M.top - M.bottom;
  const x = (p: number) => M.left + p * iw;
  const y = (p: number) => M.top + (1 - p) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const line = bins.map((b, i) => `${i ? "L" : "M"}${x(b.mean_forecast).toFixed(1)},${y(b.observed).toFixed(1)}`).join("");
  const hb = hover !== null ? bins[hover] : null;

  return (
    <div className="chart" ref={ref}>
      <div className="legend" aria-hidden>
        <span><span className="key" style={{ background: "var(--series-1)" }} />Ladder probability vs. outcome</span>
        <span><span className="key dash-key" />Perfectly calibrated</span>
      </div>
      <svg width={W} height={H} role="img" aria-label="Calibration: forecast probability against observed frequency (also in the table below)"
           onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--axis)" : "var(--grid)"} strokeWidth={1} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--text-3)">{pct(t)}</text>
            <text x={x(t)} y={H - M.bottom + 18} textAnchor="middle" fontSize={12} fill="var(--text-3)">{pct(t)}</text>
          </g>
        ))}
        <text x={M.left + iw / 2} y={H - 4} textAnchor="middle" fontSize={12} fill="var(--text-2)">Ladder probability (binned)</text>
        <text transform={`translate(12 ${M.top + ih / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fill="var(--text-2)">Share that resolved YES</text>
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="var(--text)" strokeWidth={1.5} strokeDasharray="6 5" opacity={0.55} />
        <path d={line} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" />
        {bins.map((b, i) => (
          <g key={b.lo} onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}
             aria-label={`${pct(b.lo)} to ${pct(b.hi)}: forecast ${pct(b.mean_forecast)}, observed ${pct(b.observed)}, ${b.n} samples`}>
            <circle cx={x(b.mean_forecast)} cy={y(b.observed)} r={16} fill="transparent" />
            <circle cx={x(b.mean_forecast)} cy={y(b.observed)} r={hover === i ? 6.5 : 5} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        ))}
      </svg>
      {hb && (
        <div className="tooltip" style={{ top: Math.max(8, y(hb.observed) - 70), ...(x(hb.mean_forecast) > W / 2 ? { right: W - x(hb.mean_forecast) + 14 } : { left: x(hb.mean_forecast) + 14 }) }}>
          <div className="t-date">Priced {pct(hb.lo)}–{pct(hb.hi)}</div>
          <div className="row"><strong>{pct(hb.mean_forecast)}</strong><span className="lbl">average price</span></div>
          <div className="row"><strong>{pct(hb.observed)}</strong><span className="lbl">resolved YES</span></div>
          <div className="row"><strong>{hb.n.toLocaleString("en-US")}</strong><span className="lbl">weekly samples · {hb.events} events</span></div>
        </div>
      )}
    </div>
  );
}
