import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import "./globals.css";
import ExchangeProvider from "@/components/exchange/ExchangeProvider";
import BrandMark from "@/components/ui/BrandMark";
import SiteBackground from "@/components/ui/SiteBackground";
import SiteHeader from "@/components/ui/SiteHeader";
import { loadCurrent, loadLocalSeed } from "@/lib/data";
import { EXCHANGE_MODE } from "@/lib/exchange/config";
import { fmtTimestamp } from "@/lib/format";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// The offset-hedge.com type: Newsreader for display, Inter for text, Geist for
// interface text and Geist Mono for symbols. Self-hosted Latin variable fonts
// (SIL OFL 1.1; licences beside the files in app/fonts/).
const newsreader = localFont({ src: "./fonts/newsreader-latin.woff2", weight: "200 800", variable: "--font-serif", display: "swap" });
const inter = localFont({ src: "./fonts/inter-latin.woff2", weight: "100 900", variable: "--font-sans", display: "swap" });
const geist = localFont({ src: "./fonts/geist-latin.woff2", weight: "100 900", variable: "--font-ui", display: "swap" });
const geistMono = localFont({ src: "./fonts/geist-mono-latin.woff2", weight: "100 900", variable: "--font-mono", display: "swap", preload: false });

const DESCRIPTION = "When will it happen? Market-implied dates from Kalshi and Polymarket timing ladders, and a paper exchange to trade them.";

export const metadata: Metadata = {
  metadataBase: new URL(`${SITE_URL}/`),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: DESCRIPTION,
  openGraph: { siteName: SITE_NAME, title: SITE_NAME, description: DESCRIPTION, url: `${SITE_URL}/`, type: "website" },
  twitter: { card: "summary", title: SITE_NAME, description: DESCRIPTION },
};

export const viewport: Viewport = { themeColor: "#070b0a", colorScheme: "dark" };

const FOOT_NAV = [
  { href: "/", label: "Markets" },
  { href: "/leaderboard/", label: "Leaderboard" },
  { href: "/portfolio/", label: "Portfolio" },
  { href: "/account/", label: "Account" },
  { href: "/methodology/", label: "How it works" },
  { href: "/methodology/#exchange", label: "Exchange rules" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const generated = loadCurrent().generated_at;
  const seed = EXCHANGE_MODE === "local" ? loadLocalSeed() : null;
  return (
    <html lang="en" className={`${newsreader.variable} ${inter.variable} ${geist.variable} ${geistMono.variable}`}>
      <body>
        <SiteBackground />
        <a className="skip-link" href="#main">Skip to content</a>
        <ExchangeProvider seed={seed}>
          <SiteHeader />
          {EXCHANGE_MODE === "local" && <div className="devbar">Local development exchange: data lives in this browser only.</div>}
          <main id="main" className="wrap">{children}</main>
          <footer className="site-footer">
            <div className="wrap footer-grid">
              <div className="footer-brand">
                <Link href="/" className="wordmark"><BrandMark />Implied Dates</Link>
                <p>When the market thinks it will happen, read off Kalshi and Polymarket timing ladders once a day.</p>
              </div>
              <nav className="footer-nav" aria-label="Footer">
                <span className="menu-group-title">Site</span>
                <ul>{FOOT_NAV.map((n) => <li key={n.href}><Link href={n.href}>{n.label}</Link></li>)}</ul>
              </nav>
              <div className="footer-legal">
                <p><strong>Paper trading only:</strong> no real money, no deposits or withdrawals, no prizes. Not investment advice.</p>
                <p>
                  Not affiliated with Kalshi or Polymarket. Prices are derived from their public APIs, subject to their terms,
                  updated once a day, and may be delayed or wrong.
                </p>
                <p className="mono-note">Data as of {fmtTimestamp(generated)}</p>
              </div>
            </div>
          </footer>
        </ExchangeProvider>
      </body>
    </html>
  );
}
