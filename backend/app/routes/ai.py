from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import List, Dict
from app.services.openai_message_service import _llm_request
from app.core.config import settings
from app.core.dependencies import get_current_user
from app.models.user import User

router = APIRouter(prefix="/ai", tags=["AI"])

class ChatRequest(BaseModel):
    message: str
    history: List[Dict[str, str]] = []


def _get_contextual_fallback(user_msg: str) -> str:
    msg = user_msg.lower()
    if any(k in msg for k in ["score", "scoring", "ai score", "lead score"]):
        return (
            "DaleIQ evaluates each lead using a hybrid predictive engine: combining tabular conversion models "
            "with contact completeness heuristics (+18 email, +15 verified phone, +12 company, +15 high-intent source) "
            "and VADER sentiment polarity. You can view full SHAP XAI factor attributions under the Intelligence Hub."
        )
    if any(k in msg for k in ["call", "coach", "objection", "battlecard", "voice"]):
        return (
            "Our Call Coach provides real-time in-call HUD assistance: detecting pricing, competitor, and timing objections "
            "with sub-second latency. It also extracts acoustic prosody metrics including the Customer Hesitation Index (CHI) "
            "and speech-to-pause ratios."
        )
    if any(k in msg for k in ["whatsapp", "chat", "message", "draft"]):
        return (
            "The WhatsApp Sales Agent autonomously engages incoming leads using consultative sales playbooks. "
            "When high buying intent or a quote request is detected, it automatically executes the human handoff rule, "
            "providing the assigned sales rep's direct contact details and flagging the lead as HOT."
        )
    if any(k in msg for k in ["pipeline", "deal", "kanban", "forecast", "stage"]):
        return (
            "You can manage deals visually across your 7 pipeline stages on the Deals Kanban board. "
            "When a deal is marked 'Closed Won', the system triggers cryptographic smart contract generation "
            "with SHA-256 integrity hashing and dynamic Razorpay UPI QR settlement."
        )
    return (
        f"I am your DaleIQ Copilot. I'm actively monitoring your sales pipeline, lead conversion probabilities, "
        f"and omnichannel interactions. How can I help accelerate your pipeline today?"
    )


@router.post("/chat")
async def chat_with_assistant(
    request: ChatRequest,
    current_user: User = Depends(get_current_user),
):
    if not settings.USE_OLLAMA_FOR_ALL:
        return {"reply": _get_contextual_fallback(request.message)}

    system_prompt = (
        "You are the DaleIQ AI Assistant. You help users manage their CRM, leads, and sales pipelines. "
        "You have deep knowledge of the project's features: Global Inbox, Team Pulse, Kanban Pipeline, Call Coach, and Forecast. "
        "Your goal is to help users automate their work and provide insights. "
        "Keep your answers concise, professional, and helpful."
    )

    messages = [{"role": "system", "content": system_prompt}]
    
    # Add history
    for msg in request.history:
        messages.append({"role": msg["role"], "content": msg["content"]})
    
    # Add current message
    messages.append({"role": "user", "content": request.message})

    body = {
        "model": settings.OLLAMA_MODEL,
        "temperature": 0.7,
        "messages": messages,
    }

    try:
        reply = _llm_request(body)
        return {"reply": reply}
    except Exception as e:
        return {"reply": _get_contextual_fallback(request.message)}
