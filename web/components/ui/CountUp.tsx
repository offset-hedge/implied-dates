"use client";

import { useEffect, useRef, useState } from "react";
import { fmtDate, fromDays } from "@/lib/format";
import { fmtPnl, fmtUsd } from "@/lib/money";

const FORMATS = {
  date: (v: number) => fmtDate(fromDays(Math.round(v))),
  usd: (v: number) => fmtUsd(v),
  pnl: (v: number) => fmtPnl(v),
};

/**
 * A figure that counts to its value once, on first render (ease-out cubic), as on
 * offset-hedge.com. The server renders the final value, so the static page and
 * reduced motion both show the real number; later changes (a live refresh) jump
 * straight to the new value.
 */
export default function CountUp({ to, from, as = "usd", duration = 900 }: {
  to: number;
  from?: number;
  as?: keyof typeof FORMATS;
  duration?: number;
}) {
  const [value, setValue] = useState(to);
  const played = useRef(false);

  useEffect(() => {
    if (played.current || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      played.current = true;
      setValue(to);
      return;
    }
    played.current = true;
    const start = from ?? 0;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      setValue(t < 1 ? start + (to - start) * (1 - Math.pow(1 - t, 3)) : to);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); setValue(to); };
  }, [to, from, duration]);

  return <span className="count">{FORMATS[as](value)}</span>;
}
