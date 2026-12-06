/** A signed miss in days: ▲ late (amber) / ▼ early (mint); the number stays in text ink. */
export default function Miss({ days }: { days: number | null | undefined }) {
  if (days === null || days === undefined) return <span className="muted">—</span>;
  if (days === 0) return <span className="delta">on the day</span>;
  const later = days > 0;
  return (
    <span className={`delta ${later ? "later" : "earlier"}`}>
      <span className="tri" aria-hidden>{later ? "▲" : "▼"}</span>
      {Math.abs(days)}d {later ? "late" : "early"}
    </span>
  );
}
