from datetime import datetime, timedelta, timezone

import pytest

DAY = datetime(2035, 3, 5, tzinfo=timezone.utc)  # a Monday


def at(hour, day=0):
    return (DAY + timedelta(days=day, hours=hour)).isoformat()


@pytest.fixture
def make(as_user, people):
    def _make(owner=1, start=10, end=11, day=0, **extra):
        body = {"title": "Sync", "description": "Notes", "start": at(start, day), "end": at(end, day), **extra}
        response = as_user(owner).post("/events", json=body)
        assert response.status_code == 200, response.text
        return response.json()["event_id"]
    return _make


def test_list_includes_details(as_user, make):
    make(participant_ids=[2, 3])
    [event] = as_user(2).get("/events").json()
    assert event["description"] == "Notes"
    assert (event["owner_username"], event["participant_count"], event["role"]) == ("ana", 2, "PARTICIPANT")


@pytest.mark.parametrize("change", [
    {"end": at(9)}, {"start": "garbage"}, {"start": "2035-03-05T10:00:00"}, {"title": "x" * 101}, {"title": "   "},
])
def test_bad_events_are_rejected(as_user, people, change):
    body = {"title": "A", "start": at(10), "end": at(11), **change}
    assert as_user(1).post("/events", json=body).status_code == 422


def test_missing_body(as_user):
    assert as_user(1).post("/events").status_code == 422


def test_only_time_changes_reset_rsvps(as_user, make):
    event = make(participant_ids=[2])
    as_user(2).put(f"/events/{event}/respond", json={"status": "ACCEPTED"})
    assert as_user(1).put(f"/events/{event}", json={"title": "New"}).json()["participants_reset"] == 0
    assert as_user(1).put(f"/events/{event}", json={"end": at(12)}).json()["participants_reset"] == 1
    assert as_user(2).put(f"/events/{event}", json={"title": "Hijack"}).status_code == 404


def test_search_treats_wildcards_literally(as_user, make):
    make(title="100% done")
    make(title="Other")
    titles = lambda q: [e["title"] for e in as_user(1).get("/events/search", params={"q": q}).json()]
    assert titles("%") == ["100% done"]
    assert titles("OTHER") == ["Other"]


def test_declined_event_leaves_calendar(as_user, make):
    event = make(participant_ids=[2])
    assert len(as_user(2).get("/invitations/pending").json()) == 1
    as_user(2).put(f"/events/{event}/respond", json={"status": "DECLINED"})
    assert as_user(2).get("/events").json() == []


def test_suggestions_respect_hours_and_everyone(as_user, make):
    make(owner=1, start=9, end=12)
    make(owner=2, start=12, end=17)
    slots = as_user(1).get("/availability/suggest", params={
        "user_ids": "1,2", "range_start": at(0), "range_end": at(24), "duration_minutes": 30}).json()
    assert [s["start_time"][11:16] for s in slots] == ["17:00", "17:30"]
    weekend = as_user(1).get("/availability/suggest", params={
        "user_ids": "1", "range_start": at(0, 5), "range_end": at(0, 7)}).json()
    assert weekend == []
    assert as_user(1).get("/availability/suggest", params={
        "user_ids": "x", "range_start": at(0), "range_end": at(24)}).status_code == 422


def test_suggestions_use_the_callers_timezone(as_user, people):
    slots = as_user(1).get("/availability/suggest", params={
        "user_ids": "1", "range_start": at(0), "range_end": at(24), "timezone": "Asia/Kolkata", "limit": 1}).json()
    assert slots[0]["start_time"].startswith("2035-03-05T03:30")  # 09:00 in Kolkata


def test_bulk_move_preview_then_apply(as_user, make):
    mine = make(participant_ids=[2])
    make(owner=2)
    body = {"range_start": at(0), "range_end": at(24), "shift_minutes": 60}
    assert [e["event_id"] for e in as_user(1).post("/events/bulk-move/preview", json=body).json()] == [mine]
    assert as_user(1).post("/events/bulk-move", json=body).json() == {"events_moved": 1, "participants_reset": 1}
    assert as_user(1).get(f"/events/{mine}").json()["start_time"].startswith("2035-03-05T11:00")


def test_stars_and_duplicate(as_user, make):
    event = make()
    as_user(1).post("/calendar/entries", json={"event_id": event})
    assert as_user(1).get(f"/events/{event}").json()["starred"] is True
    copy = as_user(1).post(f"/events/{event}/duplicate", json={"new_start": at(15)}).json()
    assert copy["description"] == "Notes" and copy["end_time"].startswith("2035-03-05T16:00")


def test_user_search(as_user):
    assert [u["username"] for u in as_user(1).get("/users/", params={"q": "BE"}).json()] == ["ben"]
    assert as_user(1).get("/users/").status_code == 422  # no dumping the whole directory


def test_query_trace(as_user, make):
    make()
    response = as_user(1).get("/events")
    assert "01_events_read/list_events" in response.headers["X-Query-Trace"]
    assert "UserEvents" in as_user(1).get("/queries/01_events_read/list_events").json()["sql"]
    assert as_user(1).get("/queries/..%2F..%2Fapp/config").status_code == 404


@pytest.mark.parametrize("name", [
    "busiest-day", "events-by-day", "total-meeting-hours", "double-booked-events",
    "back-to-back-events", "frequent-collaborators", "longest-events",
])
def test_analytics(as_user, make, name):
    make(participant_ids=[2])
    make(start=10, end=12)
    response = as_user(1).get(f"/analytics/{name}", params={"range_start": at(0), "range_end": at(24)})
    assert response.status_code == 200, response.text
