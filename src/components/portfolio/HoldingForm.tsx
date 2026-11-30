import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { Holding } from "../../types/portfolio";
import type { HoldingInput } from "../../hooks/usePortfolio";
import { searchSymbols, type SymbolMatch } from "../../hooks/useMarketData";
import { signedPct } from "../../lib/format";
import { useMarketCaps } from "../../hooks/useMarketCaps";
import { capOf, capSize } from "../../lib/marketCap";
import { CapTag } from "./CapTag";

interface HoldingFormProps {
  open: boolean;
  initial?: Holding | null;
  existingSymbols: string[];
  onSubmit: (input: HoldingInput) => void;
  onClose: () => void;
}

export function HoldingForm({ open, initial, existingSymbols, onSubmit, onClose }: HoldingFormProps) {
  const [symbol, setSymbol] = useState("");
  const [quantity, setQuantity] = useState("");
  const [avgPrice, setAvgPrice] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<SymbolMatch[]>([]);
  const [showMatches, setShowMatches] = useState(false);
  const searchId = useRef(0);
  const caps = useMarketCaps();
  const cap = symbol.trim().length >= 2 ? capOf(symbol.trim(), caps) : null;

  useEffect(() => {
    if (!open) return;
    setSymbol(initial?.symbol ?? "");
    setQuantity(initial ? String(initial.quantity) : "");
    setAvgPrice(initial ? String(initial.avgPrice) : "");
    setNote(initial?.note ?? "");
    setError(null);
    setMatches([]);
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Debounced NSE symbol search
  useEffect(() => {
    const q = symbol.trim();
    if (!open || q.length < 2 || (initial && q === initial.symbol)) {
      setMatches([]);
      return;
    }
    const id = ++searchId.current;
    const t = window.setTimeout(async () => {
      const res = await searchSymbols(q).catch(() => []);
      if (id === searchId.current) setMatches(res.filter((m) => m.lastClose > 0).slice(0, 6));
    }, 250);
    return () => window.clearTimeout(t);
  }, [symbol, open, initial]);

  if (!open) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const sym = symbol.trim().toUpperCase();
    const qty = Number(quantity);
    const avg = Number(avgPrice);
    if (!/^[A-Z0-9][A-Z0-9&_.-]{0,24}$/.test(sym)) return setError("Enter a valid NSE symbol, e.g. INFY.");
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty))
      return setError("Quantity must be a whole number above 0.");
    if (!Number.isFinite(avg) || avg <= 0) return setError("Average price must be above 0.");
    if (existingSymbols.includes(sym) && sym !== initial?.symbol)
      return setError(`${sym} is already in your portfolio — edit that position instead.`);
    onSubmit({ symbol: sym, quantity: qty, avgPrice: avg, note });
  };

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal glass form-modal" onSubmit={submit} aria-labelledby="hf-title">
        <header className="modal-head">
          <div>
            <h2 id="hf-title" className="modal-title">
              {initial ? `Edit ${initial.symbol}` : "Add paper position"}
            </h2>
            <p className="modal-sub">Simulated holding for learning — no real money involved.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={15} strokeWidth={1.7} />
          </button>
        </header>

        <div className="form-body">
          <label className="field">
            <span className="field-label">NSE symbol</span>
            <div className="field-combo">
              <input
                className="input input-mono"
                value={symbol}
                onChange={(e) => {
                  setSymbol(e.target.value.toUpperCase());
                  setShowMatches(true);
                }}
                onFocus={() => setShowMatches(true)}
                onBlur={() => window.setTimeout(() => setShowMatches(false), 150)}
                placeholder="e.g. SUZLON"
                autoFocus={!initial}
                autoComplete="off"
                spellCheck={false}
              />
              {showMatches && matches.length > 0 && (
                <div className="combo-list" role="listbox">
                  {matches.map((m) => (
                    <button
                      type="button"
                      key={m.symbol}
                      className="combo-row"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSymbol(m.symbol);
                        if (!avgPrice) setAvgPrice(String(m.lastClose));
                        setShowMatches(false);
                      }}
                    >
                      <span className="combo-sym">
                        {m.symbol}
                        <CapTag cap={capOf(m.symbol, caps)} />
                      </span>
                      <span className="combo-meta">
                        ₹{m.lastClose.toLocaleString("en-IN")} · {signedPct(m.changePct)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {cap && (cap.rank !== null || cap.estimated) && (
              <span className="field-hint">
                {cap.rank !== null && cap.capCr !== null
                  ? `${cap.cls} · AMFI rank ${cap.rank} · ${capSize(cap.capCr)} average market cap`
                  : `${cap.cls} · ${cap.basis}`}
              </span>
            )}
          </label>

          <div className="field-row">
            <label className="field">
              <span className="field-label">Quantity</span>
              <input
                className="input"
                inputMode="numeric"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="100"
              />
            </label>
            <label className="field">
              <span className="field-label">Average price (₹)</span>
              <input
                className="input"
                inputMode="decimal"
                value={avgPrice}
                onChange={(e) => setAvgPrice(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="36.50"
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">
              Note <em>optional</em>
            </span>
            <input
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why did you take this paper trade?"
              maxLength={160}
            />
          </label>

          {error && <div className="error-box">{error}</div>}
        </div>

        <footer className="form-foot">
          <button type="button" className="pill-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="pill-btn pill-btn-solid">
            {initial ? "Save changes" : "Add position"}
          </button>
        </footer>
      </form>
    </div>,
    document.body
  );
}
