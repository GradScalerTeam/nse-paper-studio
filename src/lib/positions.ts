import type { AnalysisRecord, Holding, Quote } from "../types/portfolio";

export interface Position {
  holding: Holding;
  ltp: number | null;
  /** falls back to avg price when no live price — keeps weights sensible */
  value: number;
  invested: number;
  pnl: number | null;
  pnlPct: number | null;
  dayChange: number | null;
  dayChangePct: number | null;
  weight: number; // 0-1 of portfolio value
}

export interface PortfolioTotals {
  invested: number;
  value: number;
  pnl: number;
  pnlPct: number;
  dayChange: number;
  priced: number;
}

export function computePositions(
  holdings: Holding[],
  quotes: Record<string, Quote>,
  analyses: Record<string, AnalysisRecord>
): { positions: Position[]; totals: PortfolioTotals } {
  const base = holdings.map((h) => {
    const q = quotes[h.symbol];
    const ltp = q?.ltp ?? analyses[h.id]?.analysis.lastPrice ?? null;
    const invested = h.quantity * h.avgPrice;
    const value = h.quantity * (ltp ?? h.avgPrice);
    return {
      holding: h,
      ltp,
      value,
      invested,
      pnl: ltp !== null ? value - invested : null,
      pnlPct: ltp !== null ? ((ltp - h.avgPrice) / h.avgPrice) * 100 : null,
      dayChange: q ? q.change * h.quantity : null,
      dayChangePct: q ? q.changePct : null,
      weight: 0,
    };
  });

  const totalValue = base.reduce((s, p) => s + p.value, 0) || 1;
  const positions = base.map((p) => ({ ...p, weight: p.value / totalValue }));
  const invested = positions.reduce((s, p) => s + p.invested, 0);
  const value = positions.reduce((s, p) => s + p.value, 0);

  return {
    positions,
    totals: {
      invested,
      value,
      pnl: value - invested,
      pnlPct: invested ? ((value - invested) / invested) * 100 : 0,
      dayChange: positions.reduce((s, p) => s + (p.dayChange ?? 0), 0),
      priced: positions.filter((p) => p.ltp !== null).length,
    },
  };
}
