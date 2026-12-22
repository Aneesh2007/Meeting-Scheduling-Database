"""Keeps EventEmbeddings up to date and runs semantic search over it.

Embeddings are optional: when the provider is missing or misconfigured, callers get no
semantic matches and fall back to keyword search.
"""
import logging
import os
import time
from typing import Any

from openai import AsyncOpenAI
from starlette.concurrency import run_in_threadpool

from app.services import semantic

logger = logging.getLogger(__name__)

EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "text-embedding-3-small")
EMBEDDING_DIMENSIONS = int(os.getenv("EMBEDDING_DIMENSIONS") or 0)
MIN_SIMILARITY = float(os.getenv("CHAT_MIN_SIMILARITY", "0.20"))
VECTOR_SIZE = 1536  # must match vector(1536) in 001_migrations.sql
BATCH_SIZE = 64
RETRY_AFTER_SECONDS = 300

_retry_at = 0.0


def _fit(vector: list[float]) -> list[float]:
    """Pad short vectors with zeros, which leaves cosine similarity unchanged."""
    if len(vector) > VECTOR_SIZE:
        raise ValueError(
            f"{EMBEDDING_MODEL} returned {len(vector)} dimensions but the table holds {VECTOR_SIZE}. "
            "Set EMBEDDING_DIMENSIONS to 1536 or less if the model supports it, or use another model."
        )
    return vector + [0.0] * (VECTOR_SIZE - len(vector))


async def _embed(client: AsyncOpenAI, texts: list[str]) -> list[list[float]]:
    options: dict[str, Any] = {"dimensions": EMBEDDING_DIMENSIONS} if EMBEDDING_DIMENSIONS else {}
    response = await client.embeddings.create(
        model=EMBEDDING_MODEL, input=[text[:8000] for text in texts], timeout=15, **options
    )
    return [_fit(item.embedding) for item in response.data]


async def _refresh(client: AsyncOpenAI) -> None:
    """Embed new or edited events."""
    rows = await run_in_threadpool(semantic.get_events_missing_embeddings, BATCH_SIZE, EMBEDDING_MODEL)
    if not rows:
        return
    vectors = await _embed(client, [f"{row['title']}\n{row['description'] or ''}" for row in rows])
    for row, vector in zip(rows, vectors):
        await run_in_threadpool(semantic.upsert_embedding, row["event_id"], vector, EMBEDDING_MODEL)


async def search(client: AsyncOpenAI, user_id: int, query: str, limit: int) -> list[dict[str, Any]]:
    global _retry_at
    if time.monotonic() < _retry_at:
        return []
    try:
        await _refresh(client)
        [vector] = await _embed(client, [query])
        rows = await run_in_threadpool(semantic.semantic_search, user_id, vector, limit)
    except Exception:
        logger.warning("Semantic search is unavailable, using keyword search only.", exc_info=True)
        _retry_at = time.monotonic() + RETRY_AFTER_SECONDS
        return []
    return [row for row in rows if row["similarity"] is not None and row["similarity"] >= MIN_SIMILARITY]
