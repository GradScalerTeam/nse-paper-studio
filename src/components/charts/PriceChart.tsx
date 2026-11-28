import { useMemo, useState, type MouseEvent } from "react";
import type { HistoryRow } from "../../types/portfolio";
import { inr, shortDate, signedPct, pctChange } from "../../lib/format";
import { useWidth } from "./useWidth";

export type RefKind = "avg" | "support" | "resistance" | "risk";

export interface RefLine {
  value: number;
  label: string;
  kind: RefKind;
}

interface PriceChartProps {
  rows: HistoryRow[];
  refs?: RefLine[];
  height?: number;
  /** used for the "vs your avg" line in the tooltip */
  avgPrice?: number;
}

const BASE_M = { top: 14, right: 92, bottom: 26, left: 52 };

// Monochrome: reference lines are told apart by dash pattern + direct label.
const DASH: Record<RefKind, string | undefined> = {
  avg: undefined,
  support: "6 4",
  resistance: "6 4",
  risk: "2 4",
};

function niceTicks(min: number, max: number, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count + 0.5) ?? raw;
  const start = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

function fmtAxis(v: number) {
  if (v >= 1000) return v.toLocaleString("en-IN", { maximumFractionDigits: 0 });
  if (v >= 100) return v.toFixed(0);
  return v.toFixed(v >= 10 ? 1 : 2);
}

export function PriceChart({ rows, refs = [], height = 280, avgPrice }: PriceChartProps) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  // Widen the right margin so the longest level label always fits its chip.
  const longest = refs.reduce((n, r) => Math.max(n, `${r.label} ${fmtAxis(r.value)}`.length), 0);
  const M = { ...BASE_M, right: Math.max(BASE_M.right, Math.ceil(longest * 6.4 + 30)) };

  const geo = useMemo(() => {
    if (rows.length < 2) return null;
    const closes = rows.map((r) => r.close);
    const lo = Math.min(...closes);
    const hi = Math.max(...closes);
    // Include reference lines in the domain, but don't let a far-off level squash the price line.
    const span = hi - lo || hi * 0.05;
    const visibleRefs = refs.filter((r) => r.value >= lo - span * 1.2 && r.value <= hi + span * 1.2);
    const all = [...closes, ...visibleRefs.map((r) => r.value)];
    let min = Math.min(...all);
    let max = Math.max(...all);
    const pad = (max - min) * 0.08 || max * 0.02;
    min -= pad;
    max += pad;

    const iw = Math.max(10, width - M.left - M.right);
    const ih = height - M.top - M.bottom;
    const x = (i: number) => M.left + (i / (rows.length - 1)) * iw;
    const y = (v: number) => M.top + (1 - (v - min) / (max - min)) * ih;

    const line = rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r.close).toFixed(1)}`).join("");
    const area = `${line}L${x(rows.length - 1).toFixed(1)},${M.top + ih}L${M.left},${M.top + ih}Z`;

    // Direct labels for reference lines; nudge apart so they never collide.
    const labels = visibleRefs
      .map((r) => ({ ...r, y: y(r.value) }))
      .sort((a, b) => a.y - b.y);
    const GAP = 19;
    for (let i = 1; i < labels.length; i++) {
      if (labels[i].y - labels[i - 1].y < GAP) labels[i].y = labels[i - 1].y + GAP;
    }
    // If the stack ran off the bottom, push it back up from the bottom edge.
    const bottom = M.top + ih + 6;
    if (labels.length && labels[labels.length - 1].y > bottom) {
      labels[labels.length - 1].y = bottom;
      for (let i = labels.length - 2; i >= 0; i--) {
        if (labels[i + 1].y - labels[i].y < GAP) labels[i].y = labels[i + 1].y - GAP;
      }
    }

    const xTickCount = Math.min(5, rows.length);
    const xTicks = Array.from({ length: xTickCount }, (_, k) =>
      Math.round((k / (xTickCount - 1)) * (rows.length - 1))
    );

    return { x, y, line, area, iw, ih, yTicks: niceTicks(min, max), xTicks, labels, visibleRefs };
  }, [rows, refs, width, height]);

  if (!geo) {
    return (
      <div ref={ref} className="chart-empty" style={{ height }}>
        Not enough price history to draw a chart.
      </div>
    );
  }

  const onMove = (e: MouseEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientX - rect.left) / rect.width;
    setHover(Math.max(0, Math.min(rows.length - 1, Math.round(frac * (rows.length - 1)))));
  };

  const last = rows[rows.length - 1];
  const first = rows[0];
  const h = hover !== null ? rows[hover] : null;
  const tipLeft = hover !== null ? geo.x(hover) : 0;

  return (
    <div ref={ref} className="price-chart" style={{ height }}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`Daily closing price from ${shortDate(first.date)} to ${shortDate(last.date)}: ${inr(
          first.close
        )} to ${inr(last.close)}`}
      >
        <defs>
          <linearGradient id="pc-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.16" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* recessive grid + y axis */}
        {geo.yTicks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={M.left + geo.iw} y1={geo.y(t)} y2={geo.y(t)} className="pc-grid" />
            <text x={M.left - 10} y={geo.y(t)} className="pc-axis" textAnchor="end" dominantBaseline="middle">
              {fmtAxis(t)}
            </text>
          </g>
        ))}
        {geo.xTicks.map((i) => (
          <text key={i} x={geo.x(i)} y={height - 8} className="pc-axis" textAnchor="middle">
            {shortDate(rows[i].date)}
          </text>
        ))}

        {/* reference lines */}
        {geo.visibleRefs.map((r) => (
          <line
            key={`${r.kind}-${r.label}-${r.value}`}
            x1={M.left}
            x2={M.left + geo.iw}
            y1={geo.y(r.value)}
            y2={geo.y(r.value)}
            className={`pc-ref pc-ref-${r.kind}`}
            strokeDasharray={DASH[r.kind]}
          />
        ))}

        {/* price */}
        <path d={geo.area} fill="url(#pc-area)" className="pc-area" />
        <path d={geo.line} className="pc-line" />
        <circle cx={geo.x(rows.length - 1)} cy={geo.y(last.close)} r={4} className="pc-dot" />

        {/* direct labels for the reference lines */}
        {geo.labels.map((l) => (
          <g key={`lbl-${l.kind}-${l.label}-${l.value}`} transform={`translate(${M.left + geo.iw + 8}, ${l.y})`}>
            <rect x={0} y={-9} width={M.right - 12} height={18} rx={9} className={`pc-chip pc-chip-${l.kind}`} />
            <text x={8} y={0} dominantBaseline="middle" className={`pc-chip-text pc-chip-text-${l.kind}`}>
              {l.label} {fmtAxis(l.value)}
            </text>
          </g>
        ))}

        {/* hover layer */}
        {h && hover !== null && (
          <g pointerEvents="none">
            <line x1={tipLeft} x2={tipLeft} y1={M.top} y2={M.top + geo.ih} className="pc-cross" />
            <circle cx={tipLeft} cy={geo.y(h.close)} r={5} className="pc-hover-dot" />
          </g>
        )}
        <rect
          x={M.left}
          y={M.top}
          width={geo.iw}
          height={geo.ih}
          fill="transparent"
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        />
      </svg>

      {h && hover !== null && (
        <div
          className="chart-tip"
          style={{
            left: Math.min(Math.max(tipLeft, 90), width - 90),
            top: Math.max(4, geo.y(h.close) - 78),
          }}
        >
          <div className="chart-tip-date">
            {new Date(h.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
          </div>
          <div className="chart-tip-value">{inr(h.close)}</div>
          <div className="chart-tip-sub">
            H {fmtAxis(h.high)} · L {fmtAxis(h.low)}
            {avgPrice ? ` · ${signedPct(pctChange(avgPrice, h.close))} vs avg` : ""}
          </div>
        </div>
      )}
    </div>
  );
}
