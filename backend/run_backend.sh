#!/bin/sh
# Database and LLM settings are read from .env (see .env.example).
cd "$(dirname "$0")" || exit 1
python3 -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
