import fs from "node:fs/promises";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { RUNTIME_DIR } from "./security.mjs";

/**
 * Large / mid / small cap per NSE symbol, most accurate source first:
 *
 *   1. AMFI's official half-yearly list, by NSE symbol (SEBI rule: top 100 by
 *      average market cap = large, 101-250 = mid, the rest = small).
 *   2. The same AMFI list matched by ISIN, for companies whose NSE symbol
 *      changed after AMFI published it. Still official.
 *   3. NSE index membership as an estimate for anything AMFI doesn't cover yet
 *      (new listings): NIFTY 100 = large, Midcap 150 = mid, Smallcap 250 and
 *      Microcap 250 = small. Public files from niftyindices.com.
 *
 * A copy of both sources ships with the app (marketcap.json, built by
 * scripts/build-marketcap.mjs). The bridge fetches newer copies on its own and
 * keeps them in the data folder. No key or account needed.
 */

const BUNDLED = path.join(path.dirname(fileURLToPath(import.meta.url)), "marketcap.json");
const CACHED_AMFI = path.join(RUNTIME_DIR, "marketcap-amfi.json");
const CACHED_INDICES = path.join(RUNTIME_DIR, "marketcap-indices.json");
const AMFI_URL = (stamp) => `https://www.amfiindia.com/Themes/Theme1/downloads/AverageMarketCapitalization${stamp}.xlsx`;
const INDEX_URL = (file) => `https://www.niftyindices.com/IndexConstituent/${file}`;
const INDEX_FILES = [
  ["L", "ind_nifty100list.csv"],
  ["M", "ind_niftymidcap150list.csv"],
  ["S", "ind_niftysmallcap250list.csv"],
  ["S", "ind_niftymicrocap250_list.csv"],
];
const AMFI_CHECK_MS = 24 * 60 * 60 * 1000;
const INDEX_CHECK_MS = 7 * 24 * 60 * 60 * 1000;
const UA = { "user-agent": "Mozilla/5.0 ZubiDubi" };

// ---- minimal .xlsx reading (zip + two XML files) ----

function unzip(buf) {
  // End of central directory → central directory entries → local file data.
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("Not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    files.set(name, () => (method === 0 ? raw : inflateRawSync(raw)).toString("utf8"));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();

function readRows(buf) {
  const files = unzip(buf);
  const strings = [...(files.get("xl/sharedStrings.xml")?.() ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => decode(m[1]));
  const sheet = files.get("xl/worksheets/sheet1.xml")?.();
  if (!sheet) throw new Error("No worksheet in file");
  const rows = [];
  for (const row of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = c[3]?.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? c[3]?.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1];
      if (v === undefined) continue;
      cells[c[1]] = / t="s"/.test(c[2]) ? strings[Number(v)] : decode(v);
    }
    rows.push(cells);
  }
  return rows;
}

/** AMFI workbook → symbols { SYMBOL: [rank, avgMarketCapCr, "L" | "M" | "S"] } and isins { ISIN: SYMBOL } */
export function parseAmfiXlsx(buf) {
  const rows = readRows(buf);
  const header = rows.findIndex((r) => Object.values(r).some((v) => /^NSE Symbol$/i.test(v)));
  if (header < 0) throw new Error("No 'NSE Symbol' column in the AMFI file");
  const col = (re) => Object.entries(rows[header]).find(([, v]) => re.test(v))?.[0];
  const cRank = col(/^Sr/i);
  const cSym = col(/^NSE Symbol$/i);
  const cIsin = col(/^ISIN$/i);
  const cAvg = col(/^Average of All/i);
  const cNse = col(/^NSE 6 month/i);
  const cCat = Object.keys(rows[header]).find((k) => !rows[header][k] || /categor/i.test(rows[header][k])) ?? "K";

  const out = {};
  const isins = {};
  for (const r of rows.slice(header + 1)) {
    const rank = Number(r[cRank]);
    const sym = (r[cSym] || "").toUpperCase().trim();
    if (!rank || !sym || sym === "NA" || out[sym]) continue;
    const isin = (r[cIsin] || "").toUpperCase().trim();
    if (/^IN[A-Z0-9]{10}$/.test(isin)) isins[isin] = sym;
    const cat = String(r[cCat] || "");
    const cls = /large/i.test(cat) ? "L" : /mid/i.test(cat) ? "M" : /small/i.test(cat) ? "S" : rank <= 100 ? "L" : rank <= 250 ? "M" : "S";
    const cap = Number(r[cAvg]) || Number(r[cNse]) || 0;
    out[sym] = [rank, Math.round(cap), cls];
  }
  if (Object.keys(out).length < 500) throw new Error("AMFI file looks incomplete");
  return { symbols: out, isins };
}

/** niftyindices constituent CSV → [[SYMBOL, ISIN], ...] */
export function parseIndexCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const head = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const iSym = head.indexOf("symbol");
  const iIsin = head.findIndex((h) => h.startsWith("isin"));
  if (iSym < 0) throw new Error("No Symbol column in index file");
  return lines
    .slice(1)
    .map((l) => l.split(","))
    .map((c) => [String(c[iSym] || "").trim().toUpperCase(), String(c[iIsin] || "").trim().toUpperCase()])
    .filter(([sym]) => sym);
}

// ---- which list is current ----

/** Half-year ends from newest to oldest, e.g. { stamp: "31Dec2025", asOf: "2025-12-31", period: "Jul–Dec 2025" } */
function periodsBefore(now, count) {
  const out = [];
  let y = now.getFullYear();
  let half = now.getMonth() >= 6 ? 1 : 0; // the half-year that ended most recently
  for (let i = 0; i < count; i++) {
    if (half === 1) out.push({ stamp: `30Jun${y}`, asOf: `${y}-06-30`, period: `Jan–Jun ${y}` });
    else out.push({ stamp: `31Dec${y - 1}`, asOf: `${y - 1}-12-31`, period: `Jul–Dec ${y - 1}` });
    if (half === 0) y -= 1;
    half = 1 - half;
  }
  return out;
}

export async function buildFromAmfi(stamp) {
  const url = AMFI_URL(stamp);
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
  if (!res.ok || !/sheet|octet/.test(res.headers.get("content-type") || "")) return null;
  return { source: url, ...parseAmfiXlsx(Buffer.from(await res.arrayBuffer())) };
}

export async function buildIndices() {
  const lists = { L: [], M: [], S: [] };
  for (const [cls, file] of INDEX_FILES) {
    const res = await fetch(INDEX_URL(file), { headers: UA, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`niftyindices ${file}: HTTP ${res.status}`);
    const rows = parseIndexCsv(await res.text());
    if (rows.length < 50) throw new Error(`niftyindices ${file} looks incomplete`);
    lists[cls].push(...rows);
  }
  return { asOf: new Date().toISOString().slice(0, 10), source: "niftyindices.com", lists };
}

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * One lookup from both sources: SYMBOL → [rank, capCr, class, source] where
 * source is "A" (AMFI by symbol), "I" (AMFI by ISIN) or "N" (NSE index, an
 * estimate; rank and cap are null).
 */
export function mergeSources(amfi, indices) {
  const symbols = {};
  for (const [sym, v] of Object.entries(amfi?.symbols ?? {})) symbols[sym] = [...v, "A"];
  for (const cls of ["L", "M", "S"]) {
    for (const [sym, isin] of indices?.lists?.[cls] ?? []) {
      if (symbols[sym] || /^DUMMY/.test(sym)) continue;
      const renamed = isin && amfi?.isins?.[isin];
      symbols[sym] = renamed && amfi.symbols[renamed] ? [...amfi.symbols[renamed], "I"] : [null, null, cls, "N"];
    }
  }
  return {
    asOf: amfi?.asOf ?? null,
    period: amfi?.period ?? null,
    source: amfi?.source ?? null,
    indicesAsOf: indices?.asOf ?? null,
    symbols,
  };
}

const newest = (...xs) => xs.filter(Boolean).sort((a, b) => String(b.asOf).localeCompare(String(a.asOf)))[0] ?? null;

let amfi = null;
let indices = null;
let merged = null;
let loaded = null;
let lastAmfiCheck = 0;
let checking = null;

async function save(file, data) {
  await fs.mkdir(RUNTIME_DIR, { recursive: true });
  await fs.writeFile(file, JSON.stringify(data));
}

/** Fetch an AMFI list newer than ours (daily) and fresh NSE index lists (weekly). */
async function refresh() {
  for (const p of periodsBefore(new Date(), 2)) {
    if (amfi && p.asOf <= amfi.asOf) break;
    try {
      const built = await buildFromAmfi(p.stamp);
      if (!built) continue;
      amfi = { asOf: p.asOf, period: p.period, ...built };
      merged = null;
      await save(CACHED_AMFI, amfi);
      break;
    } catch {
      // network down or AMFI changed the file: keep what we have
    }
  }
  if (!indices || Date.now() - Date.parse(indices.asOf) > INDEX_CHECK_MS) {
    try {
      indices = await buildIndices();
      merged = null;
      await save(CACHED_INDICES, indices);
    } catch {
      // keep the older lists
    }
  }
}

/** The merged lookup from the newest copies we have (downloaded, else shipped). */
export async function getMarketCaps() {
  if (!loaded) {
    loaded = Promise.all([readJson(CACHED_AMFI), readJson(CACHED_INDICES), readJson(BUNDLED)]).then(([ca, ci, bundled]) => {
      amfi = newest(ca, bundled?.amfi);
      indices = newest(ci, bundled?.indices);
    });
  }
  await loaded;
  if (Date.now() - lastAmfiCheck > AMFI_CHECK_MS && !checking) {
    lastAmfiCheck = Date.now();
    checking = refresh().finally(() => (checking = null));
    // first run with nothing at all: wait for the download
    if (!amfi && !indices) await checking;
  }
  if (!merged && (amfi || indices)) merged = mergeSources(amfi, indices);
  return merged;
}

const CLASS_NAME = { L: "large cap", M: "mid cap", S: "small cap" };

/** "large cap, AMFI rank 23" for prompts, or null when the symbol isn't classified. */
export function capLabel(caps, symbol) {
  const hit = caps?.symbols?.[symbol];
  if (!hit) return null;
  return hit[3] === "N" ? `${CLASS_NAME[hit[2]]} (estimated from NSE index membership)` : `${CLASS_NAME[hit[2]]}, AMFI rank ${hit[0]}`;
}
