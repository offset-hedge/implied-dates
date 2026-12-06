// Build-time data access. Runs only on the server during `next build`.
import fs from "node:fs";
import path from "node:path";
import type { BacktestEvent, BacktestIndex, Current, HistoryRecord } from "./types";

const DATA_DIR = process.env.IMPLIED_DATES_DATA ?? path.join(process.cwd(), "..", "data");

export function loadCurrent(): Current {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, "current.json"), "utf8"));
}

export function loadHistory(id: string): HistoryRecord[] {
  const p = path.join(DATA_DIR, "history", `${id}.json`);
  if (!fs.existsSync(p)) return [];
  const recs: (HistoryRecord & { points?: unknown })[] = JSON.parse(fs.readFileSync(p, "utf8"));
  return recs.map(({ points: _points, ...r }) => r); // the page doesn't need per-point history
}

/** The backtest (data/backtest/), or null if it hasn't been built. */
export function loadBacktest(): BacktestIndex | null {
  const p = path.join(DATA_DIR, "backtest", "index.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null;
}

export function loadBacktestEvent(id: string): BacktestEvent {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, "backtest", "events", `${id}.json`), "utf8"));
}
