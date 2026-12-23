"""Turn database errors into useful HTTP responses instead of bare 500s."""
import logging

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from psycopg import errors as pg
from psycopg_pool import PoolTimeout

logger = logging.getLogger(__name__)

_OUT_OF_DATE = "The database tables are missing or out of date. Run: python init_db.py"

# First match wins, so specific classes come before their parents.
_RESPONSES: list[tuple[type[Exception], int, str]] = [
    (pg.CheckViolation, 422, "The end time must be after the start time."),
    (pg.UniqueViolation, 409, "That name or email is already in use."),
    (pg.ForeignKeyViolation, 404, "User or event not found."),
    (pg.DataError, 422, "One of the values is invalid."),
    (pg.RaiseException, 422, "The database refused that change."),  # raised by our triggers
    (pg.UndefinedFunction, 503, _OUT_OF_DATE),
    (pg.UndefinedTable, 503, _OUT_OF_DATE),
    (PoolTimeout, 503, "Cannot reach the database. Check that Postgres is running and the DB settings in .env."),
    (pg.OperationalError, 503, "The database connection failed. Please try again."),
]


async def _handle(request: Request, exc: Exception) -> JSONResponse:
    status, detail = next((s, d) for kind, s, d in _RESPONSES if isinstance(exc, kind))
    logger.warning("%s %s -> %s: %s", request.method, request.url.path, status, exc)
    return JSONResponse(status_code=status, content={"detail": detail})


def register_error_handlers(app: FastAPI) -> None:
    for kind, _, _ in _RESPONSES:
        app.add_exception_handler(kind, _handle)
