"use client";

import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { ThinkingBlock } from "@/components/ThinkingBlock";
import { parseThinking } from "@/lib/parseThinking";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type SessionStatus = "idle" | "running" | "paused";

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
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<SessionStatus>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [queuedMessages, setQueuedMessages] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const startNewSession = useCallback(async () => {
    setError(null);
    setMessages([]);
    setStreamingText("");
    setQueuedMessages([]);
    setStatus("idle");

    try {
      const res = await fetch(`${API_URL}/sessions`, { method: "POST" });
      if (!res.ok) throw new Error(`Failed to create session (${res.status})`);
      const data = await res.json();
      setSessionId(data.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Is the FastAPI backend running on ${API_URL}?`
          : "Could not connect to backend."
      );
    }
  }, []);

  useEffect(() => {
    startNewSession();
  }, [startNewSession]);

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
          break;
        case "message_queued":
          setQueuedMessages(event.queued_messages ?? []);
          break;
        case "turn_started":
          setError(null);
          setStreamingText("");
          setQueuedMessages(event.queued_messages ?? []);
          setMessages((prev) => [...prev, event.message]);
          break;
        case "text_delta":
          setStreamingText((prev) => prev + event.delta);
          break;
        case "turn_done":
          setStreamingText("");
          if (event.message) {
            setMessages((prev) => [...prev, event.message]);
          }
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
  }, [sessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText, queuedMessages]);

  const submitMessage = useCallback(async () => {
    const content = input.trim();
    if (!content || !sessionId) return;

    setInput("");
    setError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    try {
      const res = await fetch(`${API_URL}/sessions/${sessionId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error(`Send failed (${res.status})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    }
  }, [input, sessionId]);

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
    <div className="flex h-screen flex-col">
      {/* Quiet top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-stone-200/80 px-6">
        <div className="flex items-center gap-2.5">
          <span className="text-[14px] font-medium tracking-[-0.01em] text-stone-900">
            Managed Agent
          </span>
          {status !== "idle" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-200/70 px-2 py-0.5 text-[11px] font-medium text-stone-600">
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
        </div>

        <button
          type="button"
          onClick={startNewSession}
          className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-stone-500 transition-colors hover:bg-stone-200/60 hover:text-stone-900"
        >
          New chat
        </button>
      </header>

      {/* Conversation column */}
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[680px] px-6 py-10">
          {isEmpty ? (
            <div className="flex min-h-[55vh] flex-col items-center justify-center text-center">
              <h2 className="text-2xl font-medium tracking-[-0.02em] text-stone-900">
                What can I help with?
              </h2>
              <p className="mt-2 max-w-sm text-[14px] text-stone-500">
                Running on self-hosted Qwen3-8B. Send a message, queue follow-ups
                mid-response, or pause at any time.
              </p>
            </div>
          ) : (
            <div className="space-y-7">
              {messages.map((msg, i) =>
                msg.role === "user" ? (
                  <div key={i} className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl bg-stone-200/75 px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-stone-900">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <AssistantTurn key={i} raw={msg.content} />
                )
              )}

              {streamingText && (
                <AssistantTurn raw={streamingText} streaming />
              )}

              {status === "running" && !streamingText && (
                <div className="flex items-center gap-2 py-1 text-[13px] text-stone-400">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-stone-400" />
                  <span>Starting turn...</span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-[13px] text-red-700">
              {error}
            </div>
          )}

          <div ref={bottomRef} className="h-4" />
        </div>
      </main>

      {/* Floating composer */}
      <div className="shrink-0 px-6 pt-2 pb-6">
        <div className="mx-auto max-w-[680px]">
          {queuedMessages.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1">
              <span className="text-[11px] font-medium tracking-wide text-stone-400 uppercase">
                Queued
              </span>
              {queuedMessages.map((q, idx) => (
                <span
                  key={idx}
                  className="max-w-xs truncate rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[12px] text-stone-600"
                >
                  {q}
                </span>
              ))}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-stone-200/90 bg-white p-2 shadow-[0_2px_12px_rgba(0,0,0,0.04)] transition-colors focus-within:border-stone-300"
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
                  : "Queue a follow-up message..."
              }
              className="block w-full resize-none bg-transparent px-3 py-2 text-[15px] leading-relaxed text-stone-900 placeholder-stone-400 focus:outline-none"
            />

            <div className="mt-1 flex items-center justify-between px-1.5 pb-0.5">
              <div className="flex items-center gap-1">
                {status === "running" && (
                  <button
                    type="button"
                    onClick={() => sendControl("pause")}
                    className="rounded-lg px-2.5 py-1 text-[12px] font-medium text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-800"
                  >
                    Pause
                  </button>
                )}
                {status === "paused" && (
                  <button
                    type="button"
                    onClick={() => sendControl("resume")}
                    className="rounded-lg bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-amber-700 transition-colors hover:bg-amber-100"
                  >
                    Resume
                  </button>
                )}
                {isActive && (
                  <button
                    type="button"
                    onClick={() => sendControl("cancel")}
                    className="rounded-lg px-2.5 py-1 text-[12px] font-medium text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    Stop
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={!input.trim() || !sessionId}
                className="inline-flex h-8 items-center justify-center rounded-xl bg-stone-900 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400"
              >
                {status === "idle" ? "Send" : "Queue"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
