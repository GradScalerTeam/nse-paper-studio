import type { ToolStep } from "../types/chat";

export interface StepPayload {
  id: string;
  type?: string;
  kind?: "tool" | "thinking";
  label?: string;
  detail?: string;
  args?: string;
  status: ToolStep["status"];
  patch?: boolean;
}

/** Merge one streamed step event into the list (insert or update by id). */
export function applyStep(steps: ToolStep[] = [], p: StepPayload): ToolStep[] {
  const now = Date.now();
  const idx = steps.findIndex((s) => s.id === p.id);
  const ended = p.status !== "running" ? now : undefined;

  if (idx === -1) {
    if (p.patch) return steps; // status-only update for a step we never saw
    return [
      ...steps,
      {
        id: p.id,
        type: p.type ?? "step",
        kind: p.kind ?? "tool",
        label: p.label ?? "Working",
        detail: p.detail,
        args: p.args,
        status: p.status,
        startedAt: now,
        endedAt: ended,
      },
    ];
  }

  const prev = steps[idx];
  const copy = steps.slice();
  copy[idx] = {
    ...prev,
    // later events often carry richer details than the first one
    label: p.patch ? prev.label : p.label ?? prev.label,
    detail: p.detail ?? prev.detail,
    args: p.args ?? prev.args,
    status: p.status,
    endedAt: p.status !== "running" ? prev.endedAt ?? ended : undefined,
  };
  return copy;
}

export function finishSteps(steps?: ToolStep[]): ToolStep[] | undefined {
  if (!steps) return steps;
  const now = Date.now();
  return steps.map((s) => (s.status === "running" ? { ...s, status: "done", endedAt: now } : s));
}
