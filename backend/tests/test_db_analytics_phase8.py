import uuid
import pytest

from main import app
from app.core.dependencies import get_current_user
from app.models.company import Company
from app.models.lead import Lead
from app.models.user import User


@pytest.fixture
def admin_and_rep_clients(db, client):
    company = Company(name="DB Analytics Corp")
    db.add(company)
    db.flush()

    admin_user = User(
        id=uuid.uuid4(),
        email="db.admin@dale.ai",
        name="DB Admin",
        password_hash="hashed",
        role="Owner / Admin",
        is_active=True,
        company_id=company.id,
    )
    rep_user = User(
        id=uuid.uuid4(),
        email="db.rep@dale.ai",
        name="DB Rep",
        password_hash="hashed",
        role="Sales Rep",
        is_active=True,
        company_id=company.id,
    )
    db.add_all([admin_user, rep_user])
    db.flush()

    lead = Lead(
        owner_id=admin_user.id,
        company_id=company.id,
        title="Sample Lead For DB Analytics",
        email="sample@dbtest.com",
        source="website",
        status="qualified",
        deal_value=125000.0,
    )
    db.add(lead)
    db.commit()

    yield client, admin_user, rep_user
    app.dependency_overrides.pop(get_current_user, None)


def test_db_analytics_admin_only_and_predefined_queries(admin_and_rep_clients):
    client, admin_user, rep_user = admin_and_rep_clients

    # Non-admin must get 403
    app.dependency_overrides[get_current_user] = lambda: rep_user
    rep_res = client.get("/api/system/db-analytics")
    assert rep_res.status_code == 403

    # Admin gets full overview + table stats + ingestion telemetry
    app.dependency_overrides[get_current_user] = lambda: admin_user
    res = client.get("/api/system/db-analytics")
    assert res.status_code == 200
    body = res.json()
    assert body["overview"]["total_tables"] > 0
    assert body["overview"]["total_records"] >= 1
    assert any(t["table_name"] == "leads" for t in body["table_stats"])
    assert body["ingestion_stats"]["total_leads"] >= 1

    # Valid safe predefined queries
    for qid in (
        "lead_funnel_by_stage",
        "ingestion_by_channel",
        "source_roi_summary",
        "rejected_leads_breakdown",
        "deal_outcomes_summary",
    ):
        q_res = client.get(f"/api/system/db-analytics/query?query_id={qid}")
        assert q_res.status_code == 200
        q_body = q_res.json()
        assert q_body["query_id"] == qid
        assert "columns" in q_body and "rows" in q_body

    # Arbitrary SQL or unapproved query ID is rejected
    bad_q = client.get("/api/system/db-analytics/query?query_id=SELECT%20*%20FROM%20users")
    assert bad_q.status_code == 400
