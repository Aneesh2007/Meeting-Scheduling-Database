import re

import pytest

from app.api.auth import COOKIE_NAME
from app.services import auth

EVENT = {"title": "Private", "start": "2035-03-05T10:00:00Z", "end": "2035-03-05T11:00:00Z"}
PUBLIC = {"/health", "/auth/signup", "/auth/login", "/auth/logout"}


@pytest.fixture
def guest(client, people):
    """A browser that is not signed in."""
    client.cookies.clear()
    return client


def sign_in(browser, name="ana", password=None):
    return browser.post("/auth/login", json={"email": f"{name}@example.com", "password": password or f"{name}-password"})


def sql(query, *params):
    from app.database import pool

    with pool.connection() as conn:
        cursor = conn.execute(query, params)
        return cursor.fetchall() if cursor.description else None


def test_password_hashing_at_full_cost():
    stored = auth.hash_password("correct horse")
    assert stored.startswith("scrypt$16384$8$5$")
    assert auth.verify_password("correct horse", stored)
    assert not auth.verify_password("wrong horse", stored)
    assert stored != auth.hash_password("correct horse")  # salted


def test_every_other_route_needs_a_session(guest):
    checked = 0
    for path, methods in guest.get("/openapi.json").json()["paths"].items():
        for method in methods:
            if path in PUBLIC:
                continue
            url = re.sub(r"\{\w+\}", "1", path)
            assert guest.request(method, url).status_code == 401, f"{method} {path}"
            checked += 1
    assert checked >= 30


def test_no_route_accepts_a_user_id(guest):
    for path, methods in guest.get("/openapi.json").json()["paths"].items():
        for method, spec in methods.items():
            names = {p["name"] for p in spec.get("parameters", [])}
            assert "user_id" not in names, f"{method} {path}"


def test_a_user_id_in_the_request_is_ignored(as_user):
    as_user(1).post("/events", json=EVENT)
    assert as_user(2).get("/events?user_id=1").json() == []


def test_users_cannot_touch_each_others_events(as_user):
    event = as_user(1).post("/events", json=EVENT).json()["event_id"]
    stranger = as_user(2)
    assert stranger.get("/events").json() == []
    assert stranger.get(f"/events/{event}").status_code == 404
    assert stranger.get(f"/events/{event}/participants").json() == []
    assert stranger.get("/events/search?q=private").json() == []
    assert stranger.put(f"/events/{event}", json={"title": "Mine now"}).status_code == 404
    assert stranger.delete(f"/events/{event}").status_code == 404
    assert stranger.post(f"/events/{event}/duplicate", json={"new_start": EVENT["start"]}).status_code == 404
    assert stranger.post(f"/events/{event}/participants", json={"participant_user_ids": [2]}).json() == {"added": []}
    assert stranger.put(f"/events/{event}/respond", json={"status": "ACCEPTED"}).status_code == 404
    assert as_user(1).get(f"/events/{event}").json()["title"] == "Private"


def test_sign_in_and_out(guest):
    response = sign_in(guest)
    assert response.status_code == 200
    assert "password" not in response.json()
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie
    assert guest.get("/auth/me").json()["username"] == "ana"

    token = guest.cookies[COOKIE_NAME]
    assert guest.post("/auth/logout").status_code == 204
    # The old token is dead on the server, not just forgotten by the browser.
    assert guest.get("/auth/me", headers={"Cookie": f"{COOKIE_NAME}={token}"}).status_code == 401


def test_secrets_are_not_stored_readably(guest):
    sign_in(guest)
    [(stored,)] = sql("SELECT password FROM Users WHERE user_id = 1")
    assert stored.startswith("scrypt$") and "ana-password" not in stored
    assert guest.cookies[COOKIE_NAME] not in {row[0] for row in sql("SELECT token_hash FROM Sessions")}


def test_wrong_details_look_the_same(guest):
    wrong, unknown = sign_in(guest, password="nope-nope"), sign_in(guest, name="nobody")
    assert (wrong.status_code, wrong.json()) == (unknown.status_code, unknown.json())
    assert wrong.status_code == 401
    # The query trace must not give it away either.
    assert "x-query-trace" not in wrong.headers and "x-query-trace" not in unknown.headers


def test_repeated_failures_are_blocked(guest):
    for _ in range(10):
        assert sign_in(guest, password="nope-nope").status_code == 401
    assert sign_in(guest).status_code == 429
    assert sign_in(guest, name="ben").status_code == 200


def test_expired_session(as_user):
    sql("UPDATE Sessions SET expires_at = now() - interval '1 second' WHERE user_id = 1")
    assert as_user(1).get("/auth/me").status_code == 401
    assert as_user(2).get("/auth/me").status_code == 200


def test_password_change_signs_out_other_devices(guest, as_user):
    sign_in(guest)
    change = {"current_password": "ana-password", "new_password": "a-new-password"}
    assert guest.post("/auth/password", json={**change, "current_password": "wrong"}).status_code == 400
    assert guest.post("/auth/password", json=change).status_code == 200
    assert guest.get("/auth/me").status_code == 200
    assert as_user(1).get("/auth/me").status_code == 401
    assert sign_in(guest).status_code == 401
    assert sign_in(guest, password="a-new-password").status_code == 200


def test_accounts_without_a_password_cannot_sign_in(guest):
    sql("UPDATE Users SET password = '!' WHERE user_id = 1")
    assert sign_in(guest).status_code == 401
    assert sign_in(guest, password="!").status_code == 401
    # and signing up again can't take the account over
    again = {"username": "ana2", "email": "ANA@example.com", "password": "long-enough"}
    assert guest.post("/auth/signup", json=again).status_code == 409


@pytest.mark.parametrize("change", [{"password": "short"}, {"email": "nope"}, {"username": "  "}, {"timezone": "Mars/Base"}])
def test_bad_sign_ups(guest, change):
    body = {"username": "dee", "email": "dee@example.com", "password": "long-enough", **change}
    assert guest.post("/auth/signup", json=body).status_code == 422
