"""Lets the SQL panel show which .sql files served a request, and their text."""
import json
import re

from fastapi import APIRouter, HTTPException
from psycopg import errors as pg
from starlette.datastructures import MutableHeaders

from app.database import QUERIES_DIR, explain, query_trace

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


def _require_query(category: str, name: str) -> None:
    known = re.fullmatch(r"\w+", category) and re.fullmatch(r"\w+", name)
    if not known or not (QUERIES_DIR / category / f"{name}.sql").is_file():
        raise HTTPException(status_code=404, detail="Query not found.")


@router.get("/{category}/{name}")
def get_query(category: str, name: str):
    _require_query(category, name)
    path = QUERIES_DIR / category / f"{name}.sql"
    return {"query": f"{category}/{name}", "sql": path.read_text(encoding="utf-8")}


@router.get("/{category}/{name}/plan")
def get_plan(category: str, name: str, prefer_indexes: bool = False):
    """How Postgres would run the query. Nothing is executed."""
    _require_query(category, name)
    if category == "00_schema":
        # These files hold many statements. EXPLAIN would cover only the first and run the rest.
        raise HTTPException(status_code=404, detail="Schema scripts have no query plan.")
    try:
        return {"plan": explain(category, name, prefer_indexes)}
    except pg.SyntaxError:
        raise HTTPException(status_code=501, detail="Query plans need PostgreSQL 16 or newer.") from None
