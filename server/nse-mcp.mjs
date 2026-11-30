/**
 * Minimal MCP (streamable HTTP) client for the public NSE MCP servers.
 * Used for raw market data — quotes, history, symbol search — so the UI gets
 * real numbers without spending any model quota.
 */

export const NSE_SERVERS = {
  bhavcopy: "https://mcp.nseindia.in/bhavcopy/cm/mcp",
  market: "https://mcp.nseindia.in/cmmkt/mcp",
};

const sessions = new Map(); // url -> Promise<sessionId|null>
let rpcId = 10;

async function post(url, body, sessionId) {
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    const line = text.split("\n").find((l) => l.startsWith("data:"));
    if (line) json = JSON.parse(line.slice(5));
  }
  return { status: res.status, json, sessionId: res.headers.get("mcp-session-id") || sessionId };
}

async function openSession(url) {
  const init = await post(url, {
    jsonrpc: "2.0",
    id: rpcId++,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "zubi-dubi-bridge", version: "1.0" },
    },
  });
  if (init.status >= 400) throw new Error(`MCP initialize failed (HTTP ${init.status})`);
  if (init.sessionId) {
    await post(url, { jsonrpc: "2.0", method: "notifications/initialized" }, init.sessionId);
  }
  return init.sessionId || null;
}

function getSession(url, fresh = false) {
  if (fresh || !sessions.has(url)) {
    const p = openSession(url).catch((err) => {
      sessions.delete(url);
      throw err;
    });
    sessions.set(url, p);
  }
  return sessions.get(url);
}

/** Calls an MCP tool and returns its JSON text content parsed. */
export async function callTool(server, name, args, retried = false) {
  const url = NSE_SERVERS[server];
  const sid = await getSession(url, retried);
  const res = await post(
    url,
    { jsonrpc: "2.0", id: rpcId++, method: "tools/call", params: { name, arguments: args } },
    sid
  );

  // Expired session → reopen once.
  if ((res.status === 404 || res.status === 400) && !retried) return callTool(server, name, args, true);
  if (res.json?.error) throw new Error(res.json.error.message || `MCP error calling ${name}`);

  const result = res.json?.result;
  const text = (result?.content || []).map((c) => c.text || "").join("");
  if (result?.isError) throw new Error(text || `${name} failed`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Unexpected ${name} response`);
  }
}

/* ------------------------------------------------------------------ */
/* Cached helpers                                                      */
/* ------------------------------------------------------------------ */

const cache = new Map(); // key -> { at, value }

async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

export const SYMBOL_RE = /^[A-Z0-9][A-Z0-9&_.-]{0,24}$/;

export function getQuote(symbol) {
  return cached(`quote:${symbol}`, 30_000, async () => {
    const data = await callTool("market", "cm_get_stock_quote", { symbol });
    const s = data?.stock;
    if (!s) throw new Error(`No quote for ${symbol}`);
    return {
      symbol: s.symbol,
      ltp: s.lastTradedPrice,
      change: s.change,
      changePct: s.perChange,
      prevClose: s.preClosePrice,
      open: s.openPrice,
      high: s.highPrice,
      low: s.lowPrice,
      high52: s.fiftyTwoWeekHigh,
      low52: s.fiftyTwoWeekLow,
      volume: s.volume,
      asOf: s.latestTimestamp || data.updatedAt,
    };
  });
}

export async function getQuotes(symbols) {
  const quotes = {};
  const errors = {};
  // small concurrency limit to be polite to the public server
  const queue = [...symbols];
  const worker = async () => {
    while (queue.length) {
      const sym = queue.shift();
      try {
        quotes[sym] = await getQuote(sym);
      } catch (err) {
        errors[sym] = err instanceof Error ? err.message : String(err);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, symbols.length) }, worker));
  return { quotes, errors };
}

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

/** Daily OHLCV for up to 12 months (fetched in 3-month windows). */
export function getHistory(symbol, months) {
  const m = Math.max(1, Math.min(12, months));
  return cached(`hist:${symbol}:${m}`, 10 * 60_000, async () => {
    const rows = new Map();
    let end = new Date();
    let remaining = m;
    while (remaining > 0) {
      const chunk = Math.min(3, remaining);
      const data = await callTool("bhavcopy", "get_stock_history", {
        symbol,
        months: chunk,
        endDate: isoDate(end),
      });
      for (const r of data?.data || []) {
        if (r.date && typeof r.close === "number") {
          rows.set(r.date, {
            date: r.date,
            open: r.open,
            high: r.high,
            low: r.low,
            close: r.close,
            volume: r.volume,
          });
        }
      }
      if (!data?.from_date) break;
      end = new Date(data.from_date);
      end.setDate(end.getDate() - 1);
      remaining -= chunk;
    }
    return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
  });
}

export const INDEX_RE = /^[A-Za-z0-9 &()./-]{3,40}$/;

/** Daily closes for an NSE index, e.g. "NIFTY 50" (up to 12 months). */
export function getIndexHistory(indexName, months) {
  const m = Math.max(1, Math.min(12, months));
  return cached(`ihist:${indexName}:${m}`, 10 * 60_000, async () => {
    const rows = new Map();
    let end = new Date();
    let remaining = m;
    while (remaining > 0) {
      const chunk = Math.min(3, remaining);
      const data = await callTool("bhavcopy", "get_index_history", {
        indexName,
        months: chunk,
        endDate: isoDate(end),
      });
      for (const r of data?.data || []) {
        const date = r.date || r.tradeDate || r.timestamp;
        if (date && typeof r.close === "number") {
          rows.set(date, { date, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume });
        }
      }
      if (!data?.from_date) break;
      end = new Date(data.from_date);
      end.setDate(end.getDate() - 1);
      remaining -= chunk;
    }
    return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
  });
}

/** Risk metrics for one stock: beta/correlation/return vs NIFTY, volatility, 52-week position. */
export function getRiskMetrics(symbol, months = 3) {
  return cached(`risk:${symbol}:${months}`, 30 * 60_000, async () => {
    const today = isoDate(new Date());
    const [vsIndex, vol, range] = await Promise.allSettled([
      callTool("bhavcopy", "get_stock_vs_index", { symbol, indexName: "NIFTY 50", months, date: today }),
      callTool("bhavcopy", "get_volatility", { symbol, days: 60 }),
      callTool("bhavcopy", "get_52_week_high_low", { symbol }),
    ]);
    const v = vsIndex.status === "fulfilled" ? vsIndex.value : null;
    const vo = vol.status === "fulfilled" ? vol.value : null;
    const r = range.status === "fulfilled" ? range.value : null;
    return {
      symbol,
      beta: v?.beta ?? null,
      correlation: v?.correlation ?? null,
      stockReturnPct: v?.stock?.return_pct ?? null,
      indexReturnPct: v?.index?.return_pct ?? null,
      outperformancePts: v?.outperformance_pct_points ?? null,
      volatilityPct: vo?.annualized_volatility_pct ?? null,
      volatilityLabel: vo?.interpretation ?? null,
      high52: r?.["52w_high"] ?? null,
      low52: r?.["52w_low"] ?? null,
      positionInRangePct: r?.position_in_range_pct ?? null,
      fromHighPct: r?.from_52w_high_pct ?? null,
    };
  });
}

export async function getRiskMetricsMany(symbols) {
  const out = {};
  const queue = [...symbols];
  const worker = async () => {
    while (queue.length) {
      const sym = queue.shift();
      try {
        out[sym] = await getRiskMetrics(sym);
      } catch (err) {
        out[sym] = { symbol: sym, error: err instanceof Error ? err.message : String(err) };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, symbols.length) }, worker));
  return out;
}

export function searchSymbols(query) {
  return cached(`search:${query.toLowerCase()}`, 60 * 60_000, async () => {
    const data = await callTool("bhavcopy", "search_symbols", { query });
    return (data?.results || []).map((r) => ({
      symbol: r.symbol,
      lastClose: r.last_close,
      changePct: r.pct_change,
      lastDate: r.last_date,
    }));
  });
}

const DAY_MS = 86_400_000;

/**
 * Checks imported symbols against NSE (Bhavcopy data, no model quota).
 *  - ok: trades on NSE now
 *  - converted: not found as written, but exactly one currently traded NSE
 *    symbol matches it (e.g. a broker suffix or a shortened name)
 *  - inactive: an NSE symbol that stopped trading (delisted, merged, renamed)
 *  - not-found: no NSE symbol; `suggestions` lists close active matches
 * "Trading now" means a close within 10 days of the newest date NSE returned.
 */
export async function verifySymbols(symbols) {
  const quotes = new Map();
  for (let i = 0; i < symbols.length; i += 50) {
    const data = await callTool("bhavcopy", "get_bulk_quote", { symbols: symbols.slice(i, i + 50) });
    for (const q of data?.quotes || []) quotes.set(q.symbol, q);
  }

  const dates = [...quotes.values()].filter((q) => !q.error && q.date).map((q) => Date.parse(q.date));
  const latest = dates.length ? Math.max(...dates) : Date.now();
  const active = (date) => Boolean(date) && latest - Date.parse(date) <= 10 * DAY_MS;

  const out = {};
  const unknown = [];
  for (const sym of symbols) {
    const q = quotes.get(sym);
    if (q && !q.error) {
      out[sym] = active(q.date)
        ? { status: "ok", symbol: sym, lastClose: q.close, lastDate: q.date }
        : { status: "inactive", symbol: sym, lastClose: q.close, lastDate: q.date };
    } else {
      unknown.push(sym);
    }
  }

  // Unknown symbols: search NSE for the symbol and for it without its last
  // "-suffix", "." or "_" part, and accept a single currently traded match.
  const queue = [...unknown];
  const worker = async () => {
    while (queue.length) {
      const sym = queue.shift();
      const variants = [...new Set([sym, sym.replace(/[-._][A-Z0-9]{1,3}$/, ""), sym.replace(/[^A-Z0-9&]/g, "")])].filter(
        (v) => v.length >= 2
      );
      const found = new Map();
      for (const v of variants) {
        try {
          for (const r of await searchSymbols(v)) if (active(r.lastDate)) found.set(r.symbol, r);
        } catch {
          /* treat as no match */
        }
      }
      const matches = [...found.values()];
      const exact = matches.filter((m) => variants.includes(m.symbol));
      const pick = exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : null;
      out[sym] = pick
        ? { status: "converted", symbol: pick.symbol, lastClose: pick.lastClose, lastDate: pick.lastDate }
        : { status: "not-found", symbol: sym, suggestions: matches.slice(0, 5).map((m) => m.symbol) };
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, unknown.length) }, worker));
  return out;
}
