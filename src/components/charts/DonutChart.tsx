import { useState } from "react";
import type { Slice } from "../../lib/analytics";
import { inrWhole as money } from "../../lib/format";

/** "Others" gets its own neutral style so a big folded slice stays visible. */
const tone = (s: Slice, i: number) => (s.label.startsWith("Others") ? "donut-other" : `donut-tone-${Math.min(i, 6)}`);

interface DonutChartProps {
  slices: Slice[];
  /** shown in the middle when nothing is hovered */
  centerLabel: string;
  centerValue: string;
  size?: number;
  onSelect?: (slice: Slice) => void;
  /** colour class per slice; defaults to monochrome tones */
  toneClass?: (slice: Slice, index: number) => string;
}

/**
 * Share-of-total ring in the app's monochrome tones (largest = darkest),
 * 2px surface gaps between segments. Identity never relies on tone alone:
 * the legend lists every slice in the same order with its share and value,
 * and hovering a slice or legend row names it in the centre.
 */
export function DonutChart({ slices, centerLabel, centerValue, size = 196, onSelect, toneClass = tone }: DonutChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const stroke = 26;
  const r = (size - stroke) / 2 - 4;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  const gap = slices.length > 1 ? 2 : 0;

  let offset = 0;
  const arcs = slices.map((s, i) => {
    const len = (s.pct / 100) * c;
    const arc = { i, s, dash: Math.max(0, len - gap), offset };
    offset += len;
    return arc;
  });

  const hovered = active !== null ? slices[active] : null;

  return (
    <div className="donut">
      <div className="donut-ring" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          role="img"
          aria-label={slices.map((s) => `${s.label} ${s.pct.toFixed(1)}%`).join(", ")}
        >
          <circle cx={cx} cy={cx} r={r} className="donut-track" strokeWidth={stroke} />
          {arcs.map((a) => (
            <circle
              key={a.s.label}
              cx={cx}
              cy={cx}
              r={r}
              className={`donut-seg ${toneClass(a.s, a.i)} ${active === a.i ? "is-active" : ""} ${
                active !== null && active !== a.i ? "is-dim" : ""
              }`}
              strokeWidth={active === a.i ? stroke + 6 : stroke}
              strokeDasharray={`${a.dash} ${c - a.dash}`}
              strokeDashoffset={-a.offset}
              transform={`rotate(-90 ${cx} ${cx})`}
              onMouseEnter={() => setActive(a.i)}
              onMouseLeave={() => setActive(null)}
              onClick={() => onSelect?.(a.s)}
            >
              <title>{`${a.s.label} · ${a.s.pct.toFixed(1)}% · ${money(a.s.value)}`}</title>
            </circle>
          ))}
        </svg>
        <div className="donut-center">
          <span className="donut-center-value">{hovered ? `${hovered.pct.toFixed(1)}%` : centerValue}</span>
          <span className="donut-center-label">{hovered ? hovered.label : centerLabel}</span>
          {hovered && <span className="donut-center-sub">{money(hovered.value)}</span>}
        </div>
      </div>

      <ul className="donut-legend">
        {slices.map((s, i) => (
          <li
            key={s.label}
            className={active === i ? "is-active" : ""}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            onClick={() => onSelect?.(s)}
            title={s.members.length > 1 ? s.members.join(", ") : undefined}
          >
            <i className={`donut-key ${toneClass(s, i)}`} />
            <span className="donut-legend-label">{s.label}</span>
            <span className="donut-legend-pct">{s.pct.toFixed(1)}%</span>
            <span className="donut-legend-value">{money(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
