// Social preview image for each event page, rendered at build time (static export)
// to out/e/<id>/og.png. A route handler (not the opengraph-image convention) so the
// file keeps a .png extension and GitHub Pages serves it as image/png.
import { ImageResponse } from "next/og";
import { loadCurrent } from "@/lib/data";
import { fmtDate, medianText, pct, toDays, venueLabel } from "@/lib/format";

const size = { width: 1200, height: 630 };
export const dynamic = "force-static";

export function generateStaticParams() {
  return loadCurrent().events.map((e) => ({ id: e.id }));
}

// Fixed light-mode series colors (same slots as the site).
const COLORS: Record<string, string> = { kalshi: "#257de0", polymarket: "#f47230", polymarket_buckets: "#00b894" };

function curveSvg(venues: { key: string; curve: [string, number][] }[], today: string): string {
  const W = 1040, H = 170, t0 = toDays(today);
  const series = venues.filter((v) => v.curve.length).map((v) => ({ key: v.key, pts: v.curve.map(([d, b]) => [toDays(d), b] as [number, number]).filter(([d]) => d > t0) }));
  const t1 = Math.max(t0 + 7, ...series.flatMap((s) => s.pts.map(([d]) => d)));
  const x = (d: number) => ((d - t0) / (t1 - t0)) * W;
  const y = (b: number) => H - b * H;
  const grid = [0, 0.5, 1].map((b) => `<line x1="0" x2="${W}" y1="${y(b)}" y2="${y(b)}" stroke="#e7e7e7" stroke-width="2"/>`).join("");
  const lines = series.map((s) => {
    const d = [[t0, 0] as [number, number], ...s.pts].map(([dd, b], i) => `${i ? "L" : "M"}${x(dd).toFixed(1)},${y(b).toFixed(1)}`).join("");
    const dots = s.pts.map(([dd, b]) => `<circle cx="${x(dd).toFixed(1)}" cy="${y(b).toFixed(1)}" r="6" fill="${COLORS[s.key] ?? "#257de0"}" stroke="#fff" stroke-width="3"/>`).join("");
    return `<path d="${d}" fill="none" stroke="${COLORS[s.key] ?? "#257de0"}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 12}" viewBox="-6 -6 ${W + 12} ${H + 12}">${grid}${lines}</svg>`;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = loadCurrent();
  const e = doc.events.find((x) => x.id === id)!;
  const h = e.headline;
  const mostly = (e.flags ?? []).includes("mostly_capped");
  const label = !h ? (e.status === "resolved" ? "Resolved" : "Not enough data") : mostly ? "Market median" : "Market expects";
  const big = !h ? "" : mostly ? medianText(h).replace(/^after/, "After") : fmtDate(h.implied_date);
  const sub = !h ? "" : mostly
    ? `Only ${pct(h.p_by_cap)} chance by ${fmtDate(h.cap_date)} · capped implied date ${fmtDate(h.implied_date)}`
    : `Median ${medianText(h)} · ${pct(h.p_by_cap)} chance by ${fmtDate(h.cap_date)}`;
  const svg = h ? curveSvg(e.venues ?? [], doc.today) : "";
  const venues = (e.venues ?? []).filter((v) => v.curve.length).map((v) => v.key);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffffff", padding: "48px 80px", fontFamily: "sans-serif", color: "#191919" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, color: "#666666" }}>
          <span>Implied Dates</span>
          <span>Data as of {fmtDate(doc.today)}</span>
        </div>
        <div style={{ display: "flex", fontSize: 50, fontWeight: 700, marginTop: 26, lineHeight: 1.15 }}>{e.name}</div>
        <div style={{ display: "flex", fontSize: 28, color: "#666666", marginTop: 18 }}>{label}</div>
        <div style={{ display: "flex", fontSize: 92, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>{big}</div>
        <div style={{ display: "flex", fontSize: 28, marginTop: 8 }}>{sub}</div>
        {svg && (
          <div style={{ display: "flex", marginTop: "auto", flexDirection: "column" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} width={1040} height={182} alt="" />
            <div style={{ display: "flex", gap: 28, fontSize: 22, color: "#666666", marginTop: 6 }}>
              <span>Probability it has happened, by date</span>
              {venues.map((k) => (
                <span key={k} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 22, height: 5, background: COLORS[k] ?? "#257de0", borderRadius: 3 }} />
                  {venueLabel(k)}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    ),
    size,
  );
}
