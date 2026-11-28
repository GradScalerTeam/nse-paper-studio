interface ScoreRingProps {
  score: number; // 0-100
  label: string;
  size?: number;
}

/** A single headline number with a ring — the "hero number" for health. */
export function ScoreRing({ score, label, size = 112 }: ScoreRingProps) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, score)) / 100;
  return (
    <div className="score-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="sr-track" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="sr-fill"
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="sr-center">
        <span className="sr-score">{Math.round(score)}</span>
        <span className="sr-label">{label}</span>
      </div>
    </div>
  );
}
