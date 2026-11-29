/**
 * One-time local data import.
 *
 * If `public/import/seed.json` exists (it is gitignored), its chats and/or
 * portfolio are merged into local storage once, before the app renders.
 * The previous portfolio is kept under a backup key so nothing is lost.
 */

const SESSIONS_KEY = "artha.sessions.v1";
const PORTFOLIO_KEY = "artha.portfolio.v1";
const APPLIED_KEY = "artha.imports.applied";

interface SeedFile {
  id: string;
  sessions?: { id: string; updatedAt: number }[];
  portfolio?: { holdings: unknown[]; analyses?: Record<string, unknown>; report?: unknown };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function applySeedImport(): Promise<void> {
  let seed: SeedFile;
  try {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch("/import/seed.json", { cache: "no-store", signal: ctrl.signal });
    window.clearTimeout(t);
    if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return;
    seed = (await res.json()) as SeedFile;
  } catch {
    return; // no seed file — the normal case
  }
  if (!seed?.id) return;

  const applied = readJson<string[]>(APPLIED_KEY, []);
  if (applied.includes(seed.id)) return;

  try {
    if (Array.isArray(seed.sessions) && seed.sessions.length) {
      const existing = readJson<{ id: string; updatedAt: number }[]>(SESSIONS_KEY, []);
      const ids = new Set(existing.map((s) => s.id));
      const merged = [...existing, ...seed.sessions.filter((s) => !ids.has(s.id))].sort(
        (a, b) => b.updatedAt - a.updatedAt
      );
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(merged));
    }

    if (seed.portfolio && Array.isArray(seed.portfolio.holdings)) {
      const previous = localStorage.getItem(PORTFOLIO_KEY);
      if (previous) localStorage.setItem(`${PORTFOLIO_KEY}.backup.${Date.now()}`, previous);
      localStorage.setItem(
        PORTFOLIO_KEY,
        JSON.stringify({
          holdings: seed.portfolio.holdings,
          analyses: seed.portfolio.analyses ?? {},
          report: seed.portfolio.report,
        })
      );
    }

    localStorage.setItem(APPLIED_KEY, JSON.stringify([...applied, seed.id]));
  } catch {
    /* storage unavailable — skip silently */
  }
}
