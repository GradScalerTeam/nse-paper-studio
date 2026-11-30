import { useMemo, useState } from "react";
import type { SectorRow } from "../../lib/analytics";
import type { Position } from "../../lib/positions";
import { trend } from "../../lib/analytics";
import { inr, inrWhole, signedPct } from "../../lib/format";
import { SearchSelect } from "../SearchSelect";
import { capOf, type MarketCapList } from "../../lib/marketCap";
import { CapTag } from "./CapTag";

interface SectorBoardProps {
  sectors: SectorRow[];
  positions: Position[];
  /** sector name → colour slot 1-6 (others render neutral) */
  colors: Map<string, number>;
  caps: MarketCapList | null;
  onOpenStock: (holdingId: string) => void;
}

const colorClass = (colors: Map<string, number>, sector: string) => {
  const c = colors.get(sector);
  return c ? `sector-c${c}` : "sector-none";
};

const signedMoney = (v: number) => `${v > 0 ? "+" : ""}${inrWhole(v)}`;

/**
 * Sector explorer: a searchable sector picker with the selected sector's
 * summary on the left and every company in it on the right.
 */
export function SectorBoard({ sectors, positions, colors, caps, onOpenStock }: SectorBoardProps) {
  const [selected, setSelected] = useState<string | null>(sectors[0]?.sector ?? null);

  const members = useMemo(() => {
    const bySymbol = new Map(positions.map((p) => [p.holding.symbol, p]));
    return new Map(
      sectors.map((s) => [
        s.sector,
        s.symbols
          .map((sym) => bySymbol.get(sym))
          .filter((p): p is Position => Boolean(p))
          .sort((a, b) => b.value - a.value),
      ])
    );
  }, [sectors, positions]);

  const current = sectors.find((s) => s.sector === selected) ?? sectors[0];
  if (!current) return null;
  const list = members.get(current.sector) ?? [];
  const tone = colorClass(colors, current.sector);
  const rank = sectors.indexOf(current) + 1;
  const best = [...list].filter((p) => p.pnlPct !== null).sort((a, b) => (b.pnlPct ?? 0) - (a.pnlPct ?? 0))[0];
  const worst = [...list].filter((p) => p.pnlPct !== null).sort((a, b) => (a.pnlPct ?? 0) - (b.pnlPct ?? 0))[0];

  const options = sectors.map((s) => ({
    id: s.sector,
    label: s.sector,
    sub: `${s.symbols.length} stock${s.symbols.length === 1 ? "" : "s"} · ${inrWhole(s.value)}`,
    meta: `${s.weightPct.toFixed(1)}%`,
    leading: <i className={`sector-dot ${colorClass(colors, s.sector)}`} />,
  }));

  return (
    <div className="sb">
      <div className="sb-split">
        <aside className="sb-side">
          <SearchSelect
            options={options}
            value={current.sector}
            onChange={setSelected}
            placeholder="Choose a sector"
            searchPlaceholder="Search sectors…"
            noun="sectors"
          />

          <div className="sb-summary">
            <span className="sb-rank">
              #{rank} of {sectors.length} sectors
            </span>
            <span className="sb-weight">
              {current.weightPct.toFixed(1)}
              <small>% of portfolio</small>
            </span>

            <dl className="sb-facts">
              <div>
                <dt>Value</dt>
                <dd>{inrWhole(current.value)}</dd>
              </div>
              <div>
                <dt>Invested</dt>
                <dd>{inrWhole(current.invested)}</dd>
              </div>
              <div>
                <dt>P&amp;L</dt>
                <dd className={current.priced ? trend(current.pnl) : ""}>
                  {current.priced ? (
                    <>
                      {signedMoney(current.pnl)} <small>{signedPct(current.pnlPct)}</small>
                    </>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt>Stocks</dt>
                <dd>{list.length}</dd>
              </div>
            </dl>

            {best && worst && list.length > 1 && (
              <div className="sb-extremes">
                <span>
                  Best <b>{best.holding.symbol}</b> <em className={trend(best.pnlPct)}>{signedPct(best.pnlPct)}</em>
                </span>
                <span>
                  Weakest <b>{worst.holding.symbol}</b> <em className={trend(worst.pnlPct)}>{signedPct(worst.pnlPct)}</em>
                </span>
              </div>
            )}
          </div>
        </aside>

        <div className="sb-table" role="table" aria-label={`Stocks in ${current.sector}`}>
          <div className="sb-row sb-head" role="row">
            <span>Company</span>
            <span>Share of sector</span>
            <span className="at-num">Value</span>
            <span className="at-num">P&amp;L</span>
            <span className="at-num">P&amp;L %</span>
            <span className="at-num">Today</span>
          </div>
          {list.map((p) => {
            const share = (p.value / (current.value || 1)) * 100;
            return (
              <button key={p.holding.id} type="button" role="row" className="sb-row" onClick={() => onOpenStock(p.holding.id)}>
                <span className="at-stock">
                  <span className={`stock-badge stock-badge-sm ${tone}`} aria-hidden="true">
                    {p.holding.symbol.charAt(0)}
                  </span>
                  <span className="at-stock-text">
                    <b>
                      {p.holding.symbol} <CapTag cap={capOf(p.holding.symbol, caps)} />
                    </b>
                    <em>
                      {p.holding.quantity} × {inr(p.holding.avgPrice)}
                    </em>
                  </span>
                </span>
                <span className="sb-share">
                  <span className="sb-share-bar" aria-hidden="true">
                    <i className={tone} style={{ width: `${Math.max(2, share)}%` }} />
                  </span>
                  <span className="sb-share-pct">{share.toFixed(0)}%</span>
                </span>
                <span className="at-num">{inrWhole(p.value)}</span>
                <span className={`at-num ${trend(p.pnl)}`}>{p.pnl !== null ? signedMoney(p.pnl) : "—"}</span>
                <span className={`at-num ${trend(p.pnlPct)}`}>{signedPct(p.pnlPct)}</span>
                <span className={`at-num ${trend(p.dayChangePct)}`}>{signedPct(p.dayChangePct)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
