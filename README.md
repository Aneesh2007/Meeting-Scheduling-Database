# MeetingWise

DBMS project: a shared meeting calendar on PostgreSQL, with an assistant that proposes changes in plain language and a panel that shows the SQL behind every action.

## What it does

- Month, week, day and agenda views. Drag to move, drag an edge to resize, click a free slot to create.
- Guests, invitations, and accept or decline. Moving a meeting asks its guests to answer again.
- Overlap warnings, and "Find a time that suits everyone".
- Search, stars, duplicate, and shifting many meetings at once with a preview.
- Insights: hours, busiest days, overlaps, and who you meet most.
- Assistant: ask about your schedule, or create, move and delete meetings. Nothing changes until you confirm.
- SQL activity: the query files that ran, their timing, row counts and text.

There is no login. Anyone who can reach the backend can open any calendar, so run it locally only.

## Setup

You need Python 3.11+, Node 20.19+ and PostgreSQL with [pgvector](https://github.com/pgvector/pgvector) 0.5 or newer. The first `init_db.py` run creates the extension, which may need a superuser.

1. Create a database, copy `.env.example` to `backend/.env`, and fill it in.
2. Start the backend:

   ```
   cd backend
   python -m venv .venv
   .venv\Scripts\activate        (macOS/Linux: source .venv/bin/activate)
   pip install -r requirements.txt
   python init_db.py --demo       (leave out --demo for an empty calendar)
   uvicorn app.main:app --reload
   ```

3. Start the frontend in another terminal, then open http://localhost:5173:

   ```
   cd frontend
   npm install
   npm run dev
   ```

If the backend is not on http://localhost:8000, set `VITE_API_BASE_URL` in `frontend/.env`.

## Tests

The tests empty their database, so they only run against one whose name ends in `_test`.

```
cd backend
pip install -r requirements-dev.txt
set TEST_DB_NAME=meetingwise_test     (PowerShell: $env:TEST_DB_NAME="meetingwise_test")
pytest
```

## Layout

- `backend/queries/`: all SQL, one file per query
- `backend/app/services/`: Python wrappers around the queries, and the assistant
- `backend/app/api/`: HTTP routes (interactive docs at http://localhost:8000/docs)
- `frontend/src/`: React app
