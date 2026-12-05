"use client";

import { useMemo, useState } from "react";
import { useWidth } from "./useWidth";
import { dateTicks } from "@/lib/ticks";
import { fmtShort, fromDays } from "@/lib/format";

export type HistPoint = { day: number; implied: number | null; median: number | null };

const H = 240;
const M = { top: 12, right: 18, bottom: 30, left: 92 };
const SERIES = [
  { k: "implied" as const, label: "Implied date", color: "var(--series-1)" },
  { k: "median" as const, label: "Median", color: "var(--series-2)" },
];

export default function HistoryChart({ points }: { points: HistPoint[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const iw = W - M.left - M.right, ih = H - M.top - M.bottom;

  const xs = points.map((p) => p.day);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x1 - x0 < 6) { x0 -= 3; x1 += 3; }
  const vals = points.flatMap((p) => [p.implied, p.median]).filter((v): v is number => v !== null);
  let y0 = Math.min(...vals), y1 = Math.max(...vals);
  const pad = Math.max(20, (y1 - y0) * 0.15);
  y0 -= pad; y1 += pad;

  const x = (d: number) => M.left + ((d - x0) / (x1 - x0)) * iw;
  const y = (d: number) => M.top + (1 - (d - y0) / (y1 - y0)) * ih;
  const maxX = Math.max(2, Math.floor(iw / 90));
  // Few runs: tick each run date. Many: clean calendar ticks.
  const xt = useMemo(() => points.length <= maxX
    ? points.map((p) => ({ day: p.day, label: fmtShort(fromDays(p.day)) }))
    : dateTicks(x0, x1, maxX), [points, x0, x1, maxX]);
  const yt = useMemo(() => dateTicks(y0, y1, 5, true), [y0, y1]);

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const day = x0 + ((e.clientX - r.left - M.left) / iw) * (x1 - x0);
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(p.day - day) < Math.abs(points[best].day - day)) best = i; });
    setHover(best);
  }
  function onKey(e: React.KeyboardEvent<SVGSVGElement>) {
    if (e.key === "ArrowRight") { setHover((h) => Math.min(points.length - 1, (h ?? -1) + 1)); e.preventDefault(); }
    if (e.key === "ArrowLeft") { setHover((h) => Math.max(0, (h ?? points.length) - 1)); e.preventDefault(); }
  }

  function path(k: "implied" | "median") {
    let d = "", pen = false;
    for (const p of points) {
      const v = p[k];
      if (v === null) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${x(p.day).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  }
  const hp = hover !== null ? points[hover] : null;

  return (
    <div className="chart" ref={ref}>
      <div className="legend" aria-hidden>
        {SERIES.map((s) => <span key={s.k}><span className="key" style={{ background: s.color }} />{s.label}</span>)}
      </div>
      <svg width={W} height={H} tabIndex={0} role="img" aria-label="Implied date and median over time (also in the history table below)"
           onPointerMove={onMove} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)}>
        {yt.map((t) => (
          <g key={t.day}>
            <line x1={M.left} x2={W - M.right} y1={y(t.day)} y2={y(t.day)} stroke="var(--grid)" strokeWidth={1} />
            <text x={M.left - 8} y={y(t.day)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--text-secondary)">{t.label}</text>
          </g>
        ))}
        <line x1={M.left} x2={W - M.right} y1={H - M.bottom} y2={H - M.bottom} stroke="var(--axis)" strokeWidth={1} />
        {xt.map((t) => (
          <text key={t.day} x={x(t.day)} y={H - M.bottom + 18} textAnchor="middle" fontSize={12} fill="var(--text-secondary)">{t.label}</text>
        ))}
        {SERIES.map((s) => <path key={s.k} d={path(s.k)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {SERIES.map((s) => points.map((p) => p[s.k] === null ? null : (
          <circle key={`${s.k}-${p.day}`} cx={x(p.day)} cy={y(p[s.k]!)} r={4} fill={s.color} stroke="var(--surface-1)" strokeWidth={2} />
        )))}
        {hp && <line x1={x(hp.day)} x2={x(hp.day)} y1={M.top} y2={H - M.bottom} stroke="var(--text-primary)" strokeWidth={1} opacity={0.5} />}
      </svg>
      {hp && (
        <div className="tooltip" style={{ top: 30, ...(x(hp.day) > W / 2 ? { right: W - x(hp.day) + 12 } : { left: x(hp.day) + 12 }) }}>
          <div className="t-date">Run of {fmtShort(fromDays(hp.day), true)}</div>
          {SERIES.map((s) => (
            <div className="row" key={s.k}>
              <span className="key" style={{ background: s.color }} />
              <strong>{hp[s.k] === null ? "after cap" : fmtShort(fromDays(hp[s.k]!), true)}</strong>
              <span className="lbl">{s.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
