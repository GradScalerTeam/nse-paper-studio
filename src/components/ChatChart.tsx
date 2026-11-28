import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { useHistories, useHistory } from "../hooks/useMarketData";
import { PriceChart, type RefLine } from "./charts/PriceChart";
import { CompareChart } from "./charts/CompareChart";
import { BarList } from "./charts/BarList";

const SYM = /^[A-Z0-9][A-Z0-9&_.-]{0,24}$/;
const clampMonths = (m: unknown) => Math.max(1, Math.min(12, Math.round(Number(m) || 3)));

type Spec =
  | { type: "price"; symbol: string; months: number; levels: { label: string; value: number }[] }
  | { type: "compare"; symbols: string[]; index?: string; months: number }
  | { type: "bar"; title: string; unit: string; data: { label: string; value: number }[] };

/** Validates the model's JSON so a bad block degrades to a readable message. */
function parseSpec(raw: string): Spec | null {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (j.type === "price" && typeof j.symbol === "string" && SYM.test(j.symbol.toUpperCase())) {
    const levels = (Array.isArray(j.levels) ? j.levels : [])
      .map((l: { label?: unknown; value?: unknown }) => ({ label: String(l?.label ?? "Level").slice(0, 14), value: Number(l?.value) }))
      .filter((l) => Number.isFinite(l.value) && l.value > 0)
      .slice(0, 5);
    return { type: "price", symbol: j.symbol.toUpperCase(), months: clampMonths(j.months), levels };
  }
  if (j.type === "compare" && Array.isArray(j.symbols)) {
    const symbols = [...new Set(j.symbols.map((s) => String(s).toUpperCase()))].filter((s) => SYM.test(s)).slice(0, 4);
    const index = typeof j.index === "string" && /^[A-Za-z0-9 &()./-]{3,40}$/.test(j.index) ? j.index : undefined;
    if (symbols.length) return { type: "compare", symbols, index, months: clampMonths(j.months) };
  }
  if (j.type === "bar" && Array.isArray(j.data)) {
    const data = j.data
      .map((d: { label?: unknown; value?: unknown }) => ({ label: String(d?.label ?? "").slice(0, 28), value: Number(d?.value) }))
      .filter((d) => d.label && Number.isFinite(d.value))
      .slice(0, 12);
    if (data.length) {
      return {
        type: "bar",
        title: String(j.title ?? "").slice(0, 80),
        unit: String(j.unit ?? "").slice(0, 6),
        data,
      };
    }
  }
  return null;
}

export function ChatChart({ raw, streaming }: { raw: string; streaming: boolean }) {
  const spec = useMemo(() => parseSpec(raw.trim()), [raw]);

  if (!spec) {
    return (
      <div className="chat-chart chat-chart-pending">
        <BarChart3 size={15} strokeWidth={1.6} />
        <span className={streaming ? "shimmer-text" : ""}>
          {streaming ? "Preparing chart…" : "This chart couldn't be drawn."}
        </span>
      </div>
    );
  }

  if (spec.type === "price") return <PriceBlock spec={spec} />;
  if (spec.type === "compare") return <CompareBlock spec={spec} />;
  return (
    <figure className="chat-chart">
      <figcaption className="chat-chart-title">{spec.title || "Comparison"}</figcaption>
      <BarList data={spec.data} unit={spec.unit} decimals={Math.abs(spec.data[0].value) >= 100 ? 0 : 1} />
    </figure>
  );
}

function PriceBlock({ spec }: { spec: Extract<Spec, { type: "price" }> }) {
  const [months, setMonths] = useState(spec.months);
  const { rows, error, loading } = useHistory(spec.symbol, months);
  const refs: RefLine[] = spec.levels.map((l) => ({
    value: l.value,
    label: l.label,
    kind: /support|s\d/i.test(l.label) ? "support" : /resist|r\d/i.test(l.label) ? "resistance" : /stop|risk/i.test(l.label) ? "risk" : "support",
  }));
  return (
    <figure className="chat-chart">
      <figcaption className="chat-chart-head">
        <span className="chat-chart-title">{spec.symbol} · daily close</span>
        <RangeToggle months={months} onChange={setMonths} />
      </figcaption>
      {rows ? (
        <PriceChart rows={rows} refs={refs} height={240} />
      ) : (
        <div className="chart-empty">{loading ? "Loading NSE prices…" : error ?? "No data"}</div>
      )}
    </figure>
  );
}

function CompareBlock({ spec }: { spec: Extract<Spec, { type: "compare" }> }) {
  const [months, setMonths] = useState(spec.months);
  const { series, errors, loading } = useHistories(spec.symbols, months, spec.index);
  const list = [
    ...spec.symbols.filter((s) => series[s]).map((s) => ({ name: s, rows: series[s] })),
    ...(spec.index && series[spec.index] ? [{ name: spec.index, rows: series[spec.index], isIndex: true }] : []),
  ];
  const missing = Object.keys(errors);
  return (
    <figure className="chat-chart">
      <figcaption className="chat-chart-head">
        <span className="chat-chart-title">Performance, rebased to 100</span>
        <RangeToggle months={months} onChange={setMonths} />
      </figcaption>
      {list.length ? (
        <CompareChart series={list} height={250} />
      ) : (
        <div className="chart-empty">{loading ? "Loading NSE prices…" : "No data"}</div>
      )}
      {missing.length > 0 && !loading && <p className="chat-chart-note">No data for {missing.join(", ")}.</p>}
    </figure>
  );
}

function RangeToggle({ months, onChange }: { months: number; onChange: (m: number) => void }) {
  return (
    <div className="segmented segmented-sm" role="radiogroup" aria-label="Range">
      {[1, 3, 6, 12].map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={months === m}
          className={`segment ${months === m ? "is-active" : ""}`}
          onClick={() => onChange(m)}
        >
          {m === 12 ? "1Y" : `${m}M`}
        </button>
      ))}
    </div>
  );
}
