interface OrbProps {
  size?: number;
  /** Spin faster while the assistant is thinking. */
  active?: boolean;
  className?: string;
}

/** Monochrome animated orb — the visual signature of Zubi Dubi. */
export function Orb({ size = 72, active = false, className = "" }: OrbProps) {
  return (
    <span
      className={`orb ${active ? "orb-active" : ""} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="orb-halo" />
      <span className="orb-ring orb-ring-a" />
      <span className="orb-ring orb-ring-b" />
      <span className="orb-core" />
    </span>
  );
}
