import { inr } from "../../lib/format";

interface Marker {
  value: number;
  label: string;
  kind: "risk" | "support" | "resistance" | "avg" | "price";
}

interface RangeMeterProps {
  price: number;
  avgPrice?: number;
  riskLine: number | null;
  accumulationBelow: number | null;
  profitBookingAbove: number | null;
  supports: number[];
  resistances: number[];
}

/**
 * "Where is the price inside its range?" — a single track from the risk line
 * to the highest resistance, with the watch zones shaded (textured, so it
 * reads without colour) and markers for price, average and key levels.
 */
export function RangeMeter({
  price,
  avgPrice,
  riskLine,
  accumulationBelow,
  profitBookingAbove,
  supports,
  resistances,
}: RangeMeterProps) {
  const markers: Marker[] = [
    ...(riskLine ? [{ value: riskLine, label: "Risk", kind: "risk" as const }] : []),
    ...supports.slice(0, 2).map((v, i) => ({ value: v, label: `S${i + 1}`, kind: "support" as const })),
    ...resistances.slice(0, 2).map((v, i) => ({ value: v, label: `R${i + 1}`, kind: "resistance" as const })),
  ];
  const values = [price, ...(avgPrice ? [avgPrice] : []), ...markers.map((m) => m.value)];
  if (accumulationBelow) values.push(accumulationBelow);
  if (profitBookingAbove) values.push(profitBookingAbove);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = (hi - lo) * 0.06 || hi * 0.02;
  lo -= pad;
  hi += pad;
  const pos = (v: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(2)}%`;

  // Labels that sit close together go on alternating rows so they never overlap.
  const frac = (v: number) => (v - lo) / (hi - lo);
  const sorted = [...markers].sort((a, b) => a.value - b.value);
  const rowOf = new Map<Marker, number>();
  sorted.forEach((m, i) => {
    const prev = sorted[i - 1];
    const close = prev && frac(m.value) - frac(prev.value) < 0.1;
    rowOf.set(m, close ? 1 - (rowOf.get(prev) ?? 0) : 0);
  });

  const lowZone = accumulationBelow ? { left: pos(riskLine ?? lo), right: pos(accumulationBelow) } : null;
  const highZone = profitBookingAbove ? { left: pos(profitBookingAbove), right: "100%" } : null;

  return (
    <div className="range-meter" role="img" aria-label={`Price ${inr(price)} within its watch range`}>
      <div className="rm-track">
        {lowZone && (
          <span
            className="rm-zone rm-zone-low"
            style={{ left: lowZone.left, width: `calc(${lowZone.right} - ${lowZone.left})` }}
          />
        )}
        {highZone && (
          <span
            className="rm-zone rm-zone-high"
            style={{ left: highZone.left, width: `calc(100% - ${highZone.left})` }}
          />
        )}
        {markers.map((m) => (
          <span key={`${m.kind}-${m.label}`} className={`rm-tick rm-tick-${m.kind}`} style={{ left: pos(m.value) }}>
            <span className={`rm-tick-label ${rowOf.get(m) === 1 ? "rm-row-2" : ""}`}>
              {m.label}
              <b>{m.value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</b>
            </span>
          </span>
        ))}
        {avgPrice ? (
          <span className="rm-avg" style={{ left: pos(avgPrice) }} title={`Your average ${inr(avgPrice)}`}>
            <span className="rm-avg-label">Avg</span>
          </span>
        ) : null}
        <span className="rm-price" style={{ left: pos(price) }}>
          <span className="rm-price-label">{inr(price)}</span>
        </span>
      </div>
      <div className="rm-legend">
        <span>
          <i className="rm-swatch rm-swatch-low" /> Accumulation zone
        </span>
        <span>
          <i className="rm-swatch rm-swatch-high" /> Profit-booking zone
        </span>
        <span>
          <i className="rm-swatch rm-swatch-avg" /> Your average
        </span>
      </div>
    </div>
  );
}
