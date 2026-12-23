
import logging

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import current_user, router as auth_router
from app.api.users import router as users_router
from app.api.events import router as events_router
from app.api.participants import router as participants_router
from app.api.invitations import router as invitations_router
from app.api.calendar import router as calendar_router
from app.api.availability import router as availability_router
from app.api.analytics import router as analytics_router
from app.api.chat import router as chat_router
from app.api.history import router as history_router
from app.api.queries import QueryTraceMiddleware, router as queries_router
from app.config import settings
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

# The frontend reaches the API through its own origin (Vite proxies /api), so CORS stays off
# unless a separately hosted frontend is listed in CORS_ORIGINS.
if settings.CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Query-Trace"],
    )

# Register API routes.
app.include_router(auth_router)

# Everything below needs a signed-in user, even routes that don't use the ID themselves.
signed_in = [Depends(current_user)]
app.include_router(users_router, dependencies=signed_in)
app.include_router(events_router, dependencies=signed_in)
app.include_router(participants_router, dependencies=signed_in)
app.include_router(invitations_router, dependencies=signed_in)
app.include_router(calendar_router, dependencies=signed_in)
app.include_router(availability_router, dependencies=signed_in)
app.include_router(analytics_router, dependencies=signed_in)
app.include_router(chat_router, dependencies=signed_in)
app.include_router(history_router, dependencies=signed_in)
app.include_router(queries_router, dependencies=signed_in)


@app.get("/health")
def health():
    try:
        with pool.connection() as conn:
            conn.execute("SELECT 1")
    except Exception as exc:
        logging.getLogger(__name__).warning("Health check failed: %s", exc)
        raise HTTPException(status_code=503, detail="Database unavailable.") from exc
    return {"status": "ok"}
