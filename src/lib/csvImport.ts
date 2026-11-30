import type { HoldingInput } from "../hooks/usePortfolio";
import { apiFetch } from "./api";
import { readXlsx } from "./xlsx";

/**
 * Reads holdings from a CSV or Excel (.xlsx) file. Works with the usual broker
 * exports (Zerodha, Upstox, Angel One, ICICI Direct…) and hand-made sheets: it looks
 * for a symbol, quantity and average price column by name, skips any title
 * rows above the header, and merges repeated symbols into one position.
 */

export interface CsvRow {
  /** 1-based CSV line or Excel row number, for error messages */
  line: number;
  input?: HoldingInput;
  error?: string;
}

export interface CsvParseResult {
  rows: CsvRow[];
  /** header names that were matched, for the preview */
  columns?: { symbol: string; quantity: string; avgPrice: string; note?: string };
  /** Excel only: the sheet the holdings were read from */
  sheet?: string;
  error?: string;
}

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9&_.-]{0,24}$/;

const ALIASES = {
  symbol: [
    "symbol", "nse symbol", "trading symbol", "tradingsymbol", "instrument", "scrip", "scrip code",
    "scrip name", "stock symbol", "stock", "ticker", "security", "security id", "company symbol",
  ],
  quantity: [
    "quantity", "qty", "qty.", "net qty", "net quantity", "quantity available", "available qty",
    "holding qty", "holdings", "shares", "no. of shares", "units", "total quantity",
  ],
  avgPrice: [
    "avg price", "avg. price", "average price", "avg cost", "avg. cost", "average cost",
    "avg buy price", "average buy price", "buy price", "buy avg", "buy avg price", "cost price",
    "purchase price", "avg rate", "average rate",
  ],
  note: ["note", "notes", "remark", "remarks", "comment", "comments"],
  sector: ["sector", "industry", "sector name", "industry group"],
};

/** Splits CSV text into rows of cells, honouring quotes, "" escapes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += c;
    }
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ").replace(/[()₹:]/g, "").trim();

function findColumn(header: string[], names: string[]): number {
  const cells = header.map(norm);
  for (const name of names) {
    const i = cells.indexOf(name);
    if (i >= 0) return i;
  }
  return -1;
}

/** "NSE:INFY", "INFY-EQ", "INFY.NS", Zerodha's "GOLDBEES-E" → plain NSE symbol */
export function cleanSymbol(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/^(NSE|BSE)\s*:\s*/, "")
    .replace(/\.(NS|NSE|BO|BSE)$/, "")
    .replace(/-(EQ|BE|BZ|BL|SM|ST|E|F)$/, "");
}

/** "₹1,234.50", "Rs. 1,234.50" → 1234.5 */
function parseNumber(raw: string): number {
  const cleaned = raw.trim().replace(/[₹,\s]|Rs\.?|INR/gi, "");
  return cleaned === "" ? NaN : Number(cleaned);
}

export function readHoldingsCsv(text: string): CsvParseResult {
  return readHoldingsTable(parseCsv(text));
}

export function readHoldingsTable(table: string[][]): CsvParseResult {
  const headerIdx = table.findIndex(
    (r) =>
      findColumn(r, ALIASES.symbol) >= 0 &&
      findColumn(r, ALIASES.quantity) >= 0 &&
      findColumn(r, ALIASES.avgPrice) >= 0
  );
  if (headerIdx < 0) {
    return {
      rows: [],
      error:
        "Couldn't find the columns. The CSV needs a header row with a symbol column (e.g. Symbol), a quantity column (e.g. Quantity) and an average price column (e.g. Avg Price).",
    };
  }

  const header = table[headerIdx];
  const col = {
    symbol: findColumn(header, ALIASES.symbol),
    quantity: findColumn(header, ALIASES.quantity),
    avgPrice: findColumn(header, ALIASES.avgPrice),
    note: findColumn(header, ALIASES.note),
    sector: findColumn(header, ALIASES.sector),
  };

  // Merge repeated symbols (e.g. several lots) into one weighted-average position.
  const bySymbol = new Map<string, CsvRow>();
  const rows: CsvRow[] = [];

  table.slice(headerIdx + 1).forEach((cells, i) => {
    const line = headerIdx + i + 2;
    if (cells.every((c) => c.trim() === "")) return;
    const rawSymbol = cells[col.symbol] ?? "";
    // Totals / footer lines usually have no symbol and no quantity.
    if (!rawSymbol.trim() && !(cells[col.quantity] ?? "").trim()) return;
    if (/^(total|grand total|net)$/i.test(rawSymbol.trim())) return;

    const symbol = cleanSymbol(rawSymbol);
    const quantity = parseNumber(cells[col.quantity] ?? "");
    const avgPrice = parseNumber(cells[col.avgPrice] ?? "");
    const note = col.note >= 0 ? (cells[col.note] ?? "").trim() : "";
    const sector = col.sector >= 0 ? (cells[col.sector] ?? "").trim() : "";

    let error: string | undefined;
    if (!SYMBOL_RE.test(symbol)) error = `"${rawSymbol.trim() || "(blank)"}" isn't an NSE symbol`;
    else if (!Number.isFinite(quantity) || quantity <= 0) error = "Quantity must be above 0";
    else if (!Number.isInteger(quantity)) error = `Quantity must be a whole number (file has ${quantity})`;
    else if (!Number.isFinite(avgPrice) || avgPrice <= 0) error = "Average price must be above 0";

    if (error) {
      rows.push({ line, error });
      return;
    }

    const existing = bySymbol.get(symbol);
    if (existing?.input) {
      const qty = existing.input.quantity + quantity;
      existing.input.avgPrice =
        Math.round(((existing.input.avgPrice * existing.input.quantity + avgPrice * quantity) / qty) * 100) / 100;
      existing.input.quantity = qty;
      return;
    }
    const row: CsvRow = { line, input: { symbol, quantity, avgPrice, note: note || undefined, sector: sector || undefined } };
    bySymbol.set(symbol, row);
    rows.push(row);
  });

  return {
    rows,
    columns: {
      symbol: header[col.symbol].trim(),
      quantity: header[col.quantity].trim(),
      avgPrice: header[col.avgPrice].trim(),
      note: col.note >= 0 ? header[col.note].trim() : undefined,
    },
  };
}

/**
 * Reads a CSV or .xlsx file. For a workbook, every sheet is tried and the one
 * with the most usable rows wins (fewest skipped rows on a tie), so an export
 * with Equity / Mutual Funds / Combined sheets picks Equity.
 */
export async function readHoldingsFile(file: File): Promise<CsvParseResult> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) {
    return { rows: [], error: "Old .xls files aren't supported. Save it as .xlsx or .csv and try again." };
  }
  if (!name.endsWith(".xlsx")) return readHoldingsCsv(await file.text());

  let sheets;
  try {
    sheets = await readXlsx(await file.arrayBuffer());
  } catch {
    return { rows: [], error: "Couldn't read that Excel file. Try saving it again as .xlsx or .csv." };
  }

  const score = (r: CsvParseResult) => {
    const ok = r.rows.filter((row) => row.input).length;
    return { ok, bad: r.rows.length - ok };
  };
  let best: CsvParseResult | null = null;
  for (const sheet of sheets) {
    const result = readHoldingsTable(sheet.rows);
    if (result.error) continue;
    const s = score(result);
    const b = best ? score(best) : null;
    if (!b || s.ok > b.ok || (s.ok === b.ok && s.bad < b.bad)) best = { ...result, sheet: sheet.name };
  }
  return (
    best ?? {
      rows: [],
      error:
        "Couldn't find the columns in any sheet. A sheet needs a header row with a symbol column (e.g. Symbol), a quantity column (e.g. Quantity) and an average price column (e.g. Avg Price).",
    }
  );
}

export type NseCheck =
  | { status: "ok" | "converted" | "inactive"; symbol: string; lastClose: number; lastDate: string }
  | { status: "not-found"; symbol: string; suggestions: string[] };

/** Asks the bridge to check symbols against NSE data (no AI quota used). */
export async function checkSymbolsWithNse(symbols: string[]): Promise<Record<string, NseCheck>> {
  const res = await apiFetch("/api/verify-symbols", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ symbols }),
  });
  const data = (await res.json().catch(() => null)) as { results?: Record<string, NseCheck>; error?: string } | null;
  if (!data) throw new Error("the local bridge isn't reachable");
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.results || {};
}

export interface CheckedHolding extends HoldingInput {
  /** the symbol as written in the file, when NSE matched it to a different one */
  from?: string;
}

export interface ExcludedHolding {
  input: HoldingInput;
  reason: string;
}

/**
 * Applies NSE check results: renames converted symbols (merging any that now
 * collide, at their weighted average price) and drops symbols NSE doesn't
 * trade. Symbols missing from `checks` are kept as they are.
 */
export function applyNseChecks(
  inputs: HoldingInput[],
  checks: Record<string, NseCheck>
): { ready: CheckedHolding[]; excluded: ExcludedHolding[] } {
  const ready = new Map<string, CheckedHolding>();
  const excluded: ExcludedHolding[] = [];

  for (const input of inputs) {
    const check = checks[input.symbol];
    if (check?.status === "inactive") {
      excluded.push({ input, reason: `No longer traded on NSE (last trade ${check.lastDate})` });
      continue;
    }
    if (check?.status === "not-found") {
      const hint = check.suggestions.length ? `. Did you mean ${check.suggestions.join(", ")}?` : "";
      excluded.push({ input, reason: `Not found on NSE${hint}` });
      continue;
    }
    const symbol = check?.status === "converted" ? check.symbol : input.symbol;
    const prev = ready.get(symbol);
    if (prev) {
      const qty = prev.quantity + input.quantity;
      prev.avgPrice = Math.round(((prev.avgPrice * prev.quantity + input.avgPrice * input.quantity) / qty) * 100) / 100;
      prev.quantity = qty;
      continue;
    }
    ready.set(symbol, { ...input, symbol, from: symbol !== input.symbol ? input.symbol : undefined });
  }
  return { ready: [...ready.values()], excluded };
}
