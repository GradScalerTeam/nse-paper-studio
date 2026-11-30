/**
 * Whole-portfolio report: prompt + JSON schema for `agy --json-schema`,
 * and a sanitiser so the UI always gets a predictable shape.
 */

export const REPORT_SCHEMA = {
  type: "object",
  properties: {
    asOf: { type: "string" },
    headline: { type: "string", description: "One short line, like a newspaper headline" },
    summary: { type: "string", description: "2-3 plain sentences for a learner" },
    healthScore: { type: "number", description: "0-100 educational health score" },
    healthLabel: { type: "string", enum: ["strong", "balanced", "fragile", "at-risk"] },
    holdings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          symbol: { type: "string" },
          sector: { type: "string", description: "Short sector name, e.g. 'IT Services', 'Renewable Energy'" },
          status: { type: "string", enum: ["on-track", "watch", "at-risk"] },
          keyLevel: { type: "number", description: "The single most important price level to watch" },
          oneLiner: { type: "string" },
        },
        required: ["symbol", "sector", "status", "keyLevel", "oneLiner"],
      },
    },
    sectorNotes: {
      type: "array",
      items: {
        type: "object",
        properties: { sector: { type: "string" }, comment: { type: "string" } },
        required: ["sector", "comment"],
      },
    },
    risks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          severity: { type: "string", enum: ["low", "medium", "high"] },
          detail: { type: "string" },
        },
        required: ["title", "severity", "detail"],
      },
    },
    drivers: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          category: { type: "string", enum: ["geopolitics", "policy", "macro", "sector", "company", "technical"] },
          impact: { type: "string", enum: ["positive", "negative", "neutral"] },
          affects: { type: "array", items: { type: "string" }, description: "Symbols affected" },
          detail: { type: "string" },
        },
        required: ["title", "category", "impact", "affects", "detail"],
      },
    },
    learningActions: { type: "array", items: { type: "string" }, description: "3-5 short things to practise or watch" },
    sources: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, url: { type: "string" } },
        required: ["title", "url"],
      },
    },
  },
  required: [
    "asOf",
    "headline",
    "summary",
    "healthScore",
    "healthLabel",
    "holdings",
    "sectorNotes",
    "risks",
    "drivers",
    "learningActions",
    "sources",
  ],
};

export function buildReportPrompt({ holdings, today }) {
  const lines = holdings.map(
    (h) =>
      `- ${h.symbol}: ${h.quantity} shares @ avg ₹${h.avgPrice}` +
      (h.ltp ? `, last ₹${h.ltp}` : "") +
      (h.weightPct != null ? `, ${h.weightPct.toFixed(1)}% of portfolio value` : "") +
      (h.marketCap ? ` (${h.marketCap})` : "")
  );
  return [
    "You are Zubi Dubi, an educational NSE equity research mentor inside a PAPER-TRADING learning app.",
    "Nothing here is real-money advice. Frame everything as things to learn and watch, never as buy/sell instructions.",
    "",
    `Today is ${today}. The learner's paper portfolio:`,
    ...lines,
    "",
    "Research before answering:",
    "1. Use the NSE MCP tools (get_bulk_quote, get_stock_vs_index against NIFTY 50, get_volatility,",
    "   get_52_week_high_low, get_stock_history) to check each holding's real price action.",
    "2. Use web search for the last 2-4 weeks of news relevant to these holdings and their sectors:",
    "   Indian policy (government, RBI, SEBI, budget), global macro and geopolitics (trade, tariffs,",
    "   conflicts, commodities, FII flows) and company news. Keep reputable source URLs for `sources`.",
    "",
    "Rules for the answer:",
    "- holdings: one entry per holding above, same symbols. sector = a short, consistent sector name.",
    "- status: on-track (behaving well vs its levels), watch (near an important level), at-risk (broke key support / large loss).",
    "- keyLevel: the one price that matters most for that stock right now.",
    "- healthScore 0-100 reflects diversification, concentration, drawdowns and risk — explain it in summary.",
    "- risks: 2-5 portfolio-level risks (concentration, sector overlap, market-cap mix, correlation, volatility, macro).",
    "- Market-cap classes above are AMFI's official SEBI list (top 100 = large, 101-250 = mid, rest = small); use them as given.",
    "- drivers: 3-6 specific news/policy/geopolitical items, naming which symbols they affect.",
    "- learningActions: 3-5 short, beginner-friendly things to practise or watch.",
    "- Plain, simple language. Return only JSON that matches the schema.",
  ].join("\n");
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : Number.parseFloat(v));
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const str = (v, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const oneOf = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const arr = (v) => (Array.isArray(v) ? v : []);

function extractJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    /* fall through */
  }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      /* give up */
    }
  }
  return null;
}

export function parseReport(response, symbols) {
  const raw = typeof response === "object" && response !== null ? response : extractJson(String(response || ""));
  if (!raw || typeof raw !== "object") throw new Error("The portfolio report could not be read. Try again.");

  const allowed = new Set(symbols);
  const score = num(raw.healthScore);

  return {
    asOf: str(raw.asOf, 30),
    headline: str(raw.headline, 160),
    summary: str(raw.summary, 800),
    healthScore: isNum(score) ? Math.max(0, Math.min(100, Math.round(score))) : 50,
    healthLabel: oneOf(raw.healthLabel, ["strong", "balanced", "fragile", "at-risk"], "balanced"),
    holdings: arr(raw.holdings)
      .map((h) => ({
        symbol: str(h?.symbol, 30).toUpperCase(),
        sector: str(h?.sector, 40) || "Other",
        status: oneOf(h?.status, ["on-track", "watch", "at-risk"], "watch"),
        keyLevel: isNum(num(h?.keyLevel)) ? num(h.keyLevel) : null,
        oneLiner: str(h?.oneLiner, 240),
      }))
      .filter((h) => allowed.has(h.symbol)),
    sectorNotes: arr(raw.sectorNotes)
      .map((s) => ({ sector: str(s?.sector, 40), comment: str(s?.comment, 300) }))
      .filter((s) => s.sector)
      .slice(0, 8),
    risks: arr(raw.risks)
      .map((r) => ({
        title: str(r?.title, 120),
        severity: oneOf(r?.severity, ["low", "medium", "high"], "medium"),
        detail: str(r?.detail, 400),
      }))
      .slice(0, 5),
    drivers: arr(raw.drivers)
      .map((d) => ({
        title: str(d?.title, 120),
        category: oneOf(d?.category, ["geopolitics", "policy", "macro", "sector", "company", "technical"], "macro"),
        impact: oneOf(d?.impact, ["positive", "negative", "neutral"], "neutral"),
        affects: arr(d?.affects)
          .map((s) => str(s, 30).toUpperCase())
          .filter((s) => allowed.has(s)),
        detail: str(d?.detail, 400),
      }))
      .slice(0, 6),
    learningActions: arr(raw.learningActions)
      .map((a) => str(a, 240))
      .filter(Boolean)
      .slice(0, 5),
    sources: arr(raw.sources)
      .map((s) => ({ title: str(s?.title, 160), url: str(s?.url, 500) }))
      .filter((s) => /^https?:\/\//i.test(s.url))
      .slice(0, 10),
  };
}
