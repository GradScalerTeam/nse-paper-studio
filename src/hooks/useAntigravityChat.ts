import { useState, useCallback, useRef } from "react";
import type { ChatMessageItem } from "../types/chat";
import { applyStep, finishSteps, type StepPayload } from "../lib/steps";
import { apiFetch } from "../lib/api";

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export interface SendOptions {
  model?: string;
  effort?: string;
  modelLabel?: string;
}

export function useAntigravityChat() {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const resetChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages([]);
    setConversationId(null);
    setIsStreaming(false);
  }, []);

  const loadConversation = useCallback(
    (nextMessages: ChatMessageItem[], nextConversationId: string | null) => {
      abortRef.current?.abort();
      abortRef.current = null;
      setIsStreaming(false);
      setMessages(nextMessages);
      setConversationId(nextConversationId);
    },
    []
  );

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((m) =>
        m.isStreaming
          ? { ...m, isStreaming: false, activity: null, steps: finishSteps(m.steps) }
          : m
      )
    );
  }, []);

  const sendMessage = useCallback(
    async (text: string, options: SendOptions = {}) => {
      const trimmed = text.trim();
      if (!trimmed || isStreaming) return;

      const userMsg: ChatMessageItem = {
        id: createId(),
        role: "user",
        content: trimmed,
        timestamp: nowTime(),
      };

      const assistantId = createId();
      const startedAt = Date.now();
      const assistantMsg: ChatMessageItem = {
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: nowTime(),
        activity: "Connecting to Antigravity…",
        isStreaming: true,
        steps: [],
        modelLabel: options.modelLabel,
        startedAt,
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      const patch = (fn: (m: ChatMessageItem) => ChatMessageItem) =>
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? fn(m) : m)));

      try {
        const res = await apiFetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            conversationId,
            model: options.model,
            effort: options.effort,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`Bridge returned HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handleEventBlock = (block: string) => {
          let eventName = "message";
          let dataRaw = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataRaw += line.slice(5).trim();
          }
          if (!dataRaw) return;

          let payload: Record<string, unknown>;
          try {
            payload = JSON.parse(dataRaw);
          } catch {
            return;
          }

          if (eventName === "init" && typeof payload.conversationId === "string") {
            setConversationId(payload.conversationId);
          } else if (eventName === "step" && typeof payload.id === "string") {
            const step = payload as unknown as StepPayload;
            patch((m) => ({ ...m, activity: null, steps: applyStep(m.steps, step) }));
          } else if (eventName === "activity") {
            // older bridge versions
            const stepType = String(payload.stepType || "working");
            patch((m) => ({ ...m, activity: `Running ${stepType.replace(/_/g, " ")}…` }));
          } else if (eventName === "delta" && typeof payload.text === "string") {
            const delta = payload.text;
            patch((m) => ({ ...m, content: m.content + delta, activity: null }));
          } else if (eventName === "error") {
            const errMsg = String(payload.message || "Unknown Antigravity error");
            patch((m) => ({
              ...m,
              error: errMsg,
              activity: null,
              isStreaming: false,
              steps: finishSteps(m.steps),
            }));
          } else if (eventName === "done") {
            if (typeof payload.conversationId === "string") {
              setConversationId(payload.conversationId);
            }
            const secs =
              typeof payload.durationSeconds === "number"
                ? payload.durationSeconds
                : (Date.now() - startedAt) / 1000;
            patch((m) => ({
              ...m,
              activity: null,
              isStreaming: false,
              steps: finishSteps(m.steps),
              durationSeconds: secs,
              // Never leave a silent, empty reply.
              error:
                m.error ??
                (m.content.trim()
                  ? undefined
                  : "Antigravity finished without sending a reply. Try again, or pick a different model."),
            }));
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() || "";
          for (const block of blocks) handleEventBlock(block);
        }

        // Stream closed without a done event — make sure nothing keeps spinning.
        patch((m) =>
          m.isStreaming
            ? {
                ...m,
                isStreaming: false,
                activity: null,
                steps: finishSteps(m.steps),
                error:
                  m.error ??
                  (m.content.trim() ? undefined : "The connection closed before any reply arrived."),
              }
            : m
        );
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          patch((m) => ({
            ...m,
            error:
              err instanceof Error ? err.message : "Could not reach local Antigravity bridge.",
            activity: null,
            isStreaming: false,
            steps: finishSteps(m.steps),
          }));
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [conversationId, isStreaming]
  );

  return {
    messages,
    conversationId,
    isStreaming,
    sendMessage,
    stopStreaming,
    resetChat,
    loadConversation,
  };
}
