import type { Metadata } from "next";
import LeaderboardView from "@/components/exchange/LeaderboardView";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const DESCRIPTION = "Paper-trading P&L on market-implied event dates. Every account starts with $10,000 in paper money.";

export const metadata: Metadata = {
  title: "Leaderboard",
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/leaderboard/` },
  openGraph: { siteName: SITE_NAME, title: `Leaderboard · ${SITE_NAME}`, description: DESCRIPTION, url: `${SITE_URL}/leaderboard/` },
};

export default function LeaderboardPage() {
  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Leaderboard<span className="sep">·</span>Paper money</span>
        <h1>Who reads the calendar best.</h1>
        <p className="lede">
          P&amp;L from $10,000 in paper money, with open positions valued at the daily mark (not the last trade, so it
          can&apos;t be pushed around). Traders with at least one fill. Paper money only: no prizes.
        </p>
      </header>
      <LeaderboardView />
    </>
  );
}
