import type { Metadata } from "next";
import { loadCurrent } from "@/lib/data";
import { FLAG_TEXT } from "@/lib/flags";

export const metadata: Metadata = { title: "Methodology" };

export default function Methodology() {
  const { thresholds: t, methodology_version } = loadCurrent();
  return (
    <div className="method">
      <header className="page-head">
        <span className="eyebrow">How it works<span className="sep">·</span>Methodology v{methodology_version}</span>
        <h1>Reading a date off a ladder.</h1>
        <p className="lede">The full write-up, with worked examples, is in <code>METHODOLOGY.md</code> in the repo.</p>
      </header>

      <h2>What the number means</h2>
      <p>
        A <em>timing ladder</em> is a set of prediction markets that together describe when one event happens: “OpenAI IPO
        before Mar 1?”, “… before Apr 1?”, and so on. Each YES price is roughly the market’s probability that the event
        has happened by that date. Put together, the ladder gives a curve <strong>B(d)</strong>: the probability the event
        has happened by the end of day <em>d</em>. Everything on this site is read off that curve.
      </p>

      <h2>1. A price for each market</h2>
      <ul>
        <li>Use the midpoint of the best bid and ask when both exist and the spread is at most ${t.wide_spread.toFixed(2)}.</li>
        <li>Otherwise use the last trade price. Otherwise drop the market.</li>
        <li>We record which method was used, plus bid, ask, volume and last-trade time.</li>
      </ul>

      <h2>2. Build the curve</h2>
      <ul>
        <li><strong>“By date” ladders</strong> use the prices directly.</li>
        <li><strong>Exclusive buckets</strong> (“in January”, “in February”, …, “after March”) are rescaled to sum to 100%, then added up in date order. The “after the last date” bucket is the probability beyond the cap.</li>
        <li>Deadlines that are today or earlier are dropped, and the curve starts at 0% today (the event hasn’t happened yet; if a market has already settled YES, the event is marked resolved).</li>
        <li>The curve must never go down as dates get later. Where raw prices break that rule, we fit the closest non-decreasing curve (isotonic regression, pool-adjacent-violators, weighted by volume) and flag it.</li>
        <li>Deadlines come from each market’s rules text, not its close time. “Before Jan 1, 2027” means by the end of Dec 31, 2026.</li>
      </ul>

      <h2>3. The cap</h2>
      <p>
        A ladder only covers dates up to its last deadline, the <strong>cap T</strong>. The markets say nothing about
        <em> when</em> the event happens after T, only how likely it is to happen after T (<code>P(beyond cap) = 1 − B(T)</code>).
        So we never pretend to know the shape beyond T.
      </p>

      <h2>4. Implied date (the headline)</h2>
      <p>The expected date, with every outcome after the cap counted as the cap date:</p>
      <span className="formula">{"E[min(τ, T)] = today + ∫ from today to T of (1 − B(s)) ds"}</span>
      <p>
        B is treated as a straight line between ladder points, so the integral is a simple trapezoid sum. Because outcomes
        past T count as T, the implied date can only be <em>earlier</em> than the true expectation. When more than half the
        probability is beyond T (flag <code>mostly_capped</code>), the implied date mostly reflects the cap, and event pages lead with
        the median instead.
      </p>

      <h2>5. Median and middle 50%</h2>
      <p>
        The median is the date where B crosses 50% (straight-line interpolation). The 25th and 75th percentiles work the same
        way. If B never reaches that level by the cap, we report “after T”.
      </p>

      <h2>6. Robustness check</h2>
      <p>
        We also compute the capped expected date assuming a constant hazard (exponential survival) between ladder points
        instead of a straight line. For each segment of length Δt, with S = 1 − B:
      </p>
      <span className="formula">{"Δt · (S_i − S_{i+1}) / ln(S_i / S_{i+1})     (or Δt · S_i when S_i = S_{i+1}; 0 when S_{i+1} = 0)"}</span>
      <p>It is shown on each event page as the “hazard-method check”. Large gaps between the two mean the answer depends on how you interpolate.</p>

      <h2>7. Comparing venues</h2>
      <p>
        Each venue is computed on its own, and the headline uses the event’s primary venue. To compare venues fairly, both are
        recomputed up to a <strong>common cap</strong>, the earlier of their last deadlines.
      </p>

      <h2>Quality flags</h2>
      <dl className="flags">
        {Object.entries(FLAG_TEXT).map(([k, v]) => (<div key={k}><dt>{k.replace(/_/g, " ")}</dt><dd>{v}</dd></div>))}
      </dl>
      <p className="small muted">Thresholds: thin below {t.thin_volume.toLocaleString("en-US")} (contracts or USDC); stale after {t.stale_hours}h; wide above ${t.wide_spread.toFixed(2)}; venues disagree beyond {t.disagree_days} days.</p>

      <h2>Which events are tracked</h2>
      <ul>
        <li>Listed on both Kalshi and Polymarket with a matching definition, or one ladder with more than 10 future dates.</li>
        <li>At least 3 future dates with usable prices, headline-ladder volume of at least 25,000, and at least 10% of the probability inside the ladder.</li>
        <li>No deaths, assassinations, war or terrorism outcomes, and nothing that needs a model to infer timing (for example, no first-cut dates derived from per-meeting Fed markets).</li>
      </ul>

      <h2>Data sources and updates</h2>
      <ul>
        <li>Kalshi public market-data API (events, markets, trades). Volume is in contracts.</li>
        <li>Polymarket Gamma API (market metadata, last trade), CLOB API (order book) and Data API (last trade time). Volume is in USDC.</li>
        <li>Updated once a day (scheduled for 13:00 UTC). If a venue can’t be reached, the previous day’s data is kept and flagged stale.</li>
        <li>No API keys and no logged-in endpoints; responses are cached and requests kept to one run per day.</li>
      </ul>

      <h2>Limitations</h2>
      <ul>
        <li>Prices are not pure probabilities: they include fees, risk premia and the cost of locking up money until settlement, which matters for long-dated markets.</li>
        <li>Thin markets can be moved by small trades; wide spreads make the midpoint uncertain.</li>
        <li>Straight lines between deadlines are an assumption. Some events are lumpy (the Fed only moves at meetings).</li>
        <li>Venues sometimes define “the event” slightly differently; event notes say where.</li>
        <li>The implied date is capped and so biased early whenever there’s meaningful probability past the cap.</li>
      </ul>

      <h2 id="exchange">The paper exchange</h2>
      <p>
        Each active event has one listed <strong>timing future</strong>. It is quoted as a date and settles at
        <span className="formula" style={{ display: "inline", padding: "1px 6px" }}>S = min(event date, cap)</span>.
        Paper money only: every account starts with $10,000, and there are no deposits, withdrawals or prizes.
      </p>
      <ul>
        <li><strong>Payoff:</strong> $1 per contract per day. Buying at date P (betting later) gains $1 for each day S lands
          after P; selling (betting earlier) gains for each day before. Contracts are fully collateralized over the range from
          the listing date L to the cap U: a buy puts up (P − L), a sell (U − P). Closing a position returns cash, so nobody can
          lose more than they put up.</li>
        <li><strong>Order book:</strong> limit orders (good until cancelled) and market orders (fill what&apos;s there now, cancel the rest),
          matched by best price and then time, at the resting order&apos;s price. No self-trades. Up to 1,000 contracts per order
          and 50 open orders per account.</li>
        <li><strong>House quotes:</strong> each day the house posts 50 contracts on each side at the venue-derived bid and ask:
          the implied date recomputed with “by date” markets at their bid (for the buy price) or ask (for the sell price).
          Buy is never earlier than the mark, sell never later. Resting orders that cross the new quote fill at their own price.</li>
        <li><strong>Mark and P&amp;L:</strong> open positions are valued at the daily mark, the headline implied date at the
          contract&apos;s cap (equal to the headline on listing day; if the curve later stops short of the cap, B is held flat to it).
          The leaderboard uses marks, not last trades, so a few self-serving fills can&apos;t move it.</li>
        <li><strong>Settlement:</strong> when a ladder market resolves Yes, at the earlier of the first daily run that saw it and
          that market&apos;s deadline (capped); when the cap passes with no Yes, at the cap. A date reviewed by hand overrides both,
          and any difference is paid. Open orders are cancelled at settlement, and the next contract lists if the event is still open.</li>
        <li><strong>Accounts and privacy:</strong> sign-in is by an emailed one-time link. Your email is used only to sign in and is
          never shown; the leaderboard shows the display name you choose. You can delete your account at any time.</li>
      </ul>

      <h2>Terms</h2>
      <p>
        Prices come from the public APIs of Kalshi and Polymarket and remain subject to their terms. This site is an
        independent research project: not investment advice, and not affiliated with either venue.
      </p>
    </div>
  );
}
