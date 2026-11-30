import type { HistoryRow, ReportRecord } from "../types/portfolio";
import type { Position } from "./positions";
import { inrWhole as inrShort, signedPct } from "./format";
import { CAP_ORDER, capOf, type CapClass, type MarketCapList } from "./marketCap";

/**
 * Portfolio analytics computed from holdings, live quotes and NSE price
 * history only — no AI call, so the dashboard costs no quota.
 */

export interface Slice {
  label: string;
  value: number;
  /** share of the total, 0-100 */
  pct: number;
  /** symbols folded into this slice (sectors and "Others") */
  members: string[];
}

const ETF_RE = /(BEES|ETF|IETF)$|^(GOLD|SILVER|MON100|MAFANG|MASPTOP)/;

/** "FINANCIAL SERVICES" → "Financial Services" */
function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\b(Fmcg|Etf|It)\b/g, (w) => w.toUpperCase());
}

/**
 * Sector for each holding: the import file's Sector column first, then the AI
 * portfolio report's classification, then "ETF" by symbol, else Unclassified.
 */
export function sectorOf(p: Position, report?: ReportRecord): string {
  const fromFile = p.holding.sector?.trim();
  if (fromFile) return titleCase(fromFile);
  const fromReport = report?.report.holdings.find((h) => h.symbol === p.holding.symbol)?.sector;
  if (fromReport) return titleCase(fromReport);
  if (ETF_RE.test(p.holding.symbol)) return "ETF";
  return "Unclassified";
}

/** Largest `keep` groups as slices, the rest folded into "Others". */
export function toSlices(groups: Map<string, { value: number; members: string[] }>, keep: number): Slice[] {
  const total = [...groups.values()].reduce((s, g) => s + g.value, 0) || 1;
  const sorted = [...groups.entries()]
    .map(([label, g]) => ({ label, value: g.value, members: g.members }))
    .sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, keep);
  const tail = sorted.slice(keep);
  if (tail.length === 1) head.push(tail[0]);
  else if (tail.length > 1)
    head.push({
      label: `Others (${tail.reduce((n, t) => n + t.members.length, 0)})`,
      value: tail.reduce((s, t) => s + t.value, 0),
      members: tail.flatMap((t) => t.members),
    });
  return head.map((s) => ({ ...s, pct: (s.value / total) * 100 }));
}

export function stockSlices(positions: Position[], keep = 7): Slice[] {
  return toSlices(new Map(positions.map((p) => [p.holding.symbol, { value: p.value, members: [p.holding.symbol] }])), keep);
}

export interface SectorRow {
  sector: string;
  value: number;
  invested: number;
  pnl: number;
  pnlPct: number;
  weightPct: number;
  symbols: string[];
  /** members with a live price; P&L is only meaningful when this is > 0 */
  priced: number;
}

export function sectorRows(positions: Position[], report?: ReportRecord): SectorRow[] {
  const total = positions.reduce((s, p) => s + p.value, 0) || 1;
  const agg = new Map<string, SectorRow>();
  for (const p of positions) {
    const sector = sectorOf(p, report);
    const row = agg.get(sector) ?? { sector, value: 0, invested: 0, pnl: 0, pnlPct: 0, weightPct: 0, symbols: [], priced: 0 };
    row.value += p.value;
    row.invested += p.invested;
    row.symbols.push(p.holding.symbol);
    if (p.ltp !== null) row.priced += 1;
    agg.set(sector, row);
  }
  return [...agg.values()]
    .map((r) => ({
      ...r,
      pnl: r.value - r.invested,
      pnlPct: r.invested ? ((r.value - r.invested) / r.invested) * 100 : 0,
      weightPct: (r.value / total) * 100,
    }))
    .sort((a, b) => b.value - a.value);
}

export interface CapRow {
  cls: CapClass;
  value: number;
  invested: number;
  pnl: number;
  pnlPct: number;
  weightPct: number;
  /** value-weighted day change, % */
  dayPct: number | null;
  symbols: string[];
  priced: number;
}

/** Large / mid / small cap (plus ETFs and unranked) groups, biggest class first. */
export function capRows(positions: Position[], list: MarketCapList | null): CapRow[] {
  const total = positions.reduce((s, p) => s + p.value, 0) || 1;
  const agg = new Map<CapClass, CapRow & { dayBase: number; dayChg: number }>();
  for (const p of positions) {
    const cls = capOf(p.holding.symbol, list).cls;
    const row = agg.get(cls) ?? {
      cls, value: 0, invested: 0, pnl: 0, pnlPct: 0, weightPct: 0, dayPct: null, symbols: [], priced: 0, dayBase: 0, dayChg: 0,
    };
    row.value += p.value;
    row.invested += p.invested;
    row.symbols.push(p.holding.symbol);
    if (p.ltp !== null) row.priced += 1;
    if (p.dayChange !== null) {
      row.dayChg += p.dayChange;
      row.dayBase += p.value - p.dayChange;
    }
    agg.set(cls, row);
  }
  return CAP_ORDER.filter((c) => agg.has(c)).map((c) => {
    const { dayBase, dayChg, ...r } = agg.get(c)!;
    return {
      ...r,
      pnl: r.value - r.invested,
      pnlPct: r.invested ? ((r.value - r.invested) / r.invested) * 100 : 0,
      weightPct: (r.value / total) * 100,
      dayPct: dayBase ? (dayChg / dayBase) * 100 : null,
    };
  });
}

/** Return over the loaded history window: first close → last close, in %. */
export function periodReturn(rows: HistoryRow[] | undefined): number | null {
  if (!rows || rows.length < 2 || !rows[0].close) return null;
  return ((rows[rows.length - 1].close - rows[0].close) / rows[0].close) * 100;
}

/**
 * Value of today's holdings on each past trading day (quantity × close,
 * carrying a stock's last close over gaps). Stocks with no history are left
 * out, so this tracks "what my current mix did", not my actual past trades.
 */
export function portfolioSeries(
  positions: Position[],
  histories: Record<string, HistoryRow[]>,
  calendar: HistoryRow[] | undefined
): { rows: HistoryRow[]; covered: number } {
  const usable = positions.filter((p) => (histories[p.holding.symbol]?.length ?? 0) >= 2);
  const dates =
    calendar && calendar.length >= 2
      ? calendar.map((r) => r.date)
      : [...new Set(usable.flatMap((p) => histories[p.holding.symbol].map((r) => r.date)))].sort();
  if (!usable.length || dates.length < 2) return { rows: [], covered: 0 };

  const totals = new Array<number>(dates.length).fill(0);
  for (const p of usable) {
    const byDate = new Map(histories[p.holding.symbol].map((r) => [r.date, r.close]));
    let last = histories[p.holding.symbol][0].close;
    dates.forEach((d, i) => {
      last = byDate.get(d) ?? last;
      totals[i] += last * p.holding.quantity;
    });
  }
  const rows = dates.map((date, i) => ({ date, open: totals[i], high: totals[i], low: totals[i], close: totals[i], volume: 0 }));
  const covered = usable.reduce((s, p) => s + p.weight, 0);
  return { rows, covered };
}

export interface Kpis {
  value: number;
  invested: number;
  pnl: number;
  pnlPct: number;
  dayChange: number;
  dayChangePct: number;
  winners: number;
  losers: number;
  priced: number;
  effectiveN: number;
  topWeightPct: number;
  top5WeightPct: number;
}

export function kpis(positions: Position[]): Kpis {
  const value = positions.reduce((s, p) => s + p.value, 0);
  const invested = positions.reduce((s, p) => s + p.invested, 0);
  const dayChange = positions.reduce((s, p) => s + (p.dayChange ?? 0), 0);
  const weights = positions.map((p) => p.weight).sort((a, b) => b - a);
  return {
    value,
    invested,
    pnl: value - invested,
    pnlPct: invested ? ((value - invested) / invested) * 100 : 0,
    dayChange,
    dayChangePct: value - dayChange ? (dayChange / (value - dayChange)) * 100 : 0,
    winners: positions.filter((p) => (p.pnl ?? 0) > 0).length,
    losers: positions.filter((p) => (p.pnl ?? 0) < 0).length,
    priced: positions.filter((p) => p.ltp !== null).length,
    effectiveN: 1 / (weights.reduce((s, w) => s + w * w, 0) || 1),
    topWeightPct: (weights[0] ?? 0) * 100,
    top5WeightPct: weights.slice(0, 5).reduce((s, w) => s + w, 0) * 100,
  };
}



/** Plain-language observations, most important first. */
export function insights(input: {
  positions: Position[];
  k: Kpis;
  sectors: SectorRow[];
  caps: CapRow[];
  portfolioReturn: number | null;
  indexReturn: number | null;
}): string[] {
  const { positions, k, sectors, caps, portfolioReturn, indexReturn } = input;
  const out: string[] = [];
  const priced = positions.filter((p) => p.pnlPct !== null);
  if (!priced.length) return out;

  out.push(
    `Your ${positions.length} positions are worth ${inrShort(k.value)} against ${inrShort(k.invested)} invested: ` +
      `${k.pnl >= 0 ? "a gain" : "a loss"} of ${inrShort(Math.abs(k.pnl))} (${signedPct(k.pnlPct)}).`
  );
  out.push(`${k.winners} of ${priced.length} stocks are in profit and ${k.losers} are below your average price.`);

  const byGain = [...priced].sort((a, b) => (b.pnl ?? 0) - (a.pnl ?? 0));
  const best = byGain[0];
  const worst = byGain[byGain.length - 1];
  if (best && (best.pnl ?? 0) > 0 && k.pnl > 0)
    out.push(
      `${best.holding.symbol} is your biggest winner at ${inrShort(best.pnl ?? 0)} (${signedPct(best.pnlPct)}), ` +
        `${((Math.max(0, best.pnl ?? 0) / k.pnl) * 100).toFixed(0)}% of your total profit.`
    );
  if (worst && (worst.pnl ?? 0) < 0)
    out.push(`${worst.holding.symbol} is the biggest drag at ${inrShort(worst.pnl ?? 0)} (${signedPct(worst.pnlPct)}).`);

  const top = [...positions].sort((a, b) => b.weight - a.weight)[0];
  if (top)
    out.push(
      k.topWeightPct >= 20
        ? `${top.holding.symbol} alone is ${k.topWeightPct.toFixed(0)}% of the portfolio, and your top 5 are ${k.top5WeightPct.toFixed(0)}%. A big move in ${top.holding.symbol} moves everything.`
        : `Your top 5 stocks are ${k.top5WeightPct.toFixed(0)}% of the portfolio. It behaves like about ${k.effectiveN.toFixed(0)} equal-sized positions.`
    );

  const classified = sectors.filter((s) => s.sector !== "Unclassified");
  if (classified.length) {
    const s = classified[0];
    out.push(`${s.sector} is your largest sector at ${s.weightPct.toFixed(0)}% (${s.symbols.length} stock${s.symbols.length === 1 ? "" : "s"}).`);
  }

  const ranked = caps.filter((c) => c.cls === "Large cap" || c.cls === "Mid cap" || c.cls === "Small cap");
  if (ranked.length) {
    const pct = (cls: CapClass) => caps.find((c) => c.cls === cls)?.weightPct ?? 0;
    const [large, mid, small] = [pct("Large cap"), pct("Mid cap"), pct("Small cap")];
    const lead = [...ranked].sort((a, b) => b.weightPct - a.weightPct)[0];
    out.push(
      `By market cap you hold ${large.toFixed(0)}% large, ${mid.toFixed(0)}% mid and ${small.toFixed(0)}% small caps. ` +
        (small >= 40
          ? "That is a small-cap-heavy mix: it can rise faster but usually falls harder and is less liquid."
          : large >= 60
            ? "That is a large-cap-heavy mix, which usually moves more steadily, closer to NIFTY 50."
            : `${lead.cls}s carry the most weight.`)
    );
  }

  const deep = priced.filter((p) => (p.pnlPct ?? 0) <= -20);
  if (deep.length)
    out.push(
      `${deep.length} stock${deep.length === 1 ? " is" : "s are"} more than 20% below your average price: ` +
        `${deep
          .slice(0, 5)
          .map((p) => p.holding.symbol)
          .join(", ")}${deep.length > 5 ? "…" : ""}.`
    );

  if (portfolioReturn !== null && indexReturn !== null) {
    const gap = portfolioReturn - indexReturn;
    out.push(
      `Over the last 3 months your current holdings ${portfolioReturn >= 0 ? "gained" : "lost"} ${Math.abs(portfolioReturn).toFixed(1)}%, ` +
        `${Math.abs(gap) < 0.5 ? "in line with" : gap > 0 ? `${gap.toFixed(1)} pts ahead of` : `${Math.abs(gap).toFixed(1)} pts behind`} NIFTY 50 (${signedPct(indexReturn)}).`
    );
  }
  return out;
}

/**
 * Colour slot (1-6) for the largest classified sectors, keyed by sector name so
 * a sector keeps its colour in the pie, the sector table and the stock badges.
 * Smaller sectors and "Unclassified" get none and render neutral.
 */
export function sectorColors(sectors: SectorRow[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sectors) {
    if (out.size >= 6) break;
    if (s.sector !== "Unclassified") out.set(s.sector, out.size + 1);
  }
  return out;
}

/** "is-up" / "is-down" for colouring signed numbers (paired with ▲ ▼). */
export const trend = (v: number | null | undefined) => (v == null || v === 0 ? "" : v > 0 ? "is-up" : "is-down");
