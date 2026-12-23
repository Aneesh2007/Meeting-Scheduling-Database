"""Tests run against a real Postgres with pgvector.

They empty the tables, so they only run when TEST_DB_NAME names a database ending in "_test".
"""
import os

import pytest

TEST_DB = os.getenv("TEST_DB_NAME", "")
if TEST_DB.endswith("_test"):
    os.environ["DB_NAME"] = TEST_DB
    os.environ["DATABASE_URL"] = ""
    for key in ("LLM_API_KEY", "OPENAI_API_KEY", "NVIDIA_API_KEY"):
        os.environ[key] = ""  # never call a real provider


@pytest.fixture(scope="session")
def client():
    if not TEST_DB.endswith("_test"):
        pytest.skip('Set TEST_DB_NAME to a database ending in "_test".')
    from fastapi.testclient import TestClient

    from app.main import app
    from app.services.schema import init_db

    with TestClient(app, raise_server_exceptions=False) as test_client:
        init_db()
        init_db()  # must be safe to repeat
        yield test_client


@pytest.fixture
def people(client, monkeypatch):
    """Three signed-up users on an empty calendar: ana (1), ben (2), cy (3)."""
    from app.database import pool

    with pool.connection() as conn:
        conn.execute("TRUNCATE Users, AuditLog RESTART IDENTITY CASCADE")
    from fastapi.testclient import TestClient

    from app.main import app
    from app.services import auth

    monkeypatch.setattr(auth, "_N", 2)  # real hashing cost would dominate the run time
    monkeypatch.setattr(auth, "login_throttle", auth.LoginThrottle())
    browsers = {}
    for user_id, name in enumerate(("ana", "ben", "cy"), start=1):
        browser = TestClient(app, raise_server_exceptions=False)  # its own cookie jar
        response = browser.post("/auth/signup", json={
            "username": name, "email": f"{name}@example.com", "password": f"{name}-password"})
        assert response.status_code == 201, response.text
        assert response.json()["user_id"] == user_id
        browsers[user_id] = browser
    return browsers


@pytest.fixture
def as_user(people):
    """as_user(1) is ana's signed-in browser."""
    return people.__getitem__
