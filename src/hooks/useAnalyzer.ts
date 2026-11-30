import { useCallback, useRef, useState } from "react";
import type { ToolStep } from "../types/chat";
import { applyStep, finishSteps, type StepPayload } from "../lib/steps";
import { readSse } from "../lib/sse";
import { apiFetch } from "../lib/api";

export interface AnalyzeRun {
  running: boolean;
  steps: ToolStep[];
  error?: string;
  startedAt: number;
  writing: boolean;
}

export interface JobSpec<T> {
  url: string;
  body: unknown;
  /** SSE event that carries the final result, e.g. "analysis" or "report" */
  resultEvent: string;
  /** key inside that event's payload */
  resultKey: string;
  onResult: (result: T, meta: { durationSeconds: number; steps: ToolStep[] }) => void;
}

/**
 * Runs long Antigravity jobs (holding analysis, portfolio report) keyed by id,
 * streaming their tool steps so the UI can show them live.
 */
export function useAgyJobs() {
  const [runs, setRuns] = useState<Record<string, AnalyzeRun>>({});
  const controllers = useRef<Record<string, AbortController>>({});

  const start = useCallback(async <T,>(key: string, spec: JobSpec<T>) => {
    if (controllers.current[key]) return; // already running

    const controller = new AbortController();
    controllers.current[key] = controller;
    const startedAt = Date.now();
    const patch = (fn: (r: AnalyzeRun) => AnalyzeRun) =>
      setRuns((prev) => (prev[key] ? { ...prev, [key]: fn(prev[key]) } : prev));
    setRuns((prev) => ({ ...prev, [key]: { running: true, steps: [], startedAt, writing: false } }));

    let result: T | null = null;
    let durationSeconds: number | undefined;
    let failure: string | undefined;
    let steps: ToolStep[] = [];

    try {
      const res = await apiFetch(spec.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(spec.body),
        signal: controller.signal,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || `Bridge returned HTTP ${res.status}`);
      }

      await readSse(res, (event, payload) => {
        if (event === "step" && typeof payload.id === "string") {
          steps = applyStep(steps, payload as unknown as StepPayload);
          const snapshot = steps;
          patch((r) => ({ ...r, steps: snapshot }));
        } else if (event === "progress") {
          patch((r) => (r.writing ? r : { ...r, writing: true }));
        } else if (event === spec.resultEvent) {
          result = payload[spec.resultKey] as T;
        } else if (event === "error") {
          failure = String(payload.message || "The job failed");
        } else if (event === "done") {
          durationSeconds =
            typeof payload.durationSeconds === "number"
              ? payload.durationSeconds
              : (Date.now() - startedAt) / 1000;
        }
      });

      if (!result && !failure) failure = "Finished without a result. Try again.";
    } catch (err) {
      if ((err as Error).name === "AbortError") failure = "Cancelled.";
      else failure = err instanceof Error ? err.message : "The job failed";
    } finally {
      delete controllers.current[key];
    }

    const finalSteps = finishSteps(steps) ?? [];
    setRuns((prev) => ({
      ...prev,
      [key]: { startedAt, running: false, writing: false, steps: finalSteps, error: failure },
    }));

    if (result) {
      spec.onResult(result, {
        durationSeconds: durationSeconds ?? (Date.now() - startedAt) / 1000,
        steps: finalSteps,
      });
    }
  }, []);

  const cancel = useCallback((key: string) => {
    controllers.current[key]?.abort();
  }, []);

  return { runs, start, cancel };
}
