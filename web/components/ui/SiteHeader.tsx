"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import AccountChip from "@/components/exchange/AccountChip";
import BrandMark from "./BrandMark";

const NAV = [
  { href: "/", label: "Markets" },
  { href: "/leaderboard/", label: "Leaderboard" },
  { href: "/portfolio/", label: "Portfolio" },
  { href: "/methodology/", label: "How It Works" },
];

/**
 * The offset-hedge.com header: a full-width bar at the top that detaches into a
 * floating pill once the page scrolls. On phones the links move into a Menu panel.
 */
export default function SiteHeader() {
  const path = usePathname() ?? "/";
  const [condensed, setCondensed] = useState(false);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ticking = false;
    const apply = () => { setCondensed(window.scrollY > 24); ticking = false; };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(apply); } };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onDown = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [open]);

  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/e/") : path.startsWith(href));

  return (
    <header className={`site-header${condensed ? " is-condensed" : ""}`}>
      <div className="nav" ref={menuRef}>
        <Link href="/" className="wordmark"><BrandMark />Implied Dates</Link>
        <nav className="nav-pills" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}>{n.label}</Link>
          ))}
        </nav>
        <div className="nav-actions">
          <AccountChip />
          <button className="nav-toggle" aria-label="Menu" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>
            <span className="nav-toggle-bars" aria-hidden /><span className="nav-toggle-label">Menu</span>
          </button>
        </div>
        <div id="site-menu" className="site-menu" data-open={open ? "" : undefined}>
          <span className="menu-group-title">Implied Dates</span>
          <ul>
            {NAV.map((n) => (
              <li key={n.href}><Link href={n.href} aria-current={active(n.href) ? "page" : undefined}>{n.label}</Link></li>
            ))}
          </ul>
        </div>
      </div>
    </header>
  );
}
