"""FastAPI entrypoint for the agent service."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app import db
from app.config import settings
from app.session import Session, sessions


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    await db.init_db(settings.database_url)
    await sessions.hydrate_from_db()
    yield
    await db.close_db()


app = FastAPI(title="fully-managed-agent", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SendMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=32_000)


def _get_session_or_404(session_id: str) -> Session:
    session = sessions.get(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "ok",
        "model": settings.inference_model,
        "inference_base_url": settings.inference_base_url,
        "database": "postgres" if db.is_enabled() else "memory",
    }


@app.get("/sessions")
async def list_sessions() -> list[dict]:
    return [
        s.summary()
        for s in sessions.list()
        if s.messages or s.queued_messages
    ]


@app.post("/sessions")
async def create_session() -> dict:
    session = sessions.create()
    return session.snapshot()


@app.get("/sessions/{session_id}")
async def get_session(session_id: str) -> dict:
    return _get_session_or_404(session_id).snapshot()


@app.post("/sessions/{session_id}/messages")
async def send_message(session_id: str, body: SendMessageRequest) -> dict:
    session = _get_session_or_404(session_id)
    await session.enqueue(body.content.strip())
    return {"ok": True, "queued_messages": list(session.queued_messages)}


@app.post("/sessions/{session_id}/pause")
async def pause_session(session_id: str) -> dict:
    session = _get_session_or_404(session_id)
    await session.pause()
    return {"status": session.status}


@app.post("/sessions/{session_id}/resume")
async def resume_session(session_id: str) -> dict:
    session = _get_session_or_404(session_id)
    await session.resume()
    return {"status": session.status}


@app.post("/sessions/{session_id}/cancel")
async def cancel_session(session_id: str) -> dict:
    session = _get_session_or_404(session_id)
    await session.cancel()
    return {"status": session.status}


@app.get("/sessions/{session_id}/events")
async def stream_events(session_id: str) -> StreamingResponse:
    session = _get_session_or_404(session_id)
    queue = session.subscribe()

    async def event_generator() -> AsyncIterator[str]:
        try:
            # Send initial state so the client immediately syncs.
            yield f"data: {json.dumps({'type': 'snapshot', **session.snapshot()})}\n\n"
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {json.dumps(event)}\n\n"
                except TimeoutError:
                    # SSE keep-alive comment
                    yield ": keep-alive\n\n"
        finally:
            session.unsubscribe(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
