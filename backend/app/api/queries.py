"""Lets the SQL panel show which .sql files served a request, and their text."""
import json
import re

from fastapi import APIRouter, HTTPException
from starlette.datastructures import MutableHeaders

from app.database import QUERIES_DIR, query_trace

router = APIRouter(prefix="/queries", tags=["SQL inspection"])

MAX_TRACED = 20


class QueryTraceMiddleware:
    """Adds an X-Query-Trace header: query names, timings and row counts. Never values."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        trace: list[dict] = []
        query_trace.set(trace)

        async def send_with_trace(message):
            # Never show auth queries: a sign-in's row count would reveal whether an email has an account.
            shown = [entry for entry in trace if not entry["query"].startswith("09_auth/")]
            if message["type"] == "http.response.start" and shown:
                MutableHeaders(scope=message)["X-Query-Trace"] = json.dumps(shown[-MAX_TRACED:])
            await send(message)

        await self.app(scope, receive, send_with_trace)


@router.get("/{category}/{name}")
def get_query(category: str, name: str):
    if not re.fullmatch(r"\w+", category) or not re.fullmatch(r"\w+", name):
        raise HTTPException(status_code=404, detail="Query not found.")
    path = QUERIES_DIR / category / f"{name}.sql"
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Query not found.")
    return {"query": f"{category}/{name}", "sql": path.read_text(encoding="utf-8")}
