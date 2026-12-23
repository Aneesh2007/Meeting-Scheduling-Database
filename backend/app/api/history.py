"""Who changed what, and when."""
from fastapi import APIRouter, Depends, Query

from app.api.auth import current_user_id
from app.services import history

router = APIRouter(prefix="/history", tags=["History"])


@router.get("")
def activity(
    user_id: int = Depends(current_user_id),
    before: int | None = Query(None, gt=0, description="Only changes older than this audit_id"),
    limit: int = Query(30, ge=1, le=100),
):
    """Changes to the user's meetings, plus their own actions and those about them."""
    return history.get_activity(user_id, before, limit)


@router.get("/events/{event_id}")
def event_history(
    event_id: int,
    user_id: int = Depends(current_user_id),
    limit: int = Query(100, ge=1, le=500),
):
    return history.get_event_history(user_id, event_id, limit)
