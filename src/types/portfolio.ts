import type { ToolStep } from "./chat";

export interface Holding {
  id: string;
  symbol: string;
  quantity: number;
  avgPrice: number;
  note?: string;
  /** from the import file's Sector column, when it has one */
  sector?: string;
  addedAt: number;
  updatedAt: number;
}

export interface Quote {
  symbol: string;
  ltp: number;
  change: number;
  changePct: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  high52: number;
  low52: number;
  volume: number;
  asOf: string;
}

export interface HistoryRow {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PriceLevel {
  price: number;
  note: string;
}

export type Impact = "positive" | "negative" | "neutral";

export interface Analysis {
  asOf: string;
  lastPrice: number;
  trend: "uptrend" | "downtrend" | "sideways";
  summary: string;
  supports: PriceLevel[];
  resistances: PriceLevel[];
  watchZones: {
    accumulationBelow: number | null;
    profitBookingAbove: number | null;
    riskLine: number | null;
    riskNote: string;
  };
  scenarios: { case: "bear" | "base" | "bull"; target: number; horizon: string; trigger: string }[];
  factors: {
    title: string;
    category: "geopolitics" | "policy" | "macro" | "sector" | "company" | "technical";
    impact: Impact;
    detail: string;
  }[];
  watchPoints: string[];
  positionNote: string;
  confidence: "low" | "medium" | "high";
  sources: { title: string; url: string }[];
}

export interface AnalysisRecord {
  analysis: Analysis;
  createdAt: number;
  modelLabel?: string;
  durationSeconds?: number;
  steps?: ToolStep[];
  /** position at the time of analysis, so stale analyses are obvious */
  quantity: number;
  avgPrice: number;
}

export interface RiskMetrics {
  symbol: string;
  beta: number | null;
  correlation: number | null;
  stockReturnPct: number | null;
  indexReturnPct: number | null;
  outperformancePts: number | null;
  volatilityPct: number | null;
  volatilityLabel: string | null;
  high52: number | null;
  low52: number | null;
  positionInRangePct: number | null;
  fromHighPct: number | null;
  error?: string;
}

export type HoldingStatus = "on-track" | "watch" | "at-risk";

export interface PortfolioReport {
  asOf: string;
  headline: string;
  summary: string;
  healthScore: number;
  healthLabel: "strong" | "balanced" | "fragile" | "at-risk";
  holdings: { symbol: string; sector: string; status: HoldingStatus; keyLevel: number | null; oneLiner: string }[];
  sectorNotes: { sector: string; comment: string }[];
  risks: { title: string; severity: "low" | "medium" | "high"; detail: string }[];
  drivers: {
    title: string;
    category: "geopolitics" | "policy" | "macro" | "sector" | "company" | "technical";
    impact: Impact;
    affects: string[];
    detail: string;
  }[];
  learningActions: string[];
  sources: { title: string; url: string }[];
}

export interface ReportRecord {
  report: PortfolioReport;
  createdAt: number;
  modelLabel?: string;
  durationSeconds?: number;
  /** symbols included, so a changed portfolio is flagged as stale */
  symbols: string[];
}
