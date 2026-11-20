from __future__ import annotations

import uuid
from typing import Dict, Any, List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.models.lead import Lead
from app.models.ai_recommendation import AIRecommendation
from app.models.intelligence import (
    CustomerInteraction,
    ActionApproval,
    AgentAction,
    AuditLog,
    ConversationInsight,
    UserFeedback,
)
from app.schemas.ingestion import (
    MultiSourceIngestRequest,
    IngestionResponse,
    BatchIngestRequest,
    BatchIngestResponse,
    CustomerInteractionResponse,
)
from app.services.ingestion_service import IngestionService
from app.ml.conversion_engine import conversion_ml_service
from app.ml.priority_engine import DynamicLeadPriorityEngine
from app.ml.conversation_intelligence import ConversationIntelligenceEngine
from app.ml.xai_service import xai_service
from app.services.decision_engine import DecisionEngine
from app.services.agent_orchestrator import AgentOrchestrator
from app.services.monitoring_service import MonitoringService

router = APIRouter(prefix="/intelligence", tags=["Dale Intelligence Platform"])


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 1 & 2: MULTI-SOURCE INGESTION & CUSTOMER DATA MANAGEMENT
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/ingest", response_model=IngestionResponse, status_code=status.HTTP_201_CREATED)
def ingest_lead_endpoint(
    payload: MultiSourceIngestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Ingests customer data from Website, WhatsApp, Forms, Social, Calls, Webhooks, or Manual input.
    Validates, normalises, runs duplicate detection, and records customer interaction.
    """
    try:
        response = IngestionService.ingest_lead(
            db, payload, owner_id=current_user.id, company_id=current_user.company_id
        )
        return response
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Ingestion failed: {str(e)}")


@router.post("/ingest/batch", response_model=BatchIngestResponse)
def batch_ingest_endpoint(
    payload: BatchIngestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Batch ingests multiple leads with deduplication and error isolation.
    """
    return IngestionService.batch_ingest(
        db, payload, owner_id=current_user.id, company_id=current_user.company_id
    )


@router.get("/interactions/{lead_id}", response_model=List[CustomerInteractionResponse])
def get_customer_interactions(
    lead_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Retrieves full customer interaction history across all communication channels.
    """
    interactions = (
        db.query(CustomerInteraction)
        .filter(CustomerInteraction.lead_id == lead_id)
        .order_by(CustomerInteraction.occurred_at.desc())
        .all()
    )
    return interactions


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 3: INTELLIGENT LEAD SCORING (CONVERSION PROBABILITY & LEAD PRIORITY)
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/scoring/{lead_id}")
def get_lead_scoring(
    lead_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns separate outputs:
    1. Conversion Probability (ML classification estimation [0.0%, 100.0%])
    2. Dynamic Lead Priority (Independent HIGH/MEDIUM/LOW priority score + explicit reasons)
    """
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead_dict = {
        "id": str(lead.id),
        "title": lead.title,
        "status": lead.status,
        "source": lead.source,
        "occupation": lead.occupation,
        "education": lead.education,
        "deal_value": lead.deal_value or 0.0,
        "website_visits": lead.website_visits or 0,
        "notes": lead.notes or "",
        "sentiment_compound": lead.sentiment_compound or 0.0,
    }

    conv_result = conversion_ml_service.predict_conversion_probability(lead_dict, db=db)
    conv_prob = conv_result["conversion_probability"]

    priority_result = DynamicLeadPriorityEngine.calculate_priority(
        lead_dict,
        conversion_probability=conv_prob,
        sentiment_score=lead.sentiment_compound,
        db=db,
    )

    return {
        "lead_id": str(lead.id),
        "lead_title": lead.title,
        "status": lead.status,
        "conversion_probability": conv_result,
        "dynamic_lead_priority": priority_result,
    }


@router.post("/scoring/recalculate/{lead_id}")
def recalculate_scoring(
    lead_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Forces recalculation of both ML models on live CRM data and persists priority history.
    """
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    eval_result = DecisionEngine.evaluate_lead(
        db, lead_id, company_id=current_user.company_id, persist_recommendations=False
    )

    DynamicLeadPriorityEngine.record_priority_history(
        db, lead.id, eval_result["priority"], company_id=current_user.company_id
    )

    return {
        "message": "Scoring successfully recalculated and audit record created.",
        "conversion_probability": eval_result["conversion_probability"],
        "priority": eval_result["priority"],
    }


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 4: CONVERSATION INTELLIGENCE AND SENTIMENT ANALYSIS
# ─────────────────────────────────────────────────────────────────────────────

class TextAnalysisRequest(BaseModel):
    text: str = Field(..., min_length=2)
    lead_id: Optional[UUID] = None
    title: Optional[str] = None


@router.post("/conversation/analyze")
def analyze_conversation_text(
    payload: TextAnalysisRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    NLP conversation intelligence returning:
    - Overall sentiment (Positive/Negative/Neutral)
    - Aspect-based sentiment analysis (quality, pricing, service, delivery, requirements, competitors)
    - Identified customer objections
    - Customer intent & interests
    - Conversation summary
    """
    result = ConversationIntelligenceEngine.analyze_communication(
        payload.text, title=payload.title
    )

    # If lead_id is provided, optionally store conversation insight
    if payload.lead_id:
        insight = ConversationInsight(
            company_id=current_user.company_id,
            lead_id=payload.lead_id,
            overall_sentiment=result["overall_sentiment"],
            sentiment_score=result["sentiment_score"],
            primary_intent=result["primary_intent"],
            identified_objections=result["identified_objections"],
            extracted_interests=result["extracted_interests"],
            aspect_sentiments=result["aspect_sentiments"],
            conversation_summary=result["summary"],
            raw_transcript_snippet=payload.text[:500],
        )
        db.add(insight)
        db.commit()

    return result


@router.get("/conversation/{lead_id}")
def get_lead_conversation_insights(
    lead_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Retrieves stored conversation insights for a specific lead.
    """
    insights = (
        db.query(ConversationInsight)
        .filter(ConversationInsight.lead_id == lead_id)
        .order_by(ConversationInsight.created_at.desc())
        .all()
    )
    return insights


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 5: EXPLAINABLE ARTIFICIAL INTELLIGENCE (SHAP & ATTRIBUTIONS)
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/xai/attribution/{lead_id}")
def get_lead_xai_attribution(
    lead_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns exact game-theoretic SHAP marginal feature attributions for lead priority.
    Satisfies additivity: S(x) = phi_0 + sum(phi_i).
    """
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead_dict = {
        "id": str(lead.id),
        "title": lead.title,
        "occupation": lead.occupation,
        "deal_value": lead.deal_value or 0.0,
        "website_visits": lead.website_visits or 0,
        "notes": lead.notes or "",
        "stagnation_days": 10,
    }
    return xai_service.compute_lead_attribution(lead_dict)


@router.get("/xai/conversion-explanation/{lead_id}")
def get_conversion_probability_explanation(
    lead_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns positive and negative feature contributions grounded in the trained ML Conversion model.
    """
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead_dict = {
        "id": str(lead.id),
        "title": lead.title,
        "status": lead.status,
        "occupation": lead.occupation,
        "education": lead.education,
        "deal_value": lead.deal_value or 0.0,
        "website_visits": lead.website_visits or 0,
        "days_since_last_contact": 4.0,
    }
    return xai_service.compute_conversion_shap(lead_dict)


class RemediationRequest(BaseModel):
    feature_key: str
    lead_name: str
    company_name: Optional[str] = None


@router.post("/xai/remediation")
def get_actionable_remediation(
    payload: RemediationRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Generates actionable remediation playbooks for negative risk factors.
    """
    return xai_service.generate_remediation_sequence(
        payload.feature_key, payload.lead_name, payload.company_name
    )


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 6: CONTEXT-AWARE DECISION ENGINE
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/decisions/{lead_id}")
def evaluate_lead_decision(
    lead_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Executes context-aware decision engine combining customer profile, interaction recency,
    conversion probability, lead priority, sentiment, and intent into grounded recommendations.
    """
    try:
        return DecisionEngine.evaluate_lead(
            db, lead_id, company_id=current_user.company_id, persist_recommendations=True
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/recommendations")
def list_ai_recommendations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Lists recent AI recommendations across active leads.
    """
    return db.query(AIRecommendation).order_by(AIRecommendation.created_at.desc()).limit(50).all()


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 7 & 8: CONTROLLED AGENT ORCHESTRATION & HUMAN APPROVAL CENTER
# ─────────────────────────────────────────────────────────────────────────────

class ProposeActionRequest(BaseModel):
    tool_name: str
    tool_arguments: Dict[str, Any]
    lead_id: Optional[UUID] = None
    rationale: Optional[str] = None


@router.post("/agent/propose-action")
def propose_agent_action(
    payload: ProposeActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Proposes a controlled agent action using predefined safe tools and validated APIs.
    Consequential operations (stage changes, reassignments) automatically queue for human approval.
    """
    try:
        return AgentOrchestrator.propose_action(
            db,
            tool_name=payload.tool_name,
            tool_arguments=payload.tool_arguments,
            actor_name=f"User Agent ({current_user.name})",
            company_id=current_user.company_id,
            lead_id=payload.lead_id,
            rationale=payload.rationale,
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/agent/actions")
def list_agent_actions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Lists recent proposed and executed agent actions.
    """
    return (
        db.query(AgentAction)
        .order_by(AgentAction.created_at.desc())
        .limit(50)
        .all()
    )


@router.get("/approvals/pending")
def list_pending_approvals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns pending actions awaiting human approval.
    """
    query = db.query(ActionApproval).filter(ActionApproval.status == "PENDING")
    if current_user.company_id:
        query = query.filter(ActionApproval.company_id == current_user.company_id)
    return query.order_by(ActionApproval.created_at.desc()).all()


class ReviewApprovalRequest(BaseModel):
    approved: bool
    rejection_reason: Optional[str] = None


@router.post("/approvals/{approval_id}/review")
def review_approval(
    approval_id: UUID,
    payload: ReviewApprovalRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Reviews a pending action: approve to execute with verification, or reject.
    Enforces Role-Based Access Control (Manager, Admin, Team Lead).
    """
    allowed_roles = ["Manager", "Owner / Admin", "Team Lead", "Sales Admin", "Super Admin"]
    if current_user.role not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only managers and administrators are authorized to approve agent actions.",
        )

    try:
        return AgentOrchestrator.execute_approved_action(
            db,
            approval_id=approval_id,
            reviewer_id=current_user.id,
            approved=payload.approved,
            rejection_reason=payload.rejection_reason,
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/approvals/history")
def list_approval_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Lists resolved approvals (approved or rejected) for audit compliance.
    """
    query = db.query(ActionApproval).filter(ActionApproval.status != "PENDING")
    if current_user.company_id:
        query = query.filter(ActionApproval.company_id == current_user.company_id)
    return query.order_by(ActionApproval.reviewed_at.desc()).limit(50).all()


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 9: AUDIT LOGS
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/audit-logs")
def list_audit_logs(
    event_type: Optional[str] = None,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Retrieves enterprise tamper-evident audit logs.
    """
    query = db.query(AuditLog)
    if current_user.company_id:
        query = query.filter(AuditLog.company_id == current_user.company_id)
    if event_type:
        query = query.filter(AuditLog.event_type == event_type)
    return query.order_by(AuditLog.timestamp.desc()).limit(limit).all()


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 10: FEEDBACK & MODEL MONITORING DASHBOARD
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/monitoring/dashboard")
def get_monitoring_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Complete telemetry: model benchmarks (Accuracy, Precision, Recall, F1, ROC-AUC),
    approval/rejection rates, sentiment distributions, and conversion drift.
    """
    return MonitoringService.get_monitoring_dashboard(db, company_id=current_user.company_id)


@router.post("/monitoring/retrain")
def trigger_supervised_retraining(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Triggers supervised model retraining and champion selection.
    Strictly restricted to Admin and Manager roles.
    """
    allowed_roles = ["Owner / Admin", "Sales Admin", "Super Admin", "Manager"]
    if current_user.role not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators and managers may trigger model retraining.",
        )

    return MonitoringService.retrain_model_supervised(
        db, actor_name=current_user.name, company_id=current_user.company_id
    )


class FeedbackRequest(BaseModel):
    lead_id: UUID
    feedback_type: str = Field(..., description="PREDICTION_ACCURACY, RECOMMENDATION_USEFULNESS, PRIORITY_CORRECTION")
    rating: Optional[int] = Field(None, ge=1, le=5)
    comment: Optional[str] = None
    actual_outcome: Optional[str] = None


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
def submit_user_feedback(
    payload: FeedbackRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Records verified human feedback on model predictions and agent recommendations.
    """
    fb = MonitoringService.record_feedback(
        db,
        lead_id=payload.lead_id,
        feedback_type=payload.feedback_type,
        user_id=current_user.id,
        company_id=current_user.company_id,
        rating=payload.rating,
        comment=payload.comment,
        actual_outcome=payload.actual_outcome,
    )
    return {"success": True, "feedback_id": str(fb.id), "message": "Feedback recorded."}
