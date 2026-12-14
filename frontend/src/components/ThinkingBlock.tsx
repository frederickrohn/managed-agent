"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";

type ThinkingBlockProps = {
  thinking: string;
  lastLine: string;
  isThinking: boolean;
};

export function ThinkingBlock({
  thinking,
  lastLine,
  isThinking,
}: ThinkingBlockProps) {
  const [expanded, setExpanded] = useState(false);

  if (!thinking && !isThinking) return null;

  return (
    <div className="mb-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="group flex w-full items-center gap-1.5 rounded-[3px] py-0.5 text-left text-[12.5px] text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--ink-secondary)]"
      >
        <ChevronRight
          size={13}
          strokeWidth={1.75}
          className={`shrink-0 text-[var(--ink-faint)] transition-transform duration-150 ease-[var(--ease-out-expo)] group-hover:text-[var(--ink-muted)] ${
            expanded ? "rotate-90" : ""
          }`}
        />

        {isThinking ? (
          <span className="flex min-w-0 items-center gap-2">
            <span className="animate-subtle-pulse h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ink-secondary)]" />
            <span className="shrink-0 font-medium text-[var(--ink-secondary)]">
              Thinking
            </span>
            {!expanded && lastLine && (
              <span className="truncate font-mono text-[12px] text-[var(--ink-muted)]">
                {lastLine}
              </span>
            )}
          </span>
        ) : (
          <span className="font-medium text-[var(--ink-muted)] transition-colors duration-150 group-hover:text-[var(--ink-secondary)]">
            Thought
          </span>
        )}
      </button>

      {expanded && thinking && (
        <div className="mt-1.5 ml-[6px] border-l border-[var(--border-subtle)] pl-3.5 text-[12.5px] leading-[1.65] whitespace-pre-wrap text-[var(--ink-secondary)]">
          {thinking}
        </div>
      )}
    </div>
  );
}
