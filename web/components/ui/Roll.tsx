/**
 * Rolling button label (the offset-hedge.com idiom): on hover or focus the label
 * slides up and an identical copy rolls in from below. The copy is hidden from
 * assistive technology; reduced motion turns the roll off in CSS.
 */
export default function Roll({ children }: { children: string }) {
  return (
    <span className="btn-roll">
      <span className="btn-roll-a">{children}</span>
      <span className="btn-roll-b" aria-hidden>{children}</span>
    </span>
  );
}
