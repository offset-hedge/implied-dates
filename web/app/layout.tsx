import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import AccountChip from "@/components/exchange/AccountChip";
import ExchangeProvider from "@/components/exchange/ExchangeProvider";
import { loadCurrent, loadLocalSeed } from "@/lib/data";
import { EXCHANGE_MODE } from "@/lib/exchange/config";
import { fmtTimestamp } from "@/lib/format";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const DESCRIPTION = "When will it happen? Market-implied dates from Kalshi and Polymarket timing ladders, and a paper exchange to trade them.";

export const metadata: Metadata = {
  metadataBase: new URL(`${SITE_URL}/`),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: DESCRIPTION,
  openGraph: { siteName: SITE_NAME, title: SITE_NAME, description: DESCRIPTION, url: `${SITE_URL}/`, type: "website" },
  twitter: { card: "summary", title: SITE_NAME, description: DESCRIPTION },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const generated = loadCurrent().generated_at;
  const seed = EXCHANGE_MODE === "local" ? loadLocalSeed() : null;
  return (
    <html lang="en">
      <body>
        <ExchangeProvider seed={seed}>
          <header className="site">
            <div className="wrap">
              <Link href="/" className="brand"><span className="brand-mark" aria-hidden>◷</span>Implied Dates</Link>
              <nav aria-label="Main">
                <Link href="/">Markets</Link>
                <Link href="/leaderboard/">Leaderboard</Link>
                <Link href="/portfolio/">Portfolio</Link>
                <Link href="/methodology/">How it works</Link>
              </nav>
              <div className="header-end"><AccountChip /></div>
            </div>
          </header>
          {EXCHANGE_MODE === "local" && <div className="devbar">Local development exchange: data lives in this browser only.</div>}
          <main className="wrap">{children}</main>
          <footer className="site">
            <div className="wrap">
              <p><strong>Paper trading only: no real money, no deposits or withdrawals, no prizes. Not investment advice.</strong></p>
              <p>
                Not affiliated with Kalshi or Polymarket. Prices are derived from their public APIs, subject to their terms,
                updated once a day, and may be delayed or wrong. Data as of {fmtTimestamp(generated)}.
              </p>
            </div>
          </footer>
        </ExchangeProvider>
      </body>
    </html>
  );
}
