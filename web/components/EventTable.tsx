"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Delta, QualityBadge } from "./Badges";
import { QUALITY_RANK, quality } from "@/lib/flags";
import { fmtDate, pct } from "@/lib/format";

export type Row = {
  id: string;
  name: string;
  status: string;
  implied: string | null; // ISO
  median: string; // display text
  medianSort: number; // day number; "after cap" sorts as cap + 1
  delta7: number | null;
  pByCap: number | null;
  cap: string | null;
  flags: string[];
  venue: string;
  mostlyCapped: boolean;
};

type Key = "name" | "implied" | "median" | "delta7" | "pByCap" | "quality" | "venue";

const COLS: { key: Key; label: string; num?: boolean }[] = [
  { key: "name", label: "Event" },
  { key: "implied", label: "Implied date" },
  { key: "median", label: "Median" },
  { key: "delta7", label: "Δ 7d", num: true },
  { key: "pByCap", label: "P(by cap)", num: true },
  { key: "quality", label: "Quality" },
  { key: "venue", label: "Venue" },
];

function sortValue(r: Row, k: Key): number | string {
  switch (k) {
    case "name": return r.name.toLowerCase();
    case "implied": return r.implied ?? "9999";
    case "median": return r.medianSort;
    case "delta7": return r.delta7 === null ? Number.POSITIVE_INFINITY : Math.abs(r.delta7);
    case "pByCap": return r.pByCap ?? -1;
    case "quality": return QUALITY_RANK[quality(r.flags).level];
    case "venue": return r.venue;
  }
}

export default function EventTable({ rows }: { rows: Row[] }) {
  const [key, setKey] = useState<Key>("implied");
  const [asc, setAsc] = useState(true);
  const sorted = useMemo(() => {
    const out = [...rows].sort((a, b) => {
      const x = sortValue(a, key), y = sortValue(b, key);
      return x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name);
    });
    return asc ? out : out.reverse();
  }, [rows, key, asc]);

  function click(k: Key) {
    if (k === key) setAsc(!asc);
    else { setKey(k); setAsc(k !== "pByCap" && k !== "delta7"); }
  }

  return (
    <div className="table-scroll card" style={{ padding: 0 }}>
      <table>
        <thead>
          <tr>
            {COLS.map((c) => (
              <th key={c.key} className={c.num ? "num" : undefined}
                  aria-sort={key === c.key ? (asc ? "ascending" : "descending") : undefined}>
                <button onClick={() => click(c.key)}>
                  {c.label}
                  <span aria-hidden className="muted">{key === c.key ? (asc ? "↑" : "↓") : ""}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id}>
              <td className="wrapcell"><Link href={`/e/${r.id}/`}>{r.name}</Link></td>
              <td>
                {r.status === "active" ? fmtDate(r.implied) : <span className="muted">{r.status.replace("_", " ")}</span>}
                {r.mostlyCapped && <span className="muted small" title="Most probability is past the cap; see the median"> (capped)</span>}
              </td>
              <td>{r.median}</td>
              <td className="num"><Delta days={r.delta7} /></td>
              <td className="num">{r.pByCap === null ? "—" : <>{pct(r.pByCap)} <span className="muted small">by {r.cap ? fmtDate(r.cap) : "—"}</span></>}</td>
              <td><QualityBadge flags={r.flags} /></td>
              <td>{r.venue}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
