"""Assistant behaviour with a scripted model, so no provider is called."""
import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.services import chatbot, event_index

START = (datetime.now(timezone.utc) + timedelta(days=30)).replace(hour=10, minute=0, second=0, microsecond=0)


class FakeLLM:
    """Replays a plan and records the prompt. Embeds text by whether it mentions money."""

    def __init__(self, plan, vector_size=1536):
        self.prompts = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._chat))
        self.embeddings = SimpleNamespace(create=self._embed)
        self.plan, self.vector_size = plan, vector_size

    async def _chat(self, *, messages, **_):
        self.prompts.append(messages)
        content = self.plan if isinstance(self.plan, str) else json.dumps(self.plan)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])

    async def _embed(self, *, input, **_):
        def vector(text):
            money = any(word in text.lower() for word in ("budget", "money"))
            return [1.0 if money else 0.0, 0.0 if money else 1.0] + [0.0] * (self.vector_size - 2)
        return SimpleNamespace(data=[SimpleNamespace(embedding=vector(text)) for text in input])


@pytest.fixture
def say(client, people, monkeypatch):
    monkeypatch.setattr(event_index, "_retry_at", 0.0)

    def _say(message, plan=None, user_id=1, vector_size=1536, **extra):
        _say.llm = FakeLLM(plan, vector_size) if plan is not None else None
        monkeypatch.setattr(chatbot, "_client", _say.llm)
        return client.post("/chat", json={
            "user_id": user_id, "message": message, "timezone": "Asia/Kolkata", **extra})
    return _say


def add_event(client, title="Budget sync", owner=1, participants=()):
    return client.post(f"/events?user_id={owner}", json={
        "title": title, "start": START.isoformat(), "end": (START + timedelta(minutes=45)).isoformat(),
        "participant_ids": list(participants)}).json()["event_id"]


def test_create_needs_confirmation_and_runs_once(client, say):
    reply = say("book it", {"intent": "create_event", "participants": ["ben"], "action": {
        "kind": "create_event", "payload": {"title": "Kickoff", "start_time": START.isoformat()}}}).json()
    pending = reply["pending_action"]
    assert "Kickoff" in pending["summary"] and "ben" in pending["summary"]
    assert client.get("/events?user_id=1").json() == []

    assert say("Confirm", user_id=2, confirm_action_id=pending["id"]).status_code == 404
    assert "created" in say("Confirm", confirm_action_id=pending["id"]).json()["reply"]
    [event] = client.get("/events?user_id=2").json()
    assert event["title"] == "Kickoff"
    assert say("Confirm", confirm_action_id=pending["id"]).status_code == 404


def test_moving_keeps_length_and_warns_about_overlap(client, say):
    event = add_event(client)
    add_event(client, "Standup")
    later = START + timedelta(minutes=15)
    pending = say("move it", {"intent": "update_event", "event_id": event, "action": {
        "kind": "update_event", "payload": {"start_time": later.isoformat()}}}).json()["pending_action"]
    assert "Standup" in pending["summary"]
    say("Confirm", confirm_action_id=pending["id"])
    moved = client.get(f"/events/{event}?user_id=1").json()
    assert datetime.fromisoformat(moved["end_time"]) == later + timedelta(minutes=45)


def test_cannot_change_someone_elses_or_unknown_event(client, say):
    event = add_event(client, owner=2, participants=[1])
    delete = {"intent": "delete_event", "event_id": event, "action": {"kind": "delete_event", "payload": {}}}
    assert say("delete it", delete).json()["pending_action"] is None
    assert say("delete it", {**delete, "event_id": 999}).json()["pending_action"] is None


def test_semantic_search_indexes_events_on_demand(client, say):
    add_event(client)
    add_event(client, "Standup")
    body = say("talks about money?", {"intent": "search_events", "search_query": "money"}).json()
    assert [s["title"] for s in body["sources"]] == ["Budget sync"]


def test_bad_embedding_size_falls_back_to_keywords(client, say):
    add_event(client)
    body = say("find budget", {"intent": "search_events", "search_query": "budget"}, vector_size=2048).json()
    assert [s["title"] for s in body["sources"]] == ["Budget sync"]


def test_prompt_has_local_time_and_find_slot_works(client, say):
    body = say("when are ben and I free?", {"intent": "find_slot", "participants": ["ben"], "duration_minutes": 45}).json()
    assert "you and ben" in body["reply"]
    assert "Asia/Kolkata" in say.llm.prompts[0][1]["content"]


@pytest.mark.parametrize("plan", ["not json", {"intent": "nonsense"}, {"intent": "create_event", "action": {"kind": "create_event", "payload": {}}}])
def test_unusable_plans_become_questions(say, plan):
    response = say("hm", plan)
    assert response.status_code == 200 and response.json()["reply"].endswith("?")


def test_works_without_a_key(client, say):
    add_event(client)
    assert "Budget sync" in say("find budget meetings").json()["reply"]
    assert "Budget sync" in say("what's my next meeting?").json()["reply"]
    assert "Budget sync" in say("show my upcoming meetings").json()["reply"]
    assert "free" in say("when am I free this week?").json()["reply"]
    assert "LLM_API_KEY" in say("schedule a call with ben").json()["reply"]
