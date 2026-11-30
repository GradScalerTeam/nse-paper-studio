/**
 * Holding analysis: prompt + JSON schema for `agy --json-schema`, and a
 * sanitiser for the model's answer so the UI always gets a predictable shape.
 */

const level = {
  type: "object",
  properties: {
    price: { type: "number" },
    note: { type: "string" },
  },
  required: ["price", "note"],
};

export const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    asOf: { type: "string", description: "Date of the latest market data used, YYYY-MM-DD" },
    lastPrice: { type: "number" },
    trend: { type: "string", enum: ["uptrend", "downtrend", "sideways"] },
    summary: { type: "string", description: "2 plain-language sentences for a learner" },
    supports: { type: "array", items: level, description: "1-3 support levels below price, nearest first" },
    resistances: { type: "array", items: level, description: "1-3 resistance levels above price, nearest first" },
    watchZones: {
      type: "object",
      properties: {
        accumulationBelow: { type: "number", description: "Zone where buying interest has historically appeared" },
        profitBookingAbove: { type: "number", description: "Zone where selling pressure has historically appeared" },
        riskLine: { type: "number", description: "Paper stop-loss / safety-margin level" },
        riskNote: { type: "string" },
      },
      required: ["accumulationBelow", "profitBookingAbove", "riskLine", "riskNote"],
    },
    scenarios: {
      type: "array",
      items: {
        type: "object",
        properties: {
          case: { type: "string", enum: ["bear", "base", "bull"] },
          target: { type: "number" },
          horizon: { type: "string", description: "e.g. '1-3 months'" },
          trigger: { type: "string", description: "What would need to happen" },
        },
        required: ["case", "target", "horizon", "trigger"],
      },
    },
    factors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          category: {
            type: "string",
            enum: ["geopolitics", "policy", "macro", "sector", "company", "technical"],
          },
          impact: { type: "string", enum: ["positive", "negative", "neutral"] },
          detail: { type: "string" },
        },
        required: ["title", "category", "impact", "detail"],
      },
    },
    watchPoints: { type: "array", items: { type: "string" }, description: "Exactly 3-4 short bullets" },
    positionNote: { type: "string", description: "What this means relative to the learner's average price" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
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
    "lastPrice",
    "trend",
    "summary",
    "supports",
    "resistances",
    "watchZones",
    "scenarios",
    "factors",
    "watchPoints",
    "positionNote",
    "confidence",
    "sources",
  ],
};

export function buildAnalysisPrompt({ symbol, quantity, avgPrice, marketCap, today }) {
  return [
    "You are Zubi Dubi, an educational NSE equity research mentor inside a PAPER-TRADING learning app.",
    "Nothing here is real-money advice. Frame every level as an educational 'level to watch', not an instruction to buy or sell.",
    "",
    `Learner's paper position: ${quantity} shares of ${symbol} at an average price of ₹${avgPrice}. Today is ${today}.`,
    ...(marketCap ? [`${symbol} is a ${marketCap} in AMFI's official SEBI classification; keep that in mind for typical volatility and liquidity.`] : []),
    "",
    "Do this research before answering:",
    `1. Use the NSE MCP tools for real data on ${symbol}: cm_get_stock_quote (live price), get_stock_history (last 3-6 months),`,
    "   get_52_week_high_low, moving_average (20 and 50 day), get_volatility, and get_corporate_actions (last 6 months).",
    "2. Use web search for the latest 2-4 weeks of news that could move this stock: company news and results,",
    "   sector developments, Indian government policy / RBI / SEBI / budget measures, and geopolitics (trade, tariffs,",
    "   conflicts, commodity prices, FII flows). Prefer reputable sources and keep their URLs for `sources`.",
    "3. Derive support and resistance from actual price history (swing highs/lows, moving averages, 52-week range).",
    "",
    "Rules for the answer:",
    "- Every price must be a plain number in rupees, consistent with the real data you fetched.",
    "- supports must be below lastPrice and resistances above it, nearest first.",
    "- riskLine is a sensible paper stop-loss below the nearest support; explain it in riskNote.",
    "- scenarios: exactly one each of bear, base and bull.",
    "- factors: 3-6 items, the most important first. Be specific (name the policy, event or number).",
    "- watchPoints: exactly 3-4 short, plain-language bullets a beginner can act on as things to WATCH.",
    "- positionNote: relate the learner's average price to the current price and levels, in 1-2 sentences.",
    "- Keep the language simple and educational. Return only JSON that matches the schema.",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Parsing & sanitising                                                */
/* ------------------------------------------------------------------ */

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : Number.parseFloat(v));
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const str = (v, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const oneOf = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

function extractJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    /* fall through */
  }
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) {
    try {
      return JSON.parse(fenced[1]);
    } catch {
      /* fall through */
    }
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

function levels(arr, max = 3) {
  return (Array.isArray(arr) ? arr : [])
    .map((l) => ({ price: num(l?.price), note: str(l?.note, 200) }))
    .filter((l) => isNum(l.price) && l.price > 0)
    .slice(0, max);
}

export function parseAnalysis(response) {
  const raw = typeof response === "object" && response !== null ? response : extractJson(String(response || ""));
  if (!raw || typeof raw !== "object") {
    throw new Error("The model's analysis could not be read. Try Analyze again.");
  }

  const lastPrice = num(raw.lastPrice);
  if (!isNum(lastPrice) || lastPrice <= 0) throw new Error("The analysis did not include a valid price.");

  const wz = raw.watchZones || {};
  const scenarios = (Array.isArray(raw.scenarios) ? raw.scenarios : [])
    .map((s) => ({
      case: oneOf(s?.case, ["bear", "base", "bull"], "base"),
      target: num(s?.target),
      horizon: str(s?.horizon, 60),
      trigger: str(s?.trigger, 300),
    }))
    .filter((s) => isNum(s.target) && s.target > 0);
  const order = { bear: 0, base: 1, bull: 2 };
  scenarios.sort((a, b) => order[a.case] - order[b.case]);

  return {
    asOf: str(raw.asOf, 30),
    lastPrice,
    trend: oneOf(raw.trend, ["uptrend", "downtrend", "sideways"], "sideways"),
    summary: str(raw.summary, 600),
    supports: levels(raw.supports).filter((l) => l.price < lastPrice * 1.001),
    resistances: levels(raw.resistances).filter((l) => l.price > lastPrice * 0.999),
    watchZones: {
      accumulationBelow: isNum(num(wz.accumulationBelow)) ? num(wz.accumulationBelow) : null,
      profitBookingAbove: isNum(num(wz.profitBookingAbove)) ? num(wz.profitBookingAbove) : null,
      riskLine: isNum(num(wz.riskLine)) ? num(wz.riskLine) : null,
      riskNote: str(wz.riskNote, 300),
    },
    scenarios,
    factors: (Array.isArray(raw.factors) ? raw.factors : []).slice(0, 6).map((f) => ({
      title: str(f?.title, 120),
      category: oneOf(f?.category, ["geopolitics", "policy", "macro", "sector", "company", "technical"], "company"),
      impact: oneOf(f?.impact, ["positive", "negative", "neutral"], "neutral"),
      detail: str(f?.detail, 400),
    })),
    watchPoints: (Array.isArray(raw.watchPoints) ? raw.watchPoints : [])
      .map((w) => str(w, 240))
      .filter(Boolean)
      .slice(0, 4),
    positionNote: str(raw.positionNote, 400),
    confidence: oneOf(raw.confidence, ["low", "medium", "high"], "medium"),
    sources: (Array.isArray(raw.sources) ? raw.sources : [])
      .map((s) => ({ title: str(s?.title, 160), url: str(s?.url, 500) }))
      .filter((s) => /^https?:\/\//i.test(s.url))
      .slice(0, 8),
  };
}
