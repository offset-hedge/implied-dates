import Link from "next/link";
import EventTable, { type Row } from "@/components/EventTable";
import { Delta } from "@/components/Badges";
import { loadCurrent, loadHistory } from "@/lib/data";
import { fmtDate, medianText, toDays, venueLabel } from "@/lib/format";

export default function Home() {
  const doc = loadCurrent();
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

  // Biggest movers: largest |Δ7d| (falls back to Δ1d while history is shorter than a week).
  const movers = doc.events
    .map((e) => ({ e, d: e.delta_7d_days ?? e.delta_1d_days ?? null, week: e.delta_7d_days != null }))
    .filter((m) => m.d !== null && m.d !== 0)
    .sort((a, b) => Math.abs(b.d!) - Math.abs(a.d!))
    .slice(0, 5);
  const firstDay = doc.events
    .map((e) => loadHistory(e.id)[0]?.date)
    .filter(Boolean)
    .sort()[0];

  return (
    <>
      <h1>Market-implied event dates</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        When do prediction markets expect each event? Computed daily from Kalshi and Polymarket timing ladders.
        {" "}<Link href="/methodology/">How it works</Link>.
      </p>

      <h2>Biggest movers this week</h2>
      {movers.length ? (
        <div className="movers">
          {movers.map(({ e, d, week }) => (
            <Link key={e.id} href={`/e/${e.id}/`} className="card mover" style={{ color: "inherit", textDecoration: "none" }}>
              <div className="name">{e.name}</div>
              <div><Delta days={d} /> <span className="muted small">{week ? "in 7 days" : "since yesterday"}</span></div>
              <div className="small muted">now {fmtDate(e.headline?.implied_date)}</div>
            </Link>
          ))}
        </div>
      ) : (
        <p className="note">
          No moves yet. History starts {fmtDate(firstDay)}; movers appear once there are two or more daily runs.
        </p>
      )}

      <h2>All events ({doc.events.length})</h2>
      <EventTable rows={rows} />
      <p className="small muted">
        Implied date = expected date capped at the last date each ladder covers (see methodology). Δ 7d: change in the
        implied date over 7 days; ▲ later, ▼ earlier. Click a column to sort.
      </p>
    </>
  );
}
