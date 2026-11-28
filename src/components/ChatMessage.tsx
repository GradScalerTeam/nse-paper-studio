import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertCircle } from "lucide-react";
import type { ChatMessageItem } from "../types/chat";
import { Orb } from "./Orb";
import { ToolSteps } from "./ToolSteps";
import { ChatChart } from "./ChatChart";
import { createContext, useContext, type ReactNode } from "react";
import type { Components } from "react-markdown";

const StreamingContext = createContext(false);

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: { className?: unknown };
  children?: HastNode[];
}

/** ```chart blocks become live charts; everything else renders as normal markdown. */
function Pre({ node, children }: { node?: HastNode; children?: ReactNode }) {
  const streaming = useContext(StreamingContext);
  const code = node?.children?.[0];
  const classes = code?.properties?.className;
  if (code?.tagName === "code" && Array.isArray(classes) && classes.includes("language-chart")) {
    const text = (code.children ?? []).map((c) => (c.type === "text" ? c.value ?? "" : "")).join("");
    return <ChatChart raw={text} streaming={streaming} />;
  }
  return <pre>{children}</pre>;
}

// Defined once at module level so charts keep their state while text streams in.
const MARKDOWN_COMPONENTS: Components = {
  table: ({ children }) => (
    <div className="table-wrap">
      <table>{children}</table>
    </div>
  ),
  pre: Pre as Components["pre"],
};

interface ChatMessageProps {
  message: ChatMessageItem;
}

export function ChatMessage({ message }: ChatMessageProps) {
  if (message.role === "user") {
    return (
      <article className="msg msg-user">
        <div className="user-bubble">{message.content}</div>
        <span className="msg-time">{message.timestamp}</span>
      </article>
    );
  }

  const hasSteps = Boolean(message.steps && message.steps.length > 0);
  const thinking = Boolean(message.isStreaming && !message.content && !hasSteps);

  return (
    <article className="msg msg-assistant">
      <div className="msg-head">
        <Orb size={22} active={message.isStreaming} />
        <span className="msg-author">Zubi Dubi</span>
        {message.modelLabel && <span className="msg-model">{message.modelLabel}</span>}
        <span className="msg-time">{message.timestamp}</span>
      </div>

      <div className="assistant-body">
        {message.activity && (
          <div className="activity">
            <span className="shimmer-text">{message.activity}</span>
          </div>
        )}

        {!message.activity && thinking && (
          <div className="activity">
            <span className="shimmer-text">Thinking…</span>
          </div>
        )}

        <ToolSteps
          steps={message.steps}
          streaming={Boolean(message.isStreaming)}
          hasContent={Boolean(message.content)}
          durationSeconds={message.durationSeconds}
        />

        {message.error ? (
          <div className="error-box">
            <AlertCircle size={15} strokeWidth={1.8} />
            <span>{message.error}</span>
          </div>
        ) : message.content ? (
          <div className="prose">
            <StreamingContext.Provider value={Boolean(message.isStreaming)}>
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
                {message.content}
              </ReactMarkdown>
            </StreamingContext.Provider>
            {message.isStreaming && <span className="caret" aria-hidden="true" />}
          </div>
        ) : null}
      </div>
    </article>
  );
}
