import { useCallback, useEffect, useMemo, useState } from "react";
import type { Effort, ModelFamily, ModelSelection, ModelsResponse } from "../types/chat";
import { apiFetch } from "../lib/api";

const STORAGE_KEY = "artha.model.v1";

export const EFFORT_LABELS: Record<Effort, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
};

function readSaved(): ModelSelection | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ModelSelection) : null;
  } catch {
    return null;
  }
}

/** Make a selection valid against the families actually available. */
function normalize(sel: ModelSelection | null, families: ModelFamily[]): ModelSelection | null {
  if (!sel) return null;
  const fam = families.find((f) => f.key === sel.family);
  if (!fam) return null;
  if (fam.effortMode === "variant") {
    const effort = sel.effort && fam.efforts.includes(sel.effort) ? sel.effort : fam.efforts[Math.min(1, fam.efforts.length - 1)];
    return { family: fam.key, effort };
  }
  return { family: fam.key, effort: null };
}

export interface ResolvedModel {
  /** Sent to the bridge as `model` */
  model?: string;
  /** Sent to the bridge as `effort` (flag-mode families only) */
  effort?: Effort;
  label: string;
  familyLabel: string;
  effortLabel: string;
}

export function useModels() {
  const [families, setFamilies] = useState<ModelFamily[]>([]);
  const [selection, setSelection] = useState<ModelSelection | null>(readSaved);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/models");
        const data = (await res.json()) as ModelsResponse & { error?: string };
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (cancelled) return;
        setFamilies(data.families);
        setSelection((cur) => normalize(cur, data.families) ?? normalize(data.defaultSelection, data.families));
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load models");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selection) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(selection));
    } catch {
      /* ignore */
    }
  }, [selection]);

  const select = useCallback(
    (next: ModelSelection) => setSelection(normalize(next, families) ?? next),
    [families]
  );

  const resolved = useMemo<ResolvedModel | null>(() => {
    const fam = families.find((f) => f.key === selection?.family);
    if (!fam || !selection) return null;
    const familyLabel = fam.label.replace(/\s*\(Thinking\)\s*$/i, "");
    if (fam.effortMode === "variant") {
      const v = fam.variants.find((x) => x.effort === selection.effort) ?? fam.variants[0];
      const effortLabel = EFFORT_LABELS[v.effort];
      return {
        model: v.modelId,
        label: fam.variants.length > 1 ? `${familyLabel} · ${effortLabel}` : familyLabel,
        familyLabel,
        effortLabel,
      };
    }
    // No effort control for these models — agy rejects --effort for them.
    return {
      model: fam.modelId ?? undefined,
      label: familyLabel,
      familyLabel,
      effortLabel: "",
    };
  }, [families, selection]);

  return { families, selection, select, resolved, loading, error };
}
