"use client";

import { SquarePen } from "lucide-react";
import type { SessionSummary } from "@/lib/types";

type SidebarProps = {
  open: boolean;
  sessions: SessionSummary[];
  activeSessionId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
};

export function Sidebar({
  open,
  sessions,
  activeSessionId,
  onSelect,
  onNewChat,
}: SidebarProps) {
  if (!open) return null;

  return (
    <aside className="flex w-[240px] shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)] select-none">
      <div className="flex h-11 items-center justify-between px-3">
        <span className="pl-1 text-[13px] font-medium tracking-[-0.015em] text-[var(--ink-primary)]">
          Managed Agent
        </span>
        <button
          type="button"
          onClick={onNewChat}
          title="New thread"
          aria-label="New thread"
          className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] active:scale-[0.97]"
        >
          <SquarePen size={14} strokeWidth={1.6} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-3 pt-1">
        {sessions.length === 0 ? (
          <p className="px-2 py-2 text-[12px] text-[var(--ink-muted)]">
            No threads yet
          </p>
        ) : (
          <ul className="space-y-0.5">
            {sessions.map((s) => {
              const selected = s.id === activeSessionId;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(s.id)}
                    className={`group flex w-full items-center justify-between gap-2 rounded-[3px] px-2 py-1.5 text-left text-[13px] leading-[1.35] transition-colors duration-150 ${
                      selected
                        ? "bg-[var(--bg-active)] font-medium text-[var(--ink-primary)]"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <span className="truncate">{s.title}</span>
                    {s.status === "running" && (
                      <span
                        title="Running"
                        className="animate-subtle-pulse h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ink-secondary)]"
                      />
                    )}
                    {s.status === "paused" && (
                      <span
                        title="Paused"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </aside>
  );
}
