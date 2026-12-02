from __future__ import annotations

import os
import re
import math
import logging
from pathlib import Path
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split, StratifiedKFold, cross_val_score
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
    average_precision_score,
    brier_score_loss,
    ndcg_score,
)
from sqlalchemy.orm import Session

from app.ml.calibration_service import ConfidenceCalibrator, calibrator as global_calibrator

try:
    from catboost import CatBoostClassifier
    _HAS_CATBOOST = True
except ImportError:
    CatBoostClassifier = None
    _HAS_CATBOOST = False

try:
    from lightgbm import LGBMClassifier
    _HAS_LIGHTGBM = True
except ImportError:
    LGBMClassifier = None
    _HAS_LIGHTGBM = False

log = logging.getLogger(__name__)

SCHEMA_VERSION = 2

DOMAINS = ["Education", "Real Estate", "Automobile", "Financial Services"]

CAT_FEATURES = [
    "lead_source",
    "occupation",
    "education",
    "pipeline_stage",
    "dataset_source",
    "domain",
]

NUM_FEATURES = [
    "engagement_score",
    "num_contacts",
    "age",
    "num_prev_contacts",
    "days_since_last_contact",
    "contact_intensity",
    "recency_score",
    "deal_value",
    "website_visits",
]


def _make_preprocessor() -> ColumnTransformer:
    cat_transformer = Pipeline(steps=[
        ("imputer", SimpleImputer(strategy="constant", fill_value="unknown")),
        ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
    ])
    num_transformer = Pipeline(steps=[
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
    ])
    return ColumnTransformer(
        transformers=[
            ("cat", cat_transformer, CAT_FEATURES),
            ("num", num_transformer, NUM_FEATURES),
        ]
    )


def _compute_ranking_and_classification_metrics(
    y_true: np.ndarray,
    probs: np.ndarray,
    threshold: float = 0.5,
) -> Dict[str, float]:
    y_arr = np.asarray(y_true, dtype=int)
    p_arr = np.clip(np.asarray(probs, dtype=float), 1e-6, 1.0 - 1e-6)
    y_pred = (p_arr >= threshold).astype(int)

    acc = float(accuracy_score(y_arr, y_pred))
    prec = float(precision_score(y_arr, y_pred, zero_division=0))
    rec = float(recall_score(y_arr, y_pred, zero_division=0))
    f1 = float(f1_score(y_arr, y_pred, zero_division=0))

    has_two_classes = len(np.unique(y_arr)) > 1
    roc_auc = float(roc_auc_score(y_arr, p_arr)) if has_two_classes else 0.5
    pr_auc = float(average_precision_score(y_arr, p_arr)) if has_two_classes else float(np.mean(y_arr))
    brier = float(brier_score_loss(y_arr, p_arr))
    ece = float(ConfidenceCalibrator.calculate_ece(p_arr, y_arr))

    # Top-K precision (top 10% leads ranked by calibrated probability)
    k_top = max(1, int(round(0.10 * len(y_arr))))
    top_indices = np.argsort(p_arr)[::-1][:k_top]
    top_k_precision = float(np.mean(y_arr[top_indices])) if len(top_indices) > 0 else 0.0

    # NDCG@10
    k_ndcg = min(10, len(y_arr))
    if k_ndcg >= 2 and np.sum(y_arr) > 0:
        ndcg10 = float(ndcg_score(y_arr.reshape(1, -1), p_arr.reshape(1, -1), k=k_ndcg))
    else:
        ndcg10 = 0.0

    return {
        "accuracy": round(acc, 4),
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1_score": round(f1, 4),
        "roc_auc": round(roc_auc, 4),
        "pr_auc": round(pr_auc, 4),
        "brier_score": round(brier, 4),
        "ece": round(ece, 4),
        "top_k_precision": round(top_k_precision, 4),
        "ndcg_at_10": round(ndcg10, 4),
    }


class ConversionMLService:
    """
    Phase 2: Lead Conversion ML Pipeline.
    Integrates Logistic Regression (baseline), Random Forest, CatBoost, and LightGBM with:
    - Stratified 70/15/15 train/val/test splitting
    - 5-fold Stratified Cross-Validation & lightweight hyperparameter tuning
    - Confidence Calibration (Isotonic Regression & Temperature Scaling)
    - 10 Evaluation Metrics (Accuracy, Precision, Recall, F1, ROC-AUC, PR-AUC, Brier, ECE, Top-K, NDCG@10)
    - Leave-One-Domain-Out (LODO) evaluation across Education, Real Estate, Automobile, Financial Services
    - Decoupled Lead Quality scoring distinct from Conversion Probability & Dynamic Priority
    """

    ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"
    BUNDLE_NAME = "conversion_model_bundle.joblib"

    def __init__(self):
        self.ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
        self.bundle: Optional[Dict[str, Any]] = None
        self._load_bundle()

    def get_bundle_path(self) -> Path:
        return self.ARTIFACT_DIR / self.BUNDLE_NAME

    def _load_bundle(self) -> Optional[Dict[str, Any]]:
        bundle_file = self.get_bundle_path()
        if bundle_file.exists():
            try:
                loaded = joblib.load(bundle_file)
                # Ensure upgraded schema version with all 4 models
                if (
                    isinstance(loaded, dict)
                    and loaded.get("schema_version") == SCHEMA_VERSION
                    and "evaluations" in loaded
                ):
                    self.bundle = loaded
                    log.info("Loaded Conversion ML Model bundle %s", loaded.get("version_tag"))
                    return self.bundle
                log.info("Outdated conversion bundle detected; retraining with upgraded v2 pipeline...")
            except Exception as e:
                log.error("Error loading Conversion ML bundle: %s", e)
        return None

    def generate_multi_domain_dataset(self, n_samples: int = 1600, random_state: int = 42) -> pd.DataFrame:
        """
        Generates a multi-domain historical lead dataset across Education, Real Estate,
        Automobile, and Financial Services when historical CRM labels are insufficient.
        """
        rng = np.random.default_rng(random_state)
        sources = ["website", "whatsapp", "google_forms", "social_media", "voice_call", "manual", "referral"]
        occupations = ["Executive / VP", "Director / Manager", "Engineer / Specialist", "Business Owner", "Consultant", "Student / Intern"]
        educations = ["Graduate", "Postgraduate", "Doctorate", "High School"]
        stages = ["new", "contacted", "qualified", "proposal", "negotiation"]

        data = []
        for i in range(n_samples):
            dom = DOMAINS[i % len(DOMAINS)]
            src = rng.choice(sources, p=[0.24, 0.20, 0.14, 0.16, 0.10, 0.06, 0.10])
            occ = rng.choice(occupations, p=[0.20, 0.25, 0.22, 0.16, 0.10, 0.07])
            edu = rng.choice(educations, p=[0.48, 0.35, 0.07, 0.10])
            stg = rng.choice(stages, p=[0.24, 0.28, 0.22, 0.16, 0.10])

            visits = int(rng.poisson(lam=4.2))
            num_contacts = float(rng.poisson(lam=3.5))
            prev_contacts = float(rng.poisson(lam=1.4))
            days_since = float(rng.exponential(scale=12.0))
            age = float(rng.normal(loc=37.0, scale=8.5))

            base_val = {
                "Education": 65000.0,
                "Real Estate": 450000.0,
                "Automobile": 280000.0,
                "Financial Services": 180000.0,
            }[dom]
            deal_val = float(rng.exponential(scale=base_val) + 12000.0)

            contact_intensity = num_contacts / (days_since + 1.0)
            recency_score = 1.0 / (days_since + 1.0)
            engagement = min(100.0, (visits * 6.0) + (num_contacts * 8.0) + (recency_score * 40.0))

            # Shared cross-domain signal + slight domain shift for genuine LODO drop
            logit = -2.35
            if "VP" in occ or "Director" in occ or "Owner" in occ:
                logit += 1.25
            if src in ["referral", "website", "whatsapp"]:
                logit += 0.75
            if stg in ["proposal", "negotiation"]:
                logit += 1.65
            elif stg == "qualified":
                logit += 0.85
            if days_since < 5.0:
                logit += 0.95
            elif days_since > 20.0:
                logit -= 0.75
            if visits >= 5:
                logit += 0.65
            if num_contacts >= 4:
                logit += 0.55
            if deal_val > base_val * 1.1:
                logit += 0.35

            # Domain-specific signal nuance
            if dom == "Education" and edu in ["Postgraduate", "Graduate"]:
                logit += 0.35
            elif dom == "Real Estate" and age > 32:
                logit += 0.30
            elif dom == "Automobile" and src in ["website", "social_media"]:
                logit += 0.25
            elif dom == "Financial Services" and "VP" in occ:
                logit += 0.35

            prob = 1.0 / (1.0 + math.exp(-logit))
            converted = 1 if rng.random() < prob else 0

            data.append({
                "lead_source": str(src),
                "occupation": str(occ),
                "education": str(edu),
                "pipeline_stage": str(stg),
                "dataset_source": "multi_domain_historical",
                "domain": dom,
                "engagement_score": round(engagement, 2),
                "num_contacts": num_contacts,
                "age": round(max(18.0, min(80.0, age)), 1),
                "num_prev_contacts": prev_contacts,
                "days_since_last_contact": round(days_since, 2),
                "contact_intensity": round(contact_intensity, 4),
                "recency_score": round(recency_score, 4),
                "deal_value": round(deal_val, 2),
                "website_visits": visits,
                "converted": converted,
            })

        return pd.DataFrame(data)

    def _candidate_specs(self, random_state: int = 42) -> Dict[str, List[Tuple[str, Any]]]:
        """Defines candidate models & lightweight CPU hyperparameter grids for 5-fold CV."""
        specs: Dict[str, List[Tuple[str, Any]]] = {
            "LogisticRegression_Baseline": [
                ("C=0.3", LogisticRegression(C=0.3, max_iter=1000, class_weight="balanced", random_state=random_state)),
                ("C=1.0", LogisticRegression(C=1.0, max_iter=1000, class_weight="balanced", random_state=random_state)),
            ],
            "RandomForest": [
                ("n120_d6", RandomForestClassifier(n_estimators=120, max_depth=6, min_samples_leaf=3, class_weight="balanced", random_state=random_state, n_jobs=2)),
                ("n180_d9", RandomForestClassifier(n_estimators=180, max_depth=9, min_samples_leaf=2, class_weight="balanced", random_state=random_state, n_jobs=2)),
            ],
        }
        if _HAS_CATBOOST:
            specs["CatBoost"] = [
                ("iter120_d4", CatBoostClassifier(iterations=120, depth=4, learning_rate=0.08, random_seed=random_state, verbose=0, thread_count=2, allow_writing_files=False)),
                ("iter200_d6", CatBoostClassifier(iterations=200, depth=6, learning_rate=0.06, random_seed=random_state, verbose=0, thread_count=2, allow_writing_files=False)),
            ]
        if _HAS_LIGHTGBM:
            specs["LightGBM"] = [
                ("n120_l15", LGBMClassifier(n_estimators=120, num_leaves=15, learning_rate=0.06, class_weight="balanced", random_state=random_state, verbose=-1, n_jobs=2)),
                ("n200_l31", LGBMClassifier(n_estimators=200, num_leaves=31, learning_rate=0.05, class_weight="balanced", random_state=random_state, verbose=-1, n_jobs=2)),
            ]
        return specs

    def _fit_best_hyperparams_cv(
        self,
        model_name: str,
        configs: List[Tuple[str, Any]],
        X_train: pd.DataFrame,
        y_train: pd.Series,
        random_state: int = 42,
    ) -> Tuple[Pipeline, Dict[str, Any]]:
        """Runs 5-fold Stratified Cross-Validation per candidate to select best hyperparameters."""
        cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=random_state)
        best_cv_auc = -1.0
        best_cfg_name = configs[0][0]
        best_estimator = configs[0][1]

        for cfg_name, estimator in configs:
            pipe = Pipeline(steps=[
                ("preprocessor", _make_preprocessor()),
                ("classifier", clone(estimator)),
            ])
            scores = cross_val_score(pipe, X_train, y_train, cv=cv, scoring="roc_auc", n_jobs=1)
            mean_auc = float(np.mean(scores))
            if mean_auc > best_cv_auc:
                best_cv_auc = mean_auc
                best_cfg_name = cfg_name
                best_estimator = estimator

        final_pipe = Pipeline(steps=[
            ("preprocessor", _make_preprocessor()),
            ("classifier", clone(best_estimator)),
        ])
        final_pipe.fit(X_train, y_train)
        return final_pipe, {
            "best_config": best_cfg_name,
            "cv_roc_auc_mean": round(best_cv_auc, 4),
            "cv_folds": 5,
        }

    def evaluate_leave_one_domain_out(
        self,
        df: Optional[pd.DataFrame] = None,
        algorithm: str = "CatBoost",
        random_state: int = 42,
    ) -> List[Dict[str, Any]]:
        """
        Performs Leave-One-Domain-Out evaluation across Education, Real Estate,
        Automobile, and Financial Services.
        """
        if df is None or "domain" not in df.columns or len(df) < 120:
            df = self.generate_multi_domain_dataset(n_samples=1600, random_state=random_state)

        specs = self._candidate_specs(random_state=random_state)
        if algorithm not in specs:
            algorithm = "RandomForest"
        base_estimator = specs[algorithm][-1][1]

        results: List[Dict[str, Any]] = []
        for held_domain in DOMAINS:
            train_df = df[df["domain"] != held_domain]
            held_df = df[df["domain"] == held_domain]
            if len(train_df) < 40 or len(held_df) < 20:
                continue

            X_tr_full = train_df[CAT_FEATURES + NUM_FEATURES]
            y_tr_full = train_df["converted"].astype(int)
            X_in_tr, X_in_val, y_in_tr, y_in_val = train_test_split(
                X_tr_full, y_tr_full, test_size=0.20, random_state=random_state, stratify=y_tr_full
            )

            pipe = Pipeline(steps=[
                ("preprocessor", _make_preprocessor()),
                ("classifier", clone(base_estimator)),
            ])
            pipe.fit(X_in_tr, y_in_tr)

            in_probs = pipe.predict_proba(X_in_val)[:, 1]
            in_metrics = _compute_ranking_and_classification_metrics(y_in_val.to_numpy(), in_probs)

            X_held = held_df[CAT_FEATURES + NUM_FEATURES]
            y_held = held_df["converted"].astype(int)
            held_probs = pipe.predict_proba(X_held)[:, 1]
            held_metrics = _compute_ranking_and_classification_metrics(y_held.to_numpy(), held_probs)

            results.append({
                "held_out_domain": held_domain,
                "algorithm": algorithm,
                "train_samples": int(len(X_in_tr)),
                "held_out_samples": int(len(X_held)),
                "in_domain_roc_auc": in_metrics["roc_auc"],
                "held_out_roc_auc": held_metrics["roc_auc"],
                "held_out_pr_auc": held_metrics["pr_auc"],
                "held_out_f1": held_metrics["f1_score"],
                "held_out_brier": held_metrics["brier_score"],
                "auc_drop": round(in_metrics["roc_auc"] - held_metrics["roc_auc"], 4),
            })

        return results

    def train_models(
        self,
        df: Optional[pd.DataFrame] = None,
        random_state: int = 42,
        include_domain_eval: bool = True,
        persist: bool = True,
    ) -> Dict[str, Any]:
        """
        Full Phase 2 Training & Evaluation Pipeline:
        - Stratified 70 / 15 / 15 split (Train / Validation / Held-Out Test)
        - 5-fold Stratified CV with hyperparameter optimization on Train
        - Confidence Calibration (Isotonic Regression & Temperature Scaling) fitted on Validation
        - Full 10-metric evaluation on Held-Out Test Set
        - Leave-One-Domain-Out generalization evaluation
        """
        data_origin = "custom_dataframe"
        if df is None or len(df) < 80:
            df = self.generate_multi_domain_dataset(n_samples=1600, random_state=random_state)
            data_origin = "multi_domain_bootstrap"

        for col in CAT_FEATURES:
            if col not in df.columns:
                df[col] = "general" if col == "domain" else "unknown"
        for col in NUM_FEATURES:
            if col not in df.columns:
                df[col] = 0.0

        X = df[CAT_FEATURES + NUM_FEATURES].copy()
        y = df["converted"].astype(int)

        # Stratified 70 / 15 / 15 split
        X_train, X_temp, y_train, y_temp = train_test_split(
            X, y, test_size=0.30, random_state=random_state, stratify=y
        )
        X_val, X_test, y_val, y_test = train_test_split(
            X_temp, y_temp, test_size=0.50, random_state=random_state, stratify=y_temp
        )

        candidate_specs = self._candidate_specs(random_state=random_state)

        evaluations: Dict[str, Dict[str, Any]] = {}
        cv_details: Dict[str, Any] = {}
        trained_candidates: Dict[str, Dict[str, Any]] = {}

        best_model_name = "LogisticRegression_Baseline"
        best_val_score = (-1.0, -1.0, 1.0)  # (val_roc_auc, val_f1, -val_brier)

        for name, configs in candidate_specs.items():
            pipe, cv_info = self._fit_best_hyperparams_cv(
                name, configs, X_train, y_train, random_state=random_state
            )
            cv_details[name] = cv_info

            # Calibrate on 15% validation split
            raw_val_probs = pipe.predict_proba(X_val)[:, 1]
            cand_calibrator = ConfidenceCalibrator()
            cal_method, cal_val_probs = cand_calibrator.select_best_calibrator(
                raw_val_probs, y_val.to_numpy()
            )
            val_metrics = _compute_ranking_and_classification_metrics(y_val.to_numpy(), cal_val_probs)

            # Evaluate once on 15% held-out test split using fitted calibrator
            raw_test_probs = pipe.predict_proba(X_test)[:, 1]
            cal_test_probs = np.array([cand_calibrator.calibrate(float(p)) for p in raw_test_probs])
            test_metrics = _compute_ranking_and_classification_metrics(y_test.to_numpy(), cal_test_probs)

            test_metrics["cv_roc_auc"] = cv_info["cv_roc_auc_mean"]
            test_metrics["best_hyperparams"] = cv_info["best_config"]
            test_metrics["calibration_method"] = cal_method
            evaluations[name] = test_metrics

            trained_candidates[name] = {
                "pipeline": pipe,
                "calibrator": cand_calibrator,
                "calibration_method": cal_method,
                "val_metrics": val_metrics,
                "test_metrics": test_metrics,
            }

            val_key = (val_metrics["roc_auc"], val_metrics["f1_score"], -val_metrics["brier_score"])
            if val_key > best_val_score:
                best_val_score = val_key
                best_model_name = name

        champion = trained_candidates[best_model_name]
        champion_pipeline: Pipeline = champion["pipeline"]
        champion_calibrator: ConfidenceCalibrator = champion["calibrator"]

        # Build baseline reference samples for PSI/KS drift detection
        ref_features = ["deal_value", "website_visits", "age"]
        reference_distributions: Dict[str, List[float]] = {
            col: [float(v) for v in X_train[col].fillna(0.0).tolist()[:500]]
            for col in ref_features
            if col in X_train.columns
        }
        try:
            ref_probs = champion_pipeline.predict_proba(X_test)[:, 1]
            reference_distributions["prediction_probability"] = [
                float(champion_calibrator.calibrate(float(p))) for p in ref_probs
            ]
        except Exception:
            reference_distributions["prediction_probability"] = []

        if persist:
            global_calibrator.isotonic_model = champion_calibrator.isotonic_model
            global_calibrator.temperature = champion_calibrator.temperature

        domain_generalization = []
        if include_domain_eval:
            domain_generalization = self.evaluate_leave_one_domain_out(
                df=df, algorithm=best_model_name, random_state=random_state
            )

        version_tag = f"v2.0-conv-{best_model_name.lower()}-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"

        bundle = {
            "schema_version": SCHEMA_VERSION,
            "version_tag": version_tag,
            "champion_model_name": best_model_name,
            "pipeline": champion_pipeline,
            "calibrator_isotonic": champion_calibrator.isotonic_model,
            "calibrator_temperature": champion_calibrator.temperature,
            "calibration_method": champion["calibration_method"],
            "cat_features": CAT_FEATURES,
            "num_features": NUM_FEATURES,
            "evaluations": evaluations,
            "cv_details": cv_details,
            "best_metrics": evaluations[best_model_name],
            "reference_distributions": reference_distributions,
            "split_summary": {
                "strategy": "Stratified 70/15/15 (Train/Validation/Held-out Test)",
                "train_rows": int(len(X_train)),
                "val_rows": int(len(X_val)),
                "test_rows": int(len(X_test)),
                "total_rows": int(len(df)),
            },
            "selection_criteria": "Validation ROC-AUC (with F1 & lowest Brier tie-breaker)",
            "domain_generalization": domain_generalization,
            "data_origin": data_origin,
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "n_samples": int(len(df)),
        }

        if persist:
            self.promote_bundle(bundle)
        return bundle

    def promote_bundle(self, bundle: Dict[str, Any]) -> None:
        """Persist an approved candidate bundle as the active production model."""
        joblib.dump(bundle, self.get_bundle_path(), compress=3)
        self.bundle = bundle
        global_calibrator.isotonic_model = bundle.get("calibrator_isotonic")
        global_calibrator.temperature = bundle.get("calibrator_temperature")
        log.info(
            "Promoted champion %s (Test ROC-AUC=%.4f, F1=%.4f, Brier=%.4f, ECE=%.4f). Saved to %s",
            bundle.get("champion_model_name"),
            bundle["best_metrics"]["roc_auc"],
            bundle["best_metrics"]["f1_score"],
            bundle["best_metrics"]["brier_score"],
            bundle["best_metrics"]["ece"],
            self.get_bundle_path(),
        )

    def evaluate_bundle_on_dataset(
        self,
        bundle: Dict[str, Any],
        df: pd.DataFrame,
        random_state: int = 42,
    ) -> Dict[str, float]:
        """Evaluate a bundle (active or candidate) on a deterministic held-out split."""
        eval_df = df.copy()
        for col in CAT_FEATURES:
            if col not in eval_df.columns:
                eval_df[col] = "general" if col == "domain" else "unknown"
        for col in NUM_FEATURES:
            if col not in eval_df.columns:
                eval_df[col] = 0.0
        X = eval_df[CAT_FEATURES + NUM_FEATURES].copy()
        y = eval_df["converted"].astype(int).to_numpy()
        _, X_holdout, _, y_holdout = train_test_split(
            X, y, test_size=0.25, random_state=random_state, stratify=y
        )
        raw_probs = bundle["pipeline"].predict_proba(X_holdout)[:, 1]
        cal = ConfidenceCalibrator()
        cal.isotonic_model = (
            bundle.get("calibrator_isotonic")
            if bundle.get("calibration_method", "isotonic") != "temperature"
            else None
        )
        cal.temperature = bundle.get("calibrator_temperature") or 1.25
        probs = np.array([cal.calibrate(float(p)) for p in raw_probs], dtype=float)
        return _compute_ranking_and_classification_metrics(y_holdout, probs)

    @staticmethod
    def calculate_lead_quality(lead_dict: Dict[str, Any]) -> Dict[str, Any]:
        """
        Computes Lead Quality Score (0-100) strictly decoupled from Conversion Probability
        and Dynamic Priority. Measures profile completeness, contactability, buyer fit,
        and commercial qualification clarity.
        """
        score = 20.0
        factors: List[Dict[str, Any]] = []

        email = str(lead_dict.get("email") or "").strip()
        if email and "@" in email and "." in email:
            pts = 18.0
            score += pts
            factors.append({"factor": "Verified Email Format", "points": pts, "status": "present"})
        else:
            factors.append({"factor": "Verified Email Format", "points": 0.0, "status": "missing"})

        phone = str(lead_dict.get("phone") or "").strip()
        digits = re.sub(r"\D", "", phone)
        if len(digits) >= 10:
            pts = 17.0
            score += pts
            factors.append({"factor": "Reachable Phone Number", "points": pts, "status": "present"})
        else:
            factors.append({"factor": "Reachable Phone Number", "points": 0.0, "status": "missing"})

        company = str(lead_dict.get("company") or lead_dict.get("lead_company_name") or "").strip()
        if len(company) >= 2:
            pts = 12.0
            score += pts
            factors.append({"factor": "Organization Identified", "points": pts, "status": "present"})
        else:
            factors.append({"factor": "Organization Identified", "points": 0.0, "status": "missing"})

        occ = str(lead_dict.get("occupation") or "").strip()
        if occ and occ.lower() != "unknown":
            pts = 13.0 if any(k in occ.lower() for k in ["vp", "director", "ceo", "founder", "head", "manager"]) else 8.0
            score += pts
            factors.append({"factor": "Role / Persona Defined", "points": pts, "status": "present"})
        else:
            factors.append({"factor": "Role / Persona Defined", "points": 0.0, "status": "missing"})

        deal_val = float(lead_dict.get("deal_value") or 0.0)
        if deal_val > 0:
            pts = 10.0
            score += pts
            factors.append({"factor": "Estimated Deal Value Provided", "points": pts, "status": "present"})
        else:
            factors.append({"factor": "Estimated Deal Value Provided", "points": 0.0, "status": "missing"})

        notes = str(lead_dict.get("notes") or "").strip()
        if len(notes) >= 30:
            pts = 10.0
            score += pts
            factors.append({"factor": "Context / Requirements Documented", "points": pts, "status": "present"})
        else:
            factors.append({"factor": "Context / Requirements Documented", "points": 0.0, "status": "missing"})

        quality_score = round(max(0.0, min(100.0, score)), 1)
        if quality_score >= 80.0:
            grade = "A"
        elif quality_score >= 65.0:
            grade = "B"
        elif quality_score >= 45.0:
            grade = "C"
        else:
            grade = "D"

        return {
            "quality_score": quality_score,
            "quality_grade": grade,
            "factors": factors,
        }

    def prepare_feature_frame(self, lead_dict: Dict[str, Any]) -> pd.DataFrame:
        stage = str(lead_dict.get("status") or "new").lower()
        src = str(lead_dict.get("source") or lead_dict.get("source_platform") or "website").lower()
        occ = str(lead_dict.get("occupation") or "unknown")
        edu = str(lead_dict.get("education") or "unknown")
        domain = str(lead_dict.get("domain") or "general")

        visits = float(lead_dict.get("website_visits") or 0.0)
        deal_val = float(lead_dict.get("deal_value") or 0.0)
        age = float(lead_dict.get("age") or 35.0)
        days_since = float(lead_dict.get("days_since_last_contact") or 14.0)
        num_contacts = float(lead_dict.get("num_contacts") or 1.0)
        num_prev = float(lead_dict.get("num_prev_contacts") or 0.0)

        contact_intensity = num_contacts / (days_since + 1.0)
        recency_score = 1.0 / (days_since + 1.0)
        engagement = min(100.0, (visits * 6.0) + (num_contacts * 8.0) + (recency_score * 40.0))

        return pd.DataFrame([{
            "lead_source": src,
            "occupation": occ,
            "education": edu,
            "pipeline_stage": stage,
            "dataset_source": "live_crm",
            "domain": domain,
            "engagement_score": engagement,
            "num_contacts": num_contacts,
            "age": age,
            "num_prev_contacts": num_prev,
            "days_since_last_contact": days_since,
            "contact_intensity": contact_intensity,
            "recency_score": recency_score,
            "deal_value": deal_val,
            "website_visits": visits,
        }])

    def predict_conversion_probability(
        self,
        lead_dict: Dict[str, Any],
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        """
        Estimates calibrated probability that a lead converts into a paying customer [0.0%, 100.0%].
        """
        if self.bundle is None:
            self._load_bundle()
            if self.bundle is None:
                log.info("No conversion bundle found. Training upgraded Phase 2 models...")
                self.train_models()

        pipe: Pipeline = self.bundle["pipeline"]
        row_df = self.prepare_feature_frame(lead_dict)

        raw_prob = float(pipe.predict_proba(row_df)[0][1])

        # Apply persisted bundle calibrator
        cal = ConfidenceCalibrator(temperature=float(self.bundle.get("calibrator_temperature", 1.0)))
        cal.isotonic_model = self.bundle.get("calibrator_isotonic")
        calibrated_prob = float(cal.calibrate(raw_prob))

        prob_pct = max(1.0, min(99.0, calibrated_prob * 100.0))
        raw_pct = max(1.0, min(99.0, raw_prob * 100.0))

        confidence = round(abs(prob_pct - 50.0) / 50.0, 3)
        if confidence >= 0.60:
            confidence_level = "HIGH"
        elif confidence >= 0.30:
            confidence_level = "MEDIUM"
        else:
            confidence_level = "LOW"

        return {
            "conversion_probability": round(prob_pct, 2),
            "raw_probability": round(raw_pct, 2),
            "conversion_confidence": confidence,
            "confidence_level": confidence_level,
            "calibration_method": self.bundle.get("calibration_method", "isotonic_regression"),
            "model_version": self.bundle.get("version_tag", "v2.0"),
            "model_algorithm": self.bundle.get("champion_model_name", "CatBoost"),
            "feature_snapshot": row_df.iloc[0].to_dict(),
        }

    def get_model_comparison_summary(self) -> Dict[str, Any]:
        """Returns complete 4-model comparison, 10 metrics, CV stats, and LODO domain evaluation."""
        if self.bundle is None:
            self._load_bundle()
            if self.bundle is None:
                self.train_models()

        return {
            "champion_model": self.bundle.get("champion_model_name"),
            "model_version": self.bundle.get("version_tag"),
            "trained_at": self.bundle.get("trained_at"),
            "data_origin": self.bundle.get("data_origin"),
            "selection_criteria": self.bundle.get("selection_criteria"),
            "calibration_method": self.bundle.get("calibration_method"),
            "split_summary": self.bundle.get("split_summary"),
            "evaluations": self.bundle.get("evaluations", {}),
            "cv_details": self.bundle.get("cv_details", {}),
            "domain_generalization": self.bundle.get("domain_generalization", []),
        }


conversion_ml_service = ConversionMLService()
