import { quality } from "@/lib/flags";
import { deltaText } from "@/lib/format";

export function QualityBadge({ flags }: { flags: string[] }) {
  const q = quality(flags);
  const title = flags.length ? flags.join(", ") : "no quality flags";
  return (
    <span className={`badge ${q.level}`} title={title}>
      <span className="icon" aria-hidden>{q.icon}</span>
      {q.label}
    </span>
  );
}

export function Delta({ days }: { days: number | null | undefined }) {
  if (days === null || days === undefined) return <span className="muted">—</span>;
  if (days === 0) return <span className="delta">no change</span>;
  const cls = days > 0 ? "later" : "earlier";
  return (
    <span className={`delta ${cls}`}>
      <span className="tri" aria-hidden>{days > 0 ? "▲" : "▼"}</span>
      {deltaText(days)}
    </span>
  );
}
