const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const inrCompactFmt = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 2,
});
const numFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export const inr = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : inrFmt.format(v);

/** ₹1.2L / ₹3.4Cr style for big totals */
export const inrCompact = (v: number | null | undefined) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return Math.abs(v) >= 100000 ? inrCompactFmt.format(v) : inrFmt.format(v);
};

export const num = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : numFmt.format(v);

/** Signed with an arrow so gain/loss is never colour-only: ▲ 2.31% / ▼ 1.20% */
export const signedPct = (v: number | null | undefined) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const arrow = v > 0 ? "▲" : v < 0 ? "▼" : "•";
  return `${arrow} ${Math.abs(v).toFixed(2)}%`;
};

export const signedInr = (v: number | null | undefined) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${inrFmt.format(Math.abs(v))}`;
};

export const pctChange = (from: number, to: number) => (from ? ((to - from) / from) * 100 : 0);

export function timeAgo(ts: number) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

export function shortDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Whole rupees for dashboards: ₹19,601 / −₹2,657 / ₹3.27L */
export const inrWhole = (v: number | null | undefined) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const s = inrCompact(Math.abs(v) >= 100000 ? Math.abs(v) : Math.round(Math.abs(v))).replace(/\.00$/, "");
  return v < 0 ? `−${s}` : s;
};
