"""HTTP endpoints for the MeetingWise LLM assistant."""
from fastapi import APIRouter, Depends

from app.api.auth import current_user_id
from app.services.chatbot import ChatRequest, chat

router = APIRouter(prefix="/chat", tags=["Chat assistant"])


@router.post("")
async def chat_endpoint(request: ChatRequest, user_id: int = Depends(current_user_id)):
    """Send one message to the assistant. Mutations are proposed, not executed."""
    return await chat(user_id=user_id, request=request)
