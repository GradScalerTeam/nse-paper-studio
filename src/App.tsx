import { useState, useEffect, useRef, useCallback } from "react";
import { PanelRight, ShieldCheck } from "lucide-react";
import { Rail, type PanelView, type MainView } from "./components/Rail";
import { PortfolioView, REPORT_JOB } from "./components/portfolio/PortfolioView";
import { usePortfolio } from "./hooks/usePortfolio";
import { useAgyJobs } from "./hooks/useAnalyzer";
import type { Analysis, Holding, PortfolioReport } from "./types/portfolio";
import { SidePanel } from "./components/SidePanel";
import { ChatMessage } from "./components/ChatMessage";
import { ChatInput } from "./components/ChatInput";
import { Orb } from "./components/Orb";
import { Logo } from "./components/Logo";
import { useAntigravityChat } from "./hooks/useAntigravityChat";
import { useSessions } from "./hooks/useSessions";
import { useTheme } from "./hooks/useTheme";
import { useModels } from "./hooks/useModels";
import { useUsage, groupForModel, tightestRemaining } from "./hooks/useUsage";
import { ModelPicker } from "./components/ModelPicker";
import { UsageModal } from "./components/UsageModal";
import type { ChatSession, McpStatusResponse } from "./types/chat";
import { apiFetch } from "./lib/api";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function createSessionId() {
  return `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [panel, setPanel] = useState<PanelView | null>("history");
  const [view, setView] = useState<MainView>("chat");
  const [mcpStatus, setMcpStatus] = useState<McpStatusResponse | null>(null);
  const [loadingMcp, setLoadingMcp] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [usageOpen, setUsageOpen] = useState(false);
  const models = useModels();
  const usageState = useUsage();

  const {
    messages,
    conversationId,
    isStreaming,
    sendMessage,
    stopStreaming,
    resetChat,
    loadConversation,
  } = useAntigravityChat();

  const { sessions, upsertSession, deleteSession } = useSessions();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const fetchMcpStatus = useCallback(async () => {
    setLoadingMcp(true);
    try {
      const res = await apiFetch("/api/mcp-status");
      if (res.ok) setMcpStatus((await res.json()) as McpStatusResponse);
    } catch {
      setMcpStatus({ connected: false, source: "offline", servers: [] });
    } finally {
      setLoadingMcp(false);
    }
  }, []);

  useEffect(() => {
    fetchMcpStatus();
  }, [fetchMcpStatus]);

  // Keep the current conversation saved in history.
  useEffect(() => {
    if (activeSessionId && messages.length > 0) {
      upsertSession(activeSessionId, messages, conversationId);
    }
  }, [activeSessionId, messages, conversationId, upsertSession]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const { resolved } = models;
  const handleSend = useCallback(
    (text: string) => {
      if (!activeSessionId) setActiveSessionId(createSessionId());
      sendMessage(text, {
        model: resolved?.model,
        effort: resolved?.effort,
        modelLabel: resolved?.label,
      });
    },
    [activeSessionId, sendMessage, resolved]
  );

  // Quota changes after every answer — refresh it when a response finishes.
  const { refresh: refreshUsage } = usageState;
  const wasStreaming = useRef(false);
  useEffect(() => {
    if (wasStreaming.current && !isStreaming) refreshUsage(true);
    wasStreaming.current = isStreaming;
  }, [isStreaming, refreshUsage]);

  // Paper portfolio + analysis
  const portfolio = usePortfolio();
  const { saveAnalysis, saveReport } = portfolio;
  const jobs = useAgyJobs();
  const { start: startJob } = jobs;
  const modelBody = { model: resolved?.model, effort: resolved?.effort };
  const modelLabel = resolved?.label;

  const handleAnalyze = useCallback(
    (h: Holding) =>
      startJob<Analysis>(h.id, {
        url: "/api/analyze",
        body: { symbol: h.symbol, quantity: h.quantity, avgPrice: h.avgPrice, ...modelBody },
        resultEvent: "analysis",
        resultKey: "analysis",
        onResult: (analysis, meta) => {
          saveAnalysis(h.id, {
            analysis,
            createdAt: Date.now(),
            modelLabel,
            durationSeconds: meta.durationSeconds,
            steps: meta.steps,
            quantity: h.quantity,
            avgPrice: h.avgPrice,
          });
          refreshUsage(true);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [startJob, saveAnalysis, refreshUsage, resolved]
  );

  const handleReport = useCallback(
    (holdingsInput: { symbol: string; quantity: number; avgPrice: number; ltp: number | null; weightPct: number }[]) =>
      startJob<PortfolioReport>(REPORT_JOB, {
        url: "/api/portfolio-report",
        body: { holdings: holdingsInput, ...modelBody },
        resultEvent: "report",
        resultKey: "report",
        onResult: (report, meta) => {
          saveReport({
            report,
            createdAt: Date.now(),
            modelLabel,
            durationSeconds: meta.durationSeconds,
            symbols: holdingsInput.map((x) => x.symbol),
          });
          refreshUsage(true);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [startJob, saveReport, refreshUsage, resolved]
  );

  const selectView = useCallback((v: MainView) => {
    setView(v);
    // the portfolio needs the room — tuck the side panel away
    if (v === "portfolio") setPanel(null);
  }, []);

  const activeGroup = usageState.usage
    ? groupForModel(usageState.usage.groups, resolved?.familyLabel)
    : undefined;
  const remaining = tightestRemaining(activeGroup);
  const remainingPct = remaining === null ? null : Math.round(remaining * 100);

  const modelPicker = (
    <ModelPicker
      families={models.families}
      selection={models.selection}
      resolved={resolved}
      onSelect={models.select}
      loading={models.loading}
      error={models.error}
      disabled={isStreaming}
    />
  );

  const handleNewChat = useCallback(() => {
    resetChat();
    setActiveSessionId(null);
    setView("chat");
  }, [resetChat]);

  const handleSelectSession = useCallback(
    (s: ChatSession) => {
      loadConversation(s.messages, s.conversationId);
      setActiveSessionId(s.id);
      setView("chat");
    },
    [loadConversation]
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      deleteSession(id);
      if (id === activeSessionId) handleNewChat();
    },
    [deleteSession, activeSessionId, handleNewChat]
  );

  const togglePanel = (view: PanelView) => setPanel((cur) => (cur === view ? null : view));

  const mcpCount = mcpStatus?.servers.length ?? 0;
  const isEmpty = messages.length === 0;

  return (
    <div className="app">
      <div className="ambient" aria-hidden="true" />

      <Rail
        view={view}
        onSelectView={selectView}
        activePanel={panel}
        onSelectPanel={togglePanel}
        onNewChat={handleNewChat}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenUsage={() => setUsageOpen(true)}
      />

      <main className="stage glass">
        <header className="stage-head">
          <div className="brand-pill">
            <span className="brand-mark">
              <Logo size={20} />
            </span>
            <span className="brand-name">zubi dubi</span>
            <span className="brand-sub">paper studio</span>
          </div>

          <div className="stage-head-right">
            <button
              type="button"
              className="status-pill"
              onClick={() => setPanel("sources")}
              title="Antigravity MCP servers"
            >
              <span className={`status-dot ${mcpCount > 0 ? "online" : "offline"}`} />
              <span>
                {mcpCount} source{mcpCount === 1 ? "" : "s"}
              </span>
            </button>
            <button
              type="button"
              className="status-pill"
              onClick={() => setUsageOpen(true)}
              title={activeGroup ? `${activeGroup.name}: tightest limit remaining` : "Usage"}
            >
              <UsageRing value={remaining} />
              <span>{remainingPct === null ? "Usage" : `${remainingPct}% left`}</span>
            </button>
            <span className="status-pill is-static" title="Educational & paper-trading only">
              <ShieldCheck size={13} strokeWidth={1.7} />
              <span>Paper only</span>
            </span>
            <button
              type="button"
              className="icon-btn icon-btn-lg"
              onClick={() => setPanel((cur) => (cur ? null : "history"))}
              title={panel ? "Hide panel" : "Show panel"}
              aria-label="Toggle side panel"
            >
              <PanelRight size={17} strokeWidth={1.6} />
            </button>
          </div>
        </header>

        {view === "portfolio" ? (
          <PortfolioView
            holdings={portfolio.holdings}
            analyses={portfolio.analyses}
            report={portfolio.report}
            runs={jobs.runs}
            modelPicker={modelPicker}
            onAdd={portfolio.addHolding}
            onImport={portfolio.importHoldings}
            onUpdate={portfolio.updateHolding}
            onDelete={portfolio.deleteHolding}
            onAnalyze={handleAnalyze}
            onReport={handleReport}
            onCancelJob={jobs.cancel}
          />
        ) : isEmpty ? (
          <section className="welcome">
            <Orb size={84} className="welcome-orb" />
            <h1 className="welcome-title">
              {greeting()}.
              <br />
              <span className="welcome-title-dim">What shall we study today?</span>
            </h1>
            <ChatInput
              variant="hero"
              isStreaming={isStreaming}
              onSend={handleSend}
              onStop={stopStreaming}
              accessory={modelPicker}
            />
          </section>
        ) : (
          <>
            <div className="thread scroll-fade">
              <div className="thread-inner">
                {messages.map((msg) => (
                  <ChatMessage key={msg.id} message={msg} />
                ))}
                <div ref={bottomRef} />
              </div>
            </div>
            <ChatInput
              variant="dock"
              isStreaming={isStreaming}
              onSend={handleSend}
              onStop={stopStreaming}
              accessory={modelPicker}
            />
          </>
        )}
      </main>

      <UsageModal
        open={usageOpen}
        onClose={() => setUsageOpen(false)}
        usage={usageState.usage}
        loading={usageState.loading}
        error={usageState.error}
        onRefresh={() => refreshUsage(true)}
        currentFamilyLabel={resolved?.familyLabel}
      />

      {panel && (
        <SidePanel
          view={panel}
          onClose={() => setPanel(null)}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSelectSession={handleSelectSession}
          onDeleteSession={handleDeleteSession}
          onNewChat={handleNewChat}
          mcpStatus={mcpStatus}
          loadingMcp={loadingMcp}
          onRefreshMcp={fetchMcpStatus}
          onSelectPrompt={(p) => {
            setView("chat");
            handleSend(p);
          }}
        />
      )}
    </div>
  );
}

function UsageRing({ value }: { value: number | null }) {
  const r = 6;
  const c = 2 * Math.PI * r;
  const v = value === null ? 0 : Math.max(0, Math.min(1, value));
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" className="usage-ring" aria-hidden="true">
      <circle cx="8" cy="8" r={r} className="usage-ring-track" />
      <circle
        cx="8"
        cy="8"
        r={r}
        className="usage-ring-fill"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - v)}
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
}

export default App;
