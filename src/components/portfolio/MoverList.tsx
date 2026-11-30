import { inrWhole, signedPct } from "../../lib/format";
import type { CapInfo } from "../../lib/marketCap";
import { CapTag } from "./CapTag";

export interface MoverItem {
  id: string;
  symbol: string;
  /** muted second line, e.g. "Defence · 22 × ₹2,408" */
  sub: string;
  pct: number;
  pnl: number;
  badgeClass: string;
  cap?: CapInfo;
}

interface MoverListProps {
  items: MoverItem[];
  tone: "up" | "down";
  onOpen: (id: string) => void;
}

/**
 * Ranked list of the biggest movers on plain rows; the move itself sits in a
 * tinted chip with its ▲ ▼ arrow, the rupee amount underneath.
 */
export function MoverList({ items, tone, onOpen }: MoverListProps) {
  return (
    <ol className={`movers tone-${tone}`}>
      {items.map((m, rank) => (
        <li key={m.id}>
          <button type="button" className="mover" onClick={() => onOpen(m.id)} title={`Open ${m.symbol}`}>
            <span className="mover-rank">{rank + 1}</span>
            <span className={`stock-badge stock-badge-sm ${m.badgeClass}`} aria-hidden="true">
              {m.symbol.charAt(0)}
            </span>
            <span className="mover-name">
              <b>
                {m.symbol} {m.cap && <CapTag cap={m.cap} />}
              </b>
              <em>{m.sub}</em>
            </span>
            <span className="mover-figures">
              <span className="chg-chip">{signedPct(m.pct)}</span>
              <span className="mover-amount">
                {m.pnl > 0 ? "+" : ""}
                {inrWhole(m.pnl)}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
