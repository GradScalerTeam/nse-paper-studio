interface BarListProps {
  data: { label: string; value: number; sub?: string }[];
  unit?: string;
  /** "auto": diverging around 0 if any value is negative */
  mode?: "auto" | "positive";
  /** reference mark drawn across bars, e.g. 1.0 for beta */
  reference?: { value: number; label: string };
  max?: number;
  decimals?: number;
  /** colour the bars and values as gains (green) or losses (red) */
  tone?: "up" | "down";
}

/**
 * Horizontal bars with the value printed beside each — readable at a glance,
 * no legend needed. Diverges around zero when there are negative values.
 */
export function BarList({ data, unit = "", mode = "auto", reference, max, decimals = 1, tone }: BarListProps) {
  if (!data.length) return null;
  const diverging = mode === "auto" && data.some((d) => d.value < 0);
  const extent = max ?? Math.max(...data.map((d) => Math.abs(d.value)), reference?.value ?? 0, 1e-9);
  const fmt = (v: number) => {
    const n = v.toFixed(decimals);
    const sign = diverging && v > 0 ? "+" : v < 0 ? "−" : "";
    return `${sign}${n.replace("-", "")}${unit}`;
  };

  return (
    <div className={`barlist ${diverging ? "is-diverging" : ""} ${tone ? `tone-${tone}` : ""}`}>
      {data.map((d) => {
        const w = `${Math.min(100, (Math.abs(d.value) / extent) * (diverging ? 50 : 100)).toFixed(2)}%`;
        const style = diverging
          ? d.value >= 0
            ? { left: "50%", width: w }
            : { right: "50%", width: w }
          : { left: 0, width: w };
        return (
          <div key={d.label} className="bl-row">
            <span className="bl-label" title={d.label}>
              {d.label}
              {d.sub && <em>{d.sub}</em>}
            </span>
            <span className="bl-track">
              {diverging && <span className="bl-zero" />}
              {reference && (
                <span
                  className="bl-ref"
                  style={{ left: `${Math.min(100, (reference.value / extent) * 100)}%` }}
                  title={reference.label}
                />
              )}
              <span className={`bl-bar ${d.value < 0 ? "is-neg" : ""}`} style={style} />
            </span>
            <span className="bl-value">{fmt(d.value)}</span>
          </div>
        );
      })}
      {reference && (
        <div className="bl-ref-note">
          <i /> {reference.label}
        </div>
      )}
    </div>
  );
}
