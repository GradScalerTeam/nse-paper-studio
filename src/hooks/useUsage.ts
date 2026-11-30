import { useCallback, useEffect, useState } from "react";
import type { UsageGroup, UsageResponse } from "../types/chat";
import { apiFetch } from "../lib/api";

export function useUsage() {
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/usage${force ? "?refresh=1" : ""}`);
      const data = (await res.json()) as UsageResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setUsage(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to read usage");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { usage, loading, error, refresh };
}

/** Find the quota group a model family belongs to, using the group's model list. */
export function groupForModel(groups: UsageGroup[], familyLabel: string | undefined) {
  if (!familyLabel) return undefined;
  const base = familyLabel.toLowerCase();
  return groups.find((g) => g.description.toLowerCase().includes(base));
}

/** Lowest remaining fraction across a group's buckets (the binding limit). */
export function tightestRemaining(group: UsageGroup | undefined): number | null {
  if (!group) return null;
  const vals = group.buckets
    .map((b) => b.remainingFraction)
    .filter((v): v is number => typeof v === "number");
  return vals.length ? Math.min(...vals) : null;
}

export function formatReset(iso: string | null): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "Refreshing now";
  const mins = Math.round(ms / 60000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `Resets in ${d}d ${h}h`;
  if (h > 0) return `Resets in ${h}h ${m}m`;
  return `Resets in ${m}m`;
}
