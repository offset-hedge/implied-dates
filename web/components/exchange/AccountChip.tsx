"use client";

import Link from "next/link";
import { fmtPnl, fmtUsd } from "@/lib/money";
import { useExchange } from "./ExchangeProvider";

/** Header: "Sign in", or the signed-in user's equity and P&L. */
export default function AccountChip() {
  const { mode, ready, user, summary } = useExchange();
  if (mode === "off") return null;
  if (!ready) return <span className="chip muted">…</span>;
  if (!user) return <Link href="/account/" className="btn primary small-btn">Sign in</Link>;
  return (
    <Link href="/portfolio/" className="chip" title="Portfolio">
      <span className="chip-k">{summary?.display_name ?? "Account"}</span>
      <strong>{fmtUsd(summary?.equity)}</strong>
      {summary && <span className={summary.pnl >= 0 ? "chip-up" : "chip-down"}>{fmtPnl(summary.pnl)}</span>}
    </Link>
  );
}
