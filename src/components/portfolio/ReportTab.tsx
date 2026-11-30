import type { ReactNode } from "react";
import { FileText, RotateCw, Square, CircleCheck, CircleAlert, CircleX } from "lucide-react";
import type { HoldingStatus, ReportRecord } from "../../types/portfolio";
import type { AnalyzeRun } from "../../hooks/useAnalyzer";
import type { Position } from "../../lib/positions";
import { inr, timeAgo } from "../../lib/format";
import { ScoreRing } from "../charts/ScoreRing";
import { ToolSteps } from "../ToolSteps";
import { ImpactIcon, Sources } from "./HoldingDetail";
import { Orb } from "../Orb";
import { useMarketCaps } from "../../hooks/useMarketCaps";
import { capOf } from "../../lib/marketCap";
import { CapTag } from "./CapTag";

interface ReportTabProps {
  positions: Position[];
  record?: ReportRecord;
  run?: AnalyzeRun;
  modelPicker: ReactNode;
  onGenerate: () => void;
  onCancel: () => void;
}

const HEALTH_LABEL = { strong: "Strong", balanced: "Balanced", fragile: "Fragile", "at-risk": "At risk" } as const;

const STATUS: Record<HoldingStatus, { label: string; Icon: typeof CircleCheck }> = {
  "on-track": { label: "On track", Icon: CircleCheck },
  watch: { label: "Watch", Icon: CircleAlert },
  "at-risk": { label: "At risk", Icon: CircleX },
};

export function ReportTab({ positions, record, run, modelPicker, onGenerate, onCancel }: ReportTabProps) {
  const running = Boolean(run?.running);
  const caps = useMarketCaps();
  const current = positions.map((p) => p.holding.symbol).sort().join(",");
  const stale = record && [...record.symbols].sort().join(",") !== current;

  const actions = (
    <div className="analyze-actions">
      {modelPicker}
      {running ? (
        <button type="button" className="pill-btn" onClick={onCancel}>
          <Square size={11} fill="currentColor" /> Stop
        </button>
      ) : (
        <button type="button" className="pill-btn pill-btn-solid" onClick={onGenerate}>
          {record ? <RotateCw size={14} strokeWidth={2} /> : <FileText size={14} strokeWidth={1.8} />}
          {record ? "Regenerate" : "Generate report"}
        </button>
      )}
    </div>
  );

  const progress = run && (run.running || run.error) && (
    <div className="analyze-steps">
      <ToolSteps steps={run.steps} streaming={run.running} hasContent={!run.running} />
      {run.running && (
        <div className="activity">
          <span className="shimmer-text">
            {run.writing ? "Writing your portfolio report…" : "Researching every holding, sector and the latest news…"}
          </span>
        </div>
      )}
      {run.error && <div className="error-box">{run.error}</div>}
    </div>
  );

  if (!record) {
    return (
      <div className="report scroll-fade-bottom">
        <section className="report-empty">
          <Orb size={54} active={running} />
          <div>
            <h3>Whole-portfolio report</h3>
            <p>
              One AI pass over all {positions.length} holdings: a health score, sector mix, the biggest risks,
              the policy and geopolitical news moving your stocks, a status for every position, and what to
              practise next. Takes about a minute.
            </p>
          </div>
          {actions}
        </section>
        {progress}
      </div>
    );
  }

  const r = record.report;
  const ltpOf = new Map(positions.map((p) => [p.holding.symbol, p.ltp]));

  return (
    <div className={`report scroll-fade-bottom ${running ? "is-running" : ""}`}>
      <section className="report-hero">
        <ScoreRing score={r.healthScore} label={HEALTH_LABEL[r.healthLabel]} />
        <div className="report-hero-text">
          <h2>{r.headline}</h2>
          <p>{r.summary}</p>
          <span className="report-meta">
            Generated {timeAgo(record.createdAt)}
            {record.modelLabel ? ` · ${record.modelLabel}` : ""}
            {r.asOf ? ` · data as of ${r.asOf}` : ""}
            {stale ? " · holdings changed since — regenerate" : ""}
          </span>
        </div>
        {actions}
      </section>

      {progress}

      <div className={`report-grid ${running ? "is-dimmed" : ""}`}>
        <section className="panel panel-wide">
          <header className="panel-h">
            <h3>Every holding at a glance</h3>
          </header>
          <div className="status-table" role="table">
            <div className="st-row st-head" role="row">
              <span>Stock</span>
              <span>Sector</span>
              <span>Status</span>
              <span className="ht-num">Price → key level</span>
              <span>Why</span>
            </div>
            {r.holdings.map((h) => {
              const S = STATUS[h.status];
              const ltp = ltpOf.get(h.symbol);
              return (
                <div key={h.symbol} className="st-row" role="row">
                  <span className="st-sym">
                    {h.symbol}
                    <CapTag cap={capOf(h.symbol, caps)} />
                  </span>
                  <span className="st-sector">{h.sector}</span>
                  <span className={`hstatus hstatus-${h.status}`}>
                    <S.Icon size={13} strokeWidth={2} /> {S.label}
                  </span>
                  <span className="ht-num st-level">
                    {ltp ? inr(ltp) : "—"} <em>→</em> {h.keyLevel ? inr(h.keyLevel) : "—"}
                  </span>
                  <span className="st-why">{h.oneLiner}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>Key risks</h3>
          </header>
          <ul className="risk-list">
            {r.risks.map((k, i) => (
              <li key={i}>
                <span className={`sev sev-${k.severity}`} title={`${k.severity} severity`} aria-label={`${k.severity} severity`}>
                  <i />
                  <i />
                  <i />
                </span>
                <div>
                  <span className="risk-title">{k.title}</span>
                  <p>{k.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>What's moving your stocks</h3>
          </header>
          <ul className="factor-list">
            {r.drivers.map((d, i) => (
              <li key={i} className="factor">
                <ImpactIcon impact={d.impact} />
                <div className="factor-body">
                  <div className="factor-head">
                    <span className="factor-title">{d.title}</span>
                    {d.affects.map((s) => (
                      <span key={s} className="tag">
                        {s}
                      </span>
                    ))}
                  </div>
                  <p className="factor-detail">{d.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {r.sectorNotes.length > 0 && (
          <section className="panel">
            <header className="panel-h">
              <h3>Sector notes</h3>
            </header>
            <dl className="sector-notes">
              {r.sectorNotes.map((s) => (
                <div key={s.sector}>
                  <dt>{s.sector}</dt>
                  <dd>{s.comment}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <section className="panel">
          <header className="panel-h">
            <h3>Practise next</h3>
          </header>
          <ol className="watch-list">
            {r.learningActions.map((a, i) => (
              <li key={i}>
                <span className="watch-num">{i + 1}</span>
                <span>{a}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <Sources sources={r.sources} />
      <p className="fine-print">
        Educational AI report from NSE data and public news · not investment advice.
      </p>
    </div>
  );
}
