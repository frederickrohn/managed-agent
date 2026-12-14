"""Minimal Postgres persistence for chat sessions and messages (via asyncpg).

If DATABASE_URL is unset, every function is a safe no-op and the app falls
back to in-memory storage.
"""

from __future__ import annotations

from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import asyncpg

_pool: asyncpg.Pool | None = None

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    created_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id BIGSERIAL PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at DOUBLE PRECISION NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_session_id
    ON messages (session_id, id);
"""


def _normalize_dsn(dsn: str) -> str:
    """Strip query params that Neon includes but asyncpg doesn't accept (e.g. channel_binding)."""
    parts = urlsplit(dsn)
    params = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if k.lower() != "channel_binding"
    ]
    return urlunsplit(parts._replace(query=urlencode(params)))


def is_enabled() -> bool:
    return _pool is not None


async def init_db(database_url: str) -> None:
    global _pool
    if not database_url:
        return

    _pool = await asyncpg.create_pool(dsn=_normalize_dsn(database_url), min_size=1, max_size=5)
    async with _pool.acquire() as conn:
        await conn.execute(SCHEMA_SQL)


async def close_db() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


async def save_session(session_id: str, created_at: float) -> None:
    if _pool is None:
        return
    async with _pool.acquire() as conn:
        await conn.execute(
            "INSERT INTO sessions (id, created_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
            session_id,
            created_at,
        )


async def append_message(
    session_id: str,
    role: str,
    content: str,
    created_at: float,
) -> None:
    if _pool is None:
        return
    async with _pool.acquire() as conn:
        await conn.execute(
            "INSERT INTO sessions (id, created_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
            session_id,
            created_at,
        )
        await conn.execute(
            "INSERT INTO messages (session_id, role, content, created_at) VALUES ($1, $2, $3, $4)",
            session_id,
            role,
            content,
            created_at,
        )


async def load_all_sessions() -> list[tuple[str, float, list[dict[str, str]]]]:
    if _pool is None:
        return []
    async with _pool.acquire() as conn:
        session_rows = await conn.fetch(
            "SELECT id, created_at FROM sessions ORDER BY created_at DESC"
        )
        message_rows = await conn.fetch(
            "SELECT session_id, role, content FROM messages ORDER BY id ASC"
        )

    messages_by_session: dict[str, list[dict[str, str]]] = {}
    for row in message_rows:
        messages_by_session.setdefault(row["session_id"], []).append(
            {"role": row["role"], "content": row["content"]}
        )

    return [
        (row["id"], row["created_at"], messages_by_session.get(row["id"], []))
        for row in session_rows
    ]
