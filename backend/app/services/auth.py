"""Accounts, password hashing and sessions."""
import hashlib
import hmac
import secrets
import time
from datetime import timedelta
from threading import Lock
from typing import Any

from app.database import fetch_one
from app.services import users

CATEGORY = "09_auth"
SESSION_LIFETIME = timedelta(days=14)

# scrypt cost. Stored with each hash, so it can be raised later without breaking old ones.
_N, _R, _P = 2**14, 8, 5

MAX_FAILURES = 10
FAILURE_WINDOW_SECONDS = 15 * 60


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P)
    return f"scrypt${_N}${_R}${_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt, digest = stored.split("$")
    except ValueError:
        return False  # '!' marks an account that has no password yet
    if scheme != "scrypt":
        return False
    actual = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p))
    return hmac.compare_digest(actual, bytes.fromhex(digest))


# Checked when the email is unknown, so both cases take equally long.
_DUMMY_HASH = hash_password(secrets.token_hex())


class LoginThrottle:
    """Counts recent failed sign-ins per email. In memory, so per server process."""

    def __init__(self) -> None:
        self._failures: dict[str, list[float]] = {}
        self._lock = Lock()

    def _recent(self, key: str) -> list[float]:
        cutoff = time.monotonic() - FAILURE_WINDOW_SECONDS
        return [moment for moment in self._failures.get(key, []) if moment > cutoff]

    def blocked(self, email: str) -> bool:
        with self._lock:
            return len(self._recent(email.lower())) >= MAX_FAILURES

    def failed(self, email: str) -> None:
        with self._lock:
            # Forget emails whose failures are all old, so the table can't grow forever.
            self._failures = {key: recent for key in self._failures if (recent := self._recent(key))}
            self._failures.setdefault(email.lower(), []).append(time.monotonic())

    def succeeded(self, email: str) -> None:
        with self._lock:
            self._failures.pop(email.lower(), None)


login_throttle = LoginThrottle()


def check_credentials(email: str, password: str) -> int | None:
    """The user's ID, or None if the email or password is wrong."""
    row = fetch_one(CATEGORY, "get_password_hash.sql", email)
    matches = verify_password(password, row["password"] if row and row["password"] != "!" else _DUMMY_HASH)
    return row["user_id"] if row and matches else None


def register(username: str, email: str, password: str, timezone: str) -> dict[str, Any]:
    user = users.create_user(username, email, hash_password(password), timezone)
    assert user is not None  # INSERT ... RETURNING yields a row or raises
    return user


def set_password(user_id: int, password: str) -> bool:
    """Also ends every session of that user."""
    return fetch_one(CATEGORY, "set_password_hash.sql", user_id, hash_password(password), commit=True) is not None


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(user_id: int) -> str:
    """Returns the secret token for the browser's cookie."""
    token = secrets.token_urlsafe(32)
    fetch_one(CATEGORY, "create_session.sql", _token_hash(token), user_id, SESSION_LIFETIME, commit=True)
    return token


def session_user(token: str) -> dict[str, Any] | None:
    return fetch_one(CATEGORY, "get_session_user.sql", _token_hash(token))


def end_session(token: str) -> None:
    fetch_one(CATEGORY, "delete_session.sql", _token_hash(token), commit=True)
