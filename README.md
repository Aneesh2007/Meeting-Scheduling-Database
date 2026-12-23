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

## Accounts

- People sign up with a name, email and password. Every API route works only for the signed-in user.
- Passwords are stored as salted scrypt hashes. Sessions live in the `Sessions` table for 14 days, in an HttpOnly cookie, and only a hash of the cookie is stored.
- Any signed-in person can look up others by name or email to invite them, and can see when they are busy but not why.
- Demo accounts, and accounts made before login existed, have no password until you set one:

  ```
  cd backend
  python set_password.py --demo
  python set_password.py someone@example.com
  ```

- There is no email verification or password reset by email yet.
- Over HTTPS, set `COOKIE_SECURE=true` in `backend/.env`.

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
   python set_password.py --demo  (choose a password for the demo accounts)
   uvicorn app.main:app --reload
   ```

3. Start the frontend in another terminal, then open http://localhost:5173:

   ```
   cd frontend
   npm install
   npm run dev
   ```

The dev server forwards `/api` to http://127.0.0.1:8000. Set the `BACKEND_URL` environment variable to use another address.

After updating the code, run `python init_db.py` again. It adds missing tables and keeps your data.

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
