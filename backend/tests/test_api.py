from datetime import datetime, timedelta, timezone

import pytest

DAY = datetime(2035, 3, 5, tzinfo=timezone.utc)  # a Monday


def at(hour, day=0):
    return (DAY + timedelta(days=day, hours=hour)).isoformat()


@pytest.fixture
def make(client, people):
    def _make(owner=1, start=10, end=11, day=0, **extra):
        body = {"title": "Sync", "description": "Notes", "start": at(start, day), "end": at(end, day), **extra}
        response = client.post(f"/events?user_id={owner}", json=body)
        assert response.status_code == 200, response.text
        return response.json()["event_id"]
    return _make


def test_list_includes_details(client, make):
    make(participant_ids=[2, 3])
    [event] = client.get("/events", params={"user_id": 2}).json()
    assert event["description"] == "Notes"
    assert (event["owner_username"], event["participant_count"], event["role"]) == ("ana", 2, "PARTICIPANT")


@pytest.mark.parametrize("change", [
    {"end": at(9)}, {"start": "garbage"}, {"start": "2035-03-05T10:00:00"}, {"title": "x" * 101}, {"title": "   "},
])
def test_bad_events_are_rejected(client, people, change):
    body = {"title": "A", "start": at(10), "end": at(11), **change}
    assert client.post("/events?user_id=1", json=body).status_code == 422


def test_unknown_user_and_missing_body(client, people):
    body = {"title": "A", "start": at(10), "end": at(11)}
    assert client.post("/events?user_id=99", json=body).status_code == 404
    assert client.post("/events?user_id=1").status_code == 422


def test_only_time_changes_reset_rsvps(client, make):
    event = make(participant_ids=[2])
    client.put(f"/events/{event}/respond?user_id=2", json={"status": "ACCEPTED"})
    assert client.put(f"/events/{event}?user_id=1", json={"title": "New"}).json()["participants_reset"] == 0
    assert client.put(f"/events/{event}?user_id=1", json={"end": at(12)}).json()["participants_reset"] == 1
    assert client.put(f"/events/{event}?user_id=2", json={"title": "Hijack"}).status_code == 404


def test_search_treats_wildcards_literally(client, make):
    make(title="100% done")
    make(title="Other")
    titles = lambda q: [e["title"] for e in client.get("/events/search", params={"user_id": 1, "q": q}).json()]
    assert titles("%") == ["100% done"]
    assert titles("OTHER") == ["Other"]


def test_declined_event_leaves_calendar(client, make):
    event = make(participant_ids=[2])
    assert len(client.get("/invitations/pending?user_id=2").json()) == 1
    client.put(f"/events/{event}/respond?user_id=2", json={"status": "DECLINED"})
    assert client.get("/events?user_id=2").json() == []


def test_suggestions_respect_hours_and_everyone(client, make):
    make(owner=1, start=9, end=12)
    make(owner=2, start=12, end=17)
    slots = client.get("/availability/suggest", params={
        "user_ids": "1,2", "range_start": at(0), "range_end": at(24), "duration_minutes": 30}).json()
    assert [s["start_time"][11:16] for s in slots] == ["17:00", "17:30"]
    weekend = client.get("/availability/suggest", params={
        "user_ids": "1", "range_start": at(0, 5), "range_end": at(0, 7)}).json()
    assert weekend == []
    assert client.get("/availability/suggest", params={
        "user_ids": "x", "range_start": at(0), "range_end": at(24)}).status_code == 422


def test_suggestions_use_the_callers_timezone(client, people):
    slots = client.get("/availability/suggest", params={
        "user_ids": "1", "range_start": at(0), "range_end": at(24), "timezone": "Asia/Kolkata", "limit": 1}).json()
    assert slots[0]["start_time"].startswith("2035-03-05T03:30")  # 09:00 in Kolkata


def test_bulk_move_preview_then_apply(client, make):
    mine = make(participant_ids=[2])
    make(owner=2)
    body = {"range_start": at(0), "range_end": at(24), "shift_minutes": 60}
    assert [e["event_id"] for e in client.post("/events/bulk-move/preview?user_id=1", json=body).json()] == [mine]
    assert client.post("/events/bulk-move?user_id=1", json=body).json() == {"events_moved": 1, "participants_reset": 1}
    assert client.get(f"/events/{mine}?user_id=1").json()["start_time"].startswith("2035-03-05T11:00")


def test_stars_and_duplicate(client, make):
    event = make()
    client.post("/calendar/entries?user_id=1", json={"event_id": event})
    assert client.get(f"/events/{event}?user_id=1").json()["starred"] is True
    copy = client.post(f"/events/{event}/duplicate?user_id=1", json={"new_start": at(15)}).json()
    assert copy["description"] == "Notes" and copy["end_time"].startswith("2035-03-05T16:00")


def test_users(client, people):
    assert client.post("/users/", json={"username": "ANA", "email": "z@example.com"}).status_code == 409
    assert client.post("/users/", json={"username": "z", "email": "nope"}).status_code == 422


def test_query_trace(client, make):
    make()
    response = client.get("/events?user_id=1")
    assert "01_events_read/list_events" in response.headers["X-Query-Trace"]
    assert "UserEvents" in client.get("/queries/01_events_read/list_events").json()["sql"]
    assert client.get("/queries/..%2F..%2Fapp/config").status_code == 404


@pytest.mark.parametrize("name", [
    "busiest-day", "events-by-day", "total-meeting-hours", "double-booked-events",
    "back-to-back-events", "frequent-collaborators", "longest-events",
])
def test_analytics(client, make, name):
    make(participant_ids=[2])
    make(start=10, end=12)
    response = client.get(f"/analytics/{name}", params={"user_id": 1, "range_start": at(0), "range_end": at(24)})
    assert response.status_code == 200, response.text
