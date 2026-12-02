import os
import uuid
import pytest
from fastapi.testclient import TestClient

os.environ["TESTING"] = "1"

from main import app  # noqa: E402
from app.core.dependencies import get_current_user  # noqa: E402
from app.ml.conversation_intelligence import ConversationIntelligenceEngine  # noqa: E402
from app.ml.sentiment_transformer import TransformerSentimentClassifier  # noqa: E402
from app.models.user import User  # noqa: E402


def test_bant_extraction_distinguishes_extracted_vs_not_provided():
    text = (
        "Customer: We need CRM automation to replace manual spreadsheets. "
        "Customer: Our budget is $40,000 for this fiscal year."
    )
    out = ConversationIntelligenceEngine.analyze_communication(text, local_only=True)
    bant = out["bant"]

    assert bant["budget"]["status"] == "extracted"
    assert bant["budget"]["provided"] is True
    assert "$40,000" in bant["budget"]["value"]

    assert bant["need"]["status"] == "extracted"
    assert bant["need"]["provided"] is True

    # Authority and Timeline were NOT provided by the customer
    assert bant["authority"]["status"] == "not_provided"
    assert bant["authority"]["provided"] is False
    assert bant["authority"]["value"] is None
    assert "Not provided" in bant["authority"]["summary"]

    assert bant["timeline"]["status"] == "not_provided"
    assert bant["timeline"]["provided"] is False
    assert bant["timeline"]["value"] is None

    assert out["bant_completeness"]["provided_count"] == 2
    assert set(out["bant_completeness"]["missing_dimensions"]) == {"authority", "timeline"}


def test_message_level_timeline_and_trend_detection():
    messages = [
        {"speaker": "Customer", "text": "We are frustrated with delays and high pricing."},
        {"speaker": "Rep", "text": "We added flexible milestone pricing and dedicated onboarding."},
        {"speaker": "Customer", "text": "Great! Our VP of Sales approved Q3 kickoff, send over the contract!"},
    ]
    out = ConversationIntelligenceEngine.analyze_communication(
        text="",
        messages=messages,
        local_only=True,
    )

    assert len(out["message_timeline"]) == 3
    assert out["message_timeline"][0]["speaker"] == "Customer"
    assert out["message_timeline"][0]["sentiment_label"] in ("POSITIVE", "NEGATIVE", "NEUTRAL")
    assert out["sentiment_trend"]["direction"] in ("improving", "declining", "stable")
    assert out["sentiment_trend"]["message_count"] == 3
    assert out["bant"]["authority"]["provided"] is True
    assert out["bant"]["timeline"]["provided"] is True
    assert len(out["buying_signals"]) >= 1
    assert out["recommended_next_action"]["action"]


def test_vader_and_transformer_macro_f1_comparison():
    # Uses local_only=True so offline test runs cleanly and still exercises Macro-F1 pipeline
    comp = TransformerSentimentClassifier.compare_macro_f1(local_only=True)
    assert comp["sample_count"] == len(TransformerSentimentClassifier.LABELED_BENCHMARK)
    assert 0.0 <= comp["vader"]["macro_f1"] <= 1.0
    assert set(comp["vader"]["per_class_f1"].keys()) == {"POSITIVE", "NEGATIVE", "NEUTRAL"}
    assert "transformer" in comp
    if comp["transformer"]["available"]:
        assert 0.0 <= comp["transformer"]["macro_f1"] <= 1.0


def test_api_conversation_endpoints():
    fake_user = User(
        id=uuid.uuid4(),
        email="rep@dale.ai",
        name="Rep",
        password_hash="hashed",
        role="Sales Rep",
        is_active=True,
        company_id=1,
    )
    app.dependency_overrides[get_current_user] = lambda: fake_user
    try:
        client = TestClient(app)
        resp = client.post(
            "/api/intelligence/conversation/analyze",
            json={
                "text": "Customer: We need API integration by Q4 and want to schedule a demo.",
                "title": "Acme Corp",
                "model_mode": "auto",
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["overall_sentiment"] in ("POSITIVE", "NEGATIVE", "NEUTRAL")
        assert "bant" in body
        assert body["bant"]["need"]["provided"] is True
        assert body["bant"]["timeline"]["provided"] is True
        assert body["bant"]["budget"]["provided"] is False
        assert "recommended_next_action" in body

        comp_resp = client.get("/api/intelligence/conversation/model-comparison")
        assert comp_resp.status_code == 200
        comp_body = comp_resp.json()
        assert "vader" in comp_body and "macro_f1" in comp_body["vader"]
    finally:
        app.dependency_overrides.clear()
