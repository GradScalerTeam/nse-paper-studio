import { useMemo, useState, type ReactNode } from "react";
import { Sparkles, Pencil, Trash2, TrendingUp, TrendingDown, Minus, ExternalLink, RotateCw, Square } from "lucide-react";
import type { AnalysisRecord, Quote } from "../../types/portfolio";
import type { AnalyzeRun } from "../../hooks/useAnalyzer";
import type { Position } from "../../lib/positions";
import { useHistory } from "../../hooks/useMarketData";
import { inr, num, signedInr, signedPct, timeAgo } from "../../lib/format";
import { PriceChart, type RefLine } from "../charts/PriceChart";
import { RangeMeter } from "../charts/RangeMeter";
import { ScenarioBars } from "../charts/ScenarioBars";
import { ToolSteps } from "../ToolSteps";
import { useMarketCaps } from "../../hooks/useMarketCaps";
import { capOf, capSize } from "../../lib/marketCap";
import { CapTag } from "./CapTag";

interface HoldingDetailProps {
  position: Position;
  quote?: Quote;
  quoteError?: string;
  record?: AnalysisRecord;
  run?: AnalyzeRun;
  modelPicker: ReactNode;
  onAnalyze: () => void;
  onCancel: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

type AnalysisTab = "takeaways" | "levels" | "scenarios" | "drivers";

const RANGES = [
  { label: "1M", months: 1 },
  { label: "3M", months: 3 },
  { label: "6M", months: 6 },
  { label: "1Y", months: 12 },
];

const TREND_LABEL = { uptrend: "Uptrend", downtrend: "Downtrend", sideways: "Sideways" } as const;

export function HoldingDetail({
  position,
  quote,
  quoteError,
  record,
  run,
  modelPicker,
  onAnalyze,
  onCancel,
  onEdit,
  onDelete,
}: HoldingDetailProps) {
  const holding = position.holding;
  const [months, setMonths] = useState(6);
  const [atab, setAtab] = useState<AnalysisTab>("takeaways");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const history = useHistory(holding.symbol, months);
  const cap = capOf(holding.symbol, useMarketCaps());

  const a = record?.analysis;
  const price = position.ltp;
  const running = Boolean(run?.running);
  const stale = record && (record.avgPrice !== holding.avgPrice || record.quantity !== holding.quantity);

  const refs = useMemo<RefLine[]>(() => {
    const out: RefLine[] = [{ value: holding.avgPrice, label: "Avg", kind: "avg" }];
    if (!a) return out;
    a.supports.slice(0, 2).forEach((s, i) => out.push({ value: s.price, label: `S${i + 1}`, kind: "support" }));
    a.resistances.slice(0, 2).forEach((r, i) => out.push({ value: r.price, label: `R${i + 1}`, kind: "resistance" }));
    if (a.watchZones.riskLine) out.push({ value: a.watchZones.riskLine, label: "Risk", kind: "risk" });
    return out;
  }, [a, holding.avgPrice]);

  return (
    <div className="hd scroll-fade-bottom">
      {/* header: name, price, actions */}
      <header className="hd-head">
        <div className="hd-title">
          <h2>{holding.symbol}</h2>
          <CapTag cap={cap} />
          <span className="hd-ltp">{inr(price)}</span>
          <span className="hd-change">
            {quote ? `${signedPct(quote.changePct)} today` : quoteError ? "Live price unavailable" : ""}
          </span>
        </div>
        <div className="hd-actions">
          <button type="button" className="icon-btn" onClick={onEdit} title="Edit position" aria-label="Edit">
            <Pencil size={14} strokeWidth={1.7} />
          </button>
          {confirmDelete ? (
            <button
              type="button"
              className="pill-btn pill-btn-danger"
              onClick={onDelete}
              onBlur={() => setConfirmDelete(false)}
              autoFocus
            >
              Confirm delete
            </button>
          ) : (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setConfirmDelete(true)}
              title="Delete position"
              aria-label="Delete"
            >
              <Trash2 size={14} strokeWidth={1.7} />
            </button>
          )}
        </div>
      </header>

      {/* position facts — one calm line instead of five boxes */}
      <dl className="facts">
        <Fact k="Qty" v={num(holding.quantity)} />
        <Fact k="Avg" v={inr(holding.avgPrice)} />
        <Fact k="Invested" v={inr(position.invested)} />
        <Fact k="Value" v={inr(position.value)} />
        <Fact k="P&L" v={`${signedInr(position.pnl)} · ${signedPct(position.pnlPct)}`} strong />
        <Fact k="52W" v={quote ? `${num(quote.low52)} – ${num(quote.high52)}` : "—"} />
        <Fact
          k="Market cap"
          v={
            cap.rank !== null && cap.capCr !== null
              ? `${cap.cls} · #${cap.rank} · ${capSize(cap.capCr)}`
              : cap.estimated
                ? `${cap.cls} (estimated)`
                : cap.cls
          }
        />
      </dl>
      {holding.note && <p className="hd-note">“{holding.note}”</p>}

      {/* chart */}
      <section className="hd-chart">
        <div className="hd-chart-head">
          <div className="chart-key">
            <span><i className="key-line key-avg" /> Your avg</span>
            {a && <span><i className="key-line key-level" /> S / R levels</span>}
            {a?.watchZones.riskLine && <span><i className="key-line key-risk" /> Risk line</span>}
          </div>
          <div className="segmented segmented-sm" role="radiogroup" aria-label="Chart range">
            {RANGES.map((r) => (
              <button
                key={r.label}
                type="button"
                role="radio"
                aria-checked={months === r.months}
                className={`segment ${months === r.months ? "is-active" : ""}`}
                onClick={() => setMonths(r.months)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
        {history.rows ? (
          <PriceChart rows={history.rows} refs={refs} avgPrice={holding.avgPrice} height={230} />
        ) : (
          <div className="chart-empty" style={{ minHeight: 230 }}>
            {history.loading ? "Loading NSE price history…" : history.error ?? "No history"}
          </div>
        )}
      </section>

      {/* analyse bar */}
      <section className="analyze-bar">
        <div className="analyze-meta">
          {running ? (
            <span className="shimmer-text">
              {run?.writing ? "Writing the analysis…" : `Researching ${holding.symbol}…`}
            </span>
          ) : record ? (
            <span>
              Analysed {timeAgo(record.createdAt)}
              {record.modelLabel ? ` · ${record.modelLabel}` : ""}
              {stale ? " · position changed since" : ""}
            </span>
          ) : (
            <span>AI analysis: levels, news &amp; policy, safe margins</span>
          )}
        </div>
        <div className="analyze-actions">
          {modelPicker}
          {running ? (
            <button type="button" className="pill-btn" onClick={onCancel}>
              <Square size={11} fill="currentColor" /> Stop
            </button>
          ) : (
            <button type="button" className="pill-btn pill-btn-solid" onClick={onAnalyze}>
              {record ? <RotateCw size={14} strokeWidth={2} /> : <Sparkles size={14} strokeWidth={1.8} />}
              {record ? "Re-analyse" : "Analyse"}
            </button>
          )}
        </div>
      </section>

      {run && (run.running || run.error) && (
        <div className="analyze-steps">
          <ToolSteps steps={run.steps} streaming={run.running} hasContent={!run.running} />
          {run.running && run.steps.length === 0 && (
            <div className="activity">
              <span className="shimmer-text">Starting Antigravity…</span>
            </div>
          )}
          {run.error && <div className="error-box">{run.error}</div>}
        </div>
      )}

      {/* analysis, in tabs so it fits */}
      {a && (
        <section className={`hd-analysis ${running ? "is-dimmed" : ""}`}>
          <div className="hd-analysis-head">
            <div className="segmented segmented-sm" role="tablist" aria-label="Analysis sections">
              {(
                [
                  ["takeaways", "Takeaways"],
                  ["levels", "Levels"],
                  ["scenarios", "Scenarios"],
                  ["drivers", "Drivers"],
                ] as [AnalysisTab, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={atab === k}
                  className={`segment ${atab === k ? "is-active" : ""}`}
                  onClick={() => setAtab(k)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="chip-line">
              <span className="tag">{TREND_LABEL[a.trend]}</span>
              <span className="tag">{a.confidence} confidence</span>
            </div>
          </div>

          {atab === "takeaways" && (
            <div className="hd-pane">
              <p className="analysis-summary">{a.summary}</p>
              <ol className="watch-list">
                {a.watchPoints.map((w, i) => (
                  <li key={i}>
                    <span className="watch-num">{i + 1}</span>
                    <span>{w}</span>
                  </li>
                ))}
              </ol>
              {a.positionNote && <p className="analysis-position">{a.positionNote}</p>}
            </div>
          )}

          {atab === "levels" && (
            <div className="hd-pane">
              <RangeMeter
                price={price ?? a.lastPrice}
                avgPrice={holding.avgPrice}
                riskLine={a.watchZones.riskLine}
                accumulationBelow={a.watchZones.accumulationBelow}
                profitBookingAbove={a.watchZones.profitBookingAbove}
                supports={a.supports.map((s) => s.price)}
                resistances={a.resistances.map((r) => r.price)}
              />
              <dl className="level-list">
                {a.resistances
                  .map((r, i) => ({ ...r, tag: `R${i + 1}` }))
                  .reverse()
                  .map((r) => (
                    <Level key={r.tag} tag={r.tag} price={r.price} note={r.note} />
                  ))}
                {a.supports.map((s, i) => (
                  <Level key={`s${i}`} tag={`S${i + 1}`} price={s.price} note={s.note} />
                ))}
                {a.watchZones.riskLine !== null && (
                  <Level tag="Risk" price={a.watchZones.riskLine} note={a.watchZones.riskNote} />
                )}
              </dl>
            </div>
          )}

          {atab === "scenarios" && (
            <div className="hd-pane">
              <ScenarioBars price={price ?? a.lastPrice} scenarios={a.scenarios} />
            </div>
          )}

          {atab === "drivers" && (
            <div className="hd-pane">
              <ul className="factor-list">
                {a.factors.map((f, i) => (
                  <li key={i} className={`factor factor-${f.impact}`}>
                    <ImpactIcon impact={f.impact} />
                    <div className="factor-body">
                      <div className="factor-head">
                        <span className="factor-title">{f.title}</span>
                        <span className="tag">{f.category}</span>
                      </div>
                      <p className="factor-detail">{f.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <Sources sources={a.sources} />
            </div>
          )}

          <p className="fine-print">
            Educational AI analysis from NSE data and public news · levels to watch, not buy/sell advice.
          </p>
        </section>
      )}
    </div>
  );
}

export function ImpactIcon({ impact }: { impact: "positive" | "negative" | "neutral" }) {
  const label = impact === "positive" ? "Tailwind" : impact === "negative" ? "Headwind" : "Neutral";
  return (
    <span className={`factor-icon factor-icon-${impact}`} title={label} aria-label={label}>
      {impact === "positive" ? (
        <TrendingUp size={14} strokeWidth={1.8} />
      ) : impact === "negative" ? (
        <TrendingDown size={14} strokeWidth={1.8} />
      ) : (
        <Minus size={14} strokeWidth={1.8} />
      )}
    </span>
  );
}

export function Sources({ sources }: { sources: { title: string; url: string }[] }) {
  if (!sources.length) return null;
  return (
    <div className="sources">
      <span className="sources-label">Sources</span>
      {sources.map((s, i) => (
        <a key={i} href={s.url} target="_blank" rel="noreferrer noopener" title={s.url}>
          <ExternalLink size={11} strokeWidth={1.8} />
          {s.title || hostOf(s.url)}
        </a>
      ))}
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function Fact({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`fact ${strong ? "fact-strong" : ""}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function Level({ tag, price, note }: { tag: string; price: number; note: string }) {
  return (
    <div className="level">
      <dt>
        <span className="level-tag">{tag}</span>
        <span className="level-price">{inr(price)}</span>
      </dt>
      <dd>{note}</dd>
    </div>
  );
}
