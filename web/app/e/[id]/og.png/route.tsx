// Social preview image for each event page, rendered at build time (static export)
// to out/e/<id>/og.png. A route handler (not the opengraph-image convention) so the
// file keeps a .png extension and GitHub Pages serves it as image/png.
//
// Same look as the site: the dark mint ground, Newsreader figures, Inter text and a
// Geist Mono symbol. Satori can't read WOFF2 or variable fonts, so assets/og-fonts/
// holds static TTF instances of the site's fonts (SIL OFL; licences alongside).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { CATEGORY_LABEL } from "@/lib/categories";
import { loadCurrent } from "@/lib/data";
import { fmtDate, medianText, pct, toDays, venueLabel } from "@/lib/format";

const size = { width: 1200, height: 630 };
export const dynamic = "force-static";

export function generateStaticParams() {
  return loadCurrent().events.map((e) => ({ id: e.id }));
}

const C = {
  bg: "#070b0a", surface: "#101917", text: "#e9f1ec", text2: "#a7b8b0", text3: "#7c8d86", mint: "#7ce0bc", warn: "#e0a65c",
  grid: "rgba(255,255,255,0.08)",
};
// The site's series slots (validated for this surface).
const SERIES: Record<string, string> = { kalshi: "#4bb492", polymarket: "#a38aed", polymarket_buckets: "#c99045" };

function font(file: string) {
  return readFileSync(join(process.cwd(), "assets", "og-fonts", file));
}

function markSvg(): string {
  const lit = [1, 1, 2, 3, 4], cell = 3.2, gap = 1.2, pad = 0.6;
  let r = "";
  for (let c = 0; c < 5; c++) for (let row = 0; row < 4; row++) {
    const on = 3 - row < lit[c];
    const op = on ? (row === 3 - (lit[c] - 1) ? 1 : 0.72) : 0.16;
    r += `<rect x="${pad + c * (cell + gap)}" y="${pad + row * (cell + gap)}" width="${cell}" height="${cell}" rx="0.6" fill="${C.mint}" opacity="${op}"/>`;
  }
  const x = pad + 3 * (cell + gap) - gap / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 22 22">${r}<line x1="${x}" x2="${x}" y1="0.2" y2="21.8" stroke="${C.text}" stroke-width="1.3" stroke-linecap="round"/></svg>`;
}

function curveSvg(venues: { key: string; curve: [string, number][] }[], today: string): string {
  const W = 1040, H = 128, t0 = toDays(today);
  const series = venues.filter((v) => v.curve.length).map((v) => ({ key: v.key, pts: v.curve.map(([d, b]) => [toDays(d), b] as [number, number]).filter(([d]) => d > t0) }));
  const t1 = Math.max(t0 + 7, ...series.flatMap((s) => s.pts.map(([d]) => d)));
  const x = (d: number) => ((d - t0) / (t1 - t0)) * W;
  const y = (b: number) => H - b * H;
  const grid = [0, 0.5, 1].map((b) => `<line x1="0" x2="${W}" y1="${y(b)}" y2="${y(b)}" stroke="${b === 0 ? "rgba(255,255,255,0.18)" : C.grid}" stroke-width="2"/>`).join("");
  const lines = series.map((s) => {
    const col = SERIES[s.key] ?? SERIES.kalshi;
    const d = [[t0, 0] as [number, number], ...s.pts].map(([dd, b], i) => `${i ? "L" : "M"}${x(dd).toFixed(1)},${y(b).toFixed(1)}`).join("");
    const dots = s.pts.map(([dd, b]) => `<circle cx="${x(dd).toFixed(1)}" cy="${y(b).toFixed(1)}" r="6" fill="${col}" stroke="${C.bg}" stroke-width="3"/>`).join("");
    return `<path d="${d}" fill="none" stroke="${col}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 12}" viewBox="-6 -6 ${W + 12} ${H + 12}">${grid}${lines}</svg>`;
}

const svgUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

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
  const eyebrow = [CATEGORY_LABEL[e.category ?? ""] ?? e.category, e.contract?.symbol].filter(Boolean).join("  ·  ").toUpperCase();

  return new ImageResponse(
    (
      <div style={{
        width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "46px 80px 40px",
        backgroundColor: C.bg, backgroundImage: "radial-gradient(70% 80% at 92% 0%, rgba(124,224,188,0.16), rgba(7,11,10,0) 70%)",
        fontFamily: "Inter", color: C.text,
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: "Newsreader", fontSize: 32 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={svgUri(markSvg())} width={40} height={40} alt="" />
            Implied Dates
          </div>
          <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 20, letterSpacing: 1.5, color: C.text3 }}>DATA AS OF {fmtDate(doc.today).toUpperCase()}</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 38, fontSize: 19, fontWeight: 700, letterSpacing: 3, color: C.mint }}>
          <div style={{ width: 9, height: 9, background: C.mint }} />
          {eyebrow}
        </div>
        <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 58, lineHeight: 1.1, marginTop: 12, letterSpacing: -1 }}>{e.name}</div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: 22, paddingTop: 14, borderTop: `4px solid ${mostly ? C.warn : C.mint}`, width: 620 }}>
          <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 20, letterSpacing: 2, color: C.text3 }}>{label.toUpperCase()}</div>
        </div>
        <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 108, lineHeight: 1, letterSpacing: -4, marginTop: 4 }}>{big}</div>
        <div style={{ display: "flex", fontSize: 26, color: C.text2, marginTop: 10 }}>{sub}</div>

        {svg && (
          <div style={{ display: "flex", marginTop: "auto", flexDirection: "column" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={svgUri(svg)} width={1040} height={140} alt="" />
            <div style={{ display: "flex", gap: 28, fontSize: 19, color: C.text3, marginTop: 8 }}>
              <span>Probability it has happened, by date</span>
              {venues.map((k) => (
                <span key={k} style={{ display: "flex", alignItems: "center", gap: 8, color: C.text2 }}>
                  <span style={{ width: 22, height: 5, background: SERIES[k] ?? SERIES.kalshi, borderRadius: 3 }} />
                  {venueLabel(k)}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Newsreader", data: font("Newsreader-Medium.ttf"), weight: 500, style: "normal" },
        { name: "Inter", data: font("Inter-Regular.ttf"), weight: 400, style: "normal" },
        { name: "Inter", data: font("Inter-Bold.ttf"), weight: 700, style: "normal" },
        { name: "Geist Mono", data: font("GeistMono-Medium.ttf"), weight: 500, style: "normal" },
      ],
    },
  );
}
