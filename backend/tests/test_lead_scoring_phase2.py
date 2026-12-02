import pytest
from app.ml.conversion_engine import conversion_ml_service, DOMAINS
from app.ml.xai_service import xai_service


REQUIRED_10_METRICS = [
    "accuracy",
    "precision",
    "recall",
    "f1_score",
    "roc_auc",
    "pr_auc",
    "brier_score",
    "ece",
    "top_k_precision",
    "ndcg_at_10",
]


def test_phase2_four_models_split_cv_calibration_and_10_metrics():
    bundle = conversion_ml_service.train_models(include_domain_eval=True)
    evals = bundle["evaluations"]

    # All 4 models evaluated
    for algo in ["LogisticRegression_Baseline", "RandomForest", "CatBoost", "LightGBM"]:
        assert algo in evals, f"Missing model {algo}"
        for m in REQUIRED_10_METRICS:
            assert m in evals[algo], f"Missing metric {m} for {algo}"
        assert bundle["cv_details"][algo]["cv_folds"] == 5

    # Stratified 70/15/15 split check
    split = bundle["split_summary"]
    assert split["train_rows"] + split["val_rows"] + split["test_rows"] == split["total_rows"]
    assert abs((split["train_rows"] / split["total_rows"]) - 0.70) < 0.02
    assert abs((split["val_rows"] / split["total_rows"]) - 0.15) < 0.02
    assert abs((split["test_rows"] / split["total_rows"]) - 0.15) < 0.02

    # Calibration check
    assert bundle["calibration_method"]


def test_phase2_leave_one_domain_out_four_domains():
    summary = conversion_ml_service.get_model_comparison_summary()
    lodo = summary["domain_generalization"]
    tested_domains = {r["held_out_domain"] for r in lodo}
    for dom in DOMAINS:
        assert dom in tested_domains
    for row in lodo:
        assert 0.0 <= row["in_domain_roc_auc"] <= 1.0
        assert 0.0 <= row["held_out_roc_auc"] <= 1.0
        assert 0.0 <= row["held_out_pr_auc"] <= 1.0
        assert 0.0 <= row["held_out_brier"] <= 1.0


def test_phase2_decoupled_quality_probability_and_real_shap():
    lead = {
        "id": "phase2-lead-1",
        "title": "Karan Malhotra (VP Operations)",
        "email": "karan@enterprise.com",
        "phone": "+919820012345",
        "lead_company_name": "Enterprise Tech",
        "occupation": "VP Operations",
        "education": "Postgraduate",
        "status": "proposal",
        "source": "website",
        "domain": "Financial Services",
        "deal_value": 550000.0,
        "website_visits": 8,
        "days_since_last_contact": 2.0,
        "num_contacts": 6,
        "notes": "Confirmed budget and requesting enterprise contract walkthrough.",
    }

    conv = conversion_ml_service.predict_conversion_probability(lead)
    qual = conversion_ml_service.calculate_lead_quality(lead)
    shap_expl = xai_service.compute_conversion_shap(lead)

    assert "confidence_level" in conv
    assert "calibration_method" in conv
    assert 0.0 <= qual["quality_score"] <= 100.0
    assert qual["quality_grade"] in ["A", "B", "C", "D"]
    assert "SHAP" in shap_expl["shap_engine"]
    assert len(shap_expl["positive_contributions"]) + len(shap_expl["negative_contributions"]) > 0
