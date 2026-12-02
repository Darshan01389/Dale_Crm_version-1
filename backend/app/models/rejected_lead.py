import uuid
from datetime import datetime
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.dialects.postgresql import UUID
from app.core.database import Base


class RejectedLead(Base):
    """
    Persistent queue of invalid, malformed, incomplete, or duplicate lead records
    flagged during multi-channel ingestion so authorized users can inspect, fix,
    revalidate, and re-ingest them with a full audit trail.
    """
    __tablename__ = "rejected_leads"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_source_id = Column(UUID(as_uuid=True), ForeignKey("lead_sources.id", ondelete="SET NULL"), nullable=True, index=True)

    channel = Column(String(64), nullable=False, index=True)
    source_platform = Column(String(120), nullable=True)

    raw_payload = Column(JSON, nullable=False)
    normalized_payload = Column(JSON, nullable=True)
    rejection_reason = Column(String(64), nullable=False, index=True)  # missing_required_fields | invalid_format | duplicate | schema_validation_error
    validation_errors = Column(JSON, nullable=False, default=list)
    duplicate_lead_id = Column(UUID(as_uuid=True), ForeignKey("leads.id", ondelete="SET NULL"), nullable=True)

    status = Column(String(32), nullable=False, default="PENDING", index=True)  # PENDING | CORRECTED | REINGESTED | DISMISSED
    audit_trail = Column(JSON, nullable=False, default=list)

    resolved_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
