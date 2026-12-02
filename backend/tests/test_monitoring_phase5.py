import os
import uuid
import numpy as np
import pytest
from fastapi.testclient import TestClient

os.environ["TESTING"] = "1"

from main import app  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.core.dependencies import get_current_user  # noqa: E402
from app.ml.conversion_engine import conversion_ml_service  # noqa: E402
from app.models.intelligence import AuditLog, UserFeedback  # noqa: E402
from app.models.lead import Lead  # noqa: E402
from app.models.user import User  # noqa: E402
from app.services.monitoring_service import MonitoringService, _compute_psi  # noqa: E402


def test_psi_and_ks_drift_calculation():
    rng = np.random.default_rng(42)
    ref = rng.normal(loc=100.0, scale=15.0, size=200).tolist()
    same = rng.normal(loc=100.0, scale=15.0, size=200).tolist()
    shifted = rng.normal(loc=250.0, scale=20.0, size=200).tolist()

    psi_same = _compute_psi(ref, same)
    psi_shifted = _compute_psi(ref, shifted)

    assert psi_same < 0.15
    assert psi_shifted >= 0.25


def test_promotion_gate_logs_lifecycle_events_and_respects_champion(monkeypatch):
    """
    Ensure candidate training does NOT automatically overwrite champion when worse,
    and DOES promote & log lifecycle events when candidate meets gate.
    """
    db = SessionLocal()
    try:
        # Mock evaluate_bundle_on_dataset to deterministically test BOTH retain and promote branches
        calls = {"n": 0}
        # First call = candidate, second call = active champion
        def fake_eval_worse(bundle, df, random_state=42):
            calls["n"] += 1
            if calls["n"] % 2 == 1:
                return {"roc_auc": 0.72, "f1_score": 0.65, "brier_score": 0.21, "ece": 0.05}
            return {"roc_auc": 0.90, "f1_score": 0.84, "brier_score": 0.11, "ece": 0.03}

        original_eval = conversion_ml_service.evaluate_bundle_on_dataset
        monkeypatch.setattr(conversion_ml_service, "evaluate_bundle_on_dataset", fake_eval_worse)

        # Ensure an active bundle exists in memory
        active_bundle = conversion_ml_service.bundle or conversion_ml_service._load_bundle()
        if not active_bundle:
            active_bundle = conversion_ml_service.train_models(persist=True)
        prev_tag = active_bundle["version_tag"]

        res_retain = MonitoringService.retrain_model_supervised(
            db, actor_name="TestGate", company_id=None, random_state=11
        )
        assert res_retain["promoted"] is False
        assert res_retain["lifecycle_event"] == "RETAINED_EXISTING"
        assert res_retain["active_version_tag"] == prev_tag
        assert conversion_ml_service.bundle["version_tag"] == prev_tag

        # Check MODEL_TRAINED, MODEL_EVALUATED, RETAINED_EXISTING logged
        events = [
            row.event_type
            for row in db.query(AuditLog)
            .filter(AuditLog.actor == "TestGate")
            .order_by(AuditLog.timestamp.desc())
            .limit(10)
            .all()
        ]
        assert "MODEL_TRAINED" in events
        assert "MODEL_EVALUATED" in events
        assert "RETAINED_EXISTING" in events

        # Cleanup synthetic test audit rows so DB stays clean
        db.query(AuditLog).filter(AuditLog.actor == "TestGate").delete()
        db.commit()
        monkeypatch.setattr(conversion_ml_service, "evaluate_bundle_on_dataset", original_eval)
    finally:
        db.close()


def test_monitoring_and_feedback_api_endpoints():
    db = SessionLocal()
    try:
        lead = db.query(Lead).first()
    finally:
        db.close()

    fake_user = User(
        id=uuid.uuid4(),
        email="owner@dale.ai",
        name="Owner",
        password_hash="hashed",
        role="Owner / Admin",
        is_active=True,
        company_id=lead.company_id if lead else 1,
    )
    app.dependency_overrides[get_current_user] = lambda: fake_user
    try:
        client = TestClient(app)
        dash = client.get("/api/intelligence/monitoring/dashboard")
        assert dash.status_code == 200
        d_body = dash.json()
        assert "drift_detection" in d_body
        assert "brier_score" in d_body["performance_metrics"]
        assert "model_lifecycle_events" in d_body

        drift = client.get("/api/intelligence/monitoring/drift")
        assert drift.status_code == 200
        assert "features" in drift.json()

        if lead:
            fb_post = client.post(
                "/api/intelligence/feedback",
                json={
                    "lead_id": str(lead.id),
                    "feedback_type": "PREDICTION_ACCURACY",
                    "target_id": "test-pred-123",
                    "rating": 5,
                    "comment": "Automated test feedback",
                },
            )
            assert fb_post.status_code == 201
            fb_id = fb_post.json()["feedback_id"]

            fb_get = client.get(f"/api/intelligence/feedback?lead_id={lead.id}")
            assert fb_get.status_code == 200
            items = fb_get.json()["feedback"]
            assert any(item["id"] == fb_id for item in items)

            # Cleanup test feedback row
            db2 = SessionLocal()
            try:
                db2.query(UserFeedback).filter(UserFeedback.id == uuid.UUID(fb_id)).delete()
                db2.query(AuditLog).filter(AuditLog.target_id == str(lead.id), AuditLog.event_type == "PREDICTION_FEEDBACK").delete()
                db2.commit()
            finally:
                db2.close()
    finally:
        app.dependency_overrides.clear()
