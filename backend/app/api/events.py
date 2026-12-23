"""Event endpoints: CRUD, search, reschedule, duplicate, bulk move."""

from datetime import timedelta
from typing import Annotated, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

from app.api.auth import current_user_id
from app.services import events_read, events_write

router = APIRouter(prefix="/events", tags=["Events"])

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class EventCreate(BaseModel):
    title: Title
    description: Optional[str] = Field(default=None, max_length=5000)
    start: AwareDatetime
    end: AwareDatetime
    participant_ids: Optional[list[int]] = None


class EventUpdate(BaseModel):
    title: Optional[Title] = None
    description: Optional[str] = Field(default=None, max_length=5000)
    start: Optional[AwareDatetime] = None
    end: Optional[AwareDatetime] = None


class RescheduleRequest(BaseModel):
    new_start: AwareDatetime
    new_end: AwareDatetime


class DuplicateRequest(BaseModel):
    new_start: AwareDatetime


class BulkMoveRequest(BaseModel):
    range_start: AwareDatetime
    range_end: AwareDatetime
    shift_minutes: int = Field(ge=-525_600, le=525_600)


@router.get("")
def list_events(
    user_id: int = Depends(current_user_id),
    range_start: Optional[AwareDatetime] = None,
    range_end: Optional[AwareDatetime] = None,
    limit: int = Query(100, ge=1, le=500),
):
    """List events overlapping a time range for a user (calendar view)."""
    return events_read.list_events(
        user_id=user_id,
        range_start=range_start,
        range_end=range_end,
        limit=limit,
    )


@router.get("/search")
def search_events(
    q: str = Query(..., min_length=1, max_length=100),
    user_id: int = Depends(current_user_id),
    limit: int = Query(20, ge=1, le=100),
):
    """Keyword search over the titles and descriptions of the user's events."""
    return events_read.search_events_text(user_id=user_id, keyword=q.strip(), limit=limit)


@router.post("/bulk-move/preview")
def preview_bulk_move(payload: BulkMoveRequest, user_id: int = Depends(current_user_id)):
    """What a bulk move would change. Nothing is written."""
    return events_write.preview_bulk_move_events(
        user_id=user_id,
        range_start=payload.range_start,
        range_end=payload.range_end,
        shift_interval=timedelta(minutes=payload.shift_minutes),
    )


@router.post("/bulk-move")
def bulk_move(payload: BulkMoveRequest, user_id: int = Depends(current_user_id)):
    """Shift every event the user owns that starts in the range."""
    return events_write.bulk_move_events(
        user_id=user_id,
        range_start=payload.range_start,
        range_end=payload.range_end,
        shift_interval=timedelta(minutes=payload.shift_minutes),
    )


@router.get("/{event_id}")
def get_event(event_id: int, user_id: int = Depends(current_user_id)):
    event = events_read.get_event(user_id=user_id, event_id=event_id)

    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")

    return event


@router.post("")
def create_event(payload: EventCreate, user_id: int = Depends(current_user_id)):
    result = events_write.create_event(
        user_id=user_id,
        title=payload.title,
        description=payload.description,
        start=payload.start,
        end=payload.end,
        participant_ids=payload.participant_ids,
    )

    if result is None:
        raise HTTPException(status_code=400, detail="Event could not be created.")

    return result


@router.put("/{event_id}")
def update_event(
    event_id: int,
    payload: EventUpdate,
    user_id: int = Depends(current_user_id),
):
    result = events_write.update_event(
        user_id=user_id,
        event_id=event_id,
        title=payload.title,
        description=payload.description,
        start=payload.start,
        end=payload.end,
    )

    if result is None:
        raise HTTPException(status_code=404, detail="Event not found or not owned by user.")

    return result


@router.delete("/{event_id}")
def delete_event(event_id: int, user_id: int = Depends(current_user_id)):
    result = events_write.delete_event(user_id=user_id, event_id=event_id)

    if result is None:
        raise HTTPException(status_code=404, detail="Event not found or not owned by user.")

    return result


@router.post("/{event_id}/reschedule")
def reschedule_event(
    event_id: int,
    payload: RescheduleRequest,
    user_id: int = Depends(current_user_id),
):
    result = events_write.reschedule_event(
        user_id=user_id,
        event_id=event_id,
        new_start=payload.new_start,
        new_end=payload.new_end,
    )

    if result is None:
        raise HTTPException(status_code=404, detail="Event not found or not owned by user.")

    return result


@router.post("/{event_id}/duplicate")
def duplicate_event(
    event_id: int,
    payload: DuplicateRequest,
    user_id: int = Depends(current_user_id),
):
    result = events_write.duplicate_event(
        user_id=user_id,
        source_event_id=event_id,
        new_start=payload.new_start,
    )

    if result is None:
        raise HTTPException(status_code=404, detail="Event not found or not owned by user.")

    return result
