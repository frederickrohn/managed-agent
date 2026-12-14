"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type SessionStatus = "idle" | "running" | "paused";

export default function ChatPage() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<SessionStatus>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [queuedMessages, setQueuedMessages] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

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
      setError(`Lost connection to ${API_URL}. Retrying...`);
    };

    return () => events.close();
  }, [sessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText, queuedMessages]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content || !sessionId) return;

    setInput("");
    setError(null);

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
  }

  async function sendControl(action: "pause" | "resume" | "cancel") {
    if (!sessionId) return;
    await fetch(`${API_URL}/sessions/${sessionId}/${action}`, {
      method: "POST",
    });
  }

  return (
    <div className="mx-auto flex h-screen max-w-3xl flex-col px-4 py-6">
      <header className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            fully-managed-agent
          </h1>
          <p className="text-xs text-zinc-400">
            Session: {sessionId ?? "connecting..."} · Status:{" "}
            <span className="font-medium text-zinc-200">{status}</span>
          </p>
        </div>
        <button
          onClick={startNewSession}
          className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
        >
          New Chat
        </button>
      </header>

      <main className="flex-1 space-y-4 overflow-y-auto pr-1">
        {messages.length === 0 && !streamingText && (
          <div className="mt-20 text-center text-sm text-zinc-500">
            Send a message to start the agent loop. You can also queue follow-up
            messages or pause/cancel mid-response.
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${
              msg.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "bg-blue-600 text-white"
                  : "bg-zinc-900 text-zinc-100 ring-1 ring-zinc-800"
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {streamingText && (
          <div className="flex justify-start">
            <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-zinc-900 px-4 py-2.5 text-sm leading-relaxed text-zinc-100 ring-1 ring-zinc-800">
              {streamingText}
              <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-zinc-400 align-middle" />
            </div>
          </div>
        )}

        {queuedMessages.length > 0 && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-3.5 py-2 text-xs text-zinc-400">
            <span className="font-medium text-zinc-300">
              Queued ({queuedMessages.length}):
            </span>{" "}
            {queuedMessages.join(" · ")}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-900/60 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </main>

      <form
        onSubmit={handleSubmit}
        className="mt-4 flex items-center gap-2 border-t border-zinc-800 pt-4"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            status === "idle"
              ? "Ask anything..."
              : "Type to queue a follow-up message..."
          }
          className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-zinc-600 focus:outline-none"
        />

        {status === "running" && (
          <button
            type="button"
            onClick={() => sendControl("pause")}
            className="rounded-xl border border-zinc-700 px-3 py-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            Pause
          </button>
        )}

        {status === "paused" && (
          <button
            type="button"
            onClick={() => sendControl("resume")}
            className="rounded-xl bg-amber-600 px-3 py-2.5 text-xs font-medium text-white hover:bg-amber-500"
          >
            Resume
          </button>
        )}

        {(status === "running" || status === "paused") && (
          <button
            type="button"
            onClick={() => sendControl("cancel")}
            className="rounded-xl border border-red-900/70 px-3 py-2.5 text-xs font-medium text-red-300 hover:bg-red-950/60"
          >
            Stop
          </button>
        )}

        <button
          type="submit"
          disabled={!input.trim() || !sessionId}
          className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {status === "idle" ? "Send" : "Queue"}
        </button>
      </form>
    </div>
  );
}
