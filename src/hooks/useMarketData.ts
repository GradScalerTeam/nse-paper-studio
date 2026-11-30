import { useCallback, useEffect, useRef, useState } from "react";
import type { HistoryRow, Quote, RiskMetrics } from "../types/portfolio";
import { apiFetch } from "../lib/api";

/** The bridge caps symbols per request (quotes 40, risk 30), so big portfolios go in batches. */
function batches<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Live quotes for a set of symbols, refreshed every minute. */
export function useQuotes(symbols: string[]) {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const key = [...new Set(symbols)].sort().join(",");

  const refresh = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    const results = await Promise.all(
      batches(key.split(","), 40).map(async (batch) => {
        try {
          const res = await apiFetch(`/api/quotes?symbols=${encodeURIComponent(batch.join(","))}`);
          const data = (await res.json()) as {
            quotes?: Record<string, Quote>;
            errors?: Record<string, string>;
            error?: string;
          };
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          return { quotes: data.quotes || {}, errors: data.errors || {} };
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Quotes unavailable";
          return { quotes: {}, errors: Object.fromEntries(batch.map((s) => [s, msg])) };
        }
      })
    );
    setQuotes((prev) => Object.assign({ ...prev }, ...results.map((r) => r.quotes)));
    setErrors(Object.assign({}, ...results.map((r) => r.errors)));
    setLoading(false);
  }, [key]);

  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  return { quotes, errors, loading, refresh };
}

const historyCache = new Map<string, { at: number; rows: HistoryRow[] }>();

/** Daily price history from NSE (cached for 10 minutes in memory). */
export function useHistory(symbol: string | null, months: number) {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reqId = useRef(0);

  useEffect(() => {
    if (!symbol) {
      setRows(null);
      return;
    }
    const cacheKey = `${symbol}:${months}`;
    const hit = historyCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 10 * 60_000) {
      setRows(hit.rows);
      setError(null);
      return;
    }

    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    apiFetch(`/api/history?symbol=${encodeURIComponent(symbol)}&months=${months}`)
      .then(async (res) => {
        const data = (await res.json()) as { rows?: HistoryRow[]; error?: string };
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        return data.rows || [];
      })
      .then((r) => {
        if (id !== reqId.current) return;
        historyCache.set(cacheKey, { at: Date.now(), rows: r });
        setRows(r);
      })
      .catch((err) => {
        if (id === reqId.current) {
          setRows(null);
          setError(err instanceof Error ? err.message : "History unavailable");
        }
      })
      .finally(() => {
        if (id === reqId.current) setLoading(false);
      });
  }, [symbol, months]);

  return { rows, error, loading };
}

async function fetchHistory(key: { symbol?: string; index?: string }, months: number) {
  const cacheKey = `${key.symbol ?? `idx:${key.index}`}:${months}`;
  const hit = historyCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.rows;
  const qs = key.symbol
    ? `symbol=${encodeURIComponent(key.symbol)}`
    : `index=${encodeURIComponent(key.index ?? "")}`;
  const res = await apiFetch(`/api/history?${qs}&months=${months}`);
  const data = (await res.json()) as { rows?: HistoryRow[]; error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  const rows = data.rows || [];
  historyCache.set(cacheKey, { at: Date.now(), rows });
  return rows;
}

/**
 * History for several symbols (and optionally an index) at once — used for
 * sparklines and comparison charts. Missing series are simply left out.
 */
export function useHistories(symbols: string[], months: number, index?: string) {
  const [series, setSeries] = useState<Record<string, HistoryRow[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const key = `${[...new Set(symbols)].join(",")}|${index ?? ""}|${months}`;

  useEffect(() => {
    let cancelled = false;
    const [symPart, idx] = key.split("|");
    const syms = symPart ? symPart.split(",") : [];
    const jobs: { name: string; req: { symbol?: string; index?: string } }[] = [
      ...syms.map((s) => ({ name: s, req: { symbol: s } })),
      ...(idx ? [{ name: idx, req: { index: idx } }] : []),
    ];
    if (jobs.length === 0) {
      setSeries({});
      return;
    }
    setLoading(true);
    Promise.allSettled(jobs.map((j) => fetchHistory(j.req, months))).then((results) => {
      if (cancelled) return;
      const s: Record<string, HistoryRow[]> = {};
      const e: Record<string, string> = {};
      results.forEach((r, i) => {
        if (r.status === "fulfilled" && r.value.length) s[jobs[i].name] = r.value;
        else e[jobs[i].name] = r.status === "rejected" ? String(r.reason?.message ?? r.reason) : "No data";
      });
      setSeries(s);
      setErrors(e);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [key, months]);

  return { series, errors, loading };
}

/** Beta / volatility / 52-week metrics per symbol (free NSE data). */
export function useRiskMetrics(symbols: string[], enabled = true) {
  const [metrics, setMetrics] = useState<Record<string, RiskMetrics>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = [...new Set(symbols)].sort().join(",");

  useEffect(() => {
    if (!enabled || !key) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all(
      batches(key.split(","), 30).map(async (batch) => {
        const res = await apiFetch(`/api/risk?symbols=${encodeURIComponent(batch.join(","))}`);
        const data = (await res.json()) as { metrics?: Record<string, RiskMetrics>; error?: string };
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        return data.metrics || {};
      })
    )
      .then((parts) => {
        if (!cancelled) setMetrics(Object.assign({}, ...parts));
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Risk data unavailable"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);

  return { metrics, loading, error };
}

export interface SymbolMatch {
  symbol: string;
  lastClose: number;
  changePct: number;
  lastDate: string;
}

export async function searchSymbols(q: string): Promise<SymbolMatch[]> {
  const res = await apiFetch(`/api/symbols?q=${encodeURIComponent(q)}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: SymbolMatch[] };
  return data.results || [];
}
