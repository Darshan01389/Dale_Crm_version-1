import uuid
from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from app.core.database import Base


class DomainSchemaConfig(Base):
    """
    Organization/tenant-level industry domain schema configuration defining
    custom lead fields, required fields, field validation rules, priority thresholds,
    and industry-specific CRM workflow parameters.
    """
    __tablename__ = "domain_schema_configs"
    __table_args__ = (
        UniqueConstraint("company_id", "domain", name="uq_company_domain_schema"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)

    domain = Column(String(64), nullable=False, index=True)  # Education | Real Estate | Automobile | Financial Services
    is_active = Column(Boolean, nullable=False, default=True)

    custom_fields = Column(JSON, nullable=False, default=list)
    required_fields = Column(JSON, nullable=False, default=list)
    validation_rules = Column(JSON, nullable=False, default=dict)
    priority_thresholds = Column(JSON, nullable=False, default=lambda: {"high_min": 75, "medium_min": 45})
    domain_config = Column(JSON, nullable=False, default=dict)

    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
