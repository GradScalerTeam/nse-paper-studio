import { useState, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ArrowUp, Square, Sparkles, TrendingUp, Target, GitCompareArrows } from "lucide-react";
import { QUICK_PROMPTS } from "../data/prompts";

interface ChatInputProps {
  isStreaming: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** "hero" = large welcome composer, "dock" = compact bottom bar. */
  variant: "hero" | "dock";
  /** Extra controls rendered next to the send button (model picker). */
  accessory?: ReactNode;
}

const CHIP_ICONS = [TrendingUp, Target, GitCompareArrows];

export function ChatInput({ isStreaming, onSend, onStop, variant, accessory }: ChatInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const maxHeight = variant === "hero" ? 220 : 180;

  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
  };

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || isStreaming) return;
    onSend(trimmed);
    setValue("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const fillPrompt = (prompt: string) => {
    setValue(prompt);
    requestAnimationFrame(() => {
      resize();
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(prompt.length, prompt.length);
      }
    });
  };

  const send = (
    <SendButton isStreaming={isStreaming} disabled={!value.trim()} onSend={submit} onStop={onStop} />
  );

  return (
    <div className={`composer composer-${variant}`}>
      <div className="composer-card glass">
        <div className="composer-field">
          {variant === "hero" && (
            <Sparkles size={16} strokeWidth={1.6} className="composer-spark" />
          )}
          <textarea
            ref={textareaRef}
            rows={variant === "hero" ? 3 : 1}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onInput={resize}
            onKeyDown={handleKeyDown}
            placeholder={
              variant === "hero"
                ? "Ask about NSE stocks, indices, bhavcopy trends, or a paper-trade study…"
                : "Ask a follow-up…"
            }
            className="composer-textarea"
            disabled={isStreaming}
          />
          {variant === "dock" && (
            <div className="composer-actions">
              {accessory}
              {send}
            </div>
          )}
        </div>

        {variant === "hero" && (
          <div className="composer-toolbar">
            <div className="composer-actions">{accessory}</div>
            {send}
          </div>
        )}
      </div>

      {variant === "hero" && (
        <div className="suggestions">
          {QUICK_PROMPTS.map((p, i) => {
            const Icon = CHIP_ICONS[i % CHIP_ICONS.length];
            return (
              <button
                key={p.label}
                type="button"
                className="chip chip-ghost"
                onClick={() => fillPrompt(p.prompt)}
                title={p.hint}
              >
                <Icon size={14} strokeWidth={1.6} />
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <p className="composer-footnote">
        Educational &amp; paper-trading simulation only · Not investment advice
      </p>
    </div>
  );
}

function SendButton({
  isStreaming,
  disabled,
  onSend,
  onStop,
}: {
  isStreaming: boolean;
  disabled: boolean;
  onSend: () => void;
  onStop: () => void;
}) {
  if (isStreaming) {
    return (
      <button
        type="button"
        className="send-btn"
        onClick={onStop}
        title="Stop response"
        aria-label="Stop response"
      >
        <Square size={12} fill="currentColor" />
      </button>
    );
  }
  return (
    <button
      type="button"
      className="send-btn"
      onClick={onSend}
      disabled={disabled}
      title="Send (Enter)"
      aria-label="Send message"
    >
      <ArrowUp size={17} strokeWidth={2.2} />
    </button>
  );
}
