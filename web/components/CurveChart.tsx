"use client";

import { useMemo, useState } from "react";
import { useWidth } from "./useWidth";
import { dateTicks } from "@/lib/ticks";
import { fmtShort, fromDays, pct } from "@/lib/format";

export type CurveSeries = {
  key: string;
  label: string;
  color: string;
  cap: number; // day number of the last deadline
  curve: [number, number][]; // (day, B) including the (today, 0) anchor
  points: { day: number; b: number; label: string }[];
};

type Props = { series: CurveSeries[]; today: number; implied?: number | null; median?: number | null };

const H = 300;
const M = { top: 30, right: 18, bottom: 30, left: 46 };

function interp(curve: [number, number][], day: number): number | null {
  if (!curve.length || day < curve[0][0] || day > curve[curve.length - 1][0]) return null;
  for (let i = 1; i < curve.length; i++) {
    const [d0, b0] = curve[i - 1], [d1, b1] = curve[i];
    if (day <= d1) return d1 === d0 ? b1 : b0 + ((b1 - b0) * (day - d0)) / (d1 - d0);
  }
  return curve[curve.length - 1][1];
}

export default function CurveChart({ series, today, implied, median }: Props) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const x1 = Math.max(today + 7, ...series.map((s) => s.cap));
  const iw = W - M.left - M.right, ih = H - M.top - M.bottom;
  const x = (d: number) => M.left + ((d - today) / (x1 - today)) * iw;
  const y = (b: number) => M.top + (1 - b) * ih;
  const ticks = useMemo(() => dateTicks(today, x1, Math.max(3, Math.floor(iw / 90))), [today, x1, iw]);
  // Crosshair snaps to ladder deadlines (where real prices exist).
  const snaps = useMemo(() => [...new Set(series.flatMap((s) => s.points.map((p) => p.day)))].sort((a, b) => a - b), [series]);

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const day = today + ((e.clientX - r.left - M.left) / iw) * (x1 - today);
    let best = 0;
    snaps.forEach((s, i) => { if (Math.abs(s - day) < Math.abs(snaps[best] - day)) best = i; });
    setHover(snaps.length ? best : null);
  }
  function onKey(e: React.KeyboardEvent<SVGSVGElement>) {
    if (!snaps.length) return;
    if (e.key === "ArrowRight") { setHover((h) => Math.min(snaps.length - 1, (h ?? -1) + 1)); e.preventDefault(); }
    if (e.key === "ArrowLeft") { setHover((h) => Math.max(0, (h ?? snaps.length) - 1)); e.preventDefault(); }
    if (e.key === "Escape") setHover(null);
  }

  const hd = hover !== null ? snaps[hover] : null;
  const markers: { d: number; label: string }[] = [];
  if (implied != null && implied >= today && implied <= x1) markers.push({ d: implied, label: "implied" });
  if (median != null && median >= today && median <= x1) markers.push({ d: median, label: "median" });

  return (
    <div className="chart" ref={ref}>
      <div className="legend" aria-hidden>
        {series.map((s) => (
          <span key={s.key}><span className="key" style={{ background: s.color }} />{s.label}</span>
        ))}
        <span>Gray lines: implied date, median</span>
      </div>
      <svg width={W} height={H} tabIndex={0} role="img"
           aria-label={`Probability the event has happened by each date, per venue. ${series.map((s) => `${s.label}: ${pct(s.points.at(-1)?.b)} by ${fmtShort(fromDays(s.cap), true)}`).join("; ")}.`}
           onPointerMove={onMove} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((b) => (
          <g key={b}>
            <line x1={M.left} x2={W - M.right} y1={y(b)} y2={y(b)} stroke={b === 0 ? "var(--axis)" : "var(--grid)"} strokeWidth={1} />
            <text x={M.left - 8} y={y(b)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--text-secondary)">{Math.round(b * 100)}%</text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t.day} x={x(t.day)} y={H - M.bottom + 18} textAnchor="middle" fontSize={12} fill="var(--text-secondary)">{t.label}</text>
        ))}
        {markers.sort((a, b) => a.d - b.d).map((m, i) => {
          // Two close lines: label the left one leftward and the right one rightward, same row.
          const other = markers[1 - i];
          const close = markers.length === 2 && Math.abs(x(other.d) - x(m.d)) < 70;
          const px = x(m.d);
          let anchor: "start" | "middle" | "end" = close ? (i === 0 ? "end" : "start") : "middle";
          if (!close && px > W - M.right - 30) anchor = "end";
          if (!close && px < M.left + 30) anchor = "start";
          const dx = anchor === "end" ? -4 : anchor === "start" ? 4 : 0;
          return (
            <g key={m.label}>
              <line x1={px} x2={px} y1={M.top - 16} y2={H - M.bottom} stroke="var(--text-secondary)" strokeWidth={1} />
              <text x={px + dx} y={M.top - 8} textAnchor={anchor} fontSize={12} fill="var(--text-secondary)">{m.label}</text>
            </g>
          );
        })}
        {series.map((s) => (
          <path key={s.key} d={s.curve.map(([d, b], i) => `${i ? "L" : "M"}${x(d).toFixed(1)},${y(b).toFixed(1)}`).join("")}
                fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {series.map((s) => s.points.map((p) => (
          <circle key={`${s.key}-${p.day}`} cx={x(p.day)} cy={y(p.b)} r={4} fill={s.color} stroke="var(--surface-1)" strokeWidth={2} />
        )))}
        {hd !== null && <line x1={x(hd)} x2={x(hd)} y1={M.top} y2={H - M.bottom} stroke="var(--text-primary)" strokeWidth={1} opacity={0.5} />}
      </svg>
      {hd !== null && (
        <div className="tooltip" style={{ top: 40, ...(x(hd) > W / 2 ? { right: W - x(hd) + 12 } : { left: x(hd) + 12 }) }}>
          <div className="t-date">By end of {fmtShort(fromDays(hd), true)}</div>
          {series.map((s) => {
            const v = interp(s.curve, hd);
            const exact = s.points.find((p) => p.day === hd);
            return (
              <div className="row" key={s.key}>
                <span className="key" style={{ background: s.color }} />
                <strong>{v === null ? "—" : pct(v)}</strong>
                <span className="lbl">{s.label}{v === null ? " (past its last date)" : exact ? "" : " (interpolated)"}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
