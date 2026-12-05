import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CurveChart, { type CurveSeries } from "@/components/CurveChart";
import HistoryChart from "@/components/HistoryChart";
import { Delta, QualityBadge } from "@/components/Badges";
import { loadCurrent, loadHistory } from "@/lib/data";
import { FLAG_TEXT } from "@/lib/flags";
import {
  fmtDate, fmtPrice, fmtTimestamp, fmtVolume, medianText, pct, quantileText, toDays, venueColor, venueLabel,
} from "@/lib/format";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import type { EventEntry } from "@/lib/types";

export const dynamicParams = false;

export function generateStaticParams() {
  return loadCurrent().events.map((e) => ({ id: e.id }));
}

function find(id: string): EventEntry | undefined {
  return loadCurrent().events.find((e) => e.id === id);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const e = find(id);
  if (!e) return { title: id };
  const h = e.headline;
  // Preview text leads with the median when most probability is past the cap (same rule as the page).
  const headline = !h
    ? e.status === "resolved" ? "Resolved" : "Not enough data"
    : (e.flags ?? []).includes("mostly_capped")
      ? `Market median: ${medianText(h)} (${pct(h.p_by_cap)} chance by ${fmtDate(h.cap_date)})`
      : `Market expects: ${fmtDate(h.implied_date)} (median ${medianText(h)})`;
  const url = `${SITE_URL}/e/${e.id}/`;
  const title = `${e.name}: ${headline}`;
  return {
    title: e.name,
    description: `${headline}. ${e.description}.`,
    alternates: { canonical: url },
    openGraph: { siteName: SITE_NAME, title, description: e.description, url, type: "article" },
    twitter: { card: "summary", title, description: e.description },
  };
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = loadCurrent();
  const e = find(id);
  if (!e) notFound();
  const today = toDays(doc.today);
  const history = loadHistory(e.id);
  const flags = e.flags ?? [];
  const venues = e.venues ?? [];
  const allFlags = [...new Set([...flags, ...venues.flatMap((v) => v.flags)])];

  const header = (
    <>
      <p className="small" style={{ margin: 0 }}><Link href="/">← All events</Link></p>
      <h1>{e.name}</h1>
      <p className="muted" style={{ margin: 0 }}>{e.description}</p>
      {e.notes && <p className="note">{e.notes}</p>}
    </>
  );

  if (e.status !== "active" || !e.headline) {
    return (
      <>
        {header}
        <div className="card" style={{ marginTop: 16 }}>
          {e.status === "resolved" ? (
            <p>
              <strong>Resolved.</strong> A market in the ladder settled YES
              {e.resolved_by_deadline ? <> (deadline {fmtDate(e.resolved_by_deadline)}, market {e.resolved_by_market})</> : null}
              {e.resolved_on ? <> on {fmtDate(e.resolved_on)}</> : null}. This event is no longer updated.
            </p>
          ) : (
            <p><strong>Not enough data today.</strong> No venue had enough usable prices to compute a date.</p>
          )}
        </div>
      </>
    );
  }

  const h = e.headline;
  const mostly = flags.includes("mostly_capped");
  const series: CurveSeries[] = venues
    .filter((v) => v.metrics && v.curve.length)
    .map((v) => {
      const curve = v.curve.map(([d, b]) => [toDays(d), b] as [number, number]).filter(([d]) => d > today);
      return {
        key: v.key,
        label: venueLabel(v.key),
        color: venueColor(v.key),
        cap: curve.at(-1)![0],
        curve: [[today, 0] as [number, number], ...curve],
        points: v.points
          .filter((p) => !p.beyond && p.deadline && p.adjusted !== null)
          .map((p) => ({ day: toDays(p.deadline!), b: p.adjusted!, label: p.label })),
      };
    });
  const hist = history.map((r) => ({
    day: toDays(r.date),
    implied: r.implied_date ? toDays(r.implied_date) : null,
    median: r.median_date ? toDays(r.median_date) : null,
  }));
  const unitOf = (key: string) => venues.find((v) => v.key === key)?.volume_unit ?? "contracts";

  return (
    <>
      {header}

      {mostly ? (
        <>
          <div className="hero-label">Market median</div>
          <div className="hero">{medianText(h).replace(/^after/, "After")}</div>
          <div className="hero-sub">
            Only {pct(h.p_by_cap)} chance by {fmtDate(h.cap_date)}, the last date these markets cover. The capped implied
            date ({fmtDate(h.implied_date)}) counts every later outcome as {fmtDate(h.cap_date)}, so it mostly reflects the cap.
          </div>
        </>
      ) : (
        <>
          <div className="hero-label">Market expects</div>
          <div className="hero">{fmtDate(h.implied_date)}</div>
          <div className="hero-sub">
            Median <strong>{medianText(h)}</strong> · middle 50%: {quantileText(h.p25_date, h.cap_date)} – {quantileText(h.p75_date, h.cap_date)}
          </div>
        </>
      )}

      <div className="stats">
        <div><span className="k">P(by {fmtDate(h.cap_date)})</span>{pct(h.p_by_cap)}</div>
        <div><span className="k">Change, 1 day</span><Delta days={e.delta_1d_days} /></div>
        <div><span className="k">Change, 7 days</span><Delta days={e.delta_7d_days} /></div>
        <div><span className="k">Headline venue</span>{venueLabel(h.venue)}{e.primary_venue && h.venue !== e.primary_venue ? " (fallback)" : ""}</div>
        <div><span className="k">Points · volume</span>{h.n_points} · {fmtVolume(h.total_volume, h.volume_unit)}</div>
        <div><span className="k">Quality</span><QualityBadge flags={flags} /></div>
        <div><span className="k">Hazard-method check</span>{fmtDate(h.hazard_implied_date)}</div>
      </div>

      <h2>Probability it has happened, by date</h2>
      <p className="small muted" style={{ marginTop: -4 }}>
        Each dot is a market in the ladder (cleaned price). Lines interpolate between them, starting from 0% today.
      </p>
      <div className="card"><CurveChart series={series} today={today}
        implied={h.implied_date ? toDays(h.implied_date) : null}
        median={h.median_date && !h.median_after_cap ? toDays(h.median_date) : null} /></div>

      <h2>Implied date over time</h2>
      {hist.length ? (
        <div className="card">
          <HistoryChart points={hist} />
          {hist.length < 2 && <p className="small muted" style={{ margin: "6px 0 0" }}>History starts {fmtDate(history[0].date)}; the line fills in with each daily run.</p>}
          <details>
            <summary>History table</summary>
            <div className="table-scroll">
              <table>
                <thead><tr><th>Run date</th><th>Venue</th><th>Implied date</th><th>Median</th><th className="num">P(beyond cap)</th><th>Cap</th></tr></thead>
                <tbody>
                  {[...history].reverse().map((r) => (
                    <tr key={r.date}>
                      <td>{fmtDate(r.date)}</td><td>{venueLabel(r.venue)}</td><td>{fmtDate(r.implied_date)}</td>
                      <td>{quantileText(r.median_date, r.cap_date)}</td><td className="num">{pct(r.p_beyond_cap)}</td><td>{fmtDate(r.cap_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      ) : <p className="note">No history yet.</p>}

      {e.cross_venue && (
        <>
          <h2>Venues compared at a common cap</h2>
          <p className="small muted" style={{ marginTop: -4 }}>
            Each venue recomputed up to {fmtDate(e.cross_venue.common_cap)} (the earlier of their last dates), so the numbers are comparable.
            Largest difference: {e.cross_venue.max_diff_days} days.
          </p>
          <div className="table-scroll card" style={{ padding: 0 }}>
            <table>
              <thead><tr><th>Venue</th><th>Implied date (common cap)</th><th>Median</th><th className="num">P(beyond {fmtDate(e.cross_venue.common_cap)})</th></tr></thead>
              <tbody>
                {Object.entries(e.cross_venue.venues).map(([k, v]) => (
                  <tr key={k}>
                    <td>{venueLabel(k)}</td><td>{fmtDate(v.implied_date)}</td>
                    <td>{quantileText(v.median_date, e.cross_venue!.common_cap)}</td><td className="num">{pct(v.p_beyond_cap)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h2>Ladder points</h2>
      <p className="small muted" style={{ marginTop: -4 }}>
        Price = YES midpoint when the spread is at most $0.10, otherwise the last trade. “Cleaned” is after normalization (buckets) and the monotonicity fix.
      </p>
      <div className="table-scroll card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr><th>Venue</th><th>Deadline</th><th>Market</th><th className="num">Price</th><th className="num">Cleaned</th><th>Method</th><th className="num">Bid / ask</th><th className="num">Volume</th><th>Source</th></tr>
          </thead>
          <tbody>
            {venues.flatMap((v) => v.points.map((p) => (
              <tr key={`${v.key}-${p.market_id}`}>
                <td><span className="legend" style={{ margin: 0, display: "inline" }}><span className="key" style={{ background: venueColor(v.key) }} /></span>{venueLabel(v.key)}</td>
                <td>{p.beyond ? "after last bucket" : fmtDate(p.deadline)}</td>
                <td className="wrapcell">{p.label}</td>
                <td className="num">{pct(p.probability)}</td>
                <td className="num">{p.adjusted === null ? "—" : pct(p.adjusted)}</td>
                <td>{p.price_method === "midpoint" ? "midpoint" : "last trade"}</td>
                <td className="num">{fmtPrice(p.bid)} / {fmtPrice(p.ask)}</td>
                <td className="num">{fmtVolume(p.volume, unitOf(v.key))}</td>
                <td><a href={p.source_url} rel="noreferrer noopener" target="_blank">{venueLabel(v.platform)} ↗</a></td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>

      <h2>Quality flags</h2>
      {allFlags.length ? (
        <dl className="flags">
          {allFlags.map((f) => (
            <div key={f}>
              <dt>{f.replace(/_/g, " ")}{!flags.includes(f) && <span className="muted small"> (secondary venue only: {venues.filter((v) => v.flags.includes(f)).map((v) => venueLabel(v.key)).join(", ")})</span>}</dt>
              <dd>{FLAG_TEXT[f] ?? f}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="muted">No quality flags.</p>}

      <h2>Updates</h2>
      <p className="small">
        Last updated {fmtTimestamp(e.last_updated)}.{" "}
        {venues.map((v) => `${venueLabel(v.key)}: fetched ${fmtTimestamp(v.fetched_at)}${v.status !== "ok" ? ` (${v.status.replace(/_/g, " ")})` : ""}`).join(" · ")}
      </p>
      {(e.warnings ?? []).length > 0 && (
        <details><summary>Pipeline warnings ({e.warnings!.length})</summary>
          <ul className="small muted">{e.warnings!.map((w) => <li key={w}>{w}</li>)}</ul>
        </details>
      )}
    </>
  );
}
