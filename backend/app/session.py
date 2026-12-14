"""In-process session runner with message queueing and pause/resume/cancel.

Each session owns:
- `messages`: conversation history (persisted to Postgres in v2)
- `inbox`: an asyncio.Queue of user messages waiting to be processed
- `resume_event` / `cancel_event`: cooperative control signals for the active turn
- `subscribers`: SSE queues listening to live session events
"""

from __future__ import annotations

import asyncio
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Literal

from app import db
from app.agent import run_turn

SessionStatus = Literal["idle", "running", "paused"]


@dataclass
class Session:
    id: str = field(default_factory=lambda: uuid.uuid4().hex[:12])
    created_at: float = field(default_factory=time.time)
    messages: list[dict[str, Any]] = field(default_factory=list)
    status: SessionStatus = "idle"
    queued_messages: list[str] = field(default_factory=list)

    _inbox: asyncio.Queue[str] = field(default_factory=asyncio.Queue, repr=False)
    _resume_event: asyncio.Event = field(default_factory=asyncio.Event, repr=False)
    _cancel_event: asyncio.Event = field(default_factory=asyncio.Event, repr=False)
    _subscribers: set[asyncio.Queue[dict[str, Any]]] = field(default_factory=set, repr=False)
    _worker_task: asyncio.Task[None] | None = field(default=None, repr=False)

    def __post_init__(self) -> None:
        self._resume_event.set()  # start unpaused

    @property
    def title(self) -> str:
        for msg in self.messages:
            if msg.get("role") == "user" and msg.get("content"):
                first_line = str(msg["content"]).strip().splitlines()[0]
                return first_line[:60] + ("..." if len(first_line) > 60 else "")
        return "Untitled"

    def summary(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "title": self.title,
            "status": self.status,
            "created_at": self.created_at,
            "message_count": len(self.messages),
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "title": self.title,
            "status": self.status,
            "created_at": self.created_at,
            "messages": self.messages,
            "queued_messages": list(self.queued_messages),
        }

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(queue)

    def broadcast_nowait(self, event: dict[str, Any]) -> None:
        for queue in list(self._subscribers):
            queue.put_nowait(event)

    async def broadcast(self, event: dict[str, Any]) -> None:
        self.broadcast_nowait(event)

    async def enqueue(self, content: str) -> None:
        self.queued_messages.append(content)
        await self._inbox.put(content)
        await self.broadcast(
            {
                "type": "message_queued",
                "content": content,
                "queued_messages": list(self.queued_messages),
            }
        )
        if self._worker_task is None or self._worker_task.done():
            self._worker_task = asyncio.create_task(self._worker())

    async def pause(self) -> None:
        if self.status == "running":
            self._resume_event.clear()
            self.status = "paused"
            await self.broadcast({"type": "status", "status": self.status})

    async def resume(self) -> None:
        if self.status == "paused":
            self.status = "running"
            self._resume_event.set()
            await self.broadcast({"type": "status", "status": self.status})

    async def cancel(self) -> None:
        if self.status in ("running", "paused"):
            self._cancel_event.set()
            self._resume_event.set()  # unblock if paused so turn can exit cleanly

    async def _worker(self) -> None:
        """Drain queued user messages one turn at a time."""
        while not self._inbox.empty():
            user_text = await self._inbox.get()
            if self.queued_messages and self.queued_messages[0] == user_text:
                self.queued_messages.pop(0)

            self._cancel_event.clear()
            self._resume_event.set()
            self.status = "running"

            user_msg = {"role": "user", "content": user_text}
            await db.append_message(self.id, "user", user_text, time.time())
            self.messages.append(user_msg)
            self.broadcast_nowait(
                {
                    "type": "turn_started",
                    "message": user_msg,
                    "messages": list(self.messages),
                    "queued_messages": list(self.queued_messages),
                }
            )
            self.broadcast_nowait({"type": "status", "status": self.status})

            try:
                assistant_text = await run_turn(
                    messages=self.messages,
                    emit=self.broadcast,
                    resume_event=self._resume_event,
                    cancel_event=self._cancel_event,
                )
                cancelled = self._cancel_event.is_set()
                if assistant_text:
                    assistant_msg = {"role": "assistant", "content": assistant_text}
                    await db.append_message(self.id, "assistant", assistant_text, time.time())
                    self.messages.append(assistant_msg)
                else:
                    assistant_msg = None

                self.broadcast_nowait(
                    {
                        "type": "turn_done",
                        "message": assistant_msg,
                        "messages": list(self.messages),
                        "cancelled": cancelled,
                    }
                )
            except Exception as exc:
                await self.broadcast({"type": "error", "error": str(exc)})
            finally:
                self._inbox.task_done()

        self.status = "idle"
        await self.broadcast({"type": "status", "status": self.status})


class SessionManager:
    def __init__(self) -> None:
        self._sessions: dict[str, Session] = {}

    async def hydrate_from_db(self) -> None:
        rows = await db.load_all_sessions()
        for session_id, created_at, messages in rows:
            self._sessions[session_id] = Session(
                id=session_id,
                created_at=created_at,
                messages=messages,
            )

    def create(self) -> Session:
        session = Session()
        self._sessions[session.id] = session
        return session

    def get(self, session_id: str) -> Session | None:
        return self._sessions.get(session_id)

    def list(self) -> list[Session]:
        return sorted(self._sessions.values(), key=lambda s: s.created_at, reverse=True)


sessions = SessionManager()
