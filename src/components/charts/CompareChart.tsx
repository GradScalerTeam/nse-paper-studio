import { useMemo, useState, type MouseEvent } from "react";
import type { HistoryRow } from "../../types/portfolio";
import { shortDate, signedPct } from "../../lib/format";
import { useWidth } from "./useWidth";

interface CompareChartProps {
  /** name -> daily rows; the last entry may be an index */
  series: { name: string; rows: HistoryRow[]; isIndex?: boolean }[];
  height?: number;
}

const M = { top: 14, right: 96, bottom: 26, left: 44 };

// Series styles: the first line and the index get their own colours, the rest
// stay monochrome; all are also told apart by dash pattern + direct labels.
const STYLES = [
  { cls: "cmp-s0", dash: undefined },
  { cls: "cmp-s1", dash: undefined },
  { cls: "cmp-s2", dash: "7 4" },
  { cls: "cmp-s3", dash: "7 4" },
];
const INDEX_STYLE = { cls: "cmp-idx", dash: "2 4" };

/** Several stocks (and an index) rebased to 100 on one shared axis. */
export function CompareChart({ series, height = 260 }: CompareChartProps) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    const usable = series.filter((s) => s.rows.length >= 2).slice(0, 5);
    if (!usable.length) return null;

    const dates = [...new Set(usable.flatMap((s) => s.rows.map((r) => r.date)))].sort();
    let stockIdx = 0;
    const lines = usable.map((s) => {
      const base = s.rows[0].close;
      const byDate = new Map(s.rows.map((r) => [r.date, (r.close / base) * 100]));
      const style = s.isIndex ? INDEX_STYLE : STYLES[stockIdx++ % STYLES.length];
      return { name: s.name, isIndex: s.isIndex, style, byDate };
    });

    const values = lines.flatMap((l) => [...l.byDate.values()]);
    let min = Math.min(...values, 100);
    let max = Math.max(...values, 100);
    const pad = (max - min) * 0.08 || 2;
    min -= pad;
    max += pad;

    const iw = Math.max(10, width - M.left - M.right);
    const ih = height - M.top - M.bottom;
    const x = (i: number) => M.left + (i / Math.max(1, dates.length - 1)) * iw;
    const y = (v: number) => M.top + (1 - (v - min) / (max - min)) * ih;

    const paths = lines.map((l) => {
      let d = "";
      let pen = false;
      dates.forEach((date, i) => {
        const v = l.byDate.get(date);
        if (v === undefined) return;
        d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      });
      const vals = [...l.byDate.values()];
      const lastVal = vals.length ? vals[vals.length - 1] : 100;
      return { ...l, d, lastVal };
    });

    // direct end labels, nudged apart
    const labels = paths.map((p) => ({ name: p.name, val: p.lastVal, y: y(p.lastVal), cls: p.style.cls })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 16) labels[i].y = labels[i - 1].y + 16;

    const ticks = [min, (min + max) / 2, max].map((v) => Math.round(v));
    const xTicks = [0, Math.floor((dates.length - 1) / 2), dates.length - 1];
    return { dates, paths, labels, x, y, iw, ih, ticks, xTicks };
  }, [series, width, height]);

  if (!geo) {
    return (
      <div ref={ref} className="chart-empty" style={{ height }}>
        No price history available for this comparison.
      </div>
    );
  }

  const onMove = (e: MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (geo.dates.length - 1));
    setHover(Math.max(0, Math.min(geo.dates.length - 1, i)));
  };

  const hx = hover !== null ? geo.x(hover) : 0;

  return (
    <div ref={ref} className="price-chart" style={{ height }}>
      <svg width={width} height={height} role="img" aria-label={`Comparison of ${geo.paths.map((p) => p.name).join(", ")}, rebased to 100`}>
        {geo.ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={M.left + geo.iw} y1={geo.y(t)} y2={geo.y(t)} className="pc-grid" />
            <text x={M.left - 8} y={geo.y(t)} className="pc-axis" textAnchor="end" dominantBaseline="middle">
              {t}
            </text>
          </g>
        ))}
        <line x1={M.left} x2={M.left + geo.iw} y1={geo.y(100)} y2={geo.y(100)} className="cmp-base" />
        {geo.xTicks.map((i) => (
          <text key={i} x={geo.x(i)} y={height - 8} className="pc-axis" textAnchor="middle">
            {shortDate(geo.dates[i])}
          </text>
        ))}
        {geo.paths.map((p) => (
          <path key={p.name} d={p.d} className={`cmp-line ${p.style.cls}`} strokeDasharray={p.style.dash} />
        ))}
        {geo.labels.map((l) => (
          <text key={l.name} x={M.left + geo.iw + 8} y={l.y} dominantBaseline="middle" className={`cmp-label ${l.cls}`}>
            {l.name} {signedPct(l.val - 100)}
          </text>
        ))}
        {hover !== null && <line x1={hx} x2={hx} y1={M.top} y2={M.top + geo.ih} className="pc-cross" />}
        <rect x={M.left} y={M.top} width={geo.iw} height={geo.ih} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>

      {hover !== null && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(hx, 90), width - 90), top: 6 }}>
          <div className="chart-tip-date">{shortDate(geo.dates[hover])}</div>
          {geo.paths.map((p) => {
            const v = p.byDate.get(geo.dates[hover]);
            return (
              <div key={p.name} className="chart-tip-row">
                <span>
                  <i className={`chart-tip-key ${p.style.cls}`} />
                  {p.name}
                </span>
                <b>{v === undefined ? "—" : signedPct(v - 100)}</b>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
