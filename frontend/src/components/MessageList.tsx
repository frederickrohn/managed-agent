"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { ThinkingBlock } from "@/components/ThinkingBlock";
import { parseThinking } from "@/lib/parseThinking";
import type { Message, SessionStatus } from "@/lib/types";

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
    <div>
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

type MessageListProps = {
  messages: Message[];
  streamingText: string;
  status: SessionStatus;
  error: string | null;
};

function WaitingIndicator() {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const isColdStart = elapsed >= 4;

  return (
    <div className="flex items-center gap-2 px-0.5 text-[12.5px] text-[var(--ink-muted)]">
      <span className="animate-subtle-pulse h-1.5 w-1.5 rounded-full bg-[var(--ink-muted)]" />
      <span>
        {isColdStart ? "Waking GPU container (cold start)" : "Starting"}
      </span>
      {isColdStart && (
        <span className="font-mono text-[11.5px] text-[var(--ink-faint)]">
          {elapsed}s
        </span>
      )}
    </div>
  );
}

export function MessageList({
  messages,
  streamingText,
  status,
  error,
}: MessageListProps) {
  return (
    <div className="space-y-6">
      {messages.map((msg, i) =>
        msg.role === "user" ? (
          <div
            key={i}
            className="rounded-[4px] bg-[var(--bg-user)] px-3.5 py-2.5 text-[14.5px] leading-[1.6] whitespace-pre-wrap text-[var(--ink-primary)]"
          >
            {msg.content}
          </div>
        ) : (
          <div key={i} className="px-0.5">
            <AssistantTurn raw={msg.content} />
          </div>
        )
      )}

      {streamingText && (
        <div className="px-0.5">
          <AssistantTurn raw={streamingText} streaming />
        </div>
      )}

      {status === "running" && !streamingText && <WaitingIndicator />}

      {error && (
        <div className="rounded-[4px] border border-red-200/80 bg-red-50/70 px-3 py-2 text-[12.5px] leading-snug text-red-800">
          {error}
        </div>
      )}
    </div>
  );
}
