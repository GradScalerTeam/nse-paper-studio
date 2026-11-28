import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Cpu } from "lucide-react";
import type { Effort, ModelFamily, ModelSelection } from "../types/chat";
import { EFFORT_LABELS, type ResolvedModel } from "../hooks/useModels";

interface ModelPickerProps {
  families: ModelFamily[];
  selection: ModelSelection | null;
  resolved: ResolvedModel | null;
  onSelect: (sel: ModelSelection) => void;
  loading: boolean;
  error: string | null;
  disabled?: boolean;
}

const POPOVER_WIDTH = 320;

export function ModelPicker({
  families,
  selection,
  resolved,
  onSelect,
  loading,
  error,
  disabled,
}: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  // Position the popover above or below the trigger, whichever has more room.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (!r) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const left = Math.max(12, Math.min(r.left, vw - POPOVER_WIDTH - 12));
      const above = r.top;
      const below = vh - r.bottom;
      if (above >= below) {
        setStyle({ left, bottom: vh - r.top + 8, maxHeight: above - 20 });
      } else {
        setStyle({ left, top: r.bottom + 8, maxHeight: below - 20 });
      }
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = families.find((f) => f.key === selection?.family);

  const triggerLabel = loading
    ? "Loading models…"
    : error
      ? "Default model"
      : resolved?.label ?? "Choose model";

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`chip model-chip ${open ? "is-open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled || loading || families.length === 0}
        title={error ? `Models unavailable: ${error}` : "Model & effort"}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Cpu size={14} strokeWidth={1.6} />
        <span className="model-chip-label">{triggerLabel}</span>
        <ChevronDown size={13} strokeWidth={1.8} className="model-chip-caret" />
      </button>

      {open &&
        createPortal(
          <div ref={popRef} className="popover glass" style={style} role="dialog" aria-label="Model and effort">
            <div className="popover-section-label">Model</div>
            <div className="model-list">
              {families.map((f) => {
                const active = f.key === selection?.family;
                return (
                  <button
                    key={f.key}
                    type="button"
                    className={`model-row ${active ? "is-active" : ""}`}
                    onClick={() =>
                      onSelect({ family: f.key, effort: selection?.effort ?? null })
                    }
                  >
                    <span className="model-row-text">
                      <span className="model-row-name">
                        {f.label.replace(/\s*\(Thinking\)\s*$/i, "")}
                      </span>
                      <span className="model-row-meta">
                        {f.vendor}
                        {/\(Thinking\)/i.test(f.label) ? " · Thinking" : ""}
                      </span>
                    </span>
                    {active && <Check size={15} strokeWidth={2} />}
                  </button>
                );
              })}
            </div>

            {current && current.efforts.length <= 1 && (
              <p className="popover-note">
                Effort isn't adjustable for this model in Antigravity — it uses its own
                default.
              </p>
            )}

            {current && current.efforts.length > 1 && (
              <>
                <div className="popover-section-label">Effort</div>
                <div className="segmented" role="radiogroup" aria-label="Reasoning effort">
                  {current.efforts.map((e: Effort) => (
                    <button
                      key={e}
                      type="button"
                      role="radio"
                      aria-checked={selection?.effort === e}
                      className={`segment ${selection?.effort === e ? "is-active" : ""}`}
                      onClick={() => onSelect({ family: current.key, effort: e })}
                    >
                      {EFFORT_LABELS[e]}
                    </button>
                  ))}
                </div>
                <p className="popover-note">
                  Higher effort thinks longer and uses more of your quota. Lower is faster.
                </p>
              </>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
