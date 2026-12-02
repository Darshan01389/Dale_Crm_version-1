import pytest
import uuid
from datetime import datetime
from uuid import uuid4
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.lead import Lead
from app.models.company import Company
from app.models.task import Task
from app.models.ai_recommendation import AIRecommendation
from app.models.intelligence import (
    CustomerInteraction,
    ActionApproval,
    AgentAction,
    AuditLog,
    ModelVersion,
)
from app.schemas.ingestion import MultiSourceIngestRequest
from app.services.ingestion_service import IngestionService
from app.ml.conversion_engine import conversion_ml_service
from app.ml.priority_engine import DynamicLeadPriorityEngine
from app.ml.conversation_intelligence import ConversationIntelligenceEngine
from app.ml.xai_service import xai_service
from app.services.decision_engine import DecisionEngine
from app.services.agent_orchestrator import AgentOrchestrator
from app.services.monitoring_service import MonitoringService


# ─────────────────────────────────────────────────────────────────────────────
# 1. Multi-Source Ingestion & Identity Matching Tests
# ─────────────────────────────────────────────────────────────────────────────

def test_ingestion_normalization_and_deduplication(db: Session):
    company = Company(name="Acme Corp")
    db.add(company)
    db.flush()

    user = User(
        name="Rep One",
        email="rep1@acme.com",
        password_hash="fakehash",
        role="Sales Rep",
        company_id=company.id,
    )
    db.add(user)
    db.commit()

    # 1. Ingest new lead from Website
    req1 = MultiSourceIngestRequest(
        channel="website",
        source_platform="Landing Page Contact Form",
        title="  rahul sharma  ",
        email="RAHUL.SHARMA@Example.com",
        phone="9876543210",
        notes="Interested in enterprise CRM migration.",
        deal_value=250000.0,
        utm_source="google_ads",
    )

    res1 = IngestionService.ingest_lead(db, req1, owner_id=user.id, company_id=company.id)
    assert res1.success is True
    assert res1.is_duplicate is False
    assert res1.normalized_email == "rahul.sharma@example.com"
    assert res1.normalized_phone == "+919876543210"

    lead_in_db = db.query(Lead).filter(Lead.id == res1.lead_id).first()
    assert lead_in_db.title == "Rahul Sharma"
    assert lead_in_db.website_visits == 1

    # 2. Ingest duplicate from WhatsApp (same email & phone)
    req2 = MultiSourceIngestRequest(
        channel="whatsapp",
        source_platform="WhatsApp Cloud API",
        title="Rahul Sharma",
        email="rahul.sharma@example.com",
        phone="+91 98765 43210",
        notes="Following up regarding demo timing.",
    )

    res2 = IngestionService.ingest_lead(db, req2, owner_id=user.id, company_id=company.id)
    assert res2.success is True
    assert res2.is_duplicate is True
    assert res2.lead_id == res1.lead_id
    assert res2.match_type == "email_match"

    # Verify interaction history recorded for the duplicate
    interactions = db.query(CustomerInteraction).filter(CustomerInteraction.lead_id == res1.lead_id).all()
    assert len(interactions) == 2


# ─────────────────────────────────────────────────────────────────────────────
# 2. Intelligent Lead Scoring (Conversion Probability & Dynamic Priority)
# ─────────────────────────────────────────────────────────────────────────────

def test_conversion_probability_prediction():
    lead_input = {
        "title": "Anita Roy (VP of Sales)",
        "occupation": "VP of Sales",
        "education": "Postgraduate",
        "status": "proposal",
        "deal_value": 450000.0,
        "website_visits": 6,
        "days_since_last_contact": 2.0,
        "num_contacts": 5.0,
        "num_prev_contacts": 3.0,
    }

    pred = conversion_ml_service.predict_conversion_probability(lead_input)
    assert "conversion_probability" in pred
    assert 0.0 <= pred["conversion_probability"] <= 100.0
    assert "conversion_confidence" in pred
    assert "model_algorithm" in pred


def test_independent_dynamic_lead_priority():
    lead_input = {
        "title": "Sunil Varma",
        "occupation": "Director of IT",
        "notes": "Urgent enterprise demo needed. Pricing and quote requested.",
        "status": "proposal",
        "deal_value": 300000.0,
        "website_visits": 4,
        "days_since_last_contact": 1.5,
    }

    priority = DynamicLeadPriorityEngine.calculate_priority(
        lead_input,
        conversion_probability=82.0,
        sentiment_score=0.45,
    )

    assert priority["priority_level"] == "HIGH"
    assert priority["priority_score"] >= 70.0
    assert priority["urgency_level"] == "IMMEDIATE"
    assert len(priority["reasons"]) > 0
    # Must separate conversion probability from total priority
    assert priority["conversion_probability"] == 82.0


# ─────────────────────────────────────────────────────────────────────────────
# 3. Conversation Intelligence & Aspect-Based Sentiment Analysis
# ─────────────────────────────────────────────────────────────────────────────

def test_conversation_intelligence_aspects_and_objections():
    transcript = (
        "We really liked the product quality and user interface during the demo. "
        "However, the pricing is slightly expensive and over our approved budget for this quarter. "
        "Also, we need to know if you support custom API integrations with our legacy ERP."
    )

    result = ConversationIntelligenceEngine.analyze_communication(transcript, title="Karthik Rao")
    assert result["overall_sentiment"] in ["POSITIVE", "NEUTRAL", "NEGATIVE"]
    assert "aspect_sentiments" in result
    
    aspects = result["aspect_sentiments"]
    assert "product_quality" in aspects
    assert aspects["product_quality"]["label"] == "POSITIVE"
    assert "pricing" in aspects
    assert aspects["pricing"]["label"] == "NEGATIVE"

    # Objection detection
    assert len(result["identified_objections"]) > 0
    assert any(o["objection_type"] == "Budget Constraint" for o in result["identified_objections"])

    # Summary generation
    assert "Summary:" in result["summary"]


# ─────────────────────────────────────────────────────────────────────────────
# 4. Explainable AI (SHAP Waterfall Decomposition)
# ─────────────────────────────────────────────────────────────────────────────

def test_xai_conversion_and_priority_explanations():
    lead_dict = {
        "id": "test-lead-xai",
        "title": "Deepak Joshi",
        "occupation": "Chief Technology Officer",
        "status": "negotiation",
        "deal_value": 600000.0,
        "website_visits": 7,
        "stagnation_days": 1,
        "chi_score": 0.30,
        "notes": "Decision maker verified. Pricing approved."
    }

    # 1. SHAP Marginal Attribution for Priority (exact additivity)
    attr = xai_service.compute_lead_attribution(lead_dict)
    assert abs((attr.base_score + sum(a.marginal_contribution for a in attr.attributions)) - attr.total_score) < 1e-4

    # 2. Conversion Probability Explanation
    conv_expl = xai_service.compute_conversion_shap(lead_dict)
    assert "conversion_probability" in conv_expl
    assert len(conv_expl["positive_contributions"]) > 0
    assert "summary_explanation" in conv_expl


# ─────────────────────────────────────────────────────────────────────────────
# 5. Context-Aware Decision Engine
# ─────────────────────────────────────────────────────────────────────────────

def test_decision_engine_grounded_recommendations(db: Session):
    user = User(name="Manager", email="mgr@test.com", password_hash="pass", role="Manager")
    db.add(user)
    db.flush()

    lead = Lead(
        owner_id=user.id,
        title="Priya Nair",
        lead_company_name="Innovate Ltd",
        status="contacted",
        deal_value=350000.0,
        website_visits=5,
        notes="Requested a pricing walkthrough. Need to move quickly.",
        last_contacted_at=datetime.utcnow(),
    )
    db.add(lead)
    db.commit()

    decision = DecisionEngine.evaluate_lead(db, lead.id, persist_recommendations=True)
    assert "conversion_probability" in decision
    assert "priority" in decision
    assert len(decision["recommendations"]) > 0
    
    # Confirm recommendation persists in DB
    assert len(decision["persisted_recommendation_ids"]) > 0


# ─────────────────────────────────────────────────────────────────────────────
# 6. Controlled Agent Orchestration & Human Approval Workflow
# ─────────────────────────────────────────────────────────────────────────────

def test_controlled_agent_safe_tool_execution(db: Session):
    user = User(name="Rep User", email="rep_test@deal.com", password_hash="pass", role="Sales Rep")
    db.add(user)
    db.flush()

    lead = Lead(owner_id=user.id, title="Lead Target", status="new")
    db.add(lead)
    db.commit()

    # Safe tool: schedule follow-up
    res = AgentOrchestrator.propose_action(
        db,
        tool_name="schedule_follow_up",
        tool_arguments={
            "lead_id": lead.id,
            "title": "Call prospect to qualify",
            "due_in_days": 2,
            "priority": "high",
        },
        lead_id=lead.id,
    )
    assert res["status"] == "EXECUTED"
    assert res["requires_human_approval"] is False

    # Check task exists in DB
    task = db.query(Task).filter(Task.lead_id == lead.id).first()
    assert task is not None
    assert task.title == "Call prospect to qualify"


def test_controlled_agent_consequential_approval_gate(db: Session):
    manager = User(name="Sales Director", email="director@deal.com", password_hash="pass", role="Manager")
    db.add(manager)
    db.flush()

    lead = Lead(owner_id=manager.id, title="Big Deal Enterprise", status="proposal")
    db.add(lead)
    db.commit()

    # Consequential tool: update pipeline stage to won
    prop = AgentOrchestrator.propose_action(
        db,
        tool_name="update_pipeline_stage",
        tool_arguments={
            "lead_id": lead.id,
            "new_stage": "won",
            "justification": "Signed enterprise MSA received.",
        },
        lead_id=lead.id,
    )
    assert prop["status"] == "PENDING_APPROVAL"
    assert prop["requires_human_approval"] is True
    approval_id = uuid.UUID(prop["approval_id"])

    # Lead stage must NOT change before human approval
    db.refresh(lead)
    assert lead.status == "proposal"

    # Human Approval Execution
    approval_res = AgentOrchestrator.execute_approved_action(
        db, approval_id=approval_id, reviewer_id=manager.id, approved=True
    )
    assert approval_res["status"] == "EXECUTED"

    # Lead stage should now be verified updated
    db.refresh(lead)
    assert lead.status == "won"

    # Check Audit Log created
    audit = db.query(AuditLog).filter(AuditLog.target_id == str(lead.id)).first()
    assert audit is not None


# ─────────────────────────────────────────────────────────────────────────────
# 7. Monitoring Dashboard & Supervised Retraining
# ─────────────────────────────────────────────────────────────────────────────

def test_monitoring_dashboard_and_retraining(db: Session):
    dash = MonitoringService.get_monitoring_dashboard(db)
    assert "model_version" in dash
    assert "performance_metrics" in dash
    assert "agent_approval_metrics" in dash
    assert "recent_audit_trail" in dash

    # Test supervised retraining with promotion gate
    retrain_res = MonitoringService.retrain_model_supervised(db, actor_name="Director of Data")
    assert retrain_res["success"] is True
    assert "version_tag" in retrain_res
    assert retrain_res["lifecycle_event"] in ("MODEL_PROMOTED", "RETAINED_EXISTING")

    # Check candidate ModelVersion registered in DB with proper active flag matching gate outcome
    m_ver = db.query(ModelVersion).filter(ModelVersion.version_tag == retrain_res["version_tag"]).first()
    assert m_ver is not None
    assert m_ver.is_active is bool(retrain_res["promoted"])
