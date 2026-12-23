"""Read the audit log. Database triggers write it (queries/00_schema/004_triggers.sql)."""
from typing import Any

from app.database import fetch_all

CATEGORY = "10_history"


def get_event_history(user_id: int, event_id: int, limit: int = 100) -> list[dict[str, Any]]:
    return fetch_all(CATEGORY, "get_event_history.sql", user_id, event_id, limit)


def get_activity(user_id: int, before: int | None = None, limit: int = 30) -> list[dict[str, Any]]:
    return fetch_all(CATEGORY, "get_activity.sql", user_id, before, limit)
