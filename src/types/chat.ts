export interface McpServerInfo {
  name: string;
  type: string;
  status: string;
  target: string;
}

export interface McpStatusResponse {
  connected: boolean;
  source: string;
  warning?: string;
  servers: McpServerInfo[];
}

export interface ChatSession {
  id: string;
  title: string;
  conversationId: string | null;
  messages: ChatMessageItem[];
  updatedAt: number;
}

export type StepStatus = "running" | "done" | "error";

/** One agent step (tool call, command, thinking…) streamed from the bridge. */
export interface ToolStep {
  id: string;
  type: string;
  kind: "tool" | "thinking";
  label: string;
  detail?: string;
  args?: string;
  status: StepStatus;
  startedAt: number;
  endedAt?: number;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  activity?: string | null;
  isStreaming?: boolean;
  error?: string;
  steps?: ToolStep[];
  /** e.g. "Gemini 4 Hydrogen · Medium" */
  modelLabel?: string;
  startedAt?: number;
  durationSeconds?: number;
}

/* ---------- Models ---------- */

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface ModelFamily {
  key: string;
  label: string;
  vendor: string;
  /** "variant": effort picks a different model ID; "flag": passed as --effort */
  effortMode: "variant" | "flag";
  efforts: Effort[];
  variants: { effort: Effort; modelId: string; displayName: string }[];
  modelId: string | null;
}

export interface ModelsResponse {
  families: ModelFamily[];
  defaultSelection: { family: string; effort: Effort | null } | null;
}

export interface ModelSelection {
  family: string;
  /** null = let the CLI decide (flag-mode models only) */
  effort: Effort | null;
}

/* ---------- Usage ---------- */

export interface UsageBucket {
  id: string;
  name: string;
  window: string;
  description: string;
  remainingFraction: number | null;
  resetTime: string | null;
}

export interface UsageGroup {
  name: string;
  description: string;
  buckets: UsageBucket[];
}

export interface UsageResponse {
  description: string;
  groups: UsageGroup[];
  fetchedAt: string;
}
