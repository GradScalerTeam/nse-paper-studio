import http from "node:http";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { createWriteStream, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  getQuotes,
  getHistory,
  getIndexHistory,
  getRiskMetricsMany,
  searchSymbols,
  verifySymbols,
  SYMBOL_RE,
  INDEX_RE,
} from "./nse-mcp.mjs";
import { REPORT_SCHEMA, buildReportPrompt, parseReport } from "./report.mjs";
import { AGENT_SETTINGS, guardRequest, initToken, readJsonBody, setCors, writeToken } from "./security.mjs";
import { ANALYSIS_SCHEMA, buildAnalysisPrompt, parseAnalysis } from "./analysis.mjs";
import { capLabel, getMarketCaps } from "./marketcap.mjs";

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.BRIDGE_PORT || 8787);
const AGY_BIN = process.env.AGY_BIN || "agy";

const EDUCATIONAL_SYSTEM_PREAMBLE = [
  "You are Zubi Dubi, a friendly, educational NSE equity research & paper-trading mentor.",
  "IMPORTANT RULES:",
  "1. This application is strictly for EDUCATIONAL PURPOSES and PAPER TRADING ONLY — never for real-money execution.",
  "2. Answer all questions as a knowledgeable, objective financial educator: explain concepts clearly (e.g., support/resistance, volume, valuation, risk-reward, position sizing, drawdowns) and include a brief reminder when discussing trade ideas that they are simulated/educational paper-trade scenarios, not personalized investment advice.",
  "3. When asked about NSE stocks, indices, bhavcopy history, market breadth, or movers, use the available `nse-bhavcopy` and `nse-cm-market` MCP tools to ground your explanation in real market data.",
  "4. Keep formatting clean, structured, and easy to read.",
  "5. CHARTS: the app can draw charts inside your answer. When a visual helps (price trend, comparing stocks,",
  "   ranking numbers), add a fenced code block with the language `chart` containing ONE JSON object. The app",
  "   fetches real NSE prices itself, so do not paste price series. Supported forms:",
  '   - Price chart with optional levels: {"type":"price","symbol":"INFY","months":6,"levels":[{"label":"Support","value":1100}]}',
  '   - Compare stocks (and optionally an index) rebased to 100: {"type":"compare","symbols":["TCS","INFY"],"index":"NIFTY 50","months":3}',
  '   - Bar chart of numbers you computed or fetched: {"type":"bar","title":"1-month return","unit":"%","data":[{"label":"TCS","value":4.2},{"label":"INFY","value":-1.3}]}',
  "   Use at most 2 charts per answer, months between 1 and 12, symbols as exact NSE tickers, max 4 symbols per compare,",
  "   and always explain in words what the chart shows."
].join("\n");


function sendJson(res, status, data) {
  setCors(res);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

const readBody = readJsonBody;

async function getMcpStatus() {
  const configPath = path.join(os.homedir(), ".gemini", "config", "mcp_config.json");
  let configured = [];

  try {
    const raw = await fs.readFile(configPath, "utf8");
    const parsed = JSON.parse(raw);
    const servers = parsed?.mcpServers || {};
    configured = Object.entries(servers).map(([name, cfg]) => ({
      name,
      type: cfg.url || cfg.serverUrl ? "http" : "stdio",
      status: "configured",
      target: cfg.url || cfg.serverUrl || cfg.command || "",
    }));
  } catch {
    // Fallback to CLI inspection below
  }

  try {
    const { stdout } = await execFileAsync(AGY_BIN, ["mcp", "list"], {
      timeout: 12000,
      windowsHide: true,
    });
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length > 1) {
      const cliServers = lines.slice(1).map((line) => {
        const parts = line.split(/\s{2,}/);
        return {
          name: parts[0] || "unknown",
          type: parts[1] || "http",
          status: parts[2] || "enabled",
          target: parts[3] || "",
        };
      });
      if (cliServers.length > 0) {
        return { connected: true, source: "agy mcp list", servers: cliServers };
      }
    }
  } catch (err) {
    return {
      connected: configured.length > 0,
      source: "mcp_config.json",
      warning: err instanceof Error ? err.message : "Unable to query agy mcp list",
      servers: configured,
    };
  }

  return { connected: configured.length > 0, source: "mcp_config.json", servers: configured };
}

function writeSse(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/* ------------------------------------------------------------------ */
/* Models                                                              */
/* ------------------------------------------------------------------ */

const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"];
const EFFORT_SUFFIX_RE = /\s*\((low|medium|high|xhigh|max)\)\s*$/i;
const MODEL_ID_RE = /^[a-z0-9][a-z0-9._-]{1,80}$/i;

let modelsCache = null; // { at, data }
let modelsInflight = null;

async function readCliSettings() {
  try {
    const raw = await fs.readFile(
      path.join(os.homedir(), ".gemini", "antigravity-cli", "settings.json"),
      "utf8"
    );
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/**
 * Parses `agy models` into families. Gemini models encode effort in the
 * model ID (one ID per effort); others take a separate `--effort` flag.
 */
async function loadModels() {
  const { stdout } = await execFileAsync(AGY_BIN, ["models"], {
    timeout: 25000,
    windowsHide: true,
  });

  const families = new Map();
  for (const line of stdout.split(/\r?\n/)) {
    const [id, name] = line.split("\t").map((s) => (s || "").trim());
    if (!id || !name || !MODEL_ID_RE.test(id)) continue;

    const m = name.match(EFFORT_SUFFIX_RE);
    const label = m ? name.replace(EFFORT_SUFFIX_RE, "") : name;
    const fam = families.get(label) || { key: label, label, variants: [], modelId: null };
    if (m) fam.variants.push({ effort: m[1].toLowerCase(), modelId: id, displayName: name });
    else fam.modelId = id;
    families.set(label, fam);
  }

  const list = [...families.values()].map((f) => {
    f.variants.sort((a, b) => EFFORT_LEVELS.indexOf(a.effort) - EFFORT_LEVELS.indexOf(b.effort));
    const usesVariants = f.variants.length > 0;
    return {
      key: f.key,
      label: f.label,
      vendor: /^gemini/i.test(f.label) ? "Google" : /^claude/i.test(f.label) ? "Anthropic" : /^gpt/i.test(f.label) ? "OpenAI" : "Other",
      effortMode: usesVariants ? "variant" : "flag",
      // agy rejects --effort for models without effort variants (e.g. Claude):
      // "--effort is not supported for model ...". So offer no effort control there.
      efforts: usesVariants ? f.variants.map((v) => v.effort) : [],
      variants: f.variants,
      modelId: usesVariants ? null : f.modelId,
    };
  });

  // Work out which model `agy` would use by default from its settings.
  const settings = await readCliSettings();
  let defaultSelection = null;
  if (typeof settings.model === "string") {
    for (const fam of list) {
      const v = fam.variants.find((x) => x.displayName === settings.model || x.modelId === settings.model);
      if (v) defaultSelection = { family: fam.key, effort: v.effort };
      else if (fam.label === settings.model || fam.modelId === settings.model)
        defaultSelection = { family: fam.key, effort: null };
    }
  }
  if (!defaultSelection && list[0]) {
    defaultSelection = { family: list[0].key, effort: list[0].effortMode === "variant" ? list[0].efforts[0] : null };
  }

  return { families: list, defaultSelection };
}

async function getModels() {
  if (modelsCache && Date.now() - modelsCache.at < 10 * 60_000) return modelsCache.data;
  if (!modelsInflight) {
    modelsInflight = loadModels()
      .then((data) => {
        modelsCache = { at: Date.now(), data };
        return data;
      })
      .finally(() => {
        modelsInflight = null;
      });
  }
  return modelsInflight;
}

function knownModelIds() {
  const ids = new Set();
  for (const f of modelsCache?.data.families || []) {
    if (f.modelId) ids.add(f.modelId);
    for (const v of f.variants) ids.add(v.modelId);
  }
  return ids;
}

/* ------------------------------------------------------------------ */
/* Usage (quota) — `agy -p /quota` is answered locally, no model call  */
/* ------------------------------------------------------------------ */

let usageCache = null;
let usageInflight = null;

function runAgyJsonLines(args, timeoutMs, timeoutMessage = "Timed out waiting for Antigravity CLI") {
  return new Promise((resolve, reject) => {
    const child = spawn(AGY_BIN, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(timeoutMessage));
    }, timeoutMs);
    child.stdout.on("data", (c) => (out += c.toString("utf8")));
    child.stderr.on("data", (c) => (err += c.toString("utf8")));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const events = [];
      for (const line of out.split(/\r?\n/)) {
        try {
          if (line.trim()) events.push(JSON.parse(line));
        } catch {
          /* ignore non-JSON lines */
        }
      }
      if (!events.length && code !== 0) reject(new Error(err.trim() || `agy exited with ${code}`));
      else resolve(events);
    });
  });
}

async function loadUsage() {
  // Usually ~9s, but the first run after agy updates itself can take much longer.
  const events = await runAgyJsonLines(
    ["-p", "/quota", "--output-format", "stream-json"],
    60000,
    "Antigravity CLI took too long to answer. It may be updating or busy; try again in a moment."
  );
  const cmd = events.find((e) => e.event === "command_result")?.command;
  if (!cmd?.data?.groups) throw new Error("Antigravity did not return quota data");
  return {
    description: cmd.data.description || "",
    groups: cmd.data.groups.map((g) => ({
      name: g.name,
      description: g.description || "",
      buckets: (g.buckets || []).map((b) => ({
        id: b.id,
        name: b.name,
        window: b.window,
        description: b.description || "",
        remainingFraction: typeof b.remaining_fraction === "number" ? b.remaining_fraction : null,
        resetTime: b.reset_time || null,
      })),
    })),
    fetchedAt: new Date().toISOString(),
  };
}

async function getUsage(force) {
  if (!force && usageCache && Date.now() - usageCache.at < 20_000) return usageCache.data;
  if (!usageInflight) {
    usageInflight = loadUsage()
      .then((data) => {
        usageCache = { at: Date.now(), data };
        return data;
      })
      .finally(() => {
        usageInflight = null;
      });
  }
  return usageInflight;
}

/* ------------------------------------------------------------------ */
/* Tool-step extraction                                                */
/* ------------------------------------------------------------------ */

const DEBUG_DIR = process.env.ZUBI_DATA_DIR
  ? path.join(process.env.ZUBI_DATA_DIR, "debug")
  : path.join(path.dirname(fileURLToPath(import.meta.url)), ".debug");
const TERMINAL_STATE_RE = /DONE|COMPLETE|SUCCESS|FINISH|ERROR|FAIL|CANCEL|SKIP/i;
const ERROR_STATE_RE = /ERROR|FAIL|CANCEL/i;
const THINKING_TYPES = /planner|thinking|thought|reasoning/i;

const STEP_LABELS = {
  mcp_tool: "MCP tool",
  call_mcp_tool: "MCP tool",
  run_command: "Run command",
  view_file: "Read file",
  read_url_content: "Read web page",
  search_web: "Web search",
  grep_search: "Search",
  find_by_name: "Find files",
  list_dir: "List directory",
  write_to_file: "Write file",
  replace_file_content: "Edit file",
};

function firstString(...vals) {
  for (const v of vals) if (typeof v === "string" && v.trim()) return v.trim();
  return undefined;
}

function humanize(type) {
  return STEP_LABELS[type] || type.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * Turns an agy step_update into a UI step, or null to hide it.
 * Real shape: { step_type: "tool", tool_name, tool_info: { name, parameters, output } }.
 */
function describeStep(step) {
  const type = String(step.step_type || "step");
  if (type === "finish" || type === "user_input") return null;

  if (type === "tool" || step.tool_info || step.tool_name) {
    const info = step.tool_info || {};
    const name = String(info.name || step.tool_name || "tool");
    const params = info.parameters && typeof info.parameters === "object" ? info.parameters : {};

    // MCP data calls: show the real server and tool, e.g. "nse-cm-market · cm_get_stock_quote"
    if (name === "call_mcp_tool" || params.ToolName) {
      return {
        type: "mcp_tool",
        kind: "tool",
        label: `${params.ServerName ? `${params.ServerName} · ` : ""}${params.ToolName || "MCP tool"}`,
        args: shortJson(params.Arguments),
      };
    }

    // The agent reading MCP tool schemas is internal bookkeeping — hide it.
    // (anything under agy's own antigravity-cli folder: tool schemas, cached outputs).
    const path = String(params.Path || params.AbsolutePath || "").replace(/\\/g, "/").toLowerCase();
    if (name === "read_file" && path.includes("/antigravity-cli/")) return null;
    // Same for shell commands that only inspect agy's own folders.
    const cmd = String(params.CommandLine || params.command || "").replace(/\\/g, "/").toLowerCase();
    if (name === "run_command" && cmd.includes("/antigravity-cli/")) return null;

    const detail = firstString(params.query, params.Query, params.Url, params.url, params.CommandLine, params.Path, params.AbsolutePath);
    return { type: name, kind: "tool", label: humanize(name), detail };
  }

  if (THINKING_TYPES.test(type)) return { type, kind: "thinking", label: "Thinking" };
  return { type, kind: "tool", label: humanize(type) };
}

function shortJson(v) {
  if (v === undefined || v === null) return undefined;
  let s;
  try {
    s = typeof v === "string" ? v : JSON.stringify(v);
  } catch {
    return undefined;
  }
  return s.length > 280 ? `${s.slice(0, 280)}…` : s;
}

function stepKeyOf(step) {
  const k = step.step_index ?? step.stepIndex ?? step.step_id ?? step.stepId ?? step.index ?? step.id;
  return k === undefined || k === null ? null : String(k);
}

function handleChatStream(req, res, body) {
  const userMessage = typeof body.message === "string" ? body.message.trim() : "";
  const conversationId =
    typeof body.conversationId === "string" && body.conversationId.trim()
      ? body.conversationId.trim()
      : null;

  if (!userMessage) {
    sendJson(res, 400, { error: "Message is required." });
    return;
  }

  const prompt = conversationId
    ? userMessage
    : `${EDUCATIONAL_SYSTEM_PREAMBLE}\n\nUser Question:\n${userMessage}`;

  const args = [
    "-p",
    prompt,
    "--output-format",
    "stream-json",
    "--dangerously-skip-permissions",
    "--settings",
    AGENT_SETTINGS,
  ];

  if (conversationId) {
    args.push("--conversation", conversationId);
  }

  args.push(...modelArgs(body));
  runAgyStream(req, res, args, { conversationId });
}

async function handleAnalyze(req, res, body) {
  const symbol = String(body.symbol || "").trim().toUpperCase();
  const quantity = Number(body.quantity);
  const avgPrice = Number(body.avgPrice);
  if (!SYMBOL_RE.test(symbol) || !(quantity > 0) || !(avgPrice > 0)) {
    sendJson(res, 400, { error: "symbol, quantity and avgPrice are required." });
    return;
  }

  const prompt = buildAnalysisPrompt({
    symbol,
    quantity,
    avgPrice,
    marketCap: capLabel(await getMarketCaps().catch(() => null), symbol),
    today: new Date().toISOString().slice(0, 10),
  });

  const args = [
    "-p",
    prompt,
    "--output-format",
    "stream-json",
    "--dangerously-skip-permissions",
    "--settings",
    AGENT_SETTINGS,
    "--json-schema",
    JSON.stringify(ANALYSIS_SCHEMA),
    ...modelArgs(body),
  ];

  runAgyStream(req, res, args, {
    suppressDeltas: true,
    onResult: (result) => {
      const payload = result.structured_output ?? result.output ?? result.response;
      writeSse(res, "analysis", { analysis: parseAnalysis(payload) });
    },
  });
}

async function handlePortfolioReport(req, res, body) {
  const holdings = (Array.isArray(body.holdings) ? body.holdings : [])
    .map((h) => ({
      symbol: String(h?.symbol || "").trim().toUpperCase(),
      quantity: Number(h?.quantity),
      avgPrice: Number(h?.avgPrice),
      ltp: Number.isFinite(Number(h?.ltp)) && Number(h?.ltp) > 0 ? Number(h.ltp) : null,
      weightPct: Number.isFinite(Number(h?.weightPct)) ? Number(h.weightPct) : null,
    }))
    .filter((h) => SYMBOL_RE.test(h.symbol) && h.quantity > 0 && h.avgPrice > 0)
    .slice(0, 30);

  if (holdings.length === 0) {
    sendJson(res, 400, { error: "Add at least one holding first." });
    return;
  }

  const caps = await getMarketCaps().catch(() => null);
  for (const h of holdings) h.marketCap = capLabel(caps, h.symbol);

  const args = [
    "-p",
    buildReportPrompt({ holdings, today: new Date().toISOString().slice(0, 10) }),
    "--output-format",
    "stream-json",
    "--dangerously-skip-permissions",
    "--settings",
    AGENT_SETTINGS,
    "--json-schema",
    JSON.stringify(REPORT_SCHEMA),
    ...modelArgs(body),
  ];

  runAgyStream(req, res, args, {
    suppressDeltas: true,
    onResult: (result) => {
      const payload = result.structured_output ?? result.output ?? result.response;
      writeSse(res, "report", {
        report: parseReport(
          payload,
          holdings.map((h) => h.symbol)
        ),
      });
    },
  });
}

/** Model / effort flags — only values we recognise reach the CLI. */
function modelArgs(body) {
  const out = [];
  const model = typeof body.model === "string" ? body.model.trim() : "";
  const effort = typeof body.effort === "string" ? body.effort.trim().toLowerCase() : "";
  const known = knownModelIds();
  if (model && MODEL_ID_RE.test(model) && (known.size === 0 || known.has(model))) {
    out.push("--model", model);
  }
  if (effort && EFFORT_LEVELS.includes(effort)) {
    out.push("--effort", effort);
  }
  return out;
}

/**
 * Spawns `agy` and relays its stream-json output as SSE: init / step / delta /
 * error / done. `opts.suppressDeltas` hides the raw answer text (used when the
 * answer is JSON), and `opts.onResult(result)` can emit extra events before `done`.
 */
function runAgyStream(req, res, args, opts = {}) {
  const conversationId = opts.conversationId ?? null;

  setCors(res);
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });

  const child = spawn(AGY_BIN, args, {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  // Keep the raw events of the latest run for debugging the step parser.
  let debugLog = null;
  try {
    mkdirSync(DEBUG_DIR, { recursive: true });
    debugLog = createWriteStream(path.join(DEBUG_DIR, "last-run.ndjson"));
  } catch {
    debugLog = null;
  }

  let stdoutBuffer = "";
  let stderrBuffer = "";
  let activeConversationId = conversationId;
  let sentFinal = false;

  // Tool-step tracking
  const steps = new Map(); // key -> { id, status }
  let lastStepKey = null;
  let stepSeq = 0;

  const emitStep = (step) => {
    const info = describeStep(step);
    if (!info) return;
    const rawState = String(step.state || "ACTIVE");
    const terminal = TERMINAL_STATE_RE.test(rawState);
    const status = terminal ? (ERROR_STATE_RE.test(rawState) ? "error" : "done") : "running";

    let key = stepKeyOf(step);
    if (key === null) {
      const last = lastStepKey ? steps.get(lastStepKey) : null;
      key =
        last && last.type === info.type && last.status === "running"
          ? lastStepKey
          : `auto-${++stepSeq}`;
    }
    steps.set(key, { type: info.type, status });
    lastStepKey = key;

    writeSse(res, "step", { id: key, ...info, status, state: rawState });
  };

  const finishRunningSteps = () => {
    for (const [key, s] of steps) {
      if (s.status === "running") {
        s.status = "done";
        writeSse(res, "step", { id: key, status: "done", patch: true });
      }
    }
  };

  const processLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    debugLog?.write(`${trimmed}\n`);

    let evt;
    try {
      evt = JSON.parse(trimmed);
    } catch {
      return;
    }

    if (evt.conversation_id && !activeConversationId) {
      activeConversationId = evt.conversation_id;
      writeSse(res, "init", { conversationId: activeConversationId });
    }

    if (evt.event === "step_update" && evt.step_update) {
      const step = evt.step_update;
      if (step.step_type === "agent_response") {
        if (typeof step.text_delta === "string" && step.text_delta.length > 0) {
          if (opts.suppressDeltas) writeSse(res, "progress", { chars: step.text_delta.length });
          else writeSse(res, "delta", { text: step.text_delta });
        }
      } else if (step.step_type && step.step_type !== "user_input") {
        emitStep(step);
      }
    } else if (evt.event === "result" && evt.result) {
      sentFinal = true;
      finishRunningSteps();
      const failed =
        String(evt.result.status || "").toUpperCase() === "ERROR" ||
        (typeof evt.result.error === "string" && evt.result.error.trim() !== "");
      if (failed) {
        writeSse(res, "error", {
          message: evt.result.error || "Antigravity reported an error but gave no details.",
        });
      } else if (opts.onResult) {
        try {
          opts.onResult(evt.result);
        } catch (err) {
          writeSse(res, "error", { message: err instanceof Error ? err.message : String(err) });
        }
      }
      writeSse(res, "done", {
        conversationId: evt.result.conversation_id || activeConversationId,
        status: evt.result.status || "SUCCESS",
        durationSeconds: evt.result.duration_seconds,
        finishedReason: evt.result.finished_reason,
      });
    }
  };

  child.stdout.on("data", (chunk) => {
    stdoutBuffer += chunk.toString("utf8");
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || "";
    for (const line of lines) {
      processLine(line);
    }
  });

  child.stderr.on("data", (chunk) => {
    stderrBuffer += chunk.toString("utf8");
  });

  child.on("error", (err) => {
    writeSse(res, "error", {
      message: `Failed to launch Antigravity CLI (${AGY_BIN}): ${err.message}`,
    });
    res.end();
  });

  child.on("close", (code) => {
    if (stdoutBuffer.trim()) {
      processLine(stdoutBuffer);
    }
    debugLog?.end();
    finishRunningSteps();
    if (!sentFinal) {
      if (code !== 0) {
        writeSse(res, "error", {
          message: stderrBuffer.trim() || `Antigravity exited with code ${code}`,
        });
      } else {
        writeSse(res, "done", {
          conversationId: activeConversationId,
          status: "SUCCESS",
        });
      }
    }
    res.end();
  });

  req.on("close", () => {
    if (!child.killed) {
      child.kill();
    }
  });
}

const BRIDGE_TOKEN = initToken();

const server = http.createServer(async (req, res) => {
  if (!guardRequest(req, res, { token: BRIDGE_TOKEN, port: PORT })) return;

  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true, service: "zubidubi-antigravity-bridge" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/mcp-status") {
    const status = await getMcpStatus();
    sendJson(res, 200, status);
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/models") {
    try {
      sendJson(res, 200, await getModels());
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "Unable to list models" });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/quotes") {
    const symbols = [
      ...new Set(
        (url.searchParams.get("symbols") || "")
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter((s) => SYMBOL_RE.test(s))
      ),
    ].slice(0, 40);
    try {
      sendJson(res, 200, await getQuotes(symbols));
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "Quote lookup failed" });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/history" && url.searchParams.has("index")) {
    const index = (url.searchParams.get("index") || "").trim();
    const months = Number(url.searchParams.get("months") || 6);
    if (!INDEX_RE.test(index)) {
      sendJson(res, 400, { error: "Invalid index name" });
      return;
    }
    try {
      sendJson(res, 200, { symbol: index, rows: await getIndexHistory(index, months) });
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "Index history lookup failed" });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/risk") {
    const symbols = [
      ...new Set(
        (url.searchParams.get("symbols") || "")
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter((s) => SYMBOL_RE.test(s))
      ),
    ].slice(0, 30);
    try {
      sendJson(res, 200, { metrics: await getRiskMetricsMany(symbols) });
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "Risk lookup failed" });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/portfolio-report") {
    try {
      await handlePortfolioReport(req, res, await readBody(req));
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : "Invalid request" });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/history") {
    const symbol = (url.searchParams.get("symbol") || "").trim().toUpperCase();
    const months = Number(url.searchParams.get("months") || 6);
    if (!SYMBOL_RE.test(symbol)) {
      sendJson(res, 400, { error: "Invalid symbol" });
      return;
    }
    try {
      sendJson(res, 200, { symbol, rows: await getHistory(symbol, months) });
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "History lookup failed" });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/market-cap") {
    try {
      const caps = await getMarketCaps();
      if (!caps) throw new Error("No market-cap list available");
      sendJson(res, 200, caps);
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "Market-cap list unavailable" });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/symbols") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 40);
    if (q.length < 2) {
      sendJson(res, 200, { results: [] });
      return;
    }
    try {
      sendJson(res, 200, { results: await searchSymbols(q) });
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "Search failed" });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/verify-symbols") {
    try {
      const body = await readBody(req);
      const symbols = [
        ...new Set(
          (Array.isArray(body.symbols) ? body.symbols : [])
            .map((s) => String(s).trim().toUpperCase())
            .filter((s) => SYMBOL_RE.test(s))
        ),
      ].slice(0, 300);
      sendJson(res, 200, { results: await verifySymbols(symbols) });
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "Symbol check failed" });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/analyze") {
    try {
      await handleAnalyze(req, res, await readBody(req));
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : "Invalid request" });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/usage") {
    try {
      sendJson(res, 200, await getUsage(url.searchParams.get("refresh") === "1"));
    } catch (err) {
      sendJson(res, 502, { error: err instanceof Error ? err.message : "Unable to read usage" });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/chat") {
    try {
      const body = await readBody(req);
      handleChatStream(req, res, body);
    } catch (err) {
      sendJson(res, 400, {
        error: err instanceof Error ? err.message : "Invalid JSON request",
      });
    }
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, "127.0.0.1", () => {
  writeToken(BRIDGE_TOKEN);
  console.log(`Zubi Dubi Antigravity Bridge listening on http://127.0.0.1:${PORT}`);
});
