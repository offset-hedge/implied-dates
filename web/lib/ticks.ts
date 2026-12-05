// Clean date ticks for a [d0, d1] range of day numbers (days since epoch, UTC).
import { fromDays, toDays } from "./format";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type Tick = { day: number; label: string };

export function dateTicks(d0: number, d1: number, maxTicks: number, withYear = false): Tick[] {
  const span = d1 - d0;
  if (span <= 75) {
    for (const step of [1, 2, 7, 14, 28]) {
      const n = Math.floor(span / step) + 1;
      if (n <= maxTicks) {
        const out: Tick[] = [];
        let prevYear = 0;
        for (let d = Math.ceil(d0); d <= d1; d += step) {
          const [y, m, dd] = fromDays(d).split("-").map(Number);
          // Show the year on the first tick and wherever it changes.
          out.push({ day: d, label: y !== prevYear && withYear ? `${MON[m - 1]} ${dd}, ${y}` : `${MON[m - 1]} ${dd}` });
          prevYear = y;
        }
        return out;
      }
    }
  }
  const [y0, m0] = fromDays(d0).split("-").map(Number);
  const months: { day: number; y: number; m: number }[] = [];
  for (let y = y0, m = m0; ; m++) {
    if (m > 12) { m = 1; y++; }
    const day = toDays(`${y}-${String(m).padStart(2, "0")}-01`);
    if (day > d1) break;
    if (day >= d0) months.push({ day, y, m });
  }
  for (const step of [1, 2, 3, 6, 12, 24, 60]) {
    const picked = months.filter((x) => ((x.y * 12 + x.m - 1) % step) === 0);
    if (picked.length <= maxTicks) {
      return picked.map((x, i) => ({
        day: x.day,
        label: step >= 12 ? String(x.y) : x.m === 1 || i === 0 ? `${MON[x.m - 1]} ${x.y}` : MON[x.m - 1],
      }));
    }
  }
  return [];
}
