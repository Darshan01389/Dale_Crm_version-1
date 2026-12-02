import io
import uuid
import pytest

from main import app
from app.core.dependencies import get_current_user
from app.models.company import Company
from app.models.user import User


@pytest.fixture
def owner_client(db, client):
    company = Company(name="Test Ingestion Corp")
    db.add(company)
    db.flush()

    user = User(
        id=uuid.uuid4(),
        email="ingestion.owner@dale.ai",
        name="Ingestion Owner",
        password_hash="hashed",
        role="Owner / Admin",
        is_active=True,
        company_id=company.id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    app.dependency_overrides[get_current_user] = lambda: user
    yield client, user
    app.dependency_overrides.pop(get_current_user, None)


def test_lead_source_credentials_never_exposed_plaintext(owner_client):
    client, _ = owner_client
    secret_url = "postgresql://secret_user:SuperSecretPass123@db.partner.internal:5432/crm"
    res = client.post(
        "/api/lead-sources/",
        json={
            "name": "Partner DB Test Connector",
            "platform_type": "External Database URL",
            "status": "Active",
            "auth_config": {"database_url": secret_url, "table_name": "inbound_leads"},
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["auth_config"]["database_url"] == "••••••••"
    assert "SuperSecretPass123" not in str(data)
    assert data["auth_config"]["table_name"] == "inbound_leads"

    list_res = client.get("/api/lead-sources/")
    assert list_res.status_code == 200
    assert "SuperSecretPass123" not in str(list_res.json())


def test_rejected_lead_quarantine_fix_revalidate_reingest_lifecycle(owner_client):
    client, _ = owner_client

    # 1. Submit invalid record -> quarantined in RejectedLead table
    bad_res = client.post(
        "/api/intelligence/ingest/raw",
        json={
            "channel": "google_forms",
            "source_platform": "Test Google Form",
            "record": {
                "title": "Karan Mehta",
                "email": "not-an-email",
                "deal_value": -500,
            },
        },
    )
    assert bad_res.status_code == 200
    bad_body = bad_res.json()
    assert bad_body["accepted"] is False
    assert bad_body["status"] == "QUARANTINED"
    rej_id = bad_body["rejected_lead_id"]

    # 2. Verify record appears in Rejected Leads Queue & stats
    q_res = client.get("/api/intelligence/rejected-leads")
    assert q_res.status_code == 200
    assert any(r["id"] == rej_id for r in q_res.json()["records"])
    assert q_res.json()["stats"]["pending"] >= 1

    # 3. Fix record via PATCH + Revalidate
    patch_res = client.patch(
        f"/api/intelligence/rejected-leads/{rej_id}",
        json={
            "updated_payload": {
                "email": "karan.mehta@example.com",
                "deal_value": 180000,
                "company_name": "Mehta FinTech",
            }
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "CORRECTED"

    val_res = client.post(f"/api/intelligence/rejected-leads/{rej_id}/revalidate")
    assert val_res.status_code == 200
    assert val_res.json()["is_valid"] is True

    # 4. Re-ingest into Leads table and verify audit trail
    re_res = client.post(f"/api/intelligence/rejected-leads/{rej_id}/reingest")
    assert re_res.status_code == 200
    re_body = re_res.json()
    assert re_body["success"] is True
    assert re_body["record"]["status"] == "REINGESTED"
    actions = [a["action"] for a in re_body["record"]["audit_trail"]]
    assert actions == ["QUARANTINED", "EDITED", "REVALIDATED", "REINGESTED"]


def test_csv_file_ingestion_with_valid_and_invalid_rows(owner_client):
    client, _ = owner_client
    csv_content = (
        "title,email,phone,company_name,deal_value\n"
        "Valid CSV Prospect,csvlead@corp.com,+919988776655,Acme CSV Ltd,95000\n"
        "Invalid Row Only,bad-email,,NoPhone Ltd,12000\n"
    ).encode("utf-8")

    res = client.post(
        "/api/lead-sources/ingest/file",
        files={"file": ("leads_import.csv", io.BytesIO(csv_content), "text/csv")},
        data={"channel": "csv_excel", "source_platform": "CSV Test", "quarantine_duplicates": "true"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["total_rows"] == 2
    assert body["ingested"] == 1
    assert body["quarantined"] == 1
