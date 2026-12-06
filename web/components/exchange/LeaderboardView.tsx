"use client";

import Link from "next/link";
import { STARTING_CASH } from "@/lib/exchange/config";
import type { LeaderRow } from "@/lib/exchange/types";
import { fmtPnl, fmtUsd } from "@/lib/money";
import { useExchange, useLive } from "./ExchangeProvider";

const fmtPct = (x: number) => { const v = (100 * x).toFixed(1); return x > 0 ? `+${v}%` : x < 0 ? `−${v.slice(1)}%` : "0%"; };

export default function LeaderboardView() {
  const { mode, ready, summary } = useExchange();
  const lb = useLive<LeaderRow[]>(mode === "off" ? null : (a) => a.leaderboard(100), [], 30_000);
  if (mode === "off") return <p className="note">The exchange isn&apos;t open yet.</p>;
  if (!ready || lb.data === null) return <p className="muted">{lb.err ? `Couldn't load the leaderboard: ${lb.err}` : "Loading…"}</p>;
  if (!lb.data.length) return <p className="note">No trades yet. <Link href="/">Make the first one</Link>.</p>;
  return (
    <div className="table-scroll panel">
      <table>
        <thead><tr><th className="num">#</th><th>Trader</th><th className="num">P&amp;L</th><th className="num">Return</th><th className="num">Total value</th><th className="num">Trades</th></tr></thead>
        <tbody>
          {lb.data.map((r) => (
            <tr key={r.display_name} className={summary?.display_name === r.display_name ? "me" : undefined}>
              <td className="num"><span className={`rank${r.rank <= 3 ? " top" : ""}`}>{String(r.rank).padStart(2, "0")}</span></td>
              <td className="strong">{r.display_name}{summary?.display_name === r.display_name && <span className="tag" style={{ marginLeft: 8 }}>You</span>}</td>
              <td className={`num strong ${r.pnl > 0 ? "pnl-up" : r.pnl < 0 ? "pnl-down" : ""}`}>{fmtPnl(r.pnl)}</td>
              <td className="num">{fmtPct(r.pnl / STARTING_CASH)}</td>
              <td className="num">{fmtUsd(r.equity)}</td>
              <td className="num">{r.n_fills}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
