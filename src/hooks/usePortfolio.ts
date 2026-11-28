import { useCallback, useEffect, useState } from "react";
import type { AnalysisRecord, Holding, ReportRecord } from "../types/portfolio";

const STORAGE_KEY = "artha.portfolio.v1";

interface PortfolioState {
  holdings: Holding[];
  analyses: Record<string, AnalysisRecord>;
  report?: ReportRecord;
}

function load(): PortfolioState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PortfolioState;
      if (Array.isArray(parsed.holdings)) {
        return { holdings: parsed.holdings, analyses: parsed.analyses || {}, report: parsed.report };
      }
    }
  } catch {
    /* fall through */
  }
  return { holdings: [], analyses: {} };
}

export interface HoldingInput {
  symbol: string;
  quantity: number;
  avgPrice: number;
  note?: string;
}

export function usePortfolio() {
  const [state, setState] = useState<PortfolioState>(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable */
    }
  }, [state]);

  const addHolding = useCallback((input: HoldingInput): Holding => {
    const now = Date.now();
    const holding: Holding = {
      id: `h-${now}-${Math.random().toString(36).slice(2, 7)}`,
      symbol: input.symbol.trim().toUpperCase(),
      quantity: input.quantity,
      avgPrice: input.avgPrice,
      note: input.note?.trim() || undefined,
      addedAt: now,
      updatedAt: now,
    };
    setState((s) => ({ ...s, holdings: [...s.holdings, holding] }));
    return holding;
  }, []);

  const updateHolding = useCallback((id: string, input: HoldingInput) => {
    setState((s) => ({
      ...s,
      holdings: s.holdings.map((h) =>
        h.id === id
          ? {
              ...h,
              symbol: input.symbol.trim().toUpperCase(),
              quantity: input.quantity,
              avgPrice: input.avgPrice,
              note: input.note?.trim() || undefined,
              updatedAt: Date.now(),
            }
          : h
      ),
    }));
  }, []);

  const deleteHolding = useCallback((id: string) => {
    setState((s) => {
      const analyses = { ...s.analyses };
      delete analyses[id];
      return { ...s, holdings: s.holdings.filter((h) => h.id !== id), analyses };
    });
  }, []);

  const saveAnalysis = useCallback((id: string, record: AnalysisRecord) => {
    setState((s) => ({ ...s, analyses: { ...s.analyses, [id]: record } }));
  }, []);

  const saveReport = useCallback((record: ReportRecord) => {
    setState((s) => ({ ...s, report: record }));
  }, []);

  return {
    holdings: state.holdings,
    report: state.report,
    saveReport,
    analyses: state.analyses,
    addHolding,
    updateHolding,
    deleteHolding,
    saveAnalysis,
  };
}
