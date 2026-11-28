interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
  /** draw a faint reference line, e.g. the average buy price */
  reference?: number;
}

/** Tiny trend line for list rows — no axes, just shape and direction. */
export function Sparkline({ values, width = 88, height = 28, reference }: SparklineProps) {
  if (values.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const all = reference !== undefined ? [...values, reference] : values;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * (width - 4) + 2;
  const y = (v: number) => 3 + (1 - (v - min) / span) * (height - 6);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const last = values[values.length - 1];

  return (
    <svg width={width} height={height} className="sparkline" aria-hidden="true">
      {reference !== undefined && (
        <line x1={0} x2={width} y1={y(reference)} y2={y(reference)} className="spark-ref" />
      )}
      <path d={d} className="spark-line" />
      <circle cx={x(values.length - 1)} cy={y(last)} r={2.5} className="spark-dot" />
    </svg>
  );
}
