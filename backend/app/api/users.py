from fastapi import APIRouter, Query

from app.services import users

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/")
def find_users(q: str = Query(..., min_length=1, max_length=100), limit: int = Query(10, ge=1, le=50)):
    """Search people by name or email fragment, to invite them."""
    return users.find_user(query=q, limit=limit)
