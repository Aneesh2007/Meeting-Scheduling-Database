"""Availability endpoints."""

from datetime import timedelta
from typing import Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import AwareDatetime

from app.api.auth import current_user_id
from app.services import availability

router = APIRouter(prefix="/availability", tags=["Availability"])


def _parse_user_ids(raw: str) -> list[int]:
    try:
        ids = [int(part) for part in raw.split(",") if part.strip()]
    except ValueError:
        ids = []
    if not ids:
        raise HTTPException(status_code=422, detail="user_ids must be comma-separated numbers.")
    return ids



@router.get("/check")
def check_conflicts(
    start: AwareDatetime,
    end: AwareDatetime,
    user_id: int = Depends(current_user_id),
    exclude_event_id: Optional[int] = None,
):
    """Events overlapping [start, end) for a user."""
    return availability.check_conflicts(
        user_id=user_id,
        start=start,
        end=end,
        exclude_event_id=exclude_event_id,
    )


@router.get("/is-free")
def is_free(
    start: AwareDatetime,
    end: AwareDatetime,
    user_id: int = Depends(current_user_id),
):
    return {"is_free": availability.is_free(user_id=user_id, start=start, end=end)}


@router.get("/free-gaps")
def find_free_gaps(
    range_start: AwareDatetime,
    range_end: AwareDatetime,
    min_duration: str,
    user_ids: str = Query(..., description="Comma-separated user IDs"),
    limit: int = Query(20, ge=1, le=100),
):
    ids = _parse_user_ids(user_ids)
    return availability.find_free_gaps(
        user_ids=ids,
        range_start=range_start,
        range_end=range_end,
        min_duration=min_duration,
        limit=limit,
    )


@router.get("/busy-intervals")
def get_busy_intervals(
    range_start: AwareDatetime,
    range_end: AwareDatetime,
    user_ids: str = Query(..., description="Comma-separated user IDs"),
):
    ids = _parse_user_ids(user_ids)
    return availability.get_merged_busy_intervals(
        user_ids=ids,
        range_start=range_start,
        range_end=range_end,
    )


@router.get("/next-available-slot")
def find_next_available_slot(
    after: AwareDatetime,
    search_horizon_end: AwareDatetime,
    duration: str,
    user_ids: str = Query(..., description="Comma-separated user IDs"),
):
    ids = _parse_user_ids(user_ids)
    return availability.find_next_available_slot(
        user_ids=ids,
        after=after,
        search_horizon_end=search_horizon_end,
        duration=duration,
    )


@router.get("/suggest")
def suggest_slots(
    range_start: AwareDatetime,
    range_end: AwareDatetime,
    user_ids: str = Query(..., description="Comma-separated user IDs"),
    duration_minutes: int = Query(30, ge=5, le=720),
    timezone: str = "UTC",
    day_start: int = Query(9, ge=0, le=23),
    day_end: int = Query(18, ge=1, le=24),
    limit: int = Query(6, ge=1, le=50),
):
    """Working-hours slots when everyone listed is free."""
    try:
        zone = ZoneInfo(timezone)
    except (KeyError, ValueError, OSError):
        raise HTTPException(status_code=422, detail="Unknown timezone.") from None
    if not range_start < range_end <= range_start + timedelta(days=62):
        raise HTTPException(status_code=422, detail="Search a range of up to 62 days.")
    return availability.suggest_slots(
        user_ids=_parse_user_ids(user_ids),
        range_start=range_start,
        range_end=range_end,
        duration=timedelta(minutes=duration_minutes),
        zone=zone,
        day_start=day_start,
        day_end=day_end,
        limit=limit,
    )
