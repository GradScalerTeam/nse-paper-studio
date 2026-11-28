interface AllocationBarProps {
  items: { label: string; weight: number }[];
  /** show labels for segments at least this wide (percent) */
  labelMin?: number;
}

/**
 * One stacked bar showing how the portfolio is split. Monochrome segments
 * step through tones with 2px gaps; each wide-enough segment is labelled.
 */
export function AllocationBar({ items, labelMin = 9 }: AllocationBarProps) {
  const total = items.reduce((s, i) => s + i.weight, 0) || 1;
  const sorted = [...items].sort((a, b) => b.weight - a.weight);

  return (
    <div className="alloc" role="img" aria-label={sorted.map((i) => `${i.label} ${((i.weight / total) * 100).toFixed(0)}%`).join(", ")}>
      <div className="alloc-bar">
        {sorted.map((i, idx) => {
          const pct = (i.weight / total) * 100;
          return (
            <span
              key={i.label}
              className={`alloc-seg alloc-tone-${Math.min(idx, 5)}`}
              style={{ flexGrow: pct }}
              title={`${i.label} · ${pct.toFixed(1)}%`}
            >
              {pct >= labelMin && (
                <span className="alloc-label">
                  {i.label} <b>{pct.toFixed(0)}%</b>
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
