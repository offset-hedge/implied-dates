import type { Metadata } from "next";
import PortfolioView from "@/components/exchange/PortfolioView";

export const metadata: Metadata = { title: "Portfolio", robots: { index: false } };

export default function PortfolioPage() {
  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Portfolio</span>
        <h1>Your positions.</h1>
        <p className="lede">Positions are valued at each market&apos;s daily mark (the venue-implied date). Paper money only.</p>
      </header>
      <PortfolioView />
    </>
  );
}
