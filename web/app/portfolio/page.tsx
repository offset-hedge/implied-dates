import type { Metadata } from "next";
import PortfolioView from "@/components/exchange/PortfolioView";

export const metadata: Metadata = { title: "Portfolio", robots: { index: false } };

export default function PortfolioPage() {
  return (
    <>
      <h1>Portfolio</h1>
      <p className="muted lede">Positions are valued at each market&apos;s daily mark (the venue-implied date). Paper money only.</p>
      <PortfolioView />
    </>
  );
}
