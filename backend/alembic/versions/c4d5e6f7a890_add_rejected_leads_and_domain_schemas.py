"""Add rejected_leads and domain_schema_configs tables cleanly

Revision ID: c4d5e6f7a890
Revises: be981a4c9275
Create Date: 2026-12-02 20:50:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql

revision: str = "c4d5e6f7a890"
down_revision: Union[str, None] = "be981a4c9275"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    if not inspector.has_table("rejected_leads"):
        op.create_table(
            "rejected_leads",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=True),
            sa.Column("lead_source_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("lead_sources.id", ondelete="SET NULL"), nullable=True),
            sa.Column("channel", sa.String(length=64), nullable=False),
            sa.Column("source_platform", sa.String(length=120), nullable=True),
            sa.Column("raw_payload", sa.JSON(), nullable=False),
            sa.Column("normalized_payload", sa.JSON(), nullable=True),
            sa.Column("rejection_reason", sa.String(length=64), nullable=False),
            sa.Column("validation_errors", sa.JSON(), nullable=False),
            sa.Column("duplicate_lead_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("leads.id", ondelete="SET NULL"), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="PENDING"),
            sa.Column("audit_trail", sa.JSON(), nullable=False),
            sa.Column("resolved_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("resolved_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_rejected_leads_company_id", "rejected_leads", ["company_id"])
        op.create_index("ix_rejected_leads_channel", "rejected_leads", ["channel"])
        op.create_index("ix_rejected_leads_rejection_reason", "rejected_leads", ["rejection_reason"])
        op.create_index("ix_rejected_leads_status", "rejected_leads", ["status"])

    if not inspector.has_table("domain_schema_configs"):
        op.create_table(
            "domain_schema_configs",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=True),
            sa.Column("domain", sa.String(length=64), nullable=False),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("custom_fields", sa.JSON(), nullable=False),
            sa.Column("required_fields", sa.JSON(), nullable=False),
            sa.Column("validation_rules", sa.JSON(), nullable=False),
            sa.Column("priority_thresholds", sa.JSON(), nullable=False),
            sa.Column("domain_config", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("company_id", "domain", name="uq_company_domain_schema"),
        )
        op.create_index("ix_domain_schema_configs_company_id", "domain_schema_configs", ["company_id"])
        op.create_index("ix_domain_schema_configs_domain", "domain_schema_configs", ["domain"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if inspector.has_table("domain_schema_configs"):
        op.drop_table("domain_schema_configs")
    if inspector.has_table("rejected_leads"):
        op.drop_table("rejected_leads")
