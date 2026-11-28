import {
  Plus,
  MessageCircle,
  BriefcaseBusiness,
  History,
  Database,
  BookOpen,
  Sun,
  Moon,
  Gauge,
  type LucideIcon,
} from "lucide-react";
import type { Theme } from "../hooks/useTheme";

export type PanelView = "history" | "sources" | "library";
export type MainView = "chat" | "portfolio";

interface RailProps {
  view: MainView;
  onSelectView: (view: MainView) => void;
  activePanel: PanelView | null;
  onSelectPanel: (view: PanelView) => void;
  onNewChat: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  onOpenUsage: () => void;
}

const VIEWS: { view: MainView; label: string; icon: LucideIcon }[] = [
  { view: "chat", label: "Chat", icon: MessageCircle },
  { view: "portfolio", label: "Paper portfolio", icon: BriefcaseBusiness },
];

const PANELS: { view: PanelView; label: string; icon: LucideIcon }[] = [
  { view: "history", label: "History", icon: History },
  { view: "library", label: "Study library", icon: BookOpen },
  { view: "sources", label: "Data sources", icon: Database },
];

export function Rail({
  view,
  onSelectView,
  activePanel,
  onSelectPanel,
  onNewChat,
  theme,
  onToggleTheme,
  onOpenUsage,
}: RailProps) {
  return (
    <nav className="rail" aria-label="Primary">
      <div className="rail-group">
        <button
          type="button"
          className="rail-btn rail-btn-primary"
          onClick={onNewChat}
          title="New chat"
          aria-label="New chat"
        >
          <Plus size={18} strokeWidth={1.8} />
        </button>

        <span className="rail-sep" />

        {VIEWS.map(({ view: v, label, icon: Icon }) => (
          <button
            key={v}
            type="button"
            className={`rail-btn ${view === v ? "is-active" : ""}`}
            onClick={() => onSelectView(v)}
            title={label}
            aria-label={label}
            aria-current={view === v ? "page" : undefined}
          >
            <Icon size={17} strokeWidth={1.6} />
          </button>
        ))}

        <span className="rail-sep" />

        {PANELS.map(({ view: p, label, icon: Icon }) => (
          <button
            key={p}
            type="button"
            className={`rail-btn rail-btn-quiet ${activePanel === p ? "is-active" : ""}`}
            onClick={() => onSelectPanel(p)}
            title={label}
            aria-label={label}
            aria-pressed={activePanel === p}
          >
            <Icon size={16} strokeWidth={1.6} />
          </button>
        ))}
      </div>

      <div className="rail-group">
        <button
          type="button"
          className="rail-btn"
          onClick={onOpenUsage}
          title="Usage"
          aria-label="Usage"
        >
          <Gauge size={17} strokeWidth={1.6} />
        </button>
        <button
          type="button"
          className="rail-btn"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Switch to light" : "Switch to dark"}
          aria-label="Toggle theme"
        >
          {theme === "dark" ? <Sun size={17} strokeWidth={1.6} /> : <Moon size={17} strokeWidth={1.6} />}
        </button>
      </div>
    </nav>
  );
}
