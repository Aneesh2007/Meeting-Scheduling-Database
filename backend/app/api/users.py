from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, StringConstraints, field_validator

from app.services import users

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/{user_id}")
def get_user(user_id: int):
    user = users.get_user_by_id(user_id)

    if user is None:
        raise HTTPException(status_code=404, detail="User not found")

    return user


@router.get("/")
def find_users(q: str = Query("", min_length=0), limit: int = Query(10, ge=1, le=100)):
    """Search users by name or email fragment. Returns matching users for inviting."""
    return users.find_user(query=q, limit=limit)


class UserCreate(BaseModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
    email: Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=100, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
    ]
    timezone: str = "UTC"

    @field_validator("timezone")
    @classmethod
    def known_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (KeyError, ValueError, OSError):
            raise ValueError("Unknown timezone") from None
        return value


@router.post("/", status_code=201)
def create_user(payload: UserCreate):
    """Add a person who can be selected and invited. There is no login yet."""
    return users.create_user(payload.username, payload.email, payload.timezone)
