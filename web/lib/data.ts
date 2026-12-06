// Build-time data access. Runs only on the server during `next build`.
import fs from "node:fs";
import path from "node:path";
import type { Contract, Current, HistoryRecord } from "./types";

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

export function loadContracts(): Contract[] {
  const p = path.join(DATA_DIR, "contracts.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : [];
}

/** Seed for the local development exchange (NEXT_PUBLIC_EXCHANGE=local): the
 *  Supabase stand-in + migrations, and today's contracts as daily_sync takes them. */
export function loadLocalSeed(): { sql: string[]; payload: unknown } {
  const root = path.join(DATA_DIR, "..", "supabase");
  const migrations = fs.readdirSync(path.join(root, "migrations")).sort().map((f) => path.join(root, "migrations", f));
  const sql = [path.join(root, "tests", "shim.sql"), ...migrations].map((f) => fs.readFileSync(f, "utf8"));
  const doc = loadCurrent();
  const names = new Map(doc.events.map((e) => [e.id, e.name]));
  const contracts = loadContracts().map((c) => ({ ...c, event_name: names.get(c.event_id) ?? c.event_id }));
  return { sql, payload: { today: doc.today, house_size: 50, contracts } };
}
