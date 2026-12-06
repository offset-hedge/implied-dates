"use client";

import Link from "next/link";
import Roll from "@/components/ui/Roll";
import { fmtPnl, fmtUsd } from "@/lib/money";
import { useExchange } from "./ExchangeProvider";

/** Header: "Sign In", or the signed-in user's equity and P&L. */
export default function AccountChip() {
  const { mode, ready, user, summary } = useExchange();
  if (mode === "off") return null;
  if (!ready) return <span className="chip muted" aria-label="Loading account">…</span>;
  if (!user) return <Link href="/account/" className="btn primary small-btn"><Roll>Sign In</Roll></Link>;
  return (
    <Link href="/portfolio/" className="chip" title="Portfolio">
      <span className="chip-k">{summary?.display_name ?? "Account"}</span>
      <strong>{fmtUsd(summary?.equity)}</strong>
      {summary && <span className={summary.pnl >= 0 ? "chip-up" : "chip-down"}>{fmtPnl(summary.pnl)}</span>}
    </Link>
  );
}
