import type { Analysis } from "../../types/portfolio";
import { inr, pctChange, signedPct } from "../../lib/format";

interface ScenarioBarsProps {
  price: number;
  scenarios: Analysis["scenarios"];
}

const LABEL = { bear: "Bear case", base: "Base case", bull: "Bull case" } as const;

/** Diverging bars: % move from today's price to each scenario target. */
export function ScenarioBars({ price, scenarios }: ScenarioBarsProps) {
  if (!scenarios.length) return null;
  const moves = scenarios.map((s) => pctChange(price, s.target));
  const maxAbs = Math.max(5, ...moves.map((m) => Math.abs(m)));

  return (
    <div className="scenarios">
      {scenarios.map((s, i) => {
        const move = moves[i];
        const w = `${((Math.abs(move) / maxAbs) * 50).toFixed(2)}%`;
        return (
          <div key={s.case} className={`scn scn-${s.case}`}>
            <div className="scn-head">
              <span className="scn-name">{LABEL[s.case]}</span>
              <span className="scn-horizon">{s.horizon}</span>
              <span className="scn-value">
                {inr(s.target)} <em>{signedPct(move)}</em>
              </span>
            </div>
            <div className="scn-track" aria-hidden="true">
              <span className="scn-zero" />
              <span
                className="scn-bar"
                style={move >= 0 ? { left: "50%", width: w } : { right: "50%", width: w }}
              />
            </div>
            <p className="scn-trigger">{s.trigger}</p>
          </div>
        );
      })}
    </div>
  );
}
