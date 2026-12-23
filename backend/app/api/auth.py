"""Sign-up, sign-in, sign-out, and the dependency that identifies the caller."""
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, Field, StringConstraints, field_validator

from app.config import settings
from app.services import auth

router = APIRouter(prefix="/auth", tags=["Accounts"])

COOKIE_NAME = "meetingwise_session"
SessionToken = Annotated[str | None, Cookie(alias=COOKIE_NAME)]


def current_user(token: SessionToken = None) -> dict[str, Any]:
    user = auth.session_user(token) if token else None
    if user is None:
        raise HTTPException(status_code=401, detail="Please sign in.")
    return user


def current_user_id(user: dict[str, Any] = Depends(current_user)) -> int:
    """The only source of identity for the API. Never accept a user ID from the client."""
    return user["user_id"]


Email = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=100, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
]
NewPassword = Annotated[str, Field(min_length=8, max_length=128)]
# The upper bound keeps a huge input from being hashed.
AnyPassword = Annotated[str, Field(min_length=1, max_length=128)]


class SignUp(BaseModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
    email: Email
    password: NewPassword
    timezone: str = "UTC"

    @field_validator("timezone")
    @classmethod
    def known_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (KeyError, ValueError, OSError):
            raise ValueError("Unknown timezone") from None
        return value


class SignIn(BaseModel):
    email: Email
    password: AnyPassword


class PasswordChange(BaseModel):
    current_password: AnyPassword
    new_password: NewPassword


def _sign_in(response: Response, user_id: int) -> dict[str, Any]:
    token = auth.start_session(user_id)
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=int(auth.SESSION_LIFETIME.total_seconds()),
        httponly=True,  # page scripts can't read it
        samesite="lax",  # other sites can't send it with a write
        secure=settings.COOKIE_SECURE,
    )
    user = auth.session_user(token)
    assert user is not None
    return user


@router.post("/signup", status_code=201)
def sign_up(payload: SignUp, response: Response):
    user = auth.register(payload.username, payload.email, payload.password, payload.timezone)
    return _sign_in(response, user["user_id"])


@router.post("/login")
def sign_in(payload: SignIn, response: Response):
    if auth.login_throttle.blocked(payload.email):
        raise HTTPException(status_code=429, detail="Too many failed attempts. Try again in 15 minutes.")
    user_id = auth.check_credentials(payload.email, payload.password)
    if user_id is None:
        auth.login_throttle.failed(payload.email)
        raise HTTPException(status_code=401, detail="Wrong email or password.")
    auth.login_throttle.succeeded(payload.email)
    return _sign_in(response, user_id)


@router.post("/logout", status_code=204)
def sign_out(response: Response, token: SessionToken = None):
    if token:
        auth.end_session(token)
    response.delete_cookie(COOKIE_NAME)


@router.get("/me")
def who_am_i(user: dict[str, Any] = Depends(current_user)):
    return user


@router.post("/password")
def change_password(payload: PasswordChange, response: Response, user: dict[str, Any] = Depends(current_user)):
    """Signs out every other device and keeps this one signed in."""
    if auth.login_throttle.blocked(user["email"]):
        raise HTTPException(status_code=429, detail="Too many failed attempts. Try again in 15 minutes.")
    if auth.check_credentials(user["email"], payload.current_password) is None:
        auth.login_throttle.failed(user["email"])
        raise HTTPException(status_code=400, detail="The current password is wrong.")
    auth.set_password(user["user_id"], payload.new_password)
    return _sign_in(response, user["user_id"])
