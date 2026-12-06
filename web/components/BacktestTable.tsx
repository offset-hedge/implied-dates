"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CATEGORY_LABEL } from "@/lib/categories";
import { outcomeText } from "@/lib/backtest";
import { fmtDate, venueLabel } from "@/lib/format";
import Miss from "./Miss";
import type { BacktestEventSummary } from "@/lib/types";

/** Only what the table shows (keeps the page payload small). */
export type TableEvent = Pick<BacktestEventSummary, "id" | "name" | "category" | "venues" | "n_days" | "error_30d" | "implied_30d" | "outcome" | "last_day">;

const STATUS: { k: string; label: string }[] = [
  { k: "all", label: "All" },
  { k: "occurred", label: "Happened" },
  { k: "not_by_cap", label: "Didn't happen in time" },
  { k: "pending", label: "Still open" },
];

type SortKey = "outcome" | "miss" | "days";

export default function BacktestTable({ events }: { events: TableEvent[] }) {
  const [status, setStatus] = useState("all");
  const [cat, setCat] = useState("all");
  const [sort, setSort] = useState<SortKey>("outcome");
  const counts = useMemo(() => {
    const n = new Map<string, number>([["all", events.length]]);
    events.forEach((e) => n.set(e.outcome.status, (n.get(e.outcome.status) ?? 0) + 1));
    return n;
  }, [events]);
  const cats = useMemo(() => {
    const n = new Map<string, number>();
    events.forEach((e) => { if (status === "all" || e.outcome.status === status) n.set(e.category ?? "other", (n.get(e.category ?? "other") ?? 0) + 1); });
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [events, status]);

  const shown = useMemo(() => {
    const rows = events.filter((e) => (status === "all" || e.outcome.status === status) && (cat === "all" || (e.category ?? "other") === cat));
    const when = (e: TableEvent) => e.outcome.date ?? e.outcome.cap ?? e.last_day ?? "";
    if (sort === "miss") return [...rows].sort((a, b) => Math.abs(b.error_30d ?? -1) - Math.abs(a.error_30d ?? -1));
    if (sort === "days") return [...rows].sort((a, b) => b.n_days - a.n_days);
    return [...rows].sort((a, b) => when(b).localeCompare(when(a)));
  }, [events, status, cat, sort]);

  const th = (k: SortKey, label: string, cls = "") => (
    <th className={cls} aria-sort={sort === k ? "descending" : undefined}><button onClick={() => setSort(k)}>{label}{sort === k ? " ↓" : ""}</button></th>
  );

  return (
    <>
      <div className="toolbar">
        <div className="pills" role="tablist" aria-label="Outcome">
          {STATUS.filter((s) => s.k === "all" || counts.get(s.k)).map((s) => (
            <button key={s.k} role="tab" aria-selected={status === s.k} className={status === s.k ? "on" : ""} onClick={() => { setStatus(s.k); setCat("all"); }}>
              {s.label} <span>{counts.get(s.k) ?? 0}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="pills pills-sm" role="tablist" aria-label="Category" style={{ marginBottom: 14 }}>
        <button role="tab" aria-selected={cat === "all"} className={cat === "all" ? "on" : ""} onClick={() => setCat("all")}>Every category</button>
        {cats.map(([k, n]) => (
          <button key={k} role="tab" aria-selected={cat === k} className={cat === k ? "on" : ""} onClick={() => setCat(k)}>
            {CATEGORY_LABEL[k] ?? k} <span>{n}</span>
          </button>
        ))}
      </div>
      <div className="table-scroll panel">
        <table>
          <thead>
            <tr>
              <th>Event</th>
              {th("outcome", "Outcome")}
              <th>Expected, 30 days before</th>
              {th("miss", "Miss", "num")}
              {th("days", "Days tracked", "num")}
              <th>Venues</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <tr key={e.id}>
                <td className="wrapcell"><Link href={`/backtest/${e.id}/`}>{e.name}</Link></td>
                <td>{outcomeText(e.outcome)}</td>
                <td>{fmtDate(e.implied_30d)}</td>
                <td className="num"><Miss days={e.error_30d} /></td>
                <td className="num">{e.n_days.toLocaleString("en-US")}</td>
                <td>{e.venues.map((v) => venueLabel(v.replace(/(_buckets)?(_\d+)?$/, ""))).filter((v, i, a) => a.indexOf(v) === i).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>
        “Expected” is that day&apos;s capped implied date; the miss compares it with what happened, counting anything after the cap as the cap.
      </p>
    </>
  );
}

