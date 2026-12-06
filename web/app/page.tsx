import Link from "next/link";
import type { Row } from "@/components/EventTable";
import MarketGrid, { type Card } from "@/components/MarketGrid";
import { loadCurrent } from "@/lib/data";
import { fmtDate, fmtVolume, medianText, pct, toDays, venueColor, venueLabel } from "@/lib/format";

export default function Home() {
  const doc = loadCurrent();
  const today = toDays(doc.today);

  const rows: Row[] = doc.events.map((e) => {
    const h = e.headline ?? null;
    return {
      id: e.id,
      name: e.name,
      status: e.status,
      implied: h?.implied_date ?? null,
      median: h ? medianText(h) : "—",
      medianSort: h ? (h.median_date && !h.median_after_cap ? toDays(h.median_date) : toDays(h.cap_date) + 1) : Infinity,
      delta7: e.delta_7d_days ?? null,
      pByCap: h?.p_by_cap ?? null,
      cap: h?.cap_date ?? null,
      flags: e.flags ?? [],
      venue: h ? venueLabel(h.venue) : "—",
      mostlyCapped: (e.flags ?? []).includes("mostly_capped"),
    };
  });

  const cards: Card[] = doc.events.map((e) => {
    const h = e.headline ?? null;
    const mostly = (e.flags ?? []).includes("mostly_capped");
    const v = (e.venues ?? []).find((x) => x.key === e.headline_venue);
    const pts = (v?.curve ?? []).map(([d, b]) => [toDays(d), b] as [number, number]).filter(([d]) => d > today);
    const end = pts.at(-1)?.[0] ?? today + 1;
    const curve: [number, number][] = [[0, 0], ...pts.map(([d, b]) => [(d - today) / (end - today), b] as [number, number])];
    return {
      id: e.id,
      name: e.name,
      category: e.category ?? "other",
      big: !h ? (e.status === "resolved" ? "Resolved" : "No data") : mostly ? medianText(h).replace(/^after/, "After") : fmtDate(h.implied_date),
      bigLabel: !h ? "" : mostly ? "Median" : "Expected",
      sub: !h ? "" : mostly ? `${pct(h.p_by_cap)} chance by then` : `${pct(h.p_by_cap)} by ${fmtDate(h.cap_date)} · median ${medianText(h)}`,
      delta7: e.delta_7d_days ?? e.delta_1d_days ?? null,
      curve,
      color: venueColor(e.headline_venue ?? "kalshi"),
      buy: e.contract?.status === "open" ? e.contract.buy : null,
      sell: e.contract?.status === "open" ? e.contract.sell : null,
      venueLine: h ? `${venueLabel(h.venue)} · ${fmtVolume(h.total_volume, h.volume_unit)}` : "",
      flags: e.flags ?? [],
      active: e.status === "active" && !!e.contract?.tradeable,
    };
  });

  return (
    <>
      <section className="intro">
        <h1>When will it happen?</h1>
        <p className="muted lede">
          Each market is priced as a date: the market-implied date of the event, from Kalshi and Polymarket timing ladders.
          Buy if you think it&apos;s later, sell if earlier. Paper money, $10,000 to start. <Link href="/methodology/">How it works</Link>
        </p>
      </section>
      <MarketGrid cards={cards} rows={rows} />
      <p className="small muted" style={{ marginTop: 18 }}>
        “Expected” is the market-implied date, capped at the last date each ladder covers; when most of the probability is
        past that cap the card shows the median instead. Later / Earlier are today&apos;s house prices. Updated once a day.
      </p>
    </>
  );
}
