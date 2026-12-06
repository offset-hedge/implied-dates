"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { errorText } from "@/lib/exchange/config";
import { useExchange } from "./ExchangeProvider";

export default function AccountView() {
  const { mode, ready, user, summary, api, refresh, error } = useExchange();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (summary) setName(summary.display_name); }, [summary?.display_name]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    setMsg(null);
    try { const t = await fn(); if (t) setMsg({ ok: true, text: t }); refresh(); }
    catch (e) { setMsg({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  }

  if (mode === "off") return <p className="note">The exchange isn&apos;t open yet. Sign-up opens when it does.</p>;
  if (!ready) return <p className="muted">Loading…</p>;
  if (error) return <p className="error">Exchange unavailable: {error}</p>;

  if (!user) {
    return (
      <div className="panel narrow">
        <h2 style={{ marginTop: 0 }}>Sign in or create an account</h2>
        <p className="muted small">
          {mode === "local"
            ? "Local development exchange: you're signed in straight away, no email is sent. Use different emails to try several traders."
            : "We'll email you a one-time sign-in link. No password. New accounts start with $10,000 in paper money."}
        </p>
        <form onSubmit={(e) => { e.preventDefault(); run(async () => {
          const r = await api!.signIn(email);
          return r === "sent" ? `Check ${email} for a sign-in link. It opens this page.` : undefined;
        }); }}>
          <label className="field">
            <span>Email</span>
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </label>
          <button className="btn primary block" disabled={busy || !email}>{busy ? "Sending…" : mode === "local" ? "Sign in" : "Email me a sign-in link"}</button>
        </form>
        {msg && <p className={msg.ok ? "ok" : "error"} role="status">{msg.text}</p>}
        <p className="fine">Paper money only: no deposits, no withdrawals, no prizes. Your email is used only to sign you in and is never shown to anyone.</p>
      </div>
    );
  }

  return (
    <div className="panel narrow">
      <p className="small muted" style={{ marginTop: 0 }}>Signed in as {user.email}</p>
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api!.setDisplayName(name); return "Name saved."; }); }}>
        <label className="field">
          <span>Display name (shown on the leaderboard)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} minLength={3} maxLength={20} pattern="[A-Za-z0-9_\-]{3,20}" required />
        </label>
        <button className="btn block" disabled={busy || name === summary?.display_name}>Save name</button>
      </form>
      {msg && <p className={msg.ok ? "ok" : "error"} role="status">{msg.text}</p>}
      <div className="row-gap">
        <Link className="btn" href="/portfolio/">Portfolio</Link>
        <button className="btn" onClick={() => run(() => api!.signOut())}>Sign out</button>
        <button className="btn danger" disabled={busy} onClick={() => {
          if (window.confirm("Delete your account, positions and trade history? This can't be undone.")) run(() => api!.deleteAccount());
        }}>Delete account</button>
        {api?.resetLocal && <button className="btn" onClick={() => { if (window.confirm("Wipe the local exchange?")) api.resetLocal!(); }}>Reset local exchange</button>}
      </div>
      <p className="fine">
        What&apos;s stored: your email (for sign-in only, never shown), your display name, orders, trades and balances.
        Deleting your account removes all of it except anonymous trade prints.
      </p>
    </div>
  );
}
