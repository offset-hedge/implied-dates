// The mark: a timing ladder drawn as a 5 × 4 grid. Lit cells climb left to right
// like the probability curve B(d); the ink line is the date read off it.
const LIT = [1, 1, 2, 3, 4];
const CELL = 3.2, GAP = 1.2, PAD = 0.6;

export default function BrandMark({ size = 22 }: { size?: number }) {
  const cells = [];
  for (let c = 0; c < 5; c++) {
    for (let r = 0; r < 4; r++) {
      const lit = 3 - r < LIT[c];
      cells.push(
        <rect key={`${c}-${r}`} x={PAD + c * (CELL + GAP)} y={PAD + r * (CELL + GAP)} width={CELL} height={CELL} rx={0.6}
              fill="var(--mint)" opacity={lit ? (r === 3 - (LIT[c] - 1) ? 1 : 0.72) : 0.16} />,
      );
    }
  }
  const x = PAD + 3 * (CELL + GAP) - GAP / 2;
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 22 22" aria-hidden focusable="false">
      {cells}
      <line x1={x} x2={x} y1={0.2} y2={21.8} stroke="var(--text)" strokeWidth={1.3} strokeLinecap="round" />
    </svg>
  );
}
