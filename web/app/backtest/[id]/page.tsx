import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Miss from "@/components/Miss";
import HistoryChart, { type HistPoint } from "@/components/HistoryChart";
import { horizonLabel, outcomeText } from "@/lib/backtest";
import { CATEGORY_LABEL } from "@/lib/categories";
import { loadBacktest, loadBacktestEvent, loadCurrent } from "@/lib/data";
import { fmtDate, fmtVolume, pct, quantileText, toDays, venueColor, venueLabel } from "@/lib/format";
import type { BacktestRow } from "@/lib/types";

export const dynamicParams = false;

export function generateStaticParams() {
  const bt = loadBacktest();
  // A static export needs at least one param; the placeholder renders notFound().
  return bt && bt.events.length ? bt.events.map((e) => ({ id: e.id })) : [{ id: "_none" }];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const e = loadBacktest()?.events.find((x) => x.id === id);
  if (!e) return { title: "Backtest" };
  return { title: `${e.name} (backtest)`, description: `${outcomeText(e.outcome)}. The market-implied date, rebuilt day by day from price history.` };
}

const toPoint = (r: BacktestRow): HistPoint => ({
  day: toDays(r[0]),
  implied: r[2] ? toDays(r[2]) : null,
  median: r[3] ? toDays(r[3]) : null,
  p25: r[4] ? toDays(r[4]) : null,
  p75: r[5] ? toDays(r[5]) : null,
  cap: toDays(r[6]),
});

export default async function BacktestEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const summary = loadBacktest()?.events.find((x) => x.id === id);
  if (!summary) notFound();
  const e = loadBacktestEvent(id);
  const o = e.outcome;
  const pts = e.headline.map(toPoint);
  const outcomeDay = o.status === "occurred" && o.date ? { day: toDays(o.date), label: "Happened" }
    : o.status === "not_by_cap" && o.cap ? { day: toDays(o.cap), label: "Ladder ran out (didn't happen)" } : null;
  const first = e.headline[0], last = e.headline.at(-1);
  const venuesUsed = [...new Set(e.headline.map((r) => r[1]))];

  return (
    <div className="bt-ev">
      <div className="ev-head">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/backtest/" className="back">← Backtest</Link>
          <span className="eyebrow">{CATEGORY_LABEL[e.category ?? ""] ?? e.category ?? "Event"}</span>
        </nav>
        <h1>{e.name}</h1>
        {e.description && <p className="ev-desc">{e.description}</p>}
        <div className={`ev-hero${o.status === "not_by_cap" ? " capped" : ""}`}>
          <div className="hero-label">{o.status === "occurred" ? "Happened" : o.status === "not_by_cap" ? "Didn't happen by" : "Outcome"}</div>
          <div className="hero">{o.status === "occurred" ? fmtDate(o.date) : o.status === "not_by_cap" ? fmtDate(o.cap) : o.status === "pending" ? "Still open" : "Venues disagree"}</div>
          <div className="hero-sub">
            {o.status === "occurred" && (
              <>Between {o.lo ? fmtDate(addDay(o.lo)) : "the start"} and {fmtDate(o.hi)} by Kalshi&apos;s settlements
                {o.method ? <> · dated by the {o.method}</> : null}{o.reviewed ? " (reviewed)" : ""}.</>
            )}
            {o.status === "not_by_cap" && <>Every market in the ladder settled NO.</>}
            {o.status === "pending" && <>Some markets haven&apos;t settled; this event isn&apos;t scored yet.</>}
            {o.status === "conflict" && <>{o.note}. Not scored.</>}
          </div>
          <dl className="stats">
            <div><dt>Tracked</dt><dd>{e.headline.length.toLocaleString("en-US")} days</dd></div>
            <div><dt>First implied date</dt><dd>{first ? fmtDate(first[2]) : "—"}</dd></div>
            <div><dt>Last implied date</dt><dd>{last ? fmtDate(last[2]) : "—"}</dd></div>
            <div><dt>Miss, 30 days out</dt><dd><Miss days={summary.error_30d} /></dd></div>
          </dl>
        </div>
        {e.live_event && loadCurrent().events.some((x) => x.id === e.live_event) && (
          <p className="note">This event is on the live board: <Link href={`/e/${e.live_event}/`}>see today&apos;s date</Link>.</p>
        )}
      </div>

      {pts.length > 0 ? (
        <section className="panel" style={{ marginTop: 24 }}>
          <div className="panel-title">
            <span className="eyebrow">Implied date, day by day</span>
            <span className="small muted">{fmtDate(first![0])} – {fmtDate(last![0])} · {venuesUsed.map(venueLabel).join(" then ")}</span>
          </div>
          <HistoryChart points={pts} band outcome={outcomeDay} />
          <p className="small muted" style={{ margin: "10px 0 0" }}>
            Rebuilt from each day&apos;s closing prices with the live math. The band is the middle 50% (P25 to P75), drawn up to the cap when P75 is past it.
          </p>
        </section>
      ) : <p className="note">Not enough daily prices to rebuild this ladder (fewer than 3 usable markets on every day).</p>}

      {e.scores.length > 0 && (
        <section className="panel" style={{ marginTop: 14 }}>
          <div className="panel-title"><span className="eyebrow">Scored readings</span><span className="small muted">anything after that day&apos;s cap counts as the cap</span></div>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Read</th><th>Date read</th><th>Implied date</th><th>Compared with</th><th className="num">Miss</th><th className="num">Guess miss</th><th>Where it fell</th></tr></thead>
              <tbody>
                {e.scores.map((s) => (
                  <tr key={s.h}>
                    <td>{horizonLabel(s.h)} before</td><td>{fmtDate(s.date)}</td><td>{fmtDate(s.implied)}</td>
                    <td>{fmtDate(s.realized)}{s.capped ? <span className="muted"> (cap)</span> : null}</td>
                    <td className="num"><Miss days={s.error} /></td><td className="num"><Miss days={s.baseline_error} /></td>
                    <td>{pitText(s.pit_lo, s.pit_hi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="details" style={{ marginTop: 28 }}>
        <span className="eyebrow">Ladders</span>
        <h2 style={{ marginTop: 0 }}>Markets and how they settled.</h2>
        {e.notes && <p className="note">{e.notes}</p>}
        {e.ladders.map((l) => (
          <details key={l.key} open={e.ladders.length === 1}>
            <summary>
              <span className="legend" style={{ margin: 0, display: "inline" }}><span className="key" style={{ background: venueColor(l.key) }} /></span>
              {venueLabel(l.key)} · {l.n_markets} markets · {fmtVolume(l.volume, l.volume_unit)}
            </summary>
            <p className="small muted"><a href={l.url} rel="noreferrer noopener" target="_blank">{l.source_id} on {venueLabel(l.platform)} ↗</a> · {l.shape === "buckets" ? "exclusive date buckets" : "cumulative “by” markets"}</p>
            <div className="table-scroll panel" style={{ padding: 0 }}>
              <table>
                <thead><tr><th>Deadline</th><th>Market</th><th>Settled</th></tr></thead>
                <tbody>
                  {l.markets.map((m) => (
                    <tr key={m.id}>
                      <td>{m.beyond ? "after last bucket" : fmtDate(m.deadline)}</td>
                      <td className="wrapcell">{m.label}</td>
                      <td>{m.result === "yes" ? <strong>YES</strong> : m.result === "no" ? "NO" : <span className="muted">open</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
        <details>
          <summary>Daily table ({e.headline.length})</summary>
          <div className="table-scroll panel" style={{ padding: 0 }}>
            <table>
              <thead><tr><th>Day</th><th>Venue</th><th>Implied date</th><th>Median</th><th>Middle 50%</th><th className="num">P(beyond cap)</th><th>Cap</th></tr></thead>
              <tbody>
                {[...e.headline].reverse().map((r) => (
                  <tr key={r[0]}>
                    <td>{fmtDate(r[0])}</td><td>{venueLabel(r[1])}</td><td>{fmtDate(r[2])}</td><td>{quantileText(r[3], r[6])}</td>
                    <td>{r[4] ? `${fmtDate(r[4])} – ${quantileText(r[5], r[6])}` : `after ${fmtDate(r[6])}`}</td>
                    <td className="num">{pct(r[7])}</td><td>{fmtDate(r[6])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </div>
  );
}

function addDay(iso: string): string {
  const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

function pitText(lo: number | null, hi: number | null): string {
  if (lo === null || hi === null) return "—";
  if (lo === hi) {
    if (lo < 0.25) return "earlier than P25";
    if (lo <= 0.5) return "P25 – median";
    if (lo <= 0.75) return "median – P75";
    return "later than P75";
  }
  return lo >= 0.75 ? "later than P75 (after the cap)" : "after the cap";
}
