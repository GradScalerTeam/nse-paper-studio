import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { RefreshCw, X } from "lucide-react";
import type { UsageResponse } from "../types/chat";
import { formatReset, groupForModel } from "../hooks/useUsage";

interface UsageModalProps {
  open: boolean;
  onClose: () => void;
  usage: UsageResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  currentFamilyLabel?: string;
}

function windowLabel(window: string, name: string) {
  if (window === "5h") return "5-hour limit";
  if (window === "weekly") return "Weekly limit";
  return name.replace(/\s*Remaining$/i, "");
}

function ago(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.round(s / 60)}m ago`;
}

export function UsageModal({
  open,
  onClose,
  usage,
  loading,
  error,
  onRefresh,
  currentFamilyLabel,
}: UsageModalProps) {
  // re-render every 30s so "Updated …" and reset countdowns stay fresh
  const [, tick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const activeGroup = usage ? groupForModel(usage.groups, currentFamilyLabel) : undefined;

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal glass" role="dialog" aria-modal="true" aria-labelledby="usage-title">
        <header className="modal-head">
          <div>
            <h2 id="usage-title" className="modal-title">
              Usage
            </h2>
            <p className="modal-sub">
              {usage ? `Antigravity quota · updated ${ago(usage.fetchedAt)}` : "Antigravity quota"}
            </p>
          </div>
          <div className="panel-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={onRefresh}
              disabled={loading}
              title="Refresh"
              aria-label="Refresh usage"
            >
              <RefreshCw size={15} strokeWidth={1.7} className={loading ? "spin" : ""} />
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={15} strokeWidth={1.7} />
            </button>
          </div>
        </header>

        <div className="modal-body scroll-fade">
          {error && !usage && <div className="error-box">{error}</div>}
          {!usage && !error && <div className="panel-empty">Reading quota…</div>}

          {usage?.groups.map((g) => {
            const models = g.description.replace(/^Models within this group:\s*/i, "");
            const isActive = g === activeGroup;
            return (
              <section key={g.name} className={`usage-group ${isActive ? "is-active" : ""}`}>
                <div className="usage-group-head">
                  <div>
                    <h3 className="usage-group-name">{g.name}</h3>
                    <p className="usage-group-models">{models}</p>
                  </div>
                  {isActive && <span className="tag">In use</span>}
                </div>

                {g.buckets.map((b) => {
                  const pct =
                    b.remainingFraction === null ? null : Math.round(b.remainingFraction * 100);
                  return (
                    <div key={b.id} className="usage-bucket">
                      <div className="usage-bucket-row">
                        <span className="usage-bucket-name">{windowLabel(b.window, b.name)}</span>
                        <span className="usage-bucket-pct">
                          {pct === null ? "—" : `${pct}%`}
                          <span className="usage-bucket-left"> left</span>
                        </span>
                      </div>
                      <div
                        className={`meter ${pct !== null && pct <= 15 ? "is-low" : ""}`}
                        role="meter"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct ?? 0}
                        aria-label={`${g.name} ${windowLabel(b.window, b.name)} remaining`}
                      >
                        <span style={{ width: `${pct ?? 0}%` }} />
                      </div>
                      <span className="usage-reset">{formatReset(b.resetTime)}</span>
                    </div>
                  );
                })}
              </section>
            );
          })}

          {usage?.description && <p className="panel-note">{usage.description}</p>}
        </div>
      </div>
    </div>,
    document.body
  );
}
