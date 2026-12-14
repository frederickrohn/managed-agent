"use client";

import { FormEvent, KeyboardEvent, RefObject } from "react";
import { ArrowUp, Pause, Play, Square } from "lucide-react";
import type { SessionStatus } from "@/lib/types";

type ComposerProps = {
  input: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onControl: (action: "pause" | "resume" | "cancel") => void;
  status: SessionStatus;
  queuedMessages: string[];
  textareaRef: RefObject<HTMLTextAreaElement | null>;
};

export function Composer({
  input,
  onChange,
  onSubmit,
  onControl,
  status,
  queuedMessages,
  textareaRef,
}: ComposerProps) {
  const isActive = status === "running" || status === "paused";
  const canSend = input.trim().length > 0;

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  }

  return (
    <div>
      {queuedMessages.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px]">
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            Queued
          </span>
          {queuedMessages.map((q, idx) => (
            <span
              key={idx}
              className="max-w-[260px] truncate rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-user)] px-2 py-0.5 text-[var(--ink-secondary)]"
            >
              {q}
            </span>
          ))}
        </div>
      )}

      <form
        onSubmit={handleFormSubmit}
        className="flex items-end gap-2 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 transition-[border-color] duration-150 ease-[var(--ease-out-expo)] focus-within:border-[var(--border-focus)]"
      >
        <textarea
          ref={textareaRef}
          rows={1}
          value={input}
          onChange={(e) => {
            onChange(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            status === "idle" ? "Ask anything..." : "Queue a follow-up..."
          }
          className="block max-h-[180px] flex-1 resize-none bg-transparent py-[3px] text-[14px] leading-[1.55] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
        />

        <div className="flex shrink-0 items-center gap-1">
          {status === "running" && (
            <button
              type="button"
              title="Pause"
              aria-label="Pause"
              onClick={() => onControl("pause")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] active:scale-[0.97]"
            >
              <Pause size={13.5} strokeWidth={1.75} />
            </button>
          )}

          {status === "paused" && (
            <button
              type="button"
              title="Resume"
              aria-label="Resume"
              onClick={() => onControl("resume")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] bg-amber-50 text-amber-700 transition-colors duration-150 hover:bg-amber-100/80 active:scale-[0.97]"
            >
              <Play size={13} strokeWidth={1.75} className="translate-x-[0.5px]" />
            </button>
          )}

          {isActive && (
            <button
              type="button"
              title="Stop"
              aria-label="Stop"
              onClick={() => onControl("cancel")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] transition-colors duration-150 hover:bg-red-50 hover:text-red-700 active:scale-[0.97]"
            >
              <Square size={12} strokeWidth={1.8} />
            </button>
          )}

          <button
            type="submit"
            title={status === "idle" ? "Send" : "Queue message"}
            aria-label={status === "idle" ? "Send" : "Queue message"}
            disabled={!canSend}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] bg-[var(--ink-primary)] text-[var(--bg-surface)] transition-all duration-150 ease-[var(--ease-out-expo)] hover:bg-[#2c2b28] active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-[var(--bg-user)] disabled:text-[var(--ink-faint)]"
          >
            <ArrowUp size={14.5} strokeWidth={1.85} />
          </button>
        </div>
      </form>
    </div>
  );
}
