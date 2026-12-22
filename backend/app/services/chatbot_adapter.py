"""Connect the MeetingWise chatbot to the existing event services.

Payloads arrive already validated by the chatbot. The services enforce ownership.
"""
from typing import Any

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from app.services import events_write


def _found(result: dict[str, Any] | None) -> dict[str, Any]:
    if result is None:
        raise HTTPException(status_code=404, detail="That meeting no longer exists or isn't yours to change.")
    return result


class TeamUtilityAdapter:
    async def create_event(self, *, user_id: int, payload: dict[str, Any]) -> dict[str, Any]:
        return _found(await run_in_threadpool(
            events_write.create_event,
            user_id=user_id,
            title=payload["title"],
            description=payload.get("description"),
            start=payload["start_time"],
            end=payload["end_time"],
            participant_ids=payload.get("participant_ids", []),
        ))

    async def update_event(self, *, user_id: int, event_id: int, payload: dict[str, Any]) -> dict[str, Any]:
        return _found(await run_in_threadpool(
            events_write.update_event,
            user_id=user_id,
            event_id=event_id,
            title=payload.get("title"),
            description=payload.get("description"),
            start=payload.get("start_time"),
            end=payload.get("end_time"),
        ))

    async def delete_event(self, *, user_id: int, event_id: int) -> dict[str, Any]:
        return _found(await run_in_threadpool(events_write.delete_event, user_id=user_id, event_id=event_id))
