"use client";

import { useState } from "react";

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
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="group flex w-full items-center gap-2 rounded-lg py-1 text-left text-[13px] text-stone-500 transition-colors hover:text-stone-800"
      >
        <svg
          className={`h-3.5 w-3.5 shrink-0 text-stone-400 transition-transform duration-150 ${
            expanded ? "rotate-90" : ""
          }`}
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <path d="M6 3.5L10.5 8L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        {isThinking ? (
          <span className="flex min-w-0 items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-stone-400" />
            <span className="shrink-0 font-medium text-stone-600">Thinking</span>
            {!expanded && lastLine && (
              <span className="truncate text-stone-400">{lastLine}</span>
            )}
          </span>
        ) : (
          <span className="font-medium text-stone-500 group-hover:text-stone-700">
            Thought process
          </span>
        )}
      </button>

      {expanded && thinking && (
        <div className="mt-1.5 ml-1.5 border-l border-stone-200 pl-3.5 text-[13px] leading-relaxed whitespace-pre-wrap text-stone-500">
          {thinking}
        </div>
      )}
    </div>
  );
}
