import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { loadCurrent } from "@/lib/data";
import { fmtTimestamp } from "@/lib/format";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const DESCRIPTION = "When do prediction markets expect each event? Market-implied dates computed daily from Kalshi and Polymarket timing ladders.";

export const metadata: Metadata = {
  metadataBase: new URL(`${SITE_URL}/`),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: DESCRIPTION,
  openGraph: { siteName: SITE_NAME, title: SITE_NAME, description: DESCRIPTION, url: `${SITE_URL}/`, type: "website" },
  twitter: { card: "summary", title: SITE_NAME, description: DESCRIPTION },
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
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="site">
          <div className="wrap">
            <p><strong>Not investment advice. Not affiliated with Kalshi or Polymarket. Data may be delayed or wrong.</strong></p>
            <p>
              Market data from the public APIs of <a href="https://kalshi.com">Kalshi</a> and{" "}
              <a href="https://polymarket.com">Polymarket</a>, subject to their terms. Updated once a day.
            </p>
            <p>Data as of {fmtTimestamp(generated)}.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
