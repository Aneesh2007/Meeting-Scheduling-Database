from pathlib import Path

import psycopg
import pytest

QUERIES = Path(__file__).resolve().parent.parent / "queries"
PLANNABLE = sorted(f"{p.parent.name}/{p.stem}" for p in QUERIES.glob("*/*.sql") if p.parent.name != "00_schema")

START, END, LATER = "2035-03-05T10:00:00Z", "2035-03-05T11:00:00Z", "2035-03-05T12:00:00Z"


def sql(query, *params):
    from app.database import pool

    with pool.connection() as conn:
        cursor = conn.execute(query, params)
        return cursor.fetchall() if cursor.description else None


@pytest.fixture
def event(as_user):
    """Ana's meeting, with ben as a guest who accepted."""
    body = {"title": "Plan", "start": START, "end": END, "participant_ids": [2]}
    event_id = as_user(1).post("/events", json=body).json()["event_id"]
    assert as_user(2).put(f"/events/{event_id}/respond", json={"status": "ACCEPTED"}).status_code == 200
    return event_id


def history(browser, event_id):
    """Oldest first: (actor, kind, action, subject)."""
    rows = browser.get(f"/history/events/{event_id}").json()
    return [(r["actor_name"], r["kind"], r["action"], r["subject_name"]) for r in reversed(rows)]


def test_each_change_names_who_made_it(as_user, event):
    as_user(1).put(f"/events/{event}", json={"title": "Plan B"})
    as_user(1).post(f"/events/{event}/participants", json={"participant_user_ids": [3]})
    as_user(1).delete(f"/events/{event}/participants/3")
    assert history(as_user(1), event) == [
        ("ana", "EVENT", "INSERT", None),
        ("ana", "PARTICIPANT", "INSERT", "ben"),
        ("ben", "PARTICIPANT", "UPDATE", "ben"),
        ("ana", "EVENT", "UPDATE", None),
        ("ana", "PARTICIPANT", "INSERT", "cy"),
        ("ana", "PARTICIPANT", "DELETE", "cy"),
    ]
    rename = as_user(1).get(f"/history/events/{event}").json()[2]
    assert rename["changes"] == {"title": {"old": "Plan", "new": "Plan B"}}


def test_saving_without_changes_records_nothing(as_user, event):
    before = history(as_user(1), event)
    assert as_user(1).put(f"/events/{event}", json={"title": "Plan", "start": START, "end": END}).status_code == 200
    assert history(as_user(1), event) == before


@pytest.mark.parametrize("move", ["update", "reschedule", "bulk", "direct"])
def test_every_way_of_moving_resets_answers(as_user, event, move):
    if move == "update":
        assert as_user(1).put(f"/events/{event}", json={"end": LATER}).json()["participants_reset"] == 1
    elif move == "reschedule":
        body = {"new_start": END, "new_end": LATER}
        assert as_user(1).post(f"/events/{event}/reschedule", json=body).json()["participants_reset"] == 1
    elif move == "bulk":
        body = {"range_start": START, "range_end": END, "shift_minutes": 60}
        assert as_user(1).post("/events/bulk-move", json=body).json()["participants_reset"] == 1
    else:
        sql("UPDATE Events SET end_time = %s WHERE event_id = %s", LATER, event)
    assert sql("SELECT status FROM EventParticipants WHERE event_id = %s", event) == [("PENDING",)]
    actor = None if move == "direct" else "ana"
    # The move is listed before the reset it caused.
    assert history(as_user(1), event)[-2:] == [(actor, "EVENT", "UPDATE", None), (actor, "PARTICIPANT", "UPDATE", "ben")]


def test_moving_to_the_same_time_keeps_answers(as_user, event):
    body = {"new_start": START, "new_end": END}
    assert as_user(1).post(f"/events/{event}/reschedule", json=body).json()["participants_reset"] == 0
    assert sql("SELECT status FROM EventParticipants") == [("ACCEPTED",)]


def test_deleted_meetings_stay_in_the_activity(as_user, event):
    assert as_user(1).get("/history").json()[0]["can_open"] is True
    as_user(1).delete(f"/events/{event}")
    latest, *rest = as_user(1).get("/history").json()
    assert (latest["action"], latest["event_title"], latest["can_open"]) == ("DELETE", "Plan", False)
    assert latest["changes"]["guest_ids"]["old"] == [2]
    assert len(rest) == 3  # one DELETE entry, not another for each guest


def test_history_is_private(as_user, event):
    as_user(1).put(f"/events/{event}", json={"description": "Secret plans"})
    assert as_user(3).get(f"/history/events/{event}").json() == []
    assert as_user(3).get("/history").json() == []
    # A guest sees only the rows about themselves.
    assert history(as_user(2), event) == [
        ("ana", "PARTICIPANT", "INSERT", "ben"),
        ("ben", "PARTICIPANT", "UPDATE", "ben"),
    ]
    assert "Secret" not in as_user(2).get("/history").text


def test_activity_paging(as_user, event):
    everything = as_user(1).get("/history").json()
    first = as_user(1).get("/history?limit=2").json()
    second = as_user(1).get(f"/history?limit=2&before={first[-1]['audit_id']}").json()
    assert first + second == everything[:4]


def test_the_actor_does_not_leak_to_the_next_transaction(as_user, event):
    from app.database import pool

    with pool.connection() as conn:
        conn.execute("SELECT set_actor(1)")
        conn.commit()
        assert conn.execute("SELECT current_actor()").fetchone() == (None,)


def test_failed_writes_leave_no_history(as_user, event):
    before = history(as_user(1), event)
    assert as_user(1).put(f"/events/{event}", json={"title": "Bad", "end": START}).status_code == 422
    assert history(as_user(1), event) == before


@pytest.mark.parametrize("statement", ["UPDATE AuditLog SET actor_id = 3", "DELETE FROM AuditLog"])
def test_the_log_is_append_only(event, statement):
    with pytest.raises(psycopg.errors.RaiseException):
        sql(statement)


def test_owner_cannot_be_a_guest(event):
    with pytest.raises(psycopg.errors.RaiseException):
        sql("INSERT INTO EventParticipants (event_id, user_id) VALUES (%s, 1)", event)


def test_users_can_still_be_deleted(event):
    sql("DELETE FROM Users WHERE user_id = 2")
    sql("DELETE FROM Users WHERE user_id = 1")
    assert sql("SELECT count(*) FROM Events") == [(0,)]


def test_updated_at_is_automatic(event):
    [(before,)] = sql("SELECT updated_at FROM Events")
    sql("UPDATE Events SET title = 'Other'")
    [(after,)] = sql("SELECT updated_at FROM Events")
    assert after > before


def test_writes_fail_loudly_without_the_triggers(as_user, event):
    sql("ALTER FUNCTION set_actor(int) RENAME TO set_actor_gone")
    try:
        response = as_user(1).put(f"/events/{event}", json={"title": "Unlogged"})
        assert response.status_code == 503 and "init_db" in response.json()["detail"]
    finally:
        sql("ALTER FUNCTION set_actor_gone(int) RENAME TO set_actor")


def test_every_query_has_a_plan(as_user, event):
    before = sql("SELECT count(*) FROM AuditLog")
    for name in PLANNABLE:
        response = as_user(1).get(f"/queries/{name}/plan")
        assert response.status_code == 200, f"{name}: {response.text}"
        assert "cost=" in response.json()["plan"][0], name
    assert sql("SELECT count(*) FROM AuditLog") == before  # planned, never run


def test_plan_can_prefer_indexes(as_user):
    url = "/queries/10_history/get_event_history/plan"
    plan = "\n".join(as_user(1).get(url, params={"prefer_indexes": True}).json()["plan"])
    assert "idx_audit_" in plan


def test_schema_scripts_are_never_explained(as_user):
    assert as_user(1).get("/queries/00_schema/001_migrations/plan").status_code == 404
    assert as_user(1).get("/queries/00_schema/nope/plan").status_code == 404
