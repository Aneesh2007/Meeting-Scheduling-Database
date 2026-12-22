"""Plain-text formatting shared by the chat replies. All times use the user's timezone."""
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo


def _clock(moment: datetime) -> str:
    return f"{moment:%I:%M %p}".lstrip("0")


def when(start: datetime, end: datetime, zone: ZoneInfo) -> str:
    start, end = start.astimezone(zone), end.astimezone(zone)
    day = "%a %d %b"
    if start.date() == end.date():
        return f"{start:{day}}, {_clock(start)} – {_clock(end)}"
    return f"{start:{day}}, {_clock(start)} – {end:{day}}, {_clock(end)}"


def event_lines(rows: list[dict[str, Any]], zone: ZoneInfo) -> str:
    return "\n".join(f"• {row['title']} ({when(row['start_time'], row['end_time'], zone)})" for row in rows)


def slot_lines(rows: list[dict[str, Any]], zone: ZoneInfo) -> str:
    return "\n".join(f"• {when(row['start_time'], row['end_time'], zone)}" for row in rows)
