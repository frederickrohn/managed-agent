"""Core agent loop.

Talks to any OpenAI-compatible inference server (e.g., vLLM on Modal),
streams assistant tokens, and cooperates with pause/cancel signals.
Tools (like a lazy Modal sandbox or scheduling DB tools) will plug into
the `run_turn` loop in v2 without changing the outer session architecture.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

from openai import AsyncOpenAI

from app.config import settings

EventCallback = Callable[[dict[str, Any]], Awaitable[None]]


def create_client() -> AsyncOpenAI:
    return AsyncOpenAI(
        base_url=settings.inference_base_url,
        api_key=settings.inference_api_key,
    )


async def wait_if_paused(
    resume_event: asyncio.Event,
    cancel_event: asyncio.Event,
) -> bool:
    """Block while paused. Returns True if cancelled while waiting."""
    if cancel_event.is_set():
        return True
    if resume_event.is_set():
        return False

    resume_task = asyncio.create_task(resume_event.wait())
    cancel_task = asyncio.create_task(cancel_event.wait())
    try:
        _, pending = await asyncio.wait(
            {resume_task, cancel_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in pending:
            task.cancel()
        return cancel_event.is_set()
    finally:
        for task in (resume_task, cancel_task):
            if not task.done():
                task.cancel()


async def run_turn(
    messages: list[dict[str, Any]],
    emit: EventCallback,
    resume_event: asyncio.Event,
    cancel_event: asyncio.Event,
    client: AsyncOpenAI | None = None,
) -> str:
    """Run a single assistant turn and stream text deltas via `emit`.

    Returns the accumulated assistant text (which may be partial if cancelled).
    """
    client = client or create_client()

    if await wait_if_paused(resume_event, cancel_event):
        return ""

    payload: list[dict[str, Any]] = [
        {"role": "system", "content": settings.system_prompt},
        *messages,
    ]

    stream = await client.chat.completions.create(
        model=settings.inference_model,
        messages=payload,  # type: ignore[arg-type]
        stream=True,
    )

    chunks: list[str] = []
    async for chunk in stream:
        if await wait_if_paused(resume_event, cancel_event):
            await stream.close()
            break

        if not chunk.choices:
            continue

        delta = chunk.choices[0].delta.content
        if delta:
            chunks.append(delta)
            await emit({"type": "text_delta", "delta": delta})

    return "".join(chunks)
