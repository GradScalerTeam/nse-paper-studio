/**
 * Large / mid / small cap, served by the bridge (server/marketcap.mjs) from the
 * most accurate source that covers the stock: AMFI's official half-yearly list
 * by symbol, then the same list by ISIN (renamed symbols), then NSE index
 * membership as an estimate for newer listings.
 */

/** A: AMFI by symbol · I: AMFI by ISIN (symbol renamed) · N: NSE index estimate */
export type CapSource = "A" | "I" | "N";

export interface MarketCapList {
  asOf: string | null;
  /** "Jul–Dec 2025" */
  period: string | null;
  source: string | null;
  /** when the NSE index lists were fetched */
  indicesAsOf: string | null;
  /** SYMBOL → [AMFI rank, 6-month average market cap in ₹ crore, class, source]; rank and cap are null for estimates */
  symbols: Record<string, [number | null, number | null, "L" | "M" | "S", CapSource]>;
}

export type CapClass = "Large cap" | "Mid cap" | "Small cap" | "ETF / Fund" | "Not ranked";

/** Display order, biggest companies first. */
export const CAP_ORDER: CapClass[] = ["Large cap", "Mid cap", "Small cap", "ETF / Fund", "Not ranked"];

export interface CapInfo {
  cls: CapClass;
  /** short tag for tight spaces: "Large", "Mid", "Small", "ETF" */
  short: string;
  rank: number | null;
  /** 6-month average market cap, ₹ crore */
  capCr: number | null;
  /** true when the class comes from NSE index membership, not AMFI's list */
  estimated: boolean;
  /** one line on where the class comes from */
  basis: string;
}

const NAMES = { L: "Large cap", M: "Mid cap", S: "Small cap" } as const;
const INDEX_NAME = { L: "NIFTY 100", M: "NIFTY Midcap 150", S: "NIFTY Smallcap 250 / Microcap 250" } as const;
// checked only after the AMFI lookup misses, so listed companies like SKYGOLD stay companies
const ETF_RE = /(BEES|ETF|IETF|GOLD|SILVER)$|^(GOLD|SILVER|MON100|MAFANG|MASPTOP|LIQUID)/;
const SHORT: Record<CapClass, string> = {
  "Large cap": "Large",
  "Mid cap": "Mid",
  "Small cap": "Small",
  "ETF / Fund": "ETF",
  "Not ranked": "—",
};

export function capOf(symbol: string, list: MarketCapList | null): CapInfo {
  const hit = list?.symbols[symbol.toUpperCase()];
  if (hit) {
    const cls = NAMES[hit[2]];
    const [rank, capCr, , src] = hit;
    const period = list?.period ? ` (${list.period})` : "";
    const basis =
      src === "N"
        ? `Estimated: not in AMFI's list yet, placed by its NSE index (${INDEX_NAME[hit[2]]})`
        : src === "I"
          ? `AMFI official list${period}, matched by ISIN (symbol changed since)`
          : `AMFI official list${period}`;
    return { cls, short: SHORT[cls], rank, capCr, estimated: src === "N", basis };
  }
  const etf = ETF_RE.test(symbol.toUpperCase());
  const cls: CapClass = etf ? "ETF / Fund" : "Not ranked";
  return {
    cls,
    short: SHORT[cls],
    rank: null,
    capCr: null,
    estimated: false,
    basis: etf ? "Exchange-traded fund, not a company" : "Not in AMFI's list or any NSE index yet",
  };
}

/** CSS colour class for a cap class (shared by tags, donut and table). */
export const capTone = (cls: CapClass) =>
  ({
    "Large cap": "cap-large",
    "Mid cap": "cap-mid",
    "Small cap": "cap-small",
    "ETF / Fund": "cap-etf",
    "Not ranked": "cap-none",
  })[cls];

/** "₹3.09 lakh cr" / "₹8,450 cr" */
export function capSize(cr: number): string {
  if (cr >= 100_000) return `₹${(cr / 100_000).toFixed(2)} lakh cr`;
  return `₹${Math.round(cr).toLocaleString("en-IN")} cr`;
}
