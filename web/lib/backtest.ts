// Shared by server and client components (no hooks).
import { fmtDate } from "./format";
import type { BacktestOutcome } from "./types";

export function horizonLabel(h: number): string {
  if (h === 1) return "1 day";
  if (h < 30) return `${h} days`;
  if (h === 365) return "1 year";
  return `${Math.round(h / 30)} mo`;
}

export function outcomeText(o: BacktestOutcome): string {
  if (o.status === "occurred") return `Happened ${fmtDate(o.date)}`;
  if (o.status === "not_by_cap") return `Not by ${fmtDate(o.cap)}`;
  if (o.status === "conflict") return "Venues disagree";
  return "Still open";
}
