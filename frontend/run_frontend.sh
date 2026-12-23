#!/bin/sh
# Forwards /api to the backend on port 8000. Set BACKEND_URL to use another address.
cd "$(dirname "$0")" || exit 1
npx vite
