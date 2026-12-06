import Link from "next/link";
import type { Row } from "@/components/EventTable";
import MarketGrid, { Spark, type Card } from "@/components/MarketGrid";
import CountUp from "@/components/ui/CountUp";
import { CATEGORY_LABEL } from "@/lib/categories";
import { loadBacktest, loadCurrent } from "@/lib/data";
import { fmtDate, fmtVolume, medianText, pct, toDays, venueColor, venueLabel } from "@/lib/format";
import type { EventEntry } from "@/lib/types";

/** The headline curve scaled to 0..1 on x (today .. last deadline), starting at 0 today. */
function sparkCurve(e: EventEntry, today: number): [number, number][] {
  const v = (e.venues ?? []).find((x) => x.key === e.headline_venue);
  const pts = (v?.curve ?? []).map(([d, b]) => [toDays(d), b] as [number, number]).filter(([d]) => d > today);
  const end = pts.at(-1)?.[0] ?? today + 1;
  return [[0, 0], ...pts.map(([d, b]) => [(d - today) / (end - today), b] as [number, number])];
}

export default function Home() {
  const doc = loadCurrent();
  const bt = loadBacktest();
  const bt30 = bt?.horizons.find((h) => h.h === 30);
  const today = toDays(doc.today);
  const venues = new Set(doc.events.flatMap((e) => (e.venues ?? []).map((v) => v.platform)));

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
    return {
      id: e.id,
      name: e.name,
      category: e.category ?? "other",
      big: !h ? (e.status === "resolved" ? "Resolved" : "No data") : mostly ? medianText(h).replace(/^after/, "After") : fmtDate(h.implied_date),
      bigLabel: !h ? "" : mostly ? "Median" : "Expected",
      sub: !h ? "" : mostly ? `${pct(h.p_by_cap)} chance by then` : `${pct(h.p_by_cap)} by ${fmtDate(h.cap_date)} · median ${medianText(h)}`,
      delta7: e.delta_7d_days ?? e.delta_1d_days ?? null,
      curve: sparkCurve(e, today),
      color: venueColor(e.headline_venue ?? "kalshi"),
      venueLine: h ? `${venueLabel(h.venue)} · ${fmtVolume(h.total_volume, h.volume_unit)}` : "",
      flags: e.flags ?? [],
    };
  });

  // "Next up": the soonest market-implied dates, skipping events whose date is mostly the cap.
  const upcoming = doc.events
    .filter((e) => e.status === "active" && e.headline?.implied_date && !(e.flags ?? []).includes("mostly_capped"))
    .sort((a, b) => a.headline!.implied_date!.localeCompare(b.headline!.implied_date!));
  const [lead, ...next] = upcoming;
  const lh = lead?.headline;

  return (
    <>
      <section className="home-hero">
        <div>
          <span className="eyebrow">Research<span className="sep">·</span>Updated daily</span>
          <h1>When will it happen?</h1>
          <p className="lede">
            Prediction markets list the same question at several deadlines: will it happen by March, by June, by December?
            Read together, those prices give a date. Each event here shows when Kalshi and Polymarket traders expect it,
            how sure they are, and how that has moved.
          </p>
          <p className="hero-meta">
            {doc.events.length} events · {venues.size} venues · as of {fmtDate(doc.today)} · <Link href="/methodology/">How it works</Link>
          </p>
          {bt && bt30 && (
            <p className="hero-meta">
              Track record: across {(bt.counts.occurred + bt.counts.not_by_cap).toLocaleString("en-US")} past events since 2024, the date 30 days out
              missed by {bt30.mae_days} days on average · <Link href="/backtest/">See the backtest</Link>
            </p>
          )}
        </div>
        {lead && lh && (
          <div className="hq">
            <Link href={`/e/${lead.id}/`} className="hq-link">
              <div className="hq-head">
                <span className="eyebrow">Next up</span>
                <span>{CATEGORY_LABEL[lead.category ?? ""] ?? lead.category}</span>
              </div>
              <div className="hq-name">{lead.name}</div>
              <div className="hq-value"><CountUp as="date" from={today} to={toDays(lh.implied_date!)} duration={1100} /></div>
              <p className="hq-sub">Expected date · {pct(lh.p_by_cap)} by {fmtDate(lh.cap_date)} · {venueLabel(lh.venue)}</p>
              <Spark curve={sparkCurve(lead, today)} color={venueColor(lead.headline_venue ?? "kalshi")} />
            </Link>
          </div>
        )}
      </section>

      {next.length > 0 && (
        <nav className="strip" aria-label="Coming up next">
          {next.slice(0, 4).map((e) => (
            <Link key={e.id} href={`/e/${e.id}/`} className="strip-item">
              <span className="cat">{CATEGORY_LABEL[e.category ?? ""] ?? e.category}</span>
              <strong>{fmtDate(e.headline!.implied_date)}</strong>
              <span className="nm">{e.name}</span>
            </Link>
          ))}
        </nav>
      )}

      <section>
        <div className="section-head">
          <div>
            <span className="eyebrow">All events</span>
            <h2>Every ladder, read as a date.</h2>
          </div>
        </div>
        <MarketGrid cards={cards} rows={rows} />
        <p className="footnote">
          “Expected” is the market-implied date, capped at the last date each ladder covers; when most of the probability is
          past that cap the card shows the median instead. Updated once a day; the backtest shows how these dates have done.
        </p>
      </section>
    </>
  );
}
