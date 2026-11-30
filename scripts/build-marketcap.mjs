// Rebuilds server/marketcap.json, the market-cap data shipped with the app:
// AMFI's official large/mid/small list plus NSE index lists as the fallback.
//   node scripts/build-marketcap.mjs 31Dec2025          (download AMFI's list)
//   node scripts/build-marketcap.mjs ./file.xlsx 2026-06-30 "Jan–Jun 2026"   (a downloaded AMFI file)
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildFromAmfi, buildIndices, mergeSources, parseAmfiXlsx } from "../server/marketcap.mjs";

const [arg, asOfArg, periodArg] = process.argv.slice(2);
if (!arg) {
  console.error("usage: node scripts/build-marketcap.mjs <31Dec2025 | 30Jun2026 | file.xlsx> [asOf] [period]");
  process.exit(1);
}

const MON = { Jun: ["06-30", "Jan–Jun"], Dec: ["12-31", "Jul–Dec"] };
let amfi;
if (arg.endsWith(".xlsx")) {
  if (!asOfArg || !periodArg) throw new Error('A local file needs asOf (YYYY-MM-DD) and period, e.g. 2026-06-30 "Jan–Jun 2026"');
  amfi = { asOf: asOfArg, period: periodArg, source: path.basename(arg), ...parseAmfiXlsx(await fs.readFile(arg)) };
} else {
  const m = arg.match(/^\d\d(Jun|Dec)(\d{4})$/);
  if (!m) throw new Error("Expected a stamp like 31Dec2025 or 30Jun2026");
  const built = await buildFromAmfi(arg);
  if (!built) throw new Error(`AMFI has no file for ${arg}`);
  amfi = { asOf: `${m[2]}-${MON[m[1]][0]}`, period: `${MON[m[1]][1]} ${m[2]}`, ...built };
}
const indices = await buildIndices();

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "server", "marketcap.json");
await fs.writeFile(file, JSON.stringify({ amfi, indices }));

const merged = mergeSources(amfi, indices);
const count = { A: 0, I: 0, N: 0 };
for (const v of Object.values(merged.symbols)) count[v[3]]++;
console.log(
  `${amfi.period}: ${count.A} symbols from AMFI, ${count.I} matched to AMFI by ISIN, ${count.N} estimated from NSE indices → ${file}`
);
