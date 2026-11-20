import uuid
from datetime import datetime
from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    Boolean,
    JSON,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.core.database import Base


class CustomerInteraction(Base):
    """
    Unified multi-channel customer interaction history across:
    Website enquiries, WhatsApp, Social media, Forms, Voice calls, Manual entries, Webhooks.
    """
    __tablename__ = "customer_interactions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    channel = Column(String(50), nullable=False, index=True)  # website, whatsapp, form, call, email, social, manual
    interaction_type = Column(String(50), nullable=False)  # inbound_message, outbound_call, form_submission, inquiry
    direction = Column(String(20), nullable=False, default="inbound")  # inbound | outbound
    summary = Column(String(255), nullable=True)
    content = Column(Text, nullable=False)
    channel_metadata = Column(JSON, nullable=True)  # custom payload, headers, utm, form fields
    external_reference_id = Column(String(100), nullable=True, index=True)  # webhook msg id, wa message id
    occurred_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    lead = relationship("Lead", backref="customer_interactions")
    user = relationship("User", backref="logged_interactions")


class LeadPrediction(Base):
    """
    Historical log of ML-generated Conversion Probability and priority scores for auditability and monitoring.
    """
    __tablename__ = "lead_predictions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)
    model_version = Column(String(50), nullable=False, default="v1.0.0")

    conversion_probability = Column(Float, nullable=False)  # 0.0 to 100.0 %
    conversion_confidence = Column(Float, nullable=True)  # 0.0 to 1.0 calibrated confidence
    raw_score = Column(Float, nullable=True)  # Pre-calibration or regression score

    features_snapshot = Column(JSON, nullable=True)  # Snapshot of feature vector at prediction time
    shap_attributions = Column(JSON, nullable=True)  # SHAP waterfall decomposition
    predicted_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)

    lead = relationship("Lead", backref="prediction_records")


class LeadPriorityHistory(Base):
    """
    Dynamic Lead Priority scoring history (High, Medium, Low) independent from conversion probability.
    """
    __tablename__ = "lead_priority_history"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)

    priority_level = Column(String(20), nullable=False, index=True)  # HIGH, MEDIUM, LOW
    priority_score = Column(Float, nullable=False)  # 0.0 to 100.0 numeric priority index
    urgency_level = Column(String(20), nullable=True)  # IMMEDIATE, NORMAL, LOW
    reasons = Column(JSON, nullable=True)  # List of explanatory reason strings
    calculated_by = Column(String(50), nullable=False, default="dynamic_priority_engine")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)

    lead = relationship("Lead", backref="priority_history")


class ConversationInsight(Base):
    """
    Rich aspect-based sentiment, customer intent, objection detection, and conversation summaries.
    """
    __tablename__ = "conversation_insights"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)
    voice_recording_id = Column(UUID(as_uuid=True), ForeignKey("voice_recordings.id", ondelete="SET NULL"), nullable=True, index=True)

    overall_sentiment = Column(String(20), nullable=False)  # POSITIVE, NEGATIVE, NEUTRAL
    sentiment_score = Column(Float, nullable=False)  # -1.0 to 1.0 compound score
    primary_intent = Column(String(100), nullable=True)  # e.g., Pricing Inquiry, Ready to Buy, Competitor Comparison
    identified_objections = Column(JSON, nullable=True)  # list of objections
    extracted_interests = Column(JSON, nullable=True)  # list of topics/interests
    aspect_sentiments = Column(JSON, nullable=True)  # {product_quality: +0.8, pricing: -0.4, service: +0.6, ...}
    conversation_summary = Column(Text, nullable=True)

    raw_transcript_snippet = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)

    lead = relationship("Lead", backref="conversation_insights")
    voice_recording = relationship("VoiceRecording", backref="conversation_insights")


class AgentTask(Base):
    """
    AI Agent Task plan and context execution unit.
    """
    __tablename__ = "agent_tasks"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    task_type = Column(String(50), nullable=False)  # LEAD_ASSIGNMENT, FOLLOW_UP_SCHEDULING, REMINDER_GENERATION, PIPELINE_UPDATE
    goal_description = Column(Text, nullable=False)
    status = Column(String(30), nullable=False, default="PENDING")  # PENDING, IN_PROGRESS, COMPLETED, FAILED, CANCELLED
    context_data = Column(JSON, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)


class AgentAction(Base):
    """
    Controlled agent tool execution record with strict idempotency and parameter validation.
    """
    __tablename__ = "agent_actions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    task_id = Column(UUID(as_uuid=True), ForeignKey("agent_tasks.id", ondelete="CASCADE"), nullable=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="SET NULL"), nullable=True, index=True)

    tool_name = Column(String(100), nullable=False)  # e.g., assign_lead, schedule_follow_up, create_reminder
    action_type = Column(String(50), nullable=False)  # RECOMMENDATION vs EXECUTION
    tool_arguments = Column(JSON, nullable=False)
    idempotency_key = Column(String(100), unique=True, nullable=False, index=True)

    requires_human_approval = Column(Boolean, nullable=False, default=False)
    execution_status = Column(String(30), nullable=False, default="PROPOSED")  # PROPOSED, APPROVED, EXECUTED, FAILED, REJECTED
    execution_result = Column(JSON, nullable=True)
    error_message = Column(Text, nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    executed_at = Column(DateTime, nullable=True)

    task = relationship("AgentTask", backref="actions")


class ActionApproval(Base):
    """
    Human-in-the-Loop approval queue for consequential agent actions.
    """
    __tablename__ = "action_approvals"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    action_id = Column(UUID(as_uuid=True), ForeignKey("agent_actions.id", ondelete="CASCADE"), nullable=False, index=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="SET NULL"), nullable=True, index=True)

    requested_by = Column(String(50), nullable=False, default="autonomous_agent")
    reviewed_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    action_summary = Column(String(255), nullable=False)
    action_reason = Column(Text, nullable=False)
    status = Column(String(30), nullable=False, default="PENDING", index=True)  # PENDING, APPROVED, REJECTED
    rejection_reason = Column(Text, nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    reviewed_at = Column(DateTime, nullable=True)

    action = relationship("AgentAction", backref="approval_request")
    reviewer = relationship("User", backref="approved_actions")


class AuditLog(Base):
    """
    Enterprise tamper-evident audit logging for all security events, predictions, approvals, and tool actions.
    """
    __tablename__ = "audit_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    event_type = Column(String(50), nullable=False, index=True)  # AUTH, LEAD_PREDICTION, AGENT_ACTION, APPROVAL, DATA_INGESTION
    actor = Column(String(100), nullable=False)  # User email or 'System AI Agent'
    target_entity = Column(String(50), nullable=True)  # Lead, Deal, AgentAction, etc.
    target_id = Column(String(100), nullable=True, index=True)

    action_details = Column(JSON, nullable=True)
    ip_address = Column(String(50), nullable=True)
    status = Column(String(20), nullable=False, default="SUCCESS")  # SUCCESS | FAILED
    timestamp = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class ModelVersion(Base):
    """
    Registry of trained machine learning model versions for reproducibility, rollback, and drift tracking.
    """
    __tablename__ = "model_versions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    version_tag = Column(String(50), unique=True, nullable=False, index=True)  # e.g., v2.1.0-rf-xgboost
    algorithm = Column(String(50), nullable=False)  # RandomForest, XGBoost, GradientBoosting, LogisticRegression
    target_type = Column(String(50), nullable=False)  # CONVERSION_PROBABILITY, LEAD_SCORE
    parameters = Column(JSON, nullable=True)
    artifact_path = Column(String(255), nullable=True)

    is_active = Column(Boolean, nullable=False, default=False)
    training_rows = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class ModelEvaluation(Base):
    """
    Performance benchmarks and evaluation metrics for a specific model version.
    """
    __tablename__ = "model_evaluations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    model_version_id = Column(UUID(as_uuid=True), ForeignKey("model_versions.id", ondelete="CASCADE"), nullable=False, index=True)

    dataset_name = Column(String(100), nullable=False)
    accuracy = Column(Float, nullable=True)
    precision = Column(Float, nullable=True)
    recall = Column(Float, nullable=True)
    f1_score = Column(Float, nullable=True)
    roc_auc = Column(Float, nullable=True)
    rmse = Column(Float, nullable=True)
    r2_score = Column(Float, nullable=True)
    evaluation_metrics = Column(JSON, nullable=True)
    evaluated_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    model_version = relationship("ModelVersion", backref="evaluations")


class UserFeedback(Base):
    """
    Ground-truth feedback from sales reps and managers on model predictions and agent recommendations.
    """
    __tablename__ = "user_feedback"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)

    feedback_type = Column(String(50), nullable=False)  # PREDICTION_ACCURACY, RECOMMENDATION_USEFULNESS, PRIORITY_CORRECTION
    target_id = Column(String(100), nullable=True)  # prediction_id or recommendation_id
    rating = Column(Integer, nullable=True)  # 1 to 5 or binary +1 / -1
    comment = Column(Text, nullable=True)
    actual_outcome = Column(String(50), nullable=True)  # WON, LOST, DISQUALIFIED
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
