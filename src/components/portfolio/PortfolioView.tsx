import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FileUp, Plus, RefreshCw } from "lucide-react";
import type { AnalysisRecord, Holding, ReportRecord } from "../../types/portfolio";
import type { HoldingInput } from "../../hooks/usePortfolio";
import type { AnalyzeRun } from "../../hooks/useAnalyzer";
import { useHistories, useQuotes } from "../../hooks/useMarketData";
import { computePositions } from "../../lib/positions";
import { inr, signedInr, signedPct } from "../../lib/format";
import { AllocationBar } from "../charts/AllocationBar";
import { HoldingForm } from "./HoldingForm";
import { ImportCsvModal } from "./ImportCsvModal";
import { HoldingsTab } from "./HoldingsTab";
import { AnalyticsTab } from "./AnalyticsTab";
import { HealthTab } from "./HealthTab";
import { ReportTab } from "./ReportTab";
import { Orb } from "../Orb";

export type PortfolioTab = "analytics" | "holdings" | "health" | "report";
export const REPORT_JOB = "__portfolio_report__";

interface PortfolioViewProps {
  holdings: Holding[];
  analyses: Record<string, AnalysisRecord>;
  report?: ReportRecord;
  runs: Record<string, AnalyzeRun>;
  modelPicker: ReactNode;
  onAdd: (input: HoldingInput) => Holding;
  onImport: (inputs: HoldingInput[], replaceExisting: boolean) => void;
  onUpdate: (id: string, input: HoldingInput) => void;
  onDelete: (id: string) => void;
  onAnalyze: (holding: Holding) => void;
  onReport: (input: { symbol: string; quantity: number; avgPrice: number; ltp: number | null; weightPct: number }[]) => void;
  onCancelJob: (key: string) => void;
}

export function PortfolioView(props: PortfolioViewProps) {
  const { holdings, analyses, report, runs } = props;
  const [tab, setTab] = useState<PortfolioTab>("analytics");
  const [selectedId, setSelectedId] = useState<string | null>(holdings[0]?.id ?? null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Holding | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const symbols = useMemo(() => holdings.map((h) => h.symbol), [holdings]);
  const { quotes, errors, loading, refresh } = useQuotes(symbols);
  const { series: sparkSeries } = useHistories(symbols, 3);
  const { positions, totals } = useMemo(
    () => computePositions(holdings, quotes, analyses),
    [holdings, quotes, analyses]
  );

  useEffect(() => {
    if (!holdings.find((h) => h.id === selectedId)) setSelectedId(holdings[0]?.id ?? null);
  }, [holdings, selectedId]);

  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const submit = (input: HoldingInput) => {
    if (editing) props.onUpdate(editing.id, input);
    else setSelectedId(props.onAdd(input).id);
    setFormOpen(false);
    setEditing(null);
    setTab("holdings");
  };

  const form = (
    <>
      <HoldingForm
        open={formOpen}
        initial={editing}
        existingSymbols={symbols}
        onSubmit={submit}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
      />
      <ImportCsvModal
        open={importOpen}
        existingSymbols={symbols}
        onImport={(inputs, replaceExisting) => {
          props.onImport(inputs, replaceExisting);
          setImportOpen(false);
          setTab("analytics");
        }}
        onClose={() => setImportOpen(false)}
      />
    </>
  );

  if (holdings.length === 0) {
    return (
      <section className="pf-empty">
        <Orb size={72} />
        <h1 className="welcome-title">
          Your paper portfolio
          <br />
          <span className="welcome-title-dim">Add a stock to start learning.</span>
        </h1>
        <p className="pf-empty-text">
          Track simulated positions with live NSE prices, check portfolio health, and ask Zubi Dubi to
          analyse levels, policy and geopolitical news for each stock or the whole portfolio.
        </p>
        <div className="pf-empty-actions">
          <button type="button" className="pill-btn pill-btn-solid pill-btn-lg" onClick={openAdd}>
            <Plus size={16} strokeWidth={2} /> Add paper position
          </button>
          <button type="button" className="pill-btn pill-btn-lg" onClick={() => setImportOpen(true)}>
            <FileUp size={16} strokeWidth={1.8} /> Import CSV / Excel
          </button>
        </div>
        {form}
      </section>
    );
  }

  const reportRun = runs[REPORT_JOB];

  return (
    <section className="pf">
      <header className="pf-head">
        <div className="pf-summary">
          <span className="pf-eyebrow">
            Paper portfolio · {holdings.length} position{holdings.length === 1 ? "" : "s"}
          </span>
          <div className="pf-value-line">
            <span className="pf-value">{inr(totals.value)}</span>
            <span className="pf-pnl">
              {signedInr(totals.pnl)} <em>{signedPct(totals.pnlPct)}</em>
            </span>
          </div>
          <span className="pf-meta">
            Invested {inr(totals.invested)} · Today {signedInr(totals.dayChange)}
            {totals.priced < holdings.length ? ` · ${holdings.length - totals.priced} unpriced` : ""}
            {loading ? " · updating…" : ""}
          </span>
        </div>

        <div className="pf-head-right">
          <div className="segmented pf-tabs" role="tablist" aria-label="Portfolio views">
            {(
              [
                ["analytics", "Analytics"],
                ["holdings", "Holdings"],
                ["health", "Health"],
                ["report", "Report"],
              ] as [PortfolioTab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                className={`segment ${tab === k ? "is-active" : ""}`}
                onClick={() => setTab(k)}
              >
                {label}
                {k === "report" && reportRun?.running && <span className="tab-dot" />}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={refresh}
            disabled={loading}
            title="Refresh prices"
            aria-label="Refresh prices"
          >
            <RefreshCw size={14} strokeWidth={1.7} className={loading ? "spin" : ""} />
          </button>
          <button type="button" className="pill-btn" onClick={() => setImportOpen(true)} title="Import positions from a CSV or Excel file">
            <FileUp size={14} strokeWidth={1.8} /> Import
          </button>
          <button type="button" className="pill-btn pill-btn-solid" onClick={openAdd}>
            <Plus size={14} strokeWidth={2} /> Add
          </button>
        </div>
      </header>

      <AllocationBar items={positions.map((p) => ({ label: p.holding.symbol, weight: p.value }))} />

      <div className="pf-tab-body">
        {tab === "analytics" && (
          <AnalyticsTab
            positions={positions}
            histories={sparkSeries}
            report={report}
            onOpenStock={(id) => {
              setSelectedId(id);
              setTab("holdings");
            }}
          />
        )}
        {tab === "holdings" && (
          <HoldingsTab
            positions={positions}
            quotes={quotes}
            quoteErrors={errors}
            sparkSeries={sparkSeries}
            analyses={analyses}
            runs={runs}
            selectedId={selectedId}
            onSelect={setSelectedId}
            modelPicker={props.modelPicker}
            onAnalyze={props.onAnalyze}
            onCancel={props.onCancelJob}
            onEdit={(h) => {
              setEditing(h);
              setFormOpen(true);
            }}
            onDelete={props.onDelete}
          />
        )}
        {tab === "health" && <HealthTab positions={positions} report={report} onOpenReport={() => setTab("report")} />}
        {tab === "report" && (
          <ReportTab
            positions={positions}
            record={report}
            run={reportRun}
            modelPicker={props.modelPicker}
            onGenerate={() =>
              props.onReport(
                // The report covers at most 30 holdings, so send the largest first.
                [...positions].sort((a, b) => b.weight - a.weight).map((p) => ({
                  symbol: p.holding.symbol,
                  quantity: p.holding.quantity,
                  avgPrice: p.holding.avgPrice,
                  ltp: p.ltp,
                  weightPct: p.weight * 100,
                }))
              )
            }
            onCancel={() => props.onCancelJob(REPORT_JOB)}
          />
        )}
      </div>
      {form}
    </section>
  );
}
