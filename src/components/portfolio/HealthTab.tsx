import { useMemo } from "react";
import { Layers, Activity, Scale, ArrowDownRight, Sparkles, PieChart } from "lucide-react";
import type { ReportRecord } from "../../types/portfolio";
import type { Position } from "../../lib/positions";
import { useRiskMetrics } from "../../hooks/useMarketData";
import { signedPct } from "../../lib/format";
import { BarList } from "../charts/BarList";
import { AllocationBar } from "../charts/AllocationBar";
import { useMarketCaps } from "../../hooks/useMarketCaps";
import { capRows } from "../../lib/analytics";
import { capTone, type CapClass } from "../../lib/marketCap";

interface HealthTabProps {
  positions: Position[];
  report?: ReportRecord;
  onOpenReport: () => void;
}

/**
 * Portfolio health from free NSE data only — no AI call. Plain-language
 * insights on top, four compact panels below.
 */
export function HealthTab({ positions, report, onOpenReport }: HealthTabProps) {
  const symbols = useMemo(() => positions.map((p) => p.holding.symbol), [positions]);
  const { metrics, loading, error } = useRiskMetrics(symbols);
  const capList = useMarketCaps();
  const caps = useMemo(() => capRows(positions, capList), [positions, capList]);
  const capPct = (cls: CapClass) => caps.find((c) => c.cls === cls)?.weightPct ?? 0;

  const h = useMemo(() => {
    const weights = positions.map((p) => ({ sym: p.holding.symbol, w: p.weight }));
    const effectiveN = 1 / (weights.reduce((s, x) => s + x.w * x.w, 0) || 1);
    const top = [...weights].sort((a, b) => b.w - a.w)[0];

    let betaW = 0;
    let betaSum = 0;
    let retW = 0;
    let retSum = 0;
    let indexReturn: number | null = null;
    for (const p of positions) {
      const m = metrics[p.holding.symbol];
      if (!m) continue;
      if (m.beta !== null) {
        betaSum += m.beta * p.weight;
        betaW += p.weight;
      }
      if (m.stockReturnPct !== null) {
        retSum += m.stockReturnPct * p.weight;
        retW += p.weight;
      }
      if (m.indexReturnPct !== null) indexReturn = m.indexReturnPct;
    }
    const beta = betaW > 0 ? betaSum / betaW : null;
    const basketReturn = retW > 0 ? retSum / retW : null;
    const deepest = positions
      .map((p) => ({ sym: p.holding.symbol, fromHigh: metrics[p.holding.symbol]?.fromHighPct ?? null }))
      .filter((x): x is { sym: string; fromHigh: number } => x.fromHigh !== null)
      .sort((a, b) => a.fromHigh - b.fromHigh)[0];

    return { weights, effectiveN, top, beta, basketReturn, indexReturn, deepest };
  }, [positions, metrics]);

  // Plain-language takeaways computed from the numbers
  const insights: { icon: typeof Layers; text: string }[] = [];
  if (h.top) {
    if (h.top.w >= 0.4)
      insights.push({
        icon: Layers,
        text: `${h.top.sym} is ${(h.top.w * 100).toFixed(0)}% of your portfolio — one stock drives most of the result.`,
      });
    else
      insights.push({
        icon: Layers,
        text: `Spread across about ${h.effectiveN.toFixed(1)} effective positions — the largest is ${h.top.sym} at ${(h.top.w * 100).toFixed(0)}%.`,
      });
  }
  if (h.beta !== null)
    insights.push({
      icon: Activity,
      text:
        h.beta > 1.15
          ? `Beta ${h.beta.toFixed(2)}: your portfolio tends to swing more than NIFTY 50 — bigger moves both ways.`
          : h.beta < 0.85
            ? `Beta ${h.beta.toFixed(2)}: calmer than NIFTY 50 — it usually moves less than the market.`
            : `Beta ${h.beta.toFixed(2)}: moves roughly in line with NIFTY 50.`,
    });
  if (h.basketReturn !== null && h.indexReturn !== null)
    insights.push({
      icon: Scale,
      text: `Last 3 months: your stocks ${signedPct(h.basketReturn)} vs NIFTY 50 ${signedPct(h.indexReturn)} (weighted).`,
    });
  if (caps.some((c) => c.cls === "Large cap" || c.cls === "Mid cap" || c.cls === "Small cap")) {
    const small = capPct("Small cap");
    const large = capPct("Large cap");
    insights.push({
      icon: PieChart,
      text:
        small >= 40
          ? `${small.toFixed(0)}% is in small caps: they can rise faster but usually fall harder and are harder to sell in a bad market.`
          : large >= 60
            ? `${large.toFixed(0)}% is in large caps, the 100 biggest companies: usually steadier and easy to trade.`
            : `Market cap mix: ${large.toFixed(0)}% large, ${capPct("Mid cap").toFixed(0)}% mid, ${small.toFixed(0)}% small caps.`,
    });
  }
  if (h.deepest && h.deepest.fromHigh <= -20)
    insights.push({
      icon: ArrowDownRight,
      text: `${h.deepest.sym} is ${Math.abs(h.deepest.fromHigh).toFixed(0)}% below its 52-week high.`,
    });

  // sector mix from the AI report, weighted by current value
  const sectorItems = useMemo(() => {
    if (!report) return null;
    const bySym = new Map(report.report.holdings.map((x) => [x.symbol, x.sector]));
    const agg = new Map<string, number>();
    for (const p of positions) {
      const sector = bySym.get(p.holding.symbol) ?? "Unclassified";
      agg.set(sector, (agg.get(sector) ?? 0) + p.value);
    }
    return [...agg.entries()].map(([label, weight]) => ({ label, weight }));
  }, [report, positions]);

  const ready = Object.keys(metrics).length > 0;

  return (
    <div className="health scroll-fade-bottom">
      <ul className="insights">
        {insights.map((i, k) => (
          <li key={k}>
            <i.icon size={15} strokeWidth={1.7} />
            <span>{i.text}</span>
          </li>
        ))}
        {!ready && (
          <li className="insights-loading">
            <span className={loading ? "shimmer-text" : ""}>
              {loading ? "Reading beta, volatility and 52-week data from NSE…" : error ?? "No risk data"}
            </span>
          </li>
        )}
      </ul>

      <div className="health-grid">
        <section className="panel">
          <header className="panel-h">
            <h3>Concentration</h3>
            <span className="panel-kpi">{h.effectiveN.toFixed(1)} <em>effective positions</em></span>
          </header>
          <BarList
            data={[...positions]
              .sort((a, b) => b.weight - a.weight)
              .map((p) => ({ label: p.holding.symbol, value: p.weight * 100 }))}
            unit="%"
            mode="positive"
            max={100}
            decimals={0}
          />
          <p className="panel-note">Effective positions = how many equal-sized stocks your mix behaves like.</p>
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>Market sensitivity</h3>
            <span className="panel-kpi">
              {h.beta !== null ? h.beta.toFixed(2) : "—"} <em>portfolio beta</em>
            </span>
          </header>
          {ready && (
            <BarList
              data={positions
                .filter((p) => metrics[p.holding.symbol]?.beta != null)
                .map((p) => ({ label: p.holding.symbol, value: metrics[p.holding.symbol].beta as number }))}
              mode="positive"
              decimals={2}
              max={2}
              reference={{ value: 1, label: "1.0 = moves with NIFTY 50" }}
            />
          )}
          <p className="panel-note">3-month beta vs NIFTY 50. Above 1 swings more than the market.</p>
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>vs NIFTY 50 · 3 months</h3>
            <span className="panel-kpi">
              {h.basketReturn !== null ? signedPct(h.basketReturn) : "—"}{" "}
              <em>vs {h.indexReturn !== null ? signedPct(h.indexReturn) : "—"}</em>
            </span>
          </header>
          {ready && (
            <BarList
              data={positions
                .filter((p) => metrics[p.holding.symbol]?.outperformancePts != null)
                .map((p) => ({
                  label: p.holding.symbol,
                  value: metrics[p.holding.symbol].outperformancePts as number,
                }))}
              unit=" pts"
              decimals={1}
            />
          )}
          <p className="panel-note">Percentage points ahead of (+) or behind (−) the index.</p>
        </section>

        <section className="panel">
          <header className="panel-h">
            <h3>Volatility &amp; 52-week range</h3>
          </header>
          <div className="range-rows">
            {positions.map((p) => {
              const m = metrics[p.holding.symbol];
              const pos = m?.positionInRangePct;
              return (
                <div key={p.holding.id} className="rr">
                  <span className="rr-sym">{p.holding.symbol}</span>
                  <span className="rr-vol" title={m?.volatilityLabel ?? ""}>
                    {m?.volatilityPct != null ? `${m.volatilityPct.toFixed(0)}% vol` : "—"}
                  </span>
                  <span className="rr-track" title={pos != null ? `${pos.toFixed(0)}% of the way from 52w low to high` : ""}>
                    <span className="rr-low">{m?.low52 != null ? m.low52.toLocaleString("en-IN") : ""}</span>
                    <span className="rr-bar">
                      {pos != null && <span className="rr-dot" style={{ left: `${Math.max(0, Math.min(100, pos))}%` }} />}
                    </span>
                    <span className="rr-high">{m?.high52 != null ? m.high52.toLocaleString("en-IN") : ""}</span>
                  </span>
                </div>
              );
            })}
          </div>
          <p className="panel-note">Annualised volatility (60 days) and where today's price sits between the 52-week low and high.</p>
        </section>

        <section className="panel panel-wide">
          <header className="panel-h">
            <h3>Market cap mix</h3>
            <span className="panel-kpi">
              <em>AMFI {capList?.period ?? "list"}</em>
            </span>
          </header>
          <AllocationBar
            items={caps.map((c) => ({ label: c.cls, weight: c.value }))}
            labelMin={8}
            keepOrder
            toneClass={(label) => capTone(label as CapClass)}
          />
          <p className="panel-note">
            Large caps are the 100 biggest listed companies by average market cap, mid caps the next 150, small caps the
            rest (SEBI rule, AMFI list).
          </p>
        </section>

        <section className="panel panel-wide">
          <header className="panel-h">
            <h3>Sector mix</h3>
            {report && <span className="panel-kpi"><em>from your portfolio report</em></span>}
          </header>
          {sectorItems ? (
            <AllocationBar items={sectorItems} labelMin={8} />
          ) : (
            <div className="panel-cta">
              <span>NSE data has no sector tags — the AI portfolio report classifies them for you.</span>
              <button type="button" className="pill-btn" onClick={onOpenReport}>
                <Sparkles size={13} strokeWidth={1.8} /> Open report
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
