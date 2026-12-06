import type { Metadata } from "next";
import Link from "next/link";
import BacktestTable from "@/components/BacktestTable";
import HorizonChart from "@/components/HorizonChart";
import { horizonLabel } from "@/lib/backtest";
import ReliabilityChart from "@/components/ReliabilityChart";
import { loadBacktest } from "@/lib/data";
import { fmtDate, pct } from "@/lib/format";

export const metadata: Metadata = {
  title: "Backtest",
  description: "How well did Kalshi and Polymarket timing ladders predict when things happened? Every relevant event since 2024, rebuilt day by day.",
};

const MIN_CHART_N = 5; // a horizon with fewer scored events is too noisy to draw as part of the line

export default function BacktestPage() {
  const bt = loadBacktest();
  if (!bt) {
    return (
      <header className="page-head">
        <span className="eyebrow">Backtest</span>
        <h1>Not built yet.</h1>
        <p className="lede">Run <code>python -m pipeline.backtest build</code> to reconstruct the history.</p>
      </header>
    );
  }
  const c = bt.counts;
  const h30 = bt.horizons.find((h) => h.h === 30);
  const cal = bt.calibration;
  const skill = cal.brier !== null && cal.brier_base_rate ? 1 - cal.brier / cal.brier_base_rate : null;
  const scored = c.occurred + c.not_by_cap;
  const thin = bt.horizons.filter((h) => h.n < MIN_CHART_N);

  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Backtest</span>
        <h1>How good were the dates?</h1>
        <p className="lede">
          Every timing ladder since {fmtDate(bt.start).replace(/^Jan 1, /, "")} that meets this site&apos;s rules, rebuilt one day at a time
          from Kalshi and Polymarket price history with the same math as the live page, then checked against what actually happened.
        </p>
      </header>

      <div className="kpis">
        <div className="kpi lead"><span className="k">Avg. miss, 30 days out</span><strong>{h30 ? `${h30.mae_days} days` : "—"}</strong></div>
        <div className="kpi"><span className="k">No-information guess</span><strong>{h30 ? `${h30.baseline_mae_days} days` : "—"}</strong></div>
        <div className="kpi"><span className="k">Inside middle 50%</span><strong>{h30?.in_p25_p75 != null ? pct(h30.in_p25_p75) : "—"}</strong></div>
        <div className="kpi"><span className="k">Events scored</span><strong>{scored.toLocaleString("en-US")}</strong></div>
        <div className="kpi"><span className="k">Days rebuilt</span><strong>{c.event_days.toLocaleString("en-US")}</strong></div>
      </div>
      <p className="small muted" style={{ margin: "0 0 28px" }}>
        {c.events} events ({c.occurred} happened, {c.not_by_cap} didn&apos;t happen before the ladder ran out, {c.pending} still open), {c.markets.toLocaleString("en-US")} markets.
        Scored: the {scored} with a known outcome.
      </p>

      <div className="grid-bt">
        <section className="panel">
          <div className="panel-title">
            <span className="eyebrow">Average miss by horizon</span>
            <span className="small muted">days between the implied date and the outcome</span>
          </div>
          <HorizonChart rows={bt.horizons.filter((h) => h.n >= MIN_CHART_N)} />
          <p className="small muted" style={{ margin: "10px 0 0" }}>
            The guess spreads the date evenly between the reading day and the ladder&apos;s last date, so it knows the cap but nothing the prices know.
            {thin.length > 0 && <> Not drawn, too few events: {thin.map((h) => `${horizonLabel(h.h)} (${h.n})`).join(", ")}; see the table.</>}
          </p>
        </section>
        <section className="panel">
          <div className="panel-title">
            <span className="eyebrow">Calibration</span>
            <span className="small muted">Brier {cal.brier?.toFixed(3) ?? "—"}{skill !== null ? ` · ${pct(skill)} better than the base rate` : ""}</span>
          </div>
          <ReliabilityChart bins={cal.bins} />
          <p className="small muted" style={{ margin: "10px 0 0" }}>
            Each market&apos;s cleaned probability, sampled weekly ({cal.n.toLocaleString("en-US")} samples from {cal.events} events), against whether that market resolved YES.
          </p>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 14 }}>
        <div className="panel-title"><span className="eyebrow">By horizon</span><span className="small muted">events with a known outcome</span></div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Read</th><th className="num">Events</th><th className="num">Avg. miss</th><th className="num">Median miss</th>
                <th className="num">Bias</th><th className="num">Within 30 days</th><th className="num">Guess avg. miss</th>
                <th className="num">In middle 50%</th><th className="num">Before median</th>
              </tr>
            </thead>
            <tbody>
              {bt.horizons.map((r) => (
                <tr key={r.h}>
                  <td>{horizonLabel(r.h)} before</td><td className="num">{r.n}</td><td className="num">{r.mae_days}d</td>
                  <td className="num">{r.median_ae_days}d</td><td className="num">{r.bias_days > 0 ? "+" : ""}{r.bias_days}d</td>
                  <td className="num">{pct(r.within_30d)}</td><td className="num">{r.baseline_mae_days}d</td>
                  <td className="num">{pct(r.in_p25_p75)} <span className="muted">of {r.n_in_p25_p75}</span></td>
                  <td className="num">{pct(r.before_median)} <span className="muted">of {r.n_before_median}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted" style={{ margin: "10px 0 0" }}>
          A well-calibrated ladder puts about 50% of outcomes inside its middle 50% and 50% before its median. Bias above zero means the
          implied date ran late. Cases where the cap hides the answer (the event came after the ladder&apos;s last date and the quantile is past it)
          are left out of those two columns.
        </p>
      </section>

      <section style={{ marginTop: 36 }}>
        <div className="section-head">
          <div>
            <span className="eyebrow">Events</span>
            <h2>Every ladder, day by day.</h2>
          </div>
        </div>
        <BacktestTable events={bt.events.map((e) => ({
          id: e.id, name: e.name, category: e.category, venues: e.venues, n_days: e.n_days, error_30d: e.error_30d,
          implied_30d: e.implied_30d, outcome: { status: e.outcome.status, date: e.outcome.date, cap: e.outcome.cap, lo: null, hi: null },
          last_day: e.last_day,
        }))} />
      </section>

      <section className="method" style={{ marginTop: 36 }}>
        <h2 id="how">How the backtest works</h2>
        <ul>
          <li>
            <strong>Events.</strong> Kalshi series and Polymarket events since {fmtDate(bt.start)} with at least {bt.rules.min_points} dated markets,
            volume of at least 25,000, and either both venues listing the same event or one ladder with more than 10 dates. Elections, sports,
            mentions, weather, reality-show eliminations, prices and thresholds, deaths, and war-related events are left out (the same rules as the live list).
          </li>
          <li>
            <strong>Daily prices.</strong> Kalshi&apos;s daily candles give the closing bid, ask and last trade, so each day uses the live rule (midpoint if
            the spread is $0.10 or less, else the last trade). Polymarket&apos;s history has one price per day and is used as a last trade. A missing day
            carries the last price for up to {bt.rules.max_carry_days.kalshi} (Kalshi) or {bt.rules.max_carry_days.polymarket} (Polymarket) days.
          </li>
          <li>
            <strong>Same math.</strong> Each day&apos;s prices go through the live pipeline: expired deadlines dropped, buckets normalized, the monotonicity
            fix, then the capped implied date, median and quartiles.
          </li>
          <li>
            <strong>Outcomes come from the venues.</strong> The event happened between the last deadline that settled NO and the first that settled YES.
            The date is the day the first YES market closed (venues close a market when it happens), moved to the day it was first quoted at
            99¢ or more if that was at most {bt.rules.settle_lag_days ?? 3} days earlier (settlement lagged). A YES priced at 99¢ weeks ahead, as for a
            scheduled release, only means the date was known. If every market settled NO, the event didn&apos;t happen before the cap.
          </li>
          <li>
            <strong>Scoring.</strong> The miss is the implied date minus what happened, where anything after that day&apos;s cap counts as the cap (that is the
            quantity a capped implied date estimates). Horizons count back from the day the outcome was known. Days where the ladder gave under
            {" "}{pct(bt.rules.min_p_by_cap)} chance by its cap are not scored.
          </li>
        </ul>
        <p className="small muted">
          Built {fmtDate(bt.today)} from the venues&apos; public price history. Raw responses aren&apos;t published; only the derived daily figures are.
          See also <Link href="/methodology/">How it works</Link>.
        </p>
      </section>
    </>
  );
}
