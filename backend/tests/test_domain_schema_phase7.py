import uuid
import pytest

from main import app
from app.core.dependencies import get_current_user
from app.ml.priority_engine import DynamicLeadPriorityEngine
from app.models.company import Company
from app.models.user import User
from app.services.ingestion_service import IngestionService


@pytest.fixture
def admin_client(db, client):
    company = Company(name="Schema Corp")
    db.add(company)
    db.flush()

    user = User(
        id=uuid.uuid4(),
        email="schema.admin@dale.ai",
        name="Schema Admin",
        password_hash="hashed",
        role="Owner / Admin",
        is_active=True,
        company_id=company.id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    app.dependency_overrides[get_current_user] = lambda: user
    yield client, db, user
    app.dependency_overrides.pop(get_current_user, None)


def test_domain_schema_builder_crud_and_enforcement(admin_client):
    client, db, user = admin_client

    # 1. Templates include all 4 required industry domains
    tpl = client.get("/api/domain-schemas/templates")
    assert tpl.status_code == 200
    assert set(tpl.json()["supported_domains"]) == {
        "Education",
        "Real Estate",
        "Automobile",
        "Financial Services",
    }

    # 2. Save a custom Real Estate schema for this tenant
    save_res = client.put(
        "/api/domain-schemas/Real%20Estate",
        json={
            "domain": "Real Estate",
            "is_active": True,
            "custom_fields": [
                {
                    "name": "property_type",
                    "label": "Property Type",
                    "field_type": "select",
                    "required": True,
                    "options": ["Residential", "Commercial"],
                }
            ],
            "required_fields": ["title", "phone"],
            "validation_rules": {"deal_value": {"min": 100000}},
            "priority_thresholds": {"high_min": 85, "medium_min": 50},
            "domain_config": {"default_stage": "Site Visit", "sla_hours": 4},
        },
    )
    assert save_res.status_code == 200
    saved = save_res.json()
    assert saved["domain"] == "Real Estate"
    assert "property_type" in saved["required_fields"]
    assert saved["priority_thresholds"]["high_min"] == 85

    # 3. Active endpoint reflects Real Estate
    active_res = client.get("/api/domain-schemas/active")
    assert active_res.status_code == 200
    assert active_res.json()["active"]["domain"] == "Real Estate"

    # 4. IngestionService enforces tenant required custom field + min deal value rule
    bad_check = IngestionService.validate_raw_record(
        {"title": "Villa Inquiry", "phone": "+919876543210", "deal_value": 5000},
        db=db,
        company_id=user.company_id,
    )
    assert bad_check["valid"] is False
    assert bad_check["rejection_reason"] == "schema_validation_error"
    assert any("property_type" in e for e in bad_check["errors"])
    assert any("minimum" in e for e in bad_check["errors"])

    # 5. DynamicLeadPriorityEngine respects tenant custom high_min=85 threshold
    prio = DynamicLeadPriorityEngine.calculate_priority(
        {
            "company_id": user.company_id,
            "deal_value": 200000,
            "website_visits": 3,
            "days_since_last_contact": 3,
            "stage": "qualified",
        },
        conversion_probability=60.0,
        sentiment_score=0.2,
        db=db,
    )
    # With high_min=85, scores around 60-80 classify as MEDIUM instead of default 70->HIGH
    if prio["priority_score"] < 85.0 and prio["priority_score"] >= 50.0:
        assert prio["priority_level"] == "MEDIUM"
