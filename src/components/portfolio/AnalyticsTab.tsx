import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Lightbulb } from "lucide-react";
import type { HistoryRow, ReportRecord } from "../../types/portfolio";
import type { Position } from "../../lib/positions";
import { useHistories } from "../../hooks/useMarketData";
import { useMarketCaps } from "../../hooks/useMarketCaps";
import { capOf, capTone, type CapClass } from "../../lib/marketCap";
import {
  capRows,
  insights as buildInsights,
  kpis as buildKpis,
  periodReturn,
  portfolioSeries,
  sectorOf,
  sectorColors,
  sectorRows,
  stockSlices,
  toSlices,
  trend,
} from "../../lib/analytics";
import { inr, inrWhole, signedPct } from "../../lib/format";
import { DonutChart } from "../charts/DonutChart";
import { CompareChart } from "../charts/CompareChart";
import { MoverList, type MoverItem } from "./MoverList";
import { SectorBoard } from "./SectorBoard";
import { CapTag } from "./CapTag";

interface AnalyticsTabProps {
  positions: Position[];
  /** 3-month daily history per symbol (shared with the holdings sparklines) */
  histories: Record<string, HistoryRow[]>;
  report?: ReportRecord;
  onOpenStock: (holdingId: string) => void;
}

type SortKey = "symbol" | "weight" | "value" | "pnl" | "pnlPct" | "day" | "ret3m";

const INDEX = "NIFTY 50";

/**
 * Portfolio dashboard: headline numbers, plain-language takeaways, allocation
 * by stock and sector, performance vs NIFTY 50, winners and losers, and a
 * sortable table of every stock. All from NSE data, no AI quota.
 */
export function AnalyticsTab({ positions, histories, report, onOpenStock }: AnalyticsTabProps) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "weight", desc: true });
  const { series: indexSeries } = useHistories([], 3, INDEX);
  const indexRows = indexSeries[INDEX];
  const capList = useMarketCaps();
  const [capFilter, setCapFilter] = useState<CapClass | null>(null);
  const tableRef = useRef<HTMLElement>(null);

  const a = useMemo(() => {
    const k = buildKpis(positions);
    const sectors = sectorRows(positions, report);
    const caps = capRows(positions, capList);
    const series = portfolioSeries(positions, histories, indexRows);
    const portfolioReturn = periodReturn(series.rows);
    const indexReturn = periodReturn(indexRows);
    const ret3m = new Map(positions.map((p) => [p.holding.symbol, periodReturn(histories[p.holding.symbol])]));
    const sectorSlices = toSlices(
      new Map(sectors.map((s) => [s.sector, { value: s.value, members: s.symbols }])),
      6
    );
    return {
      k,
      sectors,
      caps,
      capSlices: caps.map((c) => ({ label: c.cls, value: c.value, pct: c.weightPct, members: c.symbols })),
      series,
      portfolioReturn,
      indexReturn,
      ret3m,
      stockSlices: stockSlices(positions, 7),
      sectorSlices,
      colors: sectorColors(sectors),
      insights: buildInsights({ positions, k, sectors, caps, portfolioReturn, indexReturn }),
    };
  }, [positions, histories, indexRows, report, capList]);

  const priced = positions.filter((p) => p.pnlPct !== null);
  const gainers = [...priced].sort((x, y) => (y.pnlPct ?? 0) - (x.pnlPct ?? 0)).filter((p) => (p.pnlPct ?? 0) > 0);
  const losers = [...priced].sort((x, y) => (x.pnlPct ?? 0) - (y.pnlPct ?? 0)).filter((p) => (p.pnlPct ?? 0) < 0);
  const hasSectors = a.sectors.some((s) => s.sector !== "Unclassified");

  const sortValue = (p: Position): number | string => {
    switch (sort.key) {
      case "symbol":
        return p.holding.symbol;
      case "weight":
      case "value":
        return p.value;
      case "pnl":
        return p.pnl ?? -Infinity;
      case "pnlPct":
        return p.pnlPct ?? -Infinity;
      case "day":
        return p.dayChangePct ?? -Infinity;
      case "ret3m":
        return a.ret3m.get(p.holding.symbol) ?? -Infinity;
    }
  };
  const capCls = (p: Position) => capOf(p.holding.symbol, capList).cls;
  const rows = [...positions]
    .filter((p) => !capFilter || capCls(p) === capFilter)
    .sort((x, y) => {
    const vx = sortValue(x);
    const vy = sortValue(y);
    const cmp = typeof vx === "string" ? vx.localeCompare(vy as string) : (vx as number) - (vy as number);
    return sort.desc ? -cmp : cmp;
  });
  const sortBy = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "symbol" }));
  const th = (key: SortKey, label: string, num = true) => (
    <button
      type="button"
      className={`at-th ${num ? "at-num" : ""} ${sort.key === key ? "is-sorted" : ""}`}
      onClick={() => sortBy(key)}
      aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}
    >
      {label}
      {sort.key === key && (sort.desc ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
    </button>
  );

  const k = a.k;
  const maxWeight = Math.max(...positions.map((p) => p.weight), 1e-9);
  const mover = (p: Position): MoverItem => ({
    id: p.holding.id,
    symbol: p.holding.symbol,
    sub: `${sectorOf(p, report)} · ${p.holding.quantity} × ${inr(p.holding.avgPrice)}`,
    pct: p.pnlPct ?? 0,
    pnl: p.pnl ?? 0,
    badgeClass: badgeClass(p),
    cap: capOf(p.holding.symbol, capList),
  });
  function badgeClass(p: Position) {
    const c = a.colors.get(sectorOf(p, report));
    return c ? `sector-c${c}` : "sector-none";
  }
  const showCap = (cls: CapClass) => {
    setCapFilter(cls);
    tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const openSymbol = (symbol: string) => {
    const p = positions.find((x) => x.holding.symbol === symbol);
    if (p) onOpenStock(p.holding.id);
  };

  return (
    <div className="analytics scroll-fade-bottom">
      <div className="kpi-grid">
        <div className="kpi">
          <span className="kpi-label">Current value</span>
          <span className="kpi-value">{inrWhole(k.value)}</span>
          <span className="kpi-sub">{positions.length} positions · {k.priced} priced live</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Invested</span>
          <span className="kpi-value">{inrWhole(k.invested)}</span>
          <span className="kpi-sub">at your average prices</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Unrealised P&amp;L</span>
          <span className={`kpi-value ${trend(k.pnl)}`}>{k.pnl > 0 ? "+" : ""}{inrWhole(k.pnl)}</span>
          <span className={`kpi-sub ${trend(k.pnl)}`}>{signedPct(k.pnlPct)} overall</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Today</span>
          <span className={`kpi-value ${trend(k.dayChange)}`}>{k.dayChange > 0 ? "+" : ""}{inrWhole(k.dayChange)}</span>
          <span className={`kpi-sub ${trend(k.dayChange)}`}>{signedPct(k.dayChangePct)} on the day</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">In profit</span>
          <span className="kpi-value">
            {k.winners}
            <em> / {priced.length}</em>
          </span>
          <span className="kpi-meter" aria-hidden="true">
            <i className="is-up" style={{ width: `${priced.length ? (k.winners / priced.length) * 100 : 0}%` }} />
            <i className="is-down" style={{ width: `${priced.length ? (k.losers / priced.length) * 100 : 0}%` }} />
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Concentration</span>
          <span className="kpi-value">{k.top5WeightPct.toFixed(0)}%</span>
          <span className="kpi-sub">in top 5 · ~{k.effectiveN.toFixed(0)} effective positions</span>
        </div>
      </div>

      {a.insights.length > 0 && (
        <section className="panel at-insights">
          <header className="panel-h">
            <h3>
              <Lightbulb size={14} strokeWidth={1.8} /> What stands out
            </h3>
          </header>
          <ul>
            {a.insights.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="at-grid">
        <section className="panel">
          <header className="panel-h">
            <h3>Allocation by stock</h3>
            <span className="panel-kpi">
              <em>top 7 + others</em>
            </span>
          </header>
          <DonutChart
            slices={a.stockSlices}
            centerValue={`${positions.length}`}
            centerLabel="stocks"
            onSelect={(s) => s.members.length === 1 && openSymbol(s.members[0])}
            toneClass={(s) => {
              // each stock wears its sector's colour, matching its badge
              const p = s.members.length === 1 ? positions.find((x) => x.holding.symbol === s.members[0]) : null;
              return p ? badgeClass(p) : "donut-other";
            }}
          />
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>Allocation by sector</h3>
            <span className="panel-kpi">
              <em>{a.sectors.length} sectors</em>
            </span>
          </header>
          {hasSectors ? (
            <DonutChart
              slices={a.sectorSlices}
              centerValue={`${a.sectors.length}`}
              centerLabel="sectors"
              toneClass={(s) => {
                const c = a.colors.get(s.label);
                return c ? `sector-c${c}` : "donut-other";
              }}
            />
          ) : (
            <p className="panel-note at-empty">
              No sector data yet. Import a broker file with a Sector column, or generate the portfolio report to classify
              your stocks.
            </p>
          )}
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>Allocation by market cap</h3>
            <span className="panel-kpi">
              <em>AMFI {capList?.period ?? "list"}</em>
            </span>
          </header>
          <DonutChart
            slices={a.capSlices}
            centerValue={`${a.caps.length}`}
            centerLabel={a.caps.length === 1 ? "class" : "classes"}
            onSelect={(s) => showCap(s.label as CapClass)}
            toneClass={(s) => capTone(s.label as CapClass)}
          />
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>Market cap mix</h3>
            <span className="panel-kpi">
              <em>click a row to list its stocks</em>
            </span>
          </header>
          <div className="cap-table" role="table" aria-label="Market cap mix">
            <div className="cap-row cap-head" role="row">
              <span>Class</span>
              <span>Weight</span>
              <span className="at-num">Value</span>
              <span className="at-num">P&amp;L %</span>
              <span className="at-num">Today</span>
            </div>
            {a.caps.map((c) => (
              <button key={c.cls} type="button" role="row" className="cap-row" onClick={() => showCap(c.cls)}>
                <span className="cap-name">
                  <i className={`sector-dot ${capTone(c.cls)}`} />
                  <span>
                    <b>{c.cls}</b>
                    <em>
                      {c.symbols.length} stock{c.symbols.length === 1 ? "" : "s"}
                    </em>
                  </span>
                </span>
                <span className="cap-weight">
                  <span className="sb-share-bar" aria-hidden="true">
                    <i className={capTone(c.cls)} style={{ width: `${Math.max(2, c.weightPct)}%` }} />
                  </span>
                  <span className="sb-share-pct">{c.weightPct.toFixed(0)}%</span>
                </span>
                <span className="at-num">{inrWhole(c.value)}</span>
                <span className={`at-num ${c.priced ? trend(c.pnlPct) : ""}`}>{c.priced ? signedPct(c.pnlPct) : "—"}</span>
                <span className={`at-num ${trend(c.dayPct)}`}>{signedPct(c.dayPct)}</span>
              </button>
            ))}
          </div>
          <p className="panel-note">
            SEBI's rule, from AMFI's official list{capList ? ` for ${capList.period}` : ""}: the 100 biggest listed
            companies by average market cap are large caps, the next 150 mid caps, the rest small caps. Tags marked *
            are newer listings not in that list yet, placed by their NSE index instead.
          </p>
        </section>

        <section className="panel panel-wide">
          <header className="panel-h">
            <h3>Your holdings vs {INDEX} · 3 months</h3>
            <span className="panel-kpi">
              {signedPct(a.portfolioReturn)} <em>vs {signedPct(a.indexReturn)}</em>
            </span>
          </header>
          <CompareChart
            series={[
              ...(a.series.rows.length ? [{ name: "Portfolio", rows: a.series.rows }] : []),
              ...(indexRows?.length ? [{ name: INDEX, rows: indexRows, isIndex: true }] : []),
            ]}
            height={240}
          />
          <p className="panel-note">
            Today's quantities valued at each day's closing price, both lines rebased to 100. Covers{" "}
            {(a.series.covered * 100).toFixed(0)}% of the portfolio by value; it shows how your current mix moved, not
            your actual past trades.
          </p>
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>Top gainers</h3>
            <span className="panel-kpi">
              <em>
                {k.winners} in profit · vs your average price
              </em>
            </span>
          </header>
          {gainers.length ? (
            <MoverList items={gainers.slice(0, 8).map(mover)} tone="up" onOpen={onOpenStock} />
          ) : (
            <p className="panel-note at-empty">No stock is above your average price yet.</p>
          )}
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>Top losers</h3>
            <span className="panel-kpi">
              <em>
                {k.losers} below average · vs your average price
              </em>
            </span>
          </header>
          {losers.length ? (
            <MoverList items={losers.slice(0, 8).map(mover)} tone="down" onOpen={onOpenStock} />
          ) : (
            <p className="panel-note at-empty">No stock is below your average price.</p>
          )}
        </section>

        {hasSectors && (
          <section className="panel panel-wide">
            <header className="panel-h">
              <h3>Sectors</h3>
              <span className="panel-kpi">
                <em>{a.sectors.length} sectors · pick one to see its companies</em>
              </span>
            </header>
            <SectorBoard sectors={a.sectors} positions={positions} colors={a.colors} caps={capList} onOpenStock={onOpenStock} />
          </section>
        )}

        <section className="panel panel-wide at-all" ref={tableRef}>
          <header className="panel-h">
            <h3>All stocks</h3>
            <div className="cap-filter" role="group" aria-label="Filter by market cap">
              <button type="button" className={!capFilter ? "is-on" : ""} onClick={() => setCapFilter(null)}>
                All <em>{positions.length}</em>
              </button>
              {a.caps.map((c) => (
                <button
                  key={c.cls}
                  type="button"
                  className={capFilter === c.cls ? "is-on" : ""}
                  onClick={() => setCapFilter(capFilter === c.cls ? null : c.cls)}
                >
                  <i className={`sector-dot ${capTone(c.cls)}`} />
                  {c.cls} <em>{c.symbols.length}</em>
                </button>
              ))}
            </div>
          </header>
          <div className="at-table" role="table" aria-label="All stocks">
            <div className="at-row at-head" role="row">
              {th("symbol", "Stock", false)}
              {th("weight", "Weight")}
              {th("value", "Value")}
              {th("pnl", "P&L")}
              {th("pnlPct", "P&L %")}
              {th("day", "Today")}
              {th("ret3m", "3M")}
            </div>
            {rows.map((p) => (
              <button
                key={p.holding.id}
                type="button"
                role="row"
                className="at-row"
                onClick={() => onOpenStock(p.holding.id)}
              >
                <span className="at-stock">
                  <span
                    className={`stock-badge ${badgeClass(p)}`}
                    aria-hidden="true"
                  >
                    {p.holding.symbol.charAt(0)}
                  </span>
                  <span className="at-stock-text">
                    <b>
                      {p.holding.symbol} <CapTag cap={capOf(p.holding.symbol, capList)} />
                    </b>
                    <em>
                      {sectorOf(p, report)} · {p.holding.quantity} × {inr(p.holding.avgPrice)}
                    </em>
                  </span>
                </span>
                <span className="at-num">
                  {(p.weight * 100).toFixed(1)}%
                  <span className="at-weight" aria-hidden="true">
                    <i style={{ width: `${(p.weight / maxWeight) * 100}%` }} />
                  </span>
                </span>
                <span className="at-num">{inrWhole(p.value)}</span>
                <span className={`at-num ${trend(p.pnl)}`}>
                  {p.pnl !== null ? `${p.pnl > 0 ? "+" : ""}${inrWhole(p.pnl)}` : "—"}
                </span>
                <span className={`at-num ${trend(p.pnlPct)}`}>{signedPct(p.pnlPct)}</span>
                <span className={`at-num ${trend(p.dayChangePct)}`}>{signedPct(p.dayChangePct)}</span>
                <span className={`at-num ${trend(a.ret3m.get(p.holding.symbol))}`}>
                  {signedPct(a.ret3m.get(p.holding.symbol))}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
