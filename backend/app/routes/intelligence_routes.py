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
from app.ml.sentiment_transformer import TransformerSentimentClassifier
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


class RawIngestPayload(BaseModel):
    channel: str = Field(..., description="google_forms | external_db | website_form | social_ads | csv_excel | external_api | manual")
    source_platform: Optional[str] = None
    record: Dict[str, Any]
    quarantine_duplicates: bool = True


@router.post("/ingest/raw")
def ingest_raw_with_quarantine(
    payload: RawIngestPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Validates raw lead payload across channels; ingests clean records or persists
    invalid/duplicate records into the RejectedLead queue for user correction.
    """
    return IngestionService.ingest_raw_record_or_quarantine(
        db=db,
        raw=payload.record,
        channel=payload.channel,
        owner_id=current_user.id,
        company_id=current_user.company_id,
        source_platform=payload.source_platform,
        quarantine_duplicates=payload.quarantine_duplicates,
    )


@router.get("/rejected-leads")
def list_rejected_leads_queue(
    status_filter: Optional[str] = Query(None, alias="status"),
    reason_filter: Optional[str] = Query(None, alias="reason"),
    channel_filter: Optional[str] = Query(None, alias="channel"),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return {
        "records": IngestionService.list_rejected_leads(
            db,
            company_id=current_user.company_id,
            status_filter=status_filter,
            reason_filter=reason_filter,
            channel_filter=channel_filter,
            limit=limit,
        ),
        "stats": IngestionService.get_rejected_stats(db, company_id=current_user.company_id),
    }


@router.get("/rejected-leads/stats")
def get_rejected_leads_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return IngestionService.get_rejected_stats(db, company_id=current_user.company_id)


class RejectedLeadUpdate(BaseModel):
    updated_payload: Dict[str, Any]


@router.patch("/rejected-leads/{record_id}")
def update_rejected_lead_record(
    record_id: UUID,
    payload: RejectedLeadUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rec = IngestionService.update_rejected_record(
        db=db,
        record_id=record_id,
        updated_payload=payload.updated_payload,
        actor_name=current_user.name,
        company_id=current_user.company_id,
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Rejected lead record not found")
    return rec


@router.post("/rejected-leads/{record_id}/revalidate")
def revalidate_rejected_lead_record(
    record_id: UUID,
    check_duplicate: bool = Query(True),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rec = IngestionService.revalidate_rejected_record(
        db=db,
        record_id=record_id,
        actor_name=current_user.name,
        company_id=current_user.company_id,
        check_duplicate=check_duplicate,
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Rejected lead record not found")
    return rec


@router.post("/rejected-leads/{record_id}/reingest")
def reingest_rejected_lead_record(
    record_id: UUID,
    override_duplicate: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = IngestionService.reingest_rejected_record(
        db=db,
        record_id=record_id,
        owner_id=current_user.id,
        actor_name=current_user.name,
        company_id=current_user.company_id,
        override_duplicate=override_duplicate,
    )
    if not res.get("success") and res.get("error") == "Rejected record not found":
        raise HTTPException(status_code=404, detail="Rejected lead record not found")
    return res


@router.post("/rejected-leads/{record_id}/dismiss")
def dismiss_rejected_lead_record(
    record_id: UUID,
    reason: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rec = IngestionService.dismiss_rejected_record(
        db=db,
        record_id=record_id,
        actor_name=current_user.name,
        company_id=current_user.company_id,
        reason=reason,
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Rejected lead record not found")
    return rec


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
# MODULE 3: INTELLIGENT LEAD SCORING (CONVERSION PROBABILITY, QUALITY & PRIORITY)
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/scoring/models/comparison")
def get_scoring_model_comparison(
    current_user: User = Depends(get_current_user),
):
    """
    Returns benchmark comparison across Logistic Regression, Random Forest, CatBoost,
    and LightGBM across all 10 metrics, 5-fold CV, calibration details, and LODO domain evaluation.
    """
    return conversion_ml_service.get_model_comparison_summary()


@router.post("/scoring/domain-evaluation")
def run_domain_generalization_evaluation(
    algorithm: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    """
    Executes Leave-One-Domain-Out evaluation across Education, Real Estate,
    Automobile, and Financial Services using the champion (or specified) model.
    """
    summary = conversion_ml_service.get_model_comparison_summary()
    target_algo = algorithm or summary.get("champion_model") or "CatBoost"
    domain_results = conversion_ml_service.evaluate_leave_one_domain_out(algorithm=target_algo)
    if conversion_ml_service.bundle is not None:
        conversion_ml_service.bundle["domain_generalization"] = domain_results
    return {
        "algorithm": target_algo,
        "domain_generalization": domain_results,
    }


@router.get("/scoring/{lead_id}")
def get_lead_scoring(
    lead_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns three strictly decoupled outputs:
    1. Conversion Probability (Calibrated ML classification [0.0%, 100.0%])
    2. Lead Quality Score (Profile completeness, contactability & commercial fit [0-100])
    3. Dynamic Lead Priority (Independent HIGH/MEDIUM/LOW priority score + urgency + reasons)
    """
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead_dict = {
        "id": str(lead.id),
        "title": lead.title,
        "email": lead.email,
        "phone": lead.phone,
        "lead_company_name": lead.lead_company_name,
        "status": lead.status,
        "source": lead.source,
        "source_platform": lead.source_platform,
        "occupation": lead.occupation,
        "education": lead.education,
        "deal_value": lead.deal_value or 0.0,
        "website_visits": lead.website_visits or 0,
        "notes": lead.notes or "",
        "sentiment_compound": lead.sentiment_compound or 0.0,
    }

    conv_result = conversion_ml_service.predict_conversion_probability(lead_dict, db=db)
    conv_prob = conv_result["conversion_probability"]
    quality_result = conversion_ml_service.calculate_lead_quality(lead_dict)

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
        "lead_quality": quality_result,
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
    text: str = Field(..., min_length=1)
    lead_id: Optional[UUID] = None
    title: Optional[str] = None
    messages: Optional[List[Dict[str, Any]]] = None
    model_mode: str = Field("auto", description="auto | vader")


@router.get("/conversation/model-comparison")
def compare_conversation_sentiment_models(
    current_user: User = Depends(get_current_user),
):
    """Compare VADER baseline vs Hugging Face Transformer sentiment models using Macro-F1."""
    return TransformerSentimentClassifier.compare_macro_f1()


@router.post("/conversation/analyze")
def analyze_conversation_text(
    payload: TextAnalysisRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    NLP conversation intelligence returning:
    - Dual Transformer + VADER 3-class sentiment
    - Message-level sentiment timeline & trend
    - Explicit BANT extraction (Budget, Authority, Need, Timeline)
    - Buying signals, objections, customer intent, aspect sentiments, summary & recommended next action
    """
    result = ConversationIntelligenceEngine.analyze_communication(
        payload.text,
        title=payload.title,
        messages=payload.messages,
        model_mode=payload.model_mode,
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


@router.get("/monitoring/drift")
def get_drift_metrics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Automated PSI and Kolmogorov-Smirnov drift detection across lead features and prediction confidence."""
    return MonitoringService.compute_drift_report(db, company_id=current_user.company_id)


@router.post("/monitoring/retrain")
def trigger_supervised_retraining(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Triggers candidate model training + held-out promotion gate evaluation.
    Only promotes if candidate improves over active champion.
    """
    allowed_roles = ["Owner / Admin", "Owner", "Admin", "Sales Admin", "Super Admin", "Manager"]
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
    target_id: Optional[str] = None
    rating: Optional[int] = Field(None, ge=-1, le=5)
    comment: Optional[str] = None
    actual_outcome: Optional[str] = None


@router.get("/feedback")
def list_user_feedback(
    lead_id: Optional[UUID] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve feedback history for model predictions and recommendations."""
    return {
        "feedback": MonitoringService.list_feedback(
            db, lead_id=lead_id, company_id=current_user.company_id, limit=limit
        )
    }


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
        target_id=payload.target_id,
    )
    return {"success": True, "feedback_id": str(fb.id), "message": "Feedback recorded."}
