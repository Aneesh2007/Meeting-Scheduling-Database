"""Rule-based replies used when no LLM key is configured.

Covers common read-only questions so the chat stays useful offline.
"""
import re
from datetime import datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from app.services import availability, events_read, participants
from app.services.chat_format import event_lines, slot_lines

HELP = (
    "I'm running without a language model, so I can answer simple questions only. Try:\n"
    "• What's on today / tomorrow / this week?\n"
    "• What's my next meeting?\n"
    "• When am I free tomorrow?\n"
    "• Any pending invitations?\n"
    "• Find budget\n\n"
    "To create or change meetings by chatting, set LLM_API_KEY in .env and restart the backend."
)


def _period(text: str, now: datetime) -> tuple[str, datetime, datetime] | None:
    midnight = datetime.combine(now.date(), time.min, tzinfo=now.tzinfo)
    if "tomorrow" in text:
        return "tomorrow", midnight + timedelta(days=1), midnight + timedelta(days=2)
    if "today" in text:
        return "today", midnight, midnight + timedelta(days=1)
    if "next week" in text:
        monday = midnight + timedelta(days=7 - now.weekday())
        return "next week", monday, monday + timedelta(days=7)
    if "week" in text:
        monday = midnight - timedelta(days=now.weekday())
        return "this week", monday, monday + timedelta(days=7)
    return None


def reply(user_id: int, message: str, zone: ZoneInfo) -> tuple[str, list[dict[str, Any]]]:
    """Returns (reply text, events it is based on)."""
    text = message.lower()
    now = datetime.now(zone)
    period = _period(text, now)

    if "invit" in text:
        rows = participants.get_pending_invitations(user_id, 20)
        if not rows:
            return "You have no pending invitations.", []
        return "Waiting for your answer:\n" + event_lines(rows, zone), rows

    if re.search(r"\b(free|available|availability)\b", text):
        label, start, end = period or ("in the next 7 days", now, now + timedelta(days=7))
        slots = availability.suggest_slots([user_id], max(start, now), end, timedelta(minutes=30), zone) if end > now else []
        if not slots:
            return f"I found no free working-hours slots {label}.", []
        return f"Some 30-minute slots when you're free {label}:\n" + slot_lines(slots, zone), []

    if search := re.search(r"\b(?:find|search(?: for)?|look for)\s+(.+)", message, re.IGNORECASE):
        keyword = re.sub(r"^(?:my|the|a)\s+|\s+(?:meetings?|events?)$", "", search[1].strip(" ?.!\"'"), flags=re.IGNORECASE)
        rows = events_read.search_events_text(user_id, keyword, limit=10)
        if not rows:
            return f"No meetings match “{keyword}”.", []
        return f"Meetings matching “{keyword}”:\n" + event_lines(rows, zone), rows

    if re.search(r"\bnext (meeting|event|call)\b", text):
        row = events_read.get_next_event(user_id)
        return ("Your next meeting:\n" + event_lines([row], zone), [row]) if row else ("Nothing is coming up.", [])

    if period:
        label, start, end = period
        rows = events_read.list_events(user_id, start, end, 50)
        return (f"Your schedule {label}:\n" + event_lines(rows, zone), rows) if rows else (f"Nothing scheduled {label}.", [])

    if re.search(r"\b(upcoming|schedule|agenda|calendar|meetings|events)\b", text) and not re.search(
        r"\b(create|add|book|cancel|delete|move|reschedule|schedule (a|an|the))\b", text
    ):
        rows = events_read.get_upcoming(user_id, 10)
        return ("Coming up:\n" + event_lines(rows, zone), rows) if rows else ("Nothing is coming up.", [])

    return HELP, []
