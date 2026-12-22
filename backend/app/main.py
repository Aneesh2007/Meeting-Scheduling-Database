
import logging

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.api.users import router as users_router
from app.api.events import router as events_router
from app.api.participants import router as participants_router
from app.api.invitations import router as invitations_router
from app.api.calendar import router as calendar_router
from app.api.availability import router as availability_router
from app.api.analytics import router as analytics_router
from app.api.chat import router as chat_router
from app.api.queries import QueryTraceMiddleware, router as queries_router
from app.database import lifespan, pool
from app.errors import register_error_handlers
from app.services.chatbot import configure_utility_adapters
from app.services.chatbot_adapter import TeamUtilityAdapter


# Connect the chatbot to the existing event-management utilities.
configure_utility_adapters(TeamUtilityAdapter())


app = FastAPI(
    title="MeetingWise Backend",
    lifespan=lifespan,
)

register_error_handlers(app)
app.add_middleware(QueryTraceMiddleware)

# CORS for the frontend dev server. Vite picks another port when 5173 is busy.
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Query-Trace"],
)

# Register API routes.
app.include_router(users_router)
app.include_router(events_router)
app.include_router(participants_router)
app.include_router(invitations_router)
app.include_router(calendar_router)
app.include_router(availability_router)
app.include_router(analytics_router)
app.include_router(chat_router)
app.include_router(queries_router)


@app.get("/health")
def health():
    try:
        with pool.connection() as conn:
            conn.execute("SELECT 1")
    except Exception as exc:
        logging.getLogger(__name__).warning("Health check failed: %s", exc)
        raise HTTPException(status_code=503, detail="Database unavailable.") from exc
    return {"status": "ok"}
