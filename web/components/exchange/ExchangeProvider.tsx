"use client";

// One exchange connection for the whole page: the signed-in user, their account
// summary, and a `version` counter that bumps after every trade so views refetch.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { EXCHANGE_MODE, type Mode } from "@/lib/exchange/config";
import type { ExchangeApi, LocalSeed, Summary, User } from "@/lib/exchange/types";

type Ctx = {
  mode: Mode;
  api: ExchangeApi | null;
  ready: boolean; // backend loaded and session known
  error: string | null;
  user: User | null;
  summary: Summary | null;
  version: number;
  refresh: () => void;
};

const ExchangeContext = createContext<Ctx>({
  mode: "off", api: null, ready: false, error: null, user: null, summary: null, version: 0, refresh: () => {},
});

export function useExchange() {
  return useContext(ExchangeContext);
}

export default function ExchangeProvider({ seed, children }: { seed: LocalSeed | null; children: React.ReactNode }) {
  const [api, setApi] = useState<ExchangeApi | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (EXCHANGE_MODE === "off") return;
    let off = () => {};
    let live = true;
    (async () => {
      try {
        // Written with process.env so the bundler drops the backend this build doesn't use
        // (PGlite's WebAssembly is ~20 MB and only ships in local builds).
        let a: ExchangeApi;
        if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
          a = (await import("@/lib/exchange/supabase")).createSupabaseApi();
        } else if (process.env.NEXT_PUBLIC_EXCHANGE === "local") {
          a = await (await import("@/lib/exchange/local")).createLocalApi(seed!);
        } else {
          return;
        }
        if (!live) return;
        setUser(await a.getUser());
        off = a.onAuthChange((u) => { setUser(u); setVersion((v) => v + 1); });
        setApi(a);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (live) setReady(true);
      }
    })();
    return () => { live = false; off(); };
  }, [seed]);

  useEffect(() => {
    if (!api || !user) { setSummary(null); return; }
    let live = true;
    api.summary().then((s) => { if (live) setSummary(s); }).catch(() => {});
    return () => { live = false; };
  }, [api, user, version]);

  const value = useMemo(() => ({ mode: EXCHANGE_MODE, api, ready, error, user, summary, version, refresh }),
    [api, ready, error, user, summary, version, refresh]);
  return <ExchangeContext.Provider value={value}>{children}</ExchangeContext.Provider>;
}

/** Refetch `load` whenever the exchange changes (a trade, sign-in) and every `pollMs` while visible. */
export function useLive<T>(load: ((api: ExchangeApi) => Promise<T>) | null, deps: unknown[], pollMs = 15_000) {
  const { api, version } = useExchange();
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!pollMs) return;
    const id = window.setInterval(() => { if (document.visibilityState === "visible") setTick((t) => t + 1); }, pollMs);
    return () => window.clearInterval(id);
  }, [pollMs]);
  useEffect(() => {
    if (!api || !load) return;
    let live = true;
    load(api).then((d) => { if (live) { setData(d); setErr(null); } }).catch((e) => { if (live) setErr(e.message ?? String(e)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, version, tick, ...deps]);
  return { data, err };
}
