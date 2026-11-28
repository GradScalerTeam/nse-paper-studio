import { Plus, RefreshCw, MessageCircle, Trash2, ArrowUpRight, X } from "lucide-react";
import type { ChatSession, McpStatusResponse } from "../types/chat";
import type { PanelView } from "./Rail";
import { STUDY_PROMPTS } from "../data/prompts";

interface SidePanelProps {
  view: PanelView;
  onClose: () => void;
  // history
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (session: ChatSession) => void;
  onDeleteSession: (id: string) => void;
  onNewChat: () => void;
  // sources
  mcpStatus: McpStatusResponse | null;
  loadingMcp: boolean;
  onRefreshMcp: () => void;
  // library
  onSelectPrompt: (prompt: string) => void;
}

const TITLES: Record<PanelView, string> = {
  history: "History",
  library: "Study Library",
  sources: "Data Sources",
};

function groupLabel(ts: number): string {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const diffDays = Math.floor((startOfToday.getTime() - ts) / 86_400_000) + 1;
  if (ts >= startOfToday.getTime()) return "Today";
  if (diffDays <= 1) return "Yesterday";
  if (diffDays <= 7) return "Previous 7 Days";
  if (diffDays <= 30) return "Previous 30 Days";
  return "Older";
}

function groupSessions(sessions: ChatSession[]) {
  const groups: { label: string; items: ChatSession[] }[] = [];
  for (const s of sessions) {
    const label = groupLabel(s.updatedAt);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(s);
    else groups.push({ label, items: [s] });
  }
  return groups;
}

export function SidePanel(props: SidePanelProps) {
  const { view, onClose } = props;

  return (
    <aside className="side-panel glass" aria-label={TITLES[view]}>
      <header className="panel-head">
        <h2 className="panel-title">{TITLES[view]}</h2>
        <div className="panel-actions">
          {view === "history" && (
            <button type="button" className="pill-btn pill-btn-solid" onClick={props.onNewChat}>
              <Plus size={14} strokeWidth={2} />
              <span>New Chat</span>
            </button>
          )}
          {view === "sources" && (
            <button
              type="button"
              className="icon-btn"
              onClick={props.onRefreshMcp}
              disabled={props.loadingMcp}
              title="Refresh"
              aria-label="Refresh data sources"
            >
              <RefreshCw size={15} strokeWidth={1.7} className={props.loadingMcp ? "spin" : ""} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Close panel"
            aria-label="Close panel"
          >
            <X size={15} strokeWidth={1.7} />
          </button>
        </div>
      </header>

      <div className="panel-body scroll-fade">
        {view === "history" && <HistoryView {...props} />}
        {view === "library" && <LibraryView onSelectPrompt={props.onSelectPrompt} />}
        {view === "sources" && <SourcesView {...props} />}
      </div>
    </aside>
  );
}

function HistoryView({
  sessions,
  activeSessionId,
  onSelectSession,
  onDeleteSession,
}: SidePanelProps) {
  if (sessions.length === 0) {
    return (
      <div className="panel-empty">
        <MessageCircle size={20} strokeWidth={1.4} />
        <p>Your study sessions will appear here.</p>
      </div>
    );
  }

  return (
    <>
      {groupSessions(sessions).map((group) => (
        <section key={group.label} className="panel-group">
          <h3 className="panel-group-label">{group.label}</h3>
          <div className="panel-list">
            {group.items.map((s) => (
              <div
                key={s.id}
                className={`list-card ${s.id === activeSessionId ? "is-active" : ""}`}
              >
                <button
                  type="button"
                  className="list-card-main"
                  onClick={() => onSelectSession(s)}
                  title={s.title}
                >
                  <span className="list-card-icon">
                    <MessageCircle size={14} strokeWidth={1.6} />
                  </span>
                  <span className="list-card-text">{s.title}</span>
                </button>
                <button
                  type="button"
                  className="list-card-delete"
                  onClick={() => onDeleteSession(s.id)}
                  title="Delete"
                  aria-label={`Delete "${s.title}"`}
                >
                  <Trash2 size={13} strokeWidth={1.6} />
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function LibraryView({ onSelectPrompt }: { onSelectPrompt: (p: string) => void }) {
  return (
    <div className="panel-list">
      {STUDY_PROMPTS.map((p) => (
        <button
          key={p.label}
          type="button"
          className="list-card prompt-card"
          onClick={() => onSelectPrompt(p.prompt)}
        >
          <span className="prompt-card-text">
            <span className="prompt-card-title">{p.label}</span>
            <span className="prompt-card-hint">{p.hint}</span>
          </span>
          <ArrowUpRight size={15} strokeWidth={1.6} className="prompt-card-arrow" />
        </button>
      ))}
    </div>
  );
}

function SourcesView({ mcpStatus, loadingMcp }: SidePanelProps) {
  return (
    <>
      <div className="panel-list">
        {mcpStatus?.servers.length ? (
          mcpStatus.servers.map((srv) => (
            <div key={srv.name} className="list-card source-card">
              <div className="source-top">
                <span className="source-name">
                  <span className="status-dot online" />
                  {srv.name}
                </span>
                <span className="tag">{srv.status}</span>
              </div>
              <div className="source-target" title={srv.target}>
                {srv.target}
              </div>
            </div>
          ))
        ) : (
          <div className="panel-empty">
            <p>{loadingMcp ? "Checking Antigravity MCPs…" : "No MCP servers detected."}</p>
          </div>
        )}
      </div>

      {mcpStatus?.warning && <p className="panel-note">{mcpStatus.warning}</p>}

      <p className="panel-note">
        Connected through the local Antigravity CLI. All insights are simulated for learning
        and paper trading only.
      </p>
    </>
  );
}
