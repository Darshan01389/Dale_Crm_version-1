from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.domain_schema import DomainSchemaConfig
from app.models.intelligence import AuditLog
from app.models.user import User

router = APIRouter(prefix="/domain-schemas", tags=["Domain Schema Builder"])

SUPPORTED_DOMAINS = ["Education", "Real Estate", "Automobile", "Financial Services"]

DEFAULT_DOMAIN_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "Education": {
        "domain": "Education",
        "required_fields": ["title", "email"],
        "custom_fields": [
            {"name": "program_of_interest", "label": "Program of Interest", "field_type": "select", "required": True, "options": ["Undergraduate", "MBA", "Executive Ed", "Bootcamp"]},
            {"name": "intake_term", "label": "Intake Term", "field_type": "text", "required": False, "options": []},
            {"name": "scholarship_needed", "label": "Scholarship Requested", "field_type": "boolean", "required": False, "options": []},
        ],
        "validation_rules": {
            "deal_value": {"min": 500, "max": 2000000},
        },
        "priority_thresholds": {"high_min": 72, "medium_min": 42},
        "domain_config": {"default_stage": "Counseling", "sla_hours": 12, "auto_score_on_ingest": True},
    },
    "Real Estate": {
        "domain": "Real Estate",
        "required_fields": ["title", "phone"],
        "custom_fields": [
            {"name": "property_type", "label": "Property Type", "field_type": "select", "required": True, "options": ["Residential", "Commercial", "Luxury Villa", "Plot"]},
            {"name": "preferred_location", "label": "Preferred Micro-Market", "field_type": "text", "required": False, "options": []},
            {"name": "site_visit_requested", "label": "Site Visit Requested", "field_type": "boolean", "required": False, "options": []},
        ],
        "validation_rules": {
            "deal_value": {"min": 100000, "max": 500000000},
        },
        "priority_thresholds": {"high_min": 75, "medium_min": 45},
        "domain_config": {"default_stage": "Site Visit Scheduled", "sla_hours": 6, "auto_score_on_ingest": True},
    },
    "Automobile": {
        "domain": "Automobile",
        "required_fields": ["title", "phone"],
        "custom_fields": [
            {"name": "vehicle_model", "label": "Vehicle Model", "field_type": "text", "required": True, "options": []},
            {"name": "fuel_type", "label": "Fuel / Powertrain", "field_type": "select", "required": False, "options": ["EV", "Hybrid", "Petrol", "Diesel"]},
            {"name": "test_drive_booked", "label": "Test Drive Requested", "field_type": "boolean", "required": False, "options": []},
        ],
        "validation_rules": {
            "deal_value": {"min": 50000, "max": 50000000},
        },
        "priority_thresholds": {"high_min": 74, "medium_min": 44},
        "domain_config": {"default_stage": "Test Drive", "sla_hours": 4, "auto_score_on_ingest": True},
    },
    "Financial Services": {
        "domain": "Financial Services",
        "required_fields": ["title", "email", "phone"],
        "custom_fields": [
            {"name": "product_line", "label": "Financial Product", "field_type": "select", "required": True, "options": ["Wealth Management", "Business Loan", "Insurance", "SaaS Treasury"]},
            {"name": "aum_band", "label": "Asset / Loan Band", "field_type": "text", "required": False, "options": []},
            {"name": "kyc_verified", "label": "KYC Pre-Verified", "field_type": "boolean", "required": False, "options": []},
        ],
        "validation_rules": {
            "deal_value": {"min": 10000, "max": 1000000000},
        },
        "priority_thresholds": {"high_min": 78, "medium_min": 48},
        "domain_config": {"default_stage": "Compliance Review", "sla_hours": 8, "auto_score_on_ingest": True},
    },
}


def _serialize_config(cfg: DomainSchemaConfig) -> Dict[str, Any]:
    return {
        "id": str(cfg.id),
        "company_id": cfg.company_id,
        "domain": cfg.domain,
        "is_active": cfg.is_active,
        "custom_fields": cfg.custom_fields or [],
        "required_fields": cfg.required_fields or [],
        "validation_rules": cfg.validation_rules or {},
        "priority_thresholds": cfg.priority_thresholds or {"high_min": 75, "medium_min": 45},
        "domain_config": cfg.domain_config or {},
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
    }


class CustomFieldSpec(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    label: str = Field(..., min_length=1, max_length=120)
    field_type: str = Field("text", description="text | number | email | phone | select | date | boolean")
    required: bool = False
    options: List[str] = Field(default_factory=list)


class DomainSchemaUpsert(BaseModel):
    domain: str
    is_active: bool = True
    custom_fields: List[CustomFieldSpec] = Field(default_factory=list)
    required_fields: List[str] = Field(default_factory=lambda: ["title", "email"])
    validation_rules: Dict[str, Any] = Field(default_factory=dict)
    priority_thresholds: Dict[str, float] = Field(default_factory=lambda: {"high_min": 75, "medium_min": 45})
    domain_config: Dict[str, Any] = Field(default_factory=dict)


@router.get("/templates")
def get_domain_schema_templates(current_user: User = Depends(get_current_user)):
    return {
        "supported_domains": SUPPORTED_DOMAINS,
        "templates": DEFAULT_DOMAIN_TEMPLATES,
    }


@router.get("/")
def list_tenant_domain_schemas(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(DomainSchemaConfig)
        .filter(DomainSchemaConfig.company_id == current_user.company_id)
        .order_by(DomainSchemaConfig.updated_at.desc())
        .all()
    )
    return {
        "supported_domains": SUPPORTED_DOMAINS,
        "configs": [_serialize_config(r) for r in rows],
    }


@router.get("/active")
def get_active_domain_schema(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    active = (
        db.query(DomainSchemaConfig)
        .filter(
            DomainSchemaConfig.company_id == current_user.company_id,
            DomainSchemaConfig.is_active == True,
        )
        .first()
    )
    if not active:
        return {"active": None, "templates": DEFAULT_DOMAIN_TEMPLATES}
    return {"active": _serialize_config(active), "templates": DEFAULT_DOMAIN_TEMPLATES}


@router.put("/{domain_name}")
def upsert_domain_schema(
    domain_name: str,
    payload: DomainSchemaUpsert,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    allowed_roles = ["Owner / Admin", "Owner", "Admin", "Sales Admin", "Super Admin", "Manager"]
    if current_user.role not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators or managers may modify domain schema settings.",
        )

    if domain_name not in SUPPORTED_DOMAINS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported domain '{domain_name}'. Supported: {SUPPORTED_DOMAINS}",
        )

    high_min = float(payload.priority_thresholds.get("high_min", 75))
    med_min = float(payload.priority_thresholds.get("medium_min", 45))
    if med_min >= high_min:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="priority_thresholds.medium_min must be strictly less than high_min.",
        )

    if payload.is_active:
        db.query(DomainSchemaConfig).filter(
            DomainSchemaConfig.company_id == current_user.company_id
        ).update({"is_active": False})

    existing = (
        db.query(DomainSchemaConfig)
        .filter(
            DomainSchemaConfig.company_id == current_user.company_id,
            DomainSchemaConfig.domain == domain_name,
        )
        .first()
    )

    custom_fields_dicts = [cf.model_dump() for cf in payload.custom_fields]
    # Ensure required custom fields also appear in required_fields
    req_set = list(dict.fromkeys(list(payload.required_fields) + [cf["name"] for cf in custom_fields_dicts if cf.get("required")]))

    if existing:
        existing.is_active = payload.is_active
        existing.custom_fields = custom_fields_dicts
        existing.required_fields = req_set
        existing.validation_rules = payload.validation_rules
        existing.priority_thresholds = {"high_min": high_min, "medium_min": med_min}
        existing.domain_config = payload.domain_config
        existing.updated_at = datetime.utcnow()
        target = existing
    else:
        target = DomainSchemaConfig(
            company_id=current_user.company_id,
            domain=domain_name,
            is_active=payload.is_active,
            custom_fields=custom_fields_dicts,
            required_fields=req_set,
            validation_rules=payload.validation_rules,
            priority_thresholds={"high_min": high_min, "medium_min": med_min},
            domain_config=payload.domain_config,
        )
        db.add(target)

    db.flush()
    db.add(AuditLog(
        company_id=current_user.company_id,
        user_id=current_user.id,
        event_type="DOMAIN_SCHEMA_UPDATED",
        actor=current_user.name,
        target_entity="DomainSchemaConfig",
        target_id=str(target.id),
        action_details={"domain": domain_name, "is_active": payload.is_active, "required_fields": req_set},
        status="SUCCESS",
    ))
    db.commit()
    db.refresh(target)
    return _serialize_config(target)
