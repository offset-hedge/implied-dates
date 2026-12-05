import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { loadCurrent } from "@/lib/data";
import { fmtTimestamp } from "@/lib/format";

export const metadata: Metadata = {
  title: { default: "Implied Dates", template: "%s · Implied Dates" },
  description: "Market-implied dates of upcoming events, from Kalshi and Polymarket timing ladders. Private research copy.",
  robots: { index: false, follow: false }, // private, local-only viewer
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const generated = loadCurrent().generated_at;
  return (
    <html lang="en">
      <body>
        <header className="site">
          <div className="wrap">
            <Link href="/" className="brand">Implied Dates</Link>
            <nav>
              <Link href="/">Events</Link>
              <Link href="/methodology/">Methodology</Link>
            </nav>
            <span className="private">Private copy · local only</span>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="site">
          <div className="wrap">
            <p><strong>Not investment advice. Not affiliated with Kalshi or Polymarket. Data may be delayed or wrong.</strong></p>
            <p>
              Market data from the public APIs of <a href="https://kalshi.com">Kalshi</a> and{" "}
              <a href="https://polymarket.com">Polymarket</a>. Private research copy, not for redistribution.
            </p>
            <p>Data as of {fmtTimestamp(generated)}.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
