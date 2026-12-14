"use client";

import {
  FormEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import ReactMarkdown from "react-markdown";
import { ThinkingBlock } from "@/components/ThinkingBlock";
import { parseThinking } from "@/lib/parseThinking";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type SessionStatus = "idle" | "running" | "paused";

type SessionSummary = {
  id: string;
  title: string;
  status: SessionStatus;
  created_at: number;
  message_count: number;
};

function AssistantTurn({
  raw,
  streaming = false,
}: {
  raw: string;
  streaming?: boolean;
}) {
  const { thinking, answer, isThinking, lastThinkingLine } = parseThinking(
    raw,
    streaming
  );

  return (
    <div className="py-1">
      <ThinkingBlock
        thinking={thinking}
        lastLine={lastThinkingLine}
        isThinking={isThinking}
      />
      {answer && (
        <div className="assistant-prose">
          <ReactMarkdown>{answer}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}

export default function ChatPage() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<SessionStatus>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [queuedMessages, setQueuedMessages] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
    textareaRef.current?.focus();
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
          setMessages((prev) => [...prev, event.message]);
          refreshSessions();
          break;
        case "text_delta":
          setStreamingText((prev) => prev + event.delta);
          break;
        case "turn_done":
          setStreamingText("");
          if (event.message) {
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

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submitMessage();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  }

  async function sendControl(action: "pause" | "resume" | "cancel") {
    if (!sessionId) return;
    await fetch(`${API_URL}/sessions/${sessionId}/${action}`, {
      method: "POST",
    });
  }

  const isActive = status === "running" || status === "paused";
  const isEmpty = messages.length === 0 && !streamingText;

  return (
    <div className="flex h-screen bg-[#FAF9F7] text-stone-900">
      {/* Flat left sidebar */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-stone-200 bg-[#F5F4F1]">
        <div className="flex h-12 items-center justify-between border-b border-stone-200 px-3.5">
          <span className="text-[13px] font-medium tracking-[-0.01em] text-stone-900">
            Managed Agent
          </span>
          <button
            type="button"
            onClick={startDraft}
            className="rounded-[2px] px-2 py-1 text-[12px] font-medium text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-900"
          >
            + New
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2">
          {sessions.length === 0 ? (
            <p className="px-2 py-3 text-[12px] text-stone-400">
              No chats yet
            </p>
          ) : (
            <ul className="space-y-0.5">
              {sessions.map((s) => {
                const selected = s.id === sessionId;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => selectSession(s.id)}
                      className={`flex w-full items-center justify-between rounded-[2px] px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                        selected
                          ? "bg-stone-200/80 font-medium text-stone-900"
                          : "text-stone-600 hover:bg-stone-200/40 hover:text-stone-900"
                      }`}
                    >
                      <span className="truncate">{s.title}</span>
                      {s.status === "running" && (
                        <span className="ml-2 h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-stone-600" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>
      </aside>

      {/* Main chat pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Flat top bar */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-stone-200 px-6">
          <span className="truncate text-[13px] text-stone-500">
            {sessions.find((s) => s.id === sessionId)?.title ?? "New chat"}
          </span>
          {status !== "idle" && (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-stone-500">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status === "running"
                    ? "animate-pulse bg-stone-700"
                    : "bg-amber-500"
                }`}
              />
              {status === "running" ? "Responding" : "Paused"}
            </span>
          )}
        </header>

        {/* Conversation stream */}
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[680px] px-6 py-8">
            {isEmpty ? (
              <div className="flex min-h-[55vh] flex-col items-center justify-center text-center">
                <h2 className="text-xl font-medium tracking-[-0.02em] text-stone-900">
                  What can I help with?
                </h2>
                <p className="mt-1.5 max-w-sm text-[13px] text-stone-500">
                  Self-hosted Qwen3-8B. Send a message, queue follow-ups
                  mid-response, or pause at any time.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-stone-200/70">
                {messages.map((msg, i) => (
                  <div key={i} className="py-5 first:pt-0">
                    {msg.role === "user" ? (
                      <div>
                        <div className="mb-1 text-[11px] font-medium tracking-wide text-stone-400 uppercase">
                          You
                        </div>
                        <div className="text-[15px] leading-relaxed whitespace-pre-wrap text-stone-900">
                          {msg.content}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="mb-1 text-[11px] font-medium tracking-wide text-stone-400 uppercase">
                          Assistant
                        </div>
                        <AssistantTurn raw={msg.content} />
                      </div>
                    )}
                  </div>
                ))}

                {streamingText && (
                  <div className="py-5">
                    <div className="mb-1 text-[11px] font-medium tracking-wide text-stone-400 uppercase">
                      Assistant
                    </div>
                    <AssistantTurn raw={streamingText} streaming />
                  </div>
                )}

                {status === "running" && !streamingText && (
                  <div className="flex items-center gap-2 py-5 text-[13px] text-stone-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-stone-400" />
                    <span>Starting turn...</span>
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-[2px] border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
                {error}
              </div>
            )}

            <div ref={bottomRef} className="h-4" />
          </div>
        </main>

        {/* Sharp, minimal bottom composer */}
        <div className="shrink-0 border-t border-stone-200 bg-[#FAF9F7] px-6 py-3">
          <div className="mx-auto max-w-[680px]">
            {queuedMessages.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px] text-stone-500">
                <span className="font-medium text-stone-400">Queued:</span>
                {queuedMessages.map((q, idx) => (
                  <span
                    key={idx}
                    className="max-w-xs truncate rounded-[2px] border border-stone-200 bg-white px-2 py-0.5 text-stone-600"
                  >
                    {q}
                  </span>
                ))}
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="flex items-end gap-2 rounded-[2px] border border-stone-300 bg-white px-3 py-2 focus-within:border-stone-600"
            >
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  status === "idle"
                    ? "Message..."
                    : "Queue a follow-up..."
                }
                className="block flex-1 resize-none bg-transparent py-0.5 text-[14px] leading-relaxed text-stone-900 placeholder-stone-400 focus:outline-none"
              />

              <div className="flex shrink-0 items-center gap-1">
                {status === "running" && (
                  <button
                    type="button"
                    title="Pause"
                    aria-label="Pause"
                    onClick={() => sendControl("pause")}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
                  >
                    <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="currentColor">
                      <rect x="4" y="3" width="2.5" height="10" />
                      <rect x="9.5" y="3" width="2.5" height="10" />
                    </svg>
                  </button>
                )}
                {status === "paused" && (
                  <button
                    type="button"
                    title="Resume"
                    aria-label="Resume"
                    onClick={() => sendControl("resume")}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] bg-amber-50 text-amber-700 transition-colors hover:bg-amber-100"
                  >
                    <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="currentColor">
                      <path d="M5 3.5L12.5 8L5 12.5V3.5Z" />
                    </svg>
                  </button>
                )}
                {isActive && (
                  <button
                    type="button"
                    title="Stop"
                    aria-label="Stop"
                    onClick={() => sendControl("cancel")}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <svg className="h-3 w-3" viewBox="0 0 16 16" fill="currentColor">
                      <rect x="3" y="3" width="10" height="10" />
                    </svg>
                  </button>
                )}
                <button
                  type="submit"
                  title={status === "idle" ? "Send" : "Queue message"}
                  aria-label={status === "idle" ? "Send" : "Queue message"}
                  disabled={!input.trim()}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] bg-stone-900 text-white transition-colors hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400"
                >
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path
                      d="M8 12.5V3.5M8 3.5L4 7.5M8 3.5L12 7.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
