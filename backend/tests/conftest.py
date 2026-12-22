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
def people(client):
    """Three users on an empty calendar: ana (1), ben (2), cy (3)."""
    from app.database import pool

    with pool.connection() as conn:
        conn.execute("TRUNCATE Users RESTART IDENTITY CASCADE")
    for name in ("ana", "ben", "cy"):
        assert client.post("/users/", json={"username": name, "email": f"{name}@example.com"}).status_code == 201
    return {"ana": 1, "ben": 2, "cy": 3}
