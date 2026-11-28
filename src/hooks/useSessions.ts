import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessageItem, ChatSession } from "../types/chat";

const STORAGE_KEY = "artha.sessions.v1";
const MAX_SESSIONS = 60;

function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatSession[];
    if (!Array.isArray(parsed)) return [];
    // Never restore a half-finished stream state.
    return parsed.map((s) => ({
      ...s,
      messages: s.messages.map((m) => ({
        ...m,
        isStreaming: false,
        activity: null,
        error:
          m.error ??
          (m.role === "assistant" && !m.content.trim()
            ? "No reply was received for this message."
            : undefined),
      })),
    }));
  } catch {
    return [];
  }
}

function deriveTitle(messages: ChatMessageItem[]): string {
  const first = messages.find((m) => m.role === "user")?.content ?? "New study session";
  const clean = first.replace(/\s+/g, " ").trim();
  return clean.length > 64 ? `${clean.slice(0, 64)}…` : clean;
}

export function useSessions() {
  const [sessions, setSessions] = useState<ChatSession[]>(loadSessions);
  const saveTimer = useRef<number | null>(null);

  // Debounced persistence — streaming produces many updates per second.
  useEffect(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
      } catch {
        /* storage full or unavailable */
      }
    }, 400);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [sessions]);

  const upsertSession = useCallback(
    (id: string, messages: ChatMessageItem[], conversationId: string | null) => {
      setSessions((prev) => {
        const existing = prev.find((s) => s.id === id);
        if (
          existing &&
          existing.messages === messages &&
          existing.conversationId === conversationId
        ) {
          return prev; // nothing changed (e.g. a session was just reopened)
        }
        const next: ChatSession = {
          id,
          title: existing?.title ?? deriveTitle(messages),
          conversationId,
          messages,
          updatedAt: Date.now(),
        };
        const rest = prev.filter((s) => s.id !== id);
        return [next, ...rest].slice(0, MAX_SESSIONS);
      });
    },
    []
  );

  const deleteSession = useCallback((id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
  }, []);

  return { sessions, upsertSession, deleteSession };
}
