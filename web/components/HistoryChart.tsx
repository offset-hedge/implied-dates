"use client";

import { useMemo, useState } from "react";
import { useWidth } from "./useWidth";
import { dateTicks } from "@/lib/ticks";
import { fmtShort, fromDays } from "@/lib/format";

/** One day: x is the run (observation) date; y values are dates. null = past the cap. */
export type HistPoint = {
  day: number;
  implied: number | null;
  median: number | null;
  p25?: number | null;
  p75?: number | null;
  cap?: number | null;
};

const H = 260;
const M = { top: 14, right: 18, bottom: 30, left: 92 };
const SERIES = [
  { k: "implied" as const, label: "Implied date", color: "var(--series-1)" },
  { k: "median" as const, label: "Median", color: "var(--series-2)" },
];
const MAX_DOTS = 30; // more runs than this: line only, dot on hover

/**
 * The implied date over time. Optional layers: the middle 50% band (P25 to
 * P75, clipped at the cap when P75 is past it), the date the event actually
 * happened (a dashed level line), and where live runs start after a
 * reconstructed stretch.
 */
export default function HistoryChart({
  points, band = false, outcome = null, liveFrom = null,
}: {
  points: HistPoint[];
  band?: boolean;
  outcome?: { day: number; label: string } | null;
  liveFrom?: number | null;
}) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const iw = W - M.left - M.right, ih = H - M.top - M.bottom;

  const xs = points.map((p) => p.day);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x1 - x0 < 6) { x0 -= 3; x1 += 3; }
  const vals = points.flatMap((p) => [p.implied, p.median, ...(band ? [p.p25 ?? null, p.p75 ?? p.cap ?? null] : [])])
    .filter((v): v is number => v !== null && v !== undefined);
  if (outcome) vals.push(outcome.day);
  let y0 = Math.min(...vals), y1 = Math.max(...vals);
  const pad = Math.max(20, (y1 - y0) * 0.12);
  y0 -= pad; y1 += pad;

  const x = (d: number) => M.left + ((d - x0) / (x1 - x0)) * iw;
  const y = (d: number) => M.top + (1 - (d - y0) / (y1 - y0)) * ih;
  const maxX = Math.max(2, Math.floor(iw / 90));
  const xt = useMemo(() => points.length <= maxX
    ? points.map((p) => ({ day: p.day, label: fmtShort(fromDays(p.day)) }))
    : dateTicks(x0, x1, maxX), [points, x0, x1, maxX]);
  const yt = useMemo(() => dateTicks(y0, y1, 5, true), [y0, y1]);

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const day = x0 + ((e.clientX - r.left - M.left) / iw) * (x1 - x0);
    let lo = 0, hi = points.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (points[mid].day < day) lo = mid + 1; else hi = mid; }
    const best = lo > 0 && Math.abs(points[lo - 1].day - day) < Math.abs(points[lo].day - day) ? lo - 1 : lo;
    setHover(best);
  }
  function onKey(e: React.KeyboardEvent<SVGSVGElement>) {
    if (e.key === "ArrowRight") { setHover((h) => Math.min(points.length - 1, (h ?? -1) + 1)); e.preventDefault(); }
    if (e.key === "ArrowLeft") { setHover((h) => Math.max(0, (h ?? points.length) - 1)); e.preventDefault(); }
  }

  function path(k: "implied" | "median") {
    let d = "", pen = false, prev = -Infinity;
    for (const p of points) {
      const v = p[k];
      if (v === null || p.day - prev > 7) pen = false; // break the line over gaps in the history
      prev = p.day;
      if (v === null) continue;
      d += `${pen ? "L" : "M"}${x(p.day).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  }
  const bandPaths = useMemo(() => {
    if (!band) return [];
    const runs: HistPoint[][] = [];
    let cur: HistPoint[] = [], prev = -Infinity;
    for (const p of points) {
      const top = p.p75 ?? p.cap ?? null;
      if (p.p25 == null || top == null || p.day - prev > 7) { if (cur.length) runs.push(cur); cur = []; }
      if (p.p25 != null && top != null) cur.push(p);
      prev = p.day;
    }
    if (cur.length) runs.push(cur);
    return runs.map((run) => {
      const up = run.map((p) => `${x(p.day).toFixed(1)},${y((p.p75 ?? p.cap)!).toFixed(1)}`);
      const dn = [...run].reverse().map((p) => `${x(p.day).toFixed(1)},${y(p.p25!).toFixed(1)}`);
      return `M${up.join("L")}L${dn.join("L")}Z`;
    });
  }, [band, points, W, y0, y1]);

  const hp = hover !== null ? points[hover] : null;
  const dots = points.length <= MAX_DOTS;
  const showLive = liveFrom !== null && liveFrom > x0 && liveFrom <= x1;

  return (
    <div className="chart" ref={ref}>
      <div className="legend" aria-hidden>
        {SERIES.map((s) => <span key={s.k}><span className="key" style={{ background: s.color }} />{s.label}</span>)}
        {band && <span><span className="key band-key" />Middle 50%</span>}
        {outcome && <span><span className="key dash-key" />{outcome.label}</span>}
      </div>
      <svg width={W} height={H} tabIndex={0} role="img"
           aria-label={`Implied date and median over time${outcome ? `, with ${outcome.label.toLowerCase()}` : ""} (also in the table below)`}
           onPointerMove={onMove} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)}>
        {yt.map((t) => (
          <g key={t.day}>
            <line x1={M.left} x2={W - M.right} y1={y(t.day)} y2={y(t.day)} stroke="var(--grid)" strokeWidth={1} />
            <text x={M.left - 8} y={y(t.day)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--text-3)">{t.label}</text>
          </g>
        ))}
        <line x1={M.left} x2={W - M.right} y1={H - M.bottom} y2={H - M.bottom} stroke="var(--axis)" strokeWidth={1} />
        {xt.map((t) => (
          <text key={t.day} x={x(t.day)} y={H - M.bottom + 18} textAnchor="middle" fontSize={12} fill="var(--text-3)">{t.label}</text>
        ))}
        {showLive && (
          <g>
            <line x1={x(liveFrom!)} x2={x(liveFrom!)} y1={M.top} y2={H - M.bottom} stroke="var(--axis)" strokeWidth={1} strokeDasharray="3 4" />
            <text x={x(liveFrom!) - 6} y={M.top + 10} textAnchor="end" fontSize={11} fill="var(--text-3)">Reconstructed</text>
            {W - M.right - x(liveFrom!) > 34 && <text x={x(liveFrom!) + 6} y={M.top + 10} fontSize={11} fill="var(--text-3)">Live</text>}
          </g>
        )}
        {bandPaths.map((d, i) => <path key={i} d={d} fill="var(--series-1)" opacity={0.13} />)}
        {outcome && (
          <line x1={M.left} x2={W - M.right} y1={y(outcome.day)} y2={y(outcome.day)} stroke="var(--text)" strokeWidth={1.5} strokeDasharray="6 5" opacity={0.75} />
        )}
        {SERIES.map((s) => <path key={s.k} d={path(s.k)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {dots && SERIES.map((s) => points.map((p) => p[s.k] === null ? null : (
          <circle key={`${s.k}-${p.day}`} cx={x(p.day)} cy={y(p[s.k]!)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
        )))}
        {hp && <line x1={x(hp.day)} x2={x(hp.day)} y1={M.top} y2={H - M.bottom} stroke="var(--text-2)" strokeWidth={1} opacity={0.5} />}
        {hp && !dots && SERIES.map((s) => hp[s.k] === null ? null : (
          <circle key={`h-${s.k}`} cx={x(hp.day)} cy={y(hp[s.k]!)} r={4.5} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
        ))}
      </svg>
      {hp && (
        <div className="tooltip" style={{ top: 30, ...(x(hp.day) > W / 2 ? { right: W - x(hp.day) + 12 } : { left: x(hp.day) + 12 }) }}>
          <div className="t-date">{showLive && hp.day < liveFrom! ? "Reconstructed" : "Run"} · {fmtShort(fromDays(hp.day), true)}</div>
          {SERIES.map((s) => (
            <div className="row" key={s.k}>
              <span className="key" style={{ background: s.color }} />
              <strong>{hp[s.k] === null ? "after cap" : fmtShort(fromDays(hp[s.k]!), true)}</strong>
              <span className="lbl">{s.label}</span>
            </div>
          ))}
          {band && hp.p25 != null && (
            <div className="row">
              <span className="key band-key" />
              <strong>{fmtShort(fromDays(hp.p25), true)} – {hp.p75 != null ? fmtShort(fromDays(hp.p75), true) : "after cap"}</strong>
              <span className="lbl">Middle 50%</span>
            </div>
          )}
          {outcome && (
            <div className="row">
              <span className="key dash-key" />
              <strong>{fmtShort(fromDays(outcome.day), true)}</strong>
              <span className="lbl">{outcome.label}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
