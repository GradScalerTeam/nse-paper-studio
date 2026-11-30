import { useEffect, useRef, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
import { FileUp, X } from "lucide-react";
import type { HoldingInput } from "../../hooks/usePortfolio";
import {
  applyNseChecks,
  checkSymbolsWithNse,
  readHoldingsFile,
  type CsvParseResult,
  type NseCheck,
} from "../../lib/csvImport";
import { useMarketCaps } from "../../hooks/useMarketCaps";
import { CAP_ORDER, capOf } from "../../lib/marketCap";
import { CapTag } from "./CapTag";

interface ImportCsvModalProps {
  open: boolean;
  existingSymbols: string[];
  onImport: (inputs: HoldingInput[], replaceExisting: boolean) => void;
  onClose: () => void;
}

const MAX_BYTES = 2 * 1024 * 1024;

export function ImportCsvModal({ open, existingSymbols, onImport, onClose }: ImportCsvModalProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<CsvParseResult | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [dragging, setDragging] = useState(false);
  // NSE symbol check: null while running, then results (or an error message).
  const [checks, setChecks] = useState<Record<string, NseCheck> | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const caps = useMarketCaps();

  useEffect(() => {
    if (!open) return;
    setFileName(null);
    setResult(null);
    setDragging(false);
  }, [open]);

  useEffect(() => {
    setChecks(null);
    setCheckError(null);
    const symbols = result?.rows.flatMap((r) => (r.input ? [r.input.symbol] : [])) ?? [];
    if (!symbols.length) return;
    let cancelled = false;
    checkSymbolsWithNse(symbols)
      .then((c) => !cancelled && setChecks(c))
      .catch((err) => {
        if (cancelled) return;
        setCheckError(err instanceof Error ? err.message : "NSE check failed");
        setChecks({});
      });
    return () => {
      cancelled = true;
    };
  }, [result]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const readFile = async (file: File) => {
    setFileName(file.name);
    if (file.size > MAX_BYTES) {
      setResult({ rows: [], error: "That file is larger than 2 MB. Export only your holdings and try again." });
      return;
    }
    try {
      setResult(await readHoldingsFile(file));
    } catch {
      setResult({ rows: [], error: "Couldn't read that file. Make sure it's a CSV or .xlsx file." });
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void readFile(file);
  };

  const parsed = result?.rows.filter((r) => r.input).map((r) => r.input!) ?? [];
  const invalid = result?.rows.filter((r) => r.error) ?? [];
  const checking = parsed.length > 0 && checks === null;
  const { ready: valid, excluded } = applyNseChecks(parsed, checks ?? {});
  const converted = valid.filter((v) => v.from);
  const existing = new Set(existingSymbols);
  const overlapping = valid.filter((v) => existing.has(v.symbol));
  const capMix = CAP_ORDER.map((cls) => ({ cls, n: valid.filter((v) => capOf(v.symbol, caps).cls === cls).length })).filter(
    (c) => c.n > 0
  );
  const newCount = valid.length - overlapping.length;
  const importCount = checking ? 0 : replaceExisting ? valid.length : newCount;

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal glass form-modal csv-modal" role="dialog" aria-labelledby="csv-title">
        <header className="modal-head">
          <div>
            <h2 id="csv-title" className="modal-title">
              Import holdings
            </h2>
            <p className="modal-sub">Adds paper positions from a CSV or Excel holdings file. Nothing is uploaded anywhere.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={15} strokeWidth={1.7} />
          </button>
        </header>

        <div className="form-body csv-body">
          <button
            type="button"
            className={`csv-drop ${dragging ? "is-dragging" : ""}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <FileUp size={20} strokeWidth={1.6} />
            <span className="csv-drop-title">{fileName ?? "Choose a CSV or Excel file, or drop it here"}</span>
            <span className="csv-drop-sub">
              {fileName ? "Choose a different file" : "Needs Symbol, Quantity and Avg Price columns"}
            </span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void readFile(file);
              e.target.value = "";
            }}
          />

          {result?.error && <div className="error-box">{result.error}</div>}
          {checkError && (
            <div className="error-box">
              Couldn't check symbols with NSE ({checkError}). You can still import them as written.
            </div>
          )}

          {result && !result.error && (
            <>
              <p className="csv-summary">
                {checking ? (
                  <>
                    {parsed.length} stock{parsed.length === 1 ? "" : "s"} found · checking symbols with NSE…
                  </>
                ) : (
                  <>
                    {valid.length} stock{valid.length === 1 ? "" : "s"} ready
                    {overlapping.length > 0 && ` · ${overlapping.length} already in your portfolio`}
                    {converted.length > 0 && ` · ${converted.length} matched to NSE symbols`}
                    {excluded.length > 0 && ` · ${excluded.length} not on NSE`}
                  </>
                )}
                {!checking && capMix.length > 0 && (
                  <span className="csv-capmix">
                    {capMix.map((c) => `${c.n} ${c.cls === "ETF / Fund" ? "ETF / fund" : c.cls.toLowerCase()}`).join(" · ")}
                  </span>
                )}
                {result.columns && (
                  <em>
                    {result.sheet ? `Sheet “${result.sheet}” · ` : ""}Read from “{result.columns.symbol}”, “
                    {result.columns.quantity}” and “{result.columns.avgPrice}”
                  </em>
                )}
              </p>

              {valid.length > 0 && (
                <div className="csv-table scroll-fade-bottom" role="table" aria-label="Positions to import">
                  <div className="csv-row csv-head" role="row">
                    <span>Stock</span>
                    <span>Market cap</span>
                    <span className="ht-num">Qty</span>
                    <span className="ht-num">Avg price</span>
                    <span className="ht-num">Status</span>
                  </div>
                  {valid.map((v) => {
                    const has = existing.has(v.symbol);
                    return (
                      <div key={v.symbol} className="csv-row" role="row">
                        <span className="csv-sym">
                          {v.symbol}
                          {v.from && <em title="Symbol in your file">from {v.from}</em>}
                        </span>
                        <span className="csv-cap">
                          <CapTag cap={capOf(v.symbol, caps)} />
                        </span>
                        <span className="ht-num">{v.quantity.toLocaleString("en-IN")}</span>
                        <span className="ht-num">₹{v.avgPrice.toLocaleString("en-IN")}</span>
                        <span className="ht-num csv-status">
                          {checking ? "…" : has ? (replaceExisting ? "Update" : "Keep") : "New"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {excluded.length > 0 && (
                <details className="csv-skipped" open>
                  <summary>
                    {excluded.length} not imported: not traded on NSE
                  </summary>
                  <ul>
                    {excluded.map((x) => (
                      <li key={x.input.symbol}>
                        {x.input.symbol}: {x.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {invalid.length > 0 && (
                <details className="csv-skipped">
                  <summary>
                    {invalid.length} row{invalid.length === 1 ? "" : "s"} skipped
                  </summary>
                  <ul>
                    {invalid.map((r) => (
                      <li key={r.line}>
                        {result.sheet ? "Row" : "Line"} {r.line}: {r.error}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {overlapping.length > 0 && (
                <label className="csv-check">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                  />
                  Update stocks already in my portfolio with the quantity and price from this file
                </label>
              )}
            </>
          )}
        </div>

        <footer className="form-foot">
          <button type="button" className="pill-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="pill-btn pill-btn-solid"
            disabled={importCount === 0}
            onClick={() => onImport(valid, replaceExisting)}
          >
            {importCount > 0 ? `Import ${importCount} position${importCount === 1 ? "" : "s"}` : "Import"}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
