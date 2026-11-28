import { useState } from "react";
import { ChevronRight, Check, X } from "lucide-react";
import type { ToolStep } from "../types/chat";

interface ToolStepsProps {
  steps?: ToolStep[];
  streaming: boolean;
  hasContent: boolean;
  durationSeconds?: number;
}

function fmtDuration(secs: number) {
  if (secs < 1) return `${Math.max(0.1, secs).toFixed(1)}s`;
  if (secs < 60) return `${secs.toFixed(secs < 10 ? 1 : 0)}s`;
  const m = Math.floor(secs / 60);
  return `${m}m ${Math.round(secs % 60)}s`;
}

/** Pretty-print `{"symbol":"INFY"}` as `symbol: "INFY"` for compact display. */
function fmtArgs(args?: string) {
  if (!args) return "";
  try {
    const obj = JSON.parse(args);
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      return Object.entries(obj)
        .map(([k, v]) => `${k}: ${typeof v === "string" ? `"${v}"` : JSON.stringify(v)}`)
        .join(", ");
    }
  } catch {
    /* not JSON — show as is */
  }
  return args;
}

/**
 * Claude Code–style activity log. Expanded while the agent is working,
 * collapses to a one-line summary once the answer starts streaming.
 */
export function ToolSteps({ steps, streaming, hasContent, durationSeconds }: ToolStepsProps) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  if (!steps || steps.length === 0) return null;

  const working = streaming && !hasContent;
  const open = userOpen ?? working;

  const tools = steps.filter((s) => s.kind === "tool");
  const errors = steps.filter((s) => s.status === "error").length;
  const current = [...steps].reverse().find((s) => s.status === "running");

  let summary: string;
  if (working) {
    summary = current ? current.label : "Working";
  } else {
    const parts: string[] = [];
    parts.push(
      tools.length > 0
        ? `Used ${tools.length} tool${tools.length === 1 ? "" : "s"}`
        : "Thought it through"
    );
    if (errors) parts.push(`${errors} failed`);
    if (durationSeconds) parts.push(fmtDuration(durationSeconds));
    summary = parts.join(" · ");
  }

  return (
    <div className={`steps ${open ? "is-open" : ""} ${working ? "is-working" : ""}`}>
      <button
        type="button"
        className="steps-summary"
        onClick={() => setUserOpen(!open)}
        aria-expanded={open}
      >
        <ChevronRight size={14} strokeWidth={2} className="steps-chevron" />
        <span className={working ? "shimmer-text" : ""}>{summary}</span>
        {working && <span className="steps-count">{steps.length}</span>}
      </button>

      <div className="steps-collapse">
        <ol className="steps-list">
          {steps.map((s) => {
            const args = fmtArgs(s.args);
            return (
              <li key={s.id} className={`step step-${s.status} step-${s.kind}`}>
                <span className="step-icon" aria-hidden="true">
                  {s.status === "running" ? (
                    <span className="step-spinner" />
                  ) : s.status === "error" ? (
                    <X size={10} strokeWidth={3} />
                  ) : (
                    <Check size={10} strokeWidth={3} />
                  )}
                </span>
                <div className="step-main">
                  <div className="step-line">
                    <span className="step-label">{s.label}</span>
                    {args && <span className="step-args">({args})</span>}
                    {s.endedAt && s.kind === "tool" && (
                      <span className="step-time">
                        {fmtDuration((s.endedAt - s.startedAt) / 1000)}
                      </span>
                    )}
                  </div>
                  {s.detail && s.detail !== s.label && (
                    <div className="step-detail">
                      <span className="step-elbow">└</span>
                      {s.detail}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
