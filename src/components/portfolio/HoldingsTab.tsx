import type { ReactNode } from "react";
import type { AnalysisRecord, Holding, HistoryRow, Quote } from "../../types/portfolio";
import type { AnalyzeRun } from "../../hooks/useAnalyzer";
import type { Position } from "../../lib/positions";
import { signedPct } from "../../lib/format";
import { Sparkline } from "../charts/Sparkline";
import { HoldingDetail } from "./HoldingDetail";
import { useMarketCaps } from "../../hooks/useMarketCaps";
import { capOf } from "../../lib/marketCap";
import { CapTag } from "./CapTag";

interface HoldingsTabProps {
  positions: Position[];
  quotes: Record<string, Quote>;
  quoteErrors: Record<string, string>;
  sparkSeries: Record<string, HistoryRow[]>;
  analyses: Record<string, AnalysisRecord>;
  runs: Record<string, AnalyzeRun>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  modelPicker: ReactNode;
  onAnalyze: (h: Holding) => void;
  onCancel: (id: string) => void;
  onEdit: (h: Holding) => void;
  onDelete: (id: string) => void;
}

export function HoldingsTab(p: HoldingsTabProps) {
  const caps = useMarketCaps();
  const selected = p.positions.find((x) => x.holding.id === p.selectedId) ?? p.positions[0];

  return (
    <div className="ht">
      <div className="ht-table scroll-fade-bottom" role="listbox" aria-label="Holdings">
        <div className="ht-row ht-header" aria-hidden="true">
          <span>Stock</span>
          <span>3M</span>
          <span className="ht-num">Price</span>
          <span className="ht-num">P&amp;L</span>
        </div>
        {p.positions.map((pos) => {
          const h = pos.holding;
          const closes = (p.sparkSeries[h.symbol] ?? []).map((r) => r.close);
          const run = p.runs[h.id];
          const analysed = p.analyses[h.id];
          return (
            <button
              key={h.id}
              type="button"
              role="option"
              aria-selected={h.id === selected?.holding.id}
              className={`ht-row ${h.id === selected?.holding.id ? "is-active" : ""}`}
              onClick={() => p.onSelect(h.id)}
            >
              <span className="ht-stock">
                <span className="ht-sym">
                  {h.symbol}
                  <CapTag cap={capOf(h.symbol, caps)} />
                  {run?.running ? (
                    <span className="ht-badge is-running" title="Analysing">
                      AI
                    </span>
                  ) : analysed ? (
                    <span className="ht-badge" title="Analysis saved">
                      AI
                    </span>
                  ) : null}
                </span>
                <span className="ht-sub">
                  {h.quantity} × ₹{h.avgPrice.toLocaleString("en-IN")} · {(pos.weight * 100).toFixed(0)}%
                </span>
              </span>
              <span className="ht-spark">
                <Sparkline values={closes} reference={h.avgPrice} width={76} height={26} />
              </span>
              <span className="ht-num">
                <span className="ht-main">
                  {pos.ltp !== null ? `₹${pos.ltp.toLocaleString("en-IN")}` : p.quoteErrors[h.symbol] ? "n/a" : "…"}
                </span>
                <span className="ht-sub">{signedPct(pos.dayChangePct)}</span>
              </span>
              <span className="ht-num">
                <span className="ht-main">{signedPct(pos.pnlPct)}</span>
                <span className="ht-sub">
                  {pos.pnl !== null
                    ? `${pos.pnl >= 0 ? "+" : "−"}₹${Math.abs(Math.round(pos.pnl)).toLocaleString("en-IN")}`
                    : "—"}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {selected && (
        <HoldingDetail
          key={selected.holding.id}
          position={selected}
          quote={p.quotes[selected.holding.symbol]}
          quoteError={p.quoteErrors[selected.holding.symbol]}
          record={p.analyses[selected.holding.id]}
          run={p.runs[selected.holding.id]}
          modelPicker={p.modelPicker}
          onAnalyze={() => p.onAnalyze(selected.holding)}
          onCancel={() => p.onCancel(selected.holding.id)}
          onEdit={() => p.onEdit(selected.holding)}
          onDelete={() => p.onDelete(selected.holding.id)}
        />
      )}
    </div>
  );
}
