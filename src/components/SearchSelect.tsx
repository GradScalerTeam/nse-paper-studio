import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, Search } from "lucide-react";

export interface SearchSelectOption {
  id: string;
  label: string;
  /** muted text under the label, e.g. "3 stocks" */
  sub?: string;
  /** right-aligned figure, e.g. "25.8%" */
  meta?: string;
  /** small leading marker (colour dot, badge…) */
  leading?: ReactNode;
}

interface SearchSelectProps {
  options: SearchSelectOption[];
  value: string | null;
  onChange: (id: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  /** what the list is of, for the empty state: "No sectors match …" */
  noun?: string;
}

/**
 * Pill button that opens a searchable list: search box focused on open,
 * type to filter, arrow keys + Enter to pick, Esc or an outside click to close.
 */
export function SearchSelect({
  options,
  value,
  onChange,
  placeholder = "Select",
  searchPlaceholder = "Search…",
  noun = "items",
}: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === value);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // Clear the search, start on the current option and focus the box on open.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCursor(Math.max(0, options.findIndex((o) => o.id === value)));
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open, options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => `${o.label} ${o.sub ?? ""}`.toLowerCase().includes(q)) : options;
  }, [options, query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(filtered.length - 1, c + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(0, c - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[cursor]) pick(filtered[cursor].id);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="ss" ref={ref}>
      <button
        type="button"
        className={`ss-trigger ${open ? "is-open" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {current?.leading}
        <span className="ss-trigger-label">{current?.label ?? placeholder}</span>
        {current?.meta && <span className="ss-trigger-meta">{current.meta}</span>}
        <ChevronDown size={15} strokeWidth={2} className="ss-chevron" />
      </button>

      {open && (
        <div className="ss-pop" role="dialog">
          <label className="ss-search">
            <Search size={14} strokeWidth={1.8} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onKeyDown={onKey}
              placeholder={searchPlaceholder}
              spellCheck={false}
            />
          </label>
          <div className="ss-list" role="listbox" ref={listRef}>
            {filtered.length === 0 ? (
              <div className="ss-empty">
                No {noun} match “{query}”.
              </div>
            ) : (
              filtered.map((o, i) => (
                <button
                  key={o.id}
                  type="button"
                  role="option"
                  data-index={i}
                  aria-selected={o.id === value}
                  className={`ss-option ${o.id === value ? "is-selected" : ""} ${i === cursor ? "is-cursor" : ""}`}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => pick(o.id)}
                >
                  {o.leading}
                  <span className="ss-option-text">
                    <span>{o.label}</span>
                    {o.sub && <em>{o.sub}</em>}
                  </span>
                  {o.meta && <span className="ss-option-meta">{o.meta}</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
