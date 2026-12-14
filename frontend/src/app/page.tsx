"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Moon, PanelLeft, SquarePen, Sun, Zap } from "lucide-react";
import { Composer } from "@/components/Composer";
import { MessageList } from "@/components/MessageList";
import { Sidebar } from "@/components/Sidebar";
import type { Message, SessionStatus, SessionSummary } from "@/lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type GpuState = "sleeping" | "waking" | "warm" | "unknown";

function ModelStatusTag({ gpuState }: { gpuState: GpuState }) {
  const meta: Record<GpuState, { label: string; icon: React.ReactNode }> = {
    sleeping: {
      label: "GPU sleeping (scaled to zero — first reply takes ~30–60s)",
      icon: <Moon size={11.5} strokeWidth={1.7} className="text-[var(--ink-faint)]" />,
    },
    waking: {
      label: "GPU waking up from cold start",
      icon: (
        <Sun
          size={11.5}
          strokeWidth={1.7}
          className="animate-subtle-pulse text-amber-600"
        />
      ),
    },
    warm: {
      label: "GPU awake and ready",
      icon: <Zap size={11.5} strokeWidth={1.7} className="text-emerald-600" />,
    },
    unknown: {
      label: "Checking GPU status",
      icon: null,
    },
  };

  const { label, icon } = meta[gpuState];

  return (
    <span
      title={label}
      className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-[var(--ink-muted)]"
    >
      <span>qwen3-8b</span>
      {icon}
    </span>
  );
}

export default function ChatPage() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<SessionStatus>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [queuedMessages, setQueuedMessages] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [gpuState, setGpuState] = useState<GpuState>("unknown");

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const refreshGpuStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/inference/status`);
      if (!res.ok) return;
      const data = await res.json();
      setGpuState(data.state ?? "unknown");
    } catch {
      setGpuState("unknown");
    }
  }, []);

  useEffect(() => {
    refreshGpuStatus();
    const id = setInterval(refreshGpuStatus, 15_000);
    return () => clearInterval(id);
  }, [refreshGpuStatus]);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/sessions`);
      if (!res.ok) return undefined;
      const list: SessionSummary[] = await res.json();
      setSessions(list);
      return list;
    } catch {
      return undefined;
    }
  }, []);

  const startDraft = useCallback(() => {
    setError(null);
    setSessionId(null);
    setMessages([]);
    setStreamingText("");
    setQueuedMessages([]);
    setStatus("idle");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, []);

  const selectSession = useCallback(
    (id: string) => {
      if (id === sessionId) return;
      setError(null);
      setStreamingText("");
      setMessages([]);
      setQueuedMessages([]);
      setStatus("idle");
      setSessionId(id);
    },
    [sessionId]
  );

  useEffect(() => {
    (async () => {
      const existing = await refreshSessions();
      if (existing && existing.length > 0) {
        setSessionId(existing[0].id);
      }
    })();
  }, [refreshSessions]);

  useEffect(() => {
    if (!sessionId) return;

    const events = new EventSource(`${API_URL}/sessions/${sessionId}/events`);

    events.onmessage = (e) => {
      const event = JSON.parse(e.data);

      switch (event.type) {
        case "snapshot":
          setMessages(event.messages ?? []);
          setQueuedMessages(event.queued_messages ?? []);
          setStatus(event.status ?? "idle");
          break;
        case "status":
          setStatus(event.status);
          refreshSessions();
          break;
        case "message_queued":
          setQueuedMessages(event.queued_messages ?? []);
          break;
        case "turn_started":
          setError(null);
          setStreamingText("");
          setQueuedMessages(event.queued_messages ?? []);
          if (Array.isArray(event.messages)) {
            setMessages(event.messages);
          } else if (event.message) {
            setMessages((prev) => [...prev, event.message]);
          }
          refreshSessions();
          break;
        case "text_delta":
          setStreamingText((prev) => prev + event.delta);
          break;
        case "turn_done":
          setStreamingText("");
          if (Array.isArray(event.messages)) {
            setMessages(event.messages);
          } else if (event.message) {
            setMessages((prev) => [...prev, event.message]);
          }
          refreshSessions();
          break;
        case "error":
          setStreamingText("");
          setError(event.error);
          break;
      }
    };

    events.onerror = () => {
      setError(`Reconnecting to ${API_URL}...`);
    };

    return () => events.close();
  }, [sessionId, refreshSessions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText, queuedMessages]);

  const submitMessage = useCallback(async () => {
    const content = input.trim();
    if (!content) return;

    setInput("");
    setError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    try {
      let activeId = sessionId;
      if (!activeId) {
        const created = await fetch(`${API_URL}/sessions`, { method: "POST" });
        if (!created.ok) {
          throw new Error(`Failed to create session (${created.status})`);
        }
        const data = await created.json();
        activeId = data.id;
        setSessionId(activeId);
      }

      const res = await fetch(`${API_URL}/sessions/${activeId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error(`Send failed (${res.status})`);
      await refreshSessions();
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Is the FastAPI backend running on ${API_URL}?`
          : "Failed to send message"
      );
    }
  }, [input, sessionId, refreshSessions]);

  async function sendControl(action: "pause" | "resume" | "cancel") {
    if (!sessionId) return;
    await fetch(`${API_URL}/sessions/${sessionId}/${action}`, {
      method: "POST",
    });
  }

  const activeSession = sessions.find((s) => s.id === sessionId);
  const isEmpty = messages.length === 0 && !streamingText && status === "idle";

  return (
    <div className="flex h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <Sidebar
        open={sidebarOpen}
        sessions={sessions}
        activeSessionId={sessionId}
        onSelect={selectSession}
        onNewChat={startDraft}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Quiet top bar */}
        <header className="flex h-11 shrink-0 items-center justify-between px-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
              aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] active:scale-[0.97]"
            >
              <PanelLeft size={14.5} strokeWidth={1.6} />
            </button>

            {!sidebarOpen && (
              <button
                type="button"
                onClick={startDraft}
                title="New thread"
                aria-label="New thread"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] active:scale-[0.97]"
              >
                <SquarePen size={14} strokeWidth={1.6} />
              </button>
            )}

            {activeSession && (
              <span className="ml-1 truncate text-[13px] text-[var(--ink-secondary)]">
                {activeSession.title}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 pr-2">
            {status !== "idle" && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-[var(--ink-muted)]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status === "running"
                      ? "animate-subtle-pulse bg-[var(--ink-secondary)]"
                      : "bg-amber-600"
                  }`}
                />
                {status === "running" ? "running" : "paused"}
              </span>
            )}
            {!isEmpty && <ModelStatusTag gpuState={gpuState} />}
          </div>
        </header>

        {isEmpty ? (
          <main className="flex flex-1 flex-col items-center justify-center px-6 pb-20">
            <div className="w-full max-w-[640px]">
              <div className="mb-4 flex items-baseline justify-between px-0.5">
                <h1 className="text-[17px] font-medium tracking-[-0.02em] text-[var(--ink-primary)]">
                  New thread
                </h1>
                <ModelStatusTag gpuState={gpuState} />
              </div>

              <Composer
                input={input}
                onChange={setInput}
                onSubmit={submitMessage}
                onControl={sendControl}
                status={status}
                queuedMessages={queuedMessages}
                textareaRef={textareaRef}
              />

              {error && (
                <div className="mt-3 rounded-[4px] border border-red-200/80 bg-red-50/70 px-3 py-2 text-[12.5px] text-red-800">
                  {error}
                </div>
              )}
            </div>
          </main>
        ) : (
          <>
            <main className="flex-1 overflow-y-auto">
              <div className="mx-auto max-w-[660px] px-6 pt-4 pb-8">
                <MessageList
                  messages={messages}
                  streamingText={streamingText}
                  status={status}
                  error={error}
                />
                <div ref={bottomRef} className="h-4" />
              </div>
            </main>

            <div className="shrink-0 px-6 pt-2 pb-4">
              <div className="mx-auto max-w-[660px]">
                <Composer
                  input={input}
                  onChange={setInput}
                  onSubmit={submitMessage}
                  onControl={sendControl}
                  status={status}
                  queuedMessages={queuedMessages}
                  textareaRef={textareaRef}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
