from __future__ import annotations

import logging
import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import UUID

import numpy as np
import pandas as pd
from scipy.stats import ks_2samp
from sqlalchemy.orm import Session

from app.ml.conversion_engine import conversion_ml_service
from app.models.intelligence import (
    ActionApproval,
    AgentAction,
    AuditLog,
    ConversationInsight,
    LeadPrediction,
    ModelEvaluation,
    ModelVersion,
    UserFeedback,
)
from app.models.lead import Lead

log = logging.getLogger(__name__)


def _compute_psi(expected: List[float], actual: List[float], bins: int = 10) -> float:
    """
    Population Stability Index (PSI) using quantile breakpoints from the reference distribution.
    PSI < 0.10: Stable | 0.10 - 0.25: Moderate drift | >= 0.25: Significant drift
    """
    exp_arr = np.asarray(expected, dtype=float)
    act_arr = np.asarray(actual, dtype=float)
    exp_arr = exp_arr[np.isfinite(exp_arr)]
    act_arr = act_arr[np.isfinite(act_arr)]

    if len(exp_arr) < 5 or len(act_arr) < 5:
        return 0.0

    quantiles = np.linspace(0.0, 1.0, bins + 1)
    edges = np.unique(np.quantile(exp_arr, quantiles))
    if len(edges) < 3:
        return 0.0

    edges[0] = -np.inf
    edges[-1] = np.inf

    exp_counts, _ = np.histogram(exp_arr, bins=edges)
    act_counts, _ = np.histogram(act_arr, bins=edges)

    eps = 1e-4
    exp_pct = np.clip(exp_counts / max(1, exp_counts.sum()), eps, None)
    act_pct = np.clip(act_counts / max(1, act_counts.sum()), eps, None)

    psi = float(np.sum((act_pct - exp_pct) * np.log(act_pct / exp_pct)))
    return round(max(0.0, psi), 4)


class MonitoringService:
    """
    Module 10: Model Monitoring, Automated PSI/KS Drift Detection,
    Held-Out Candidate vs Champion Promotion Gate, Human Feedback Loop,
    and Lifecycle Audit Logging.
    """

    @classmethod
    def compute_drift_report(
        cls,
        db: Session,
        company_id: Optional[int] = None,
        bundle: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        active_bundle = bundle or conversion_ml_service.bundle or conversion_ml_service._load_bundle()
        if not active_bundle:
            active_bundle = conversion_ml_service.train_models()

        ref_dists = active_bundle.get("reference_distributions", {})

        lead_q = db.query(Lead)
        pred_q = db.query(LeadPrediction)
        if company_id:
            lead_q = lead_q.filter(Lead.company_id == company_id)
            pred_q = pred_q.filter(LeadPrediction.company_id == company_id)

        recent_leads = lead_q.order_by(Lead.created_at.desc()).limit(500).all()
        recent_preds = pred_q.order_by(LeadPrediction.predicted_at.desc()).limit(500).all()

        pred_probs = [
            (float(p.conversion_probability) / 100.0 if float(p.conversion_probability) > 1.0 else float(p.conversion_probability))
            for p in recent_preds
            if p.conversion_probability is not None
        ]
        if len(pred_probs) < 10:
            lead_probs = [
                (float(l.conversion_probability) / 100.0 if float(l.conversion_probability) > 1.0 else float(l.conversion_probability))
                for l in recent_leads
                if getattr(l, "conversion_probability", None) is not None
            ]
            if lead_probs:
                pred_probs = lead_probs

        current_streams: Dict[str, List[float]] = {
            "deal_value": [float(getattr(l, "deal_value", 0.0) or 0.0) for l in recent_leads if getattr(l, "deal_value", None) is not None],
            "website_visits": [float(getattr(l, "website_visits", 0.0) or 0.0) for l in recent_leads],
            "age": [float(getattr(l, "age", 0.0) or 0.0) for l in recent_leads if getattr(l, "age", None) is not None],
            "prediction_probability": pred_probs,
        }

        feature_reports: List[Dict[str, Any]] = []
        significant_alerts = 0
        moderate_alerts = 0

        for feature_name, act_vals in current_streams.items():
            ref_vals = [float(x) for x in ref_dists.get(feature_name, [])]
            if len(ref_vals) < 10 or len(act_vals) < 10:
                feature_reports.append({
                    "feature": feature_name,
                    "baseline_count": len(ref_vals),
                    "current_count": len(act_vals),
                    "baseline_mean": round(float(np.mean(ref_vals)), 3) if ref_vals else None,
                    "current_mean": round(float(np.mean(act_vals)), 3) if act_vals else None,
                    "psi": 0.0,
                    "ks_statistic": 0.0,
                    "ks_p_value": 1.0,
                    "drift_severity": "INSUFFICIENT_SAMPLES",
                    "drifted": False,
                })
                continue

            psi_val = _compute_psi(ref_vals, act_vals, bins=10)
            ks_res = ks_2samp(ref_vals, act_vals)
            ks_stat = round(float(ks_res.statistic), 4)
            ks_pval = round(float(ks_res.pvalue), 4)

            if psi_val >= 0.25 or (ks_stat >= 0.25 and ks_pval < 0.01):
                severity = "SIGNIFICANT"
                significant_alerts += 1
                drifted = True
            elif psi_val >= 0.10 or (ks_stat >= 0.15 and ks_pval < 0.05):
                severity = "MODERATE"
                moderate_alerts += 1
                drifted = True
            else:
                severity = "NONE"
                drifted = False

            feature_reports.append({
                "feature": feature_name,
                "baseline_count": len(ref_vals),
                "current_count": len(act_vals),
                "baseline_mean": round(float(np.mean(ref_vals)), 3),
                "current_mean": round(float(np.mean(act_vals)), 3),
                "psi": psi_val,
                "ks_statistic": ks_stat,
                "ks_p_value": ks_pval,
                "drift_severity": severity,
                "drifted": drifted,
            })

        if significant_alerts > 0:
            overall_status = "SIGNIFICANT_DRIFT"
        elif moderate_alerts > 0:
            overall_status = "MODERATE_DRIFT"
        elif all(r["drift_severity"] == "INSUFFICIENT_SAMPLES" for r in feature_reports):
            overall_status = "AWAITING_SAMPLES"
        else:
            overall_status = "HEALTHY"

        return {
            "overall_drift_status": overall_status,
            "retraining_recommended": significant_alerts > 0,
            "significant_drift_count": significant_alerts,
            "moderate_drift_count": moderate_alerts,
            "features": feature_reports,
            "evaluated_at": datetime.now(timezone.utc).isoformat(),
        }

    @classmethod
    def get_monitoring_dashboard(cls, db: Session, company_id: Optional[int] = None) -> Dict[str, Any]:
        active_bundle = conversion_ml_service.bundle or conversion_ml_service._load_bundle()
        if not active_bundle:
            active_bundle = conversion_ml_service.train_models()

        best_metrics = active_bundle.get("best_metrics", {})
        all_evals = active_bundle.get("evaluations", {})

        approval_query = db.query(ActionApproval)
        action_query = db.query(AgentAction)
        if company_id:
            approval_query = approval_query.filter(ActionApproval.company_id == company_id)
            action_query = action_query.filter(AgentAction.company_id == company_id)

        total_approvals = approval_query.count()
        pending_approvals = approval_query.filter(ActionApproval.status == "PENDING").count()
        approved_count = approval_query.filter(ActionApproval.status == "APPROVED").count()
        rejected_count = approval_query.filter(ActionApproval.status == "REJECTED").count()

        decided_count = approved_count + rejected_count
        approval_rate = round((approved_count / decided_count * 100.0), 1) if decided_count > 0 else 100.0
        rejection_rate = round((rejected_count / decided_count * 100.0), 1) if decided_count > 0 else 0.0

        total_actions = action_query.count()
        executed_actions = action_query.filter(AgentAction.execution_status == "EXECUTED").count()
        failed_actions = action_query.filter(AgentAction.execution_status == "FAILED").count()

        insight_query = db.query(ConversationInsight)
        if company_id:
            insight_query = insight_query.filter(ConversationInsight.company_id == company_id)

        total_insights = insight_query.count()
        pos_count = insight_query.filter(ConversationInsight.overall_sentiment == "POSITIVE").count()
        neg_count = insight_query.filter(ConversationInsight.overall_sentiment == "NEGATIVE").count()
        neu_count = insight_query.filter(ConversationInsight.overall_sentiment == "NEUTRAL").count()

        lead_query = db.query(Lead)
        if company_id:
            lead_query = lead_query.filter(Lead.company_id == company_id)

        total_leads = lead_query.count()
        won_leads = lead_query.filter(Lead.status == "won").count()
        actual_conversion_rate = round((won_leads / total_leads * 100.0), 1) if total_leads > 0 else 0.0

        recent_audits = (
            db.query(AuditLog)
            .order_by(AuditLog.timestamp.desc())
            .limit(15)
            .all()
        )
        audit_records = [
            {
                "id": str(a.id),
                "event_type": a.event_type,
                "actor": a.actor,
                "target_entity": a.target_entity,
                "target_id": a.target_id,
                "action_details": a.action_details,
                "status": a.status,
                "timestamp": a.timestamp.isoformat(),
            }
            for a in recent_audits
        ]

        model_lifecycle_events = [
            a for a in audit_records
            if a["event_type"] in ("MODEL_TRAINED", "MODEL_EVALUATED", "MODEL_PROMOTED", "RETAINED_EXISTING", "MODEL_RETRAINING")
        ]

        drift_report = cls.compute_drift_report(db, company_id=company_id, bundle=active_bundle)
        feedback_items = cls.list_feedback(db, company_id=company_id, limit=10)

        return {
            "model_version": active_bundle.get("version_tag"),
            "model_algorithm": active_bundle.get("champion_model_name"),
            "last_trained_at": active_bundle.get("trained_at"),
            "training_sample_count": active_bundle.get("n_samples", 0),
            "performance_metrics": {
                "accuracy": best_metrics.get("accuracy", 0),
                "precision": best_metrics.get("precision", 0),
                "recall": best_metrics.get("recall", 0),
                "f1_score": best_metrics.get("f1_score", 0),
                "roc_auc": best_metrics.get("roc_auc", 0),
                "pr_auc": best_metrics.get("pr_auc", 0),
                "brier_score": best_metrics.get("brier_score", 0),
                "ece": best_metrics.get("ece", 0),
                "model_comparison": all_evals,
            },
            "drift_detection": drift_report,
            "model_lifecycle_events": model_lifecycle_events,
            "agent_approval_metrics": {
                "total_approvals_requested": total_approvals,
                "pending_approvals": pending_approvals,
                "approved_count": approved_count,
                "rejected_count": rejected_count,
                "approval_rate_pct": approval_rate,
                "rejection_rate_pct": rejection_rate,
                "total_agent_actions": total_actions,
                "executed_actions": executed_actions,
                "failed_actions": failed_actions,
            },
            "sentiment_distribution": {
                "total_analyzed_conversations": total_insights,
                "positive": pos_count,
                "negative": neg_count,
                "neutral": neu_count,
            },
            "outcome_alignment": {
                "total_leads": total_leads,
                "converted_won_leads": won_leads,
                "actual_conversion_rate_pct": actual_conversion_rate,
            },
            "recent_feedback": feedback_items,
            "recent_audit_trail": audit_records,
        }

    @classmethod
    def retrain_model_supervised(
        cls,
        db: Session,
        actor_name: str = "Admin ML Engineer",
        company_id: Optional[int] = None,
        candidate_df: Optional[pd.DataFrame] = None,
        holdout_df: Optional[pd.DataFrame] = None,
        random_state: int = 101,
    ) -> Dict[str, Any]:
        """
        Trains a candidate model, evaluates it alongside the active champion on a held-out
        evaluation dataset (ROC-AUC, F1 Score, Brier Score), promotes ONLY if quality &
        improvement gates pass, and logs MODEL_TRAINED / MODEL_EVALUATED /
        MODEL_PROMOTED or RETAINED_EXISTING lifecycle events.
        """
        log.info("Initiating gated candidate retraining requested by '%s'...", actor_name)

        active_bundle = conversion_ml_service.bundle or conversion_ml_service._load_bundle()

        # 1. Train candidate model WITHOUT overwriting active production model
        candidate_bundle = conversion_ml_service.train_models(
            df=candidate_df,
            random_state=random_state,
            include_domain_eval=False,
            persist=False,
        )
        version_tag = candidate_bundle["version_tag"]
        champion_algo = candidate_bundle["champion_model_name"]

        db.add(AuditLog(
            company_id=company_id,
            event_type="MODEL_TRAINED",
            actor=actor_name,
            target_entity="ModelVersion",
            target_id=version_tag,
            action_details={
                "version_tag": version_tag,
                "algorithm": champion_algo,
                "n_samples": candidate_bundle["n_samples"],
            },
            status="SUCCESS",
        ))

        # 2. Evaluate Candidate & Active Champion on separate held-out evaluation dataset
        eval_dataset = (
            holdout_df
            if holdout_df is not None and len(holdout_df) >= 80
            else conversion_ml_service.generate_multi_domain_dataset(n_samples=600, random_state=777)
        )
        cand_eval = conversion_ml_service.evaluate_bundle_on_dataset(candidate_bundle, eval_dataset, random_state=777)
        active_eval = (
            conversion_ml_service.evaluate_bundle_on_dataset(active_bundle, eval_dataset, random_state=777)
            if active_bundle
            else None
        )

        db.add(AuditLog(
            company_id=company_id,
            event_type="MODEL_EVALUATED",
            actor=actor_name,
            target_entity="ModelVersion",
            target_id=version_tag,
            action_details={
                "candidate_version": version_tag,
                "candidate_metrics": {
                    "roc_auc": cand_eval["roc_auc"],
                    "f1_score": cand_eval["f1_score"],
                    "brier_score": cand_eval["brier_score"],
                },
                "active_version": active_bundle.get("version_tag") if active_bundle else None,
                "active_metrics": (
                    {
                        "roc_auc": active_eval["roc_auc"],
                        "f1_score": active_eval["f1_score"],
                        "brier_score": active_eval["brier_score"],
                    }
                    if active_eval
                    else None
                ),
            },
            status="SUCCESS",
        ))

        # 3. Strict Promotion Gate
        meets_quality_floor = (cand_eval["roc_auc"] >= 0.65) and (cand_eval["brier_score"] <= 0.25)
        promoted = False
        gate_reason = ""

        if not meets_quality_floor:
            promoted = False
            gate_reason = (
                f"Candidate rejected: failed quality floor "
                f"(ROC-AUC={cand_eval['roc_auc']:.4f} < 0.65 or Brier={cand_eval['brier_score']:.4f} > 0.25)."
            )
        elif active_eval is None:
            promoted = True
            gate_reason = "Promoted candidate: no prior active production model existed."
        else:
            no_auc_regression = cand_eval["roc_auc"] >= (active_eval["roc_auc"] - 0.005)
            improves_auc = cand_eval["roc_auc"] >= (active_eval["roc_auc"] + 0.002)
            improves_f1 = cand_eval["f1_score"] >= (active_eval["f1_score"] + 0.002)
            improves_brier = cand_eval["brier_score"] <= (active_eval["brier_score"] - 0.002)

            if no_auc_regression and (improves_auc or improves_f1 or improves_brier):
                promoted = True
                gate_reason = (
                    f"Promoted candidate {version_tag}: improved held-out evaluation "
                    f"(ROC-AUC {active_eval['roc_auc']:.4f}->{cand_eval['roc_auc']:.4f}, "
                    f"F1 {active_eval['f1_score']:.4f}->{cand_eval['f1_score']:.4f}, "
                    f"Brier {active_eval['brier_score']:.4f}->{cand_eval['brier_score']:.4f})."
                )
            else:
                promoted = False
                gate_reason = (
                    f"Retained active champion {active_bundle.get('version_tag')}: candidate did not meet "
                    f"promotion gain thresholds (Cand AUC={cand_eval['roc_auc']:.4f} vs Active={active_eval['roc_auc']:.4f}, "
                    f"Cand F1={cand_eval['f1_score']:.4f} vs Active={active_eval['f1_score']:.4f}, "
                    f"Cand Brier={cand_eval['brier_score']:.4f} vs Active={active_eval['brier_score']:.4f})."
                )

        if promoted:
            conversion_ml_service.promote_bundle(candidate_bundle)
            db.query(ModelVersion).update({"is_active": False})

        m_version = ModelVersion(
            version_tag=version_tag,
            algorithm=champion_algo,
            target_type="CONVERSION_PROBABILITY",
            parameters={"n_samples": candidate_bundle["n_samples"], "promoted": promoted},
            artifact_path=str(conversion_ml_service.get_bundle_path()),
            is_active=promoted,
            training_rows=candidate_bundle["n_samples"],
        )
        db.add(m_version)
        db.flush()

        for algo, score_dict in candidate_bundle["evaluations"].items():
            db.add(ModelEvaluation(
                model_version_id=m_version.id,
                dataset_name="Held-Out Evaluation Gate" if algo == champion_algo else "Candidate CV Pipeline",
                accuracy=score_dict.get("accuracy"),
                precision=score_dict.get("precision"),
                recall=score_dict.get("recall"),
                f1_score=score_dict.get("f1_score"),
                roc_auc=score_dict.get("roc_auc"),
                evaluation_metrics=score_dict,
            ))

        lifecycle_event = "MODEL_PROMOTED" if promoted else "RETAINED_EXISTING"
        db.add(AuditLog(
            company_id=company_id,
            event_type=lifecycle_event,
            actor=actor_name,
            target_entity="ModelVersion",
            target_id=str(m_version.id),
            action_details={
                "candidate_version": version_tag,
                "active_version": version_tag if promoted else (active_bundle.get("version_tag") if active_bundle else None),
                "promoted": promoted,
                "reason": gate_reason,
                "candidate_heldout": cand_eval,
                "active_heldout": active_eval,
            },
            status="SUCCESS",
        ))
        db.commit()

        active_after = candidate_bundle if promoted else active_bundle
        return {
            "success": True,
            "promoted": promoted,
            "lifecycle_event": lifecycle_event,
            "reason": gate_reason,
            "version_tag": version_tag,
            "candidate_version_tag": version_tag,
            "active_version_tag": active_after.get("version_tag") if active_after else None,
            "champion_algorithm": (active_after or candidate_bundle).get("champion_model_name"),
            "candidate_metrics": cand_eval,
            "active_metrics": active_eval,
            "metrics": cand_eval if promoted else (active_eval or cand_eval),
            "message": gate_reason,
        }

    @classmethod
    def record_feedback(
        cls,
        db: Session,
        lead_id: UUID,
        feedback_type: str,
        user_id: Optional[UUID] = None,
        company_id: Optional[int] = None,
        rating: Optional[int] = None,
        comment: Optional[str] = None,
        actual_outcome: Optional[str] = None,
        target_id: Optional[str] = None,
    ) -> UserFeedback:
        """
        Records human sales rep feedback associated with lead and prediction,
        and logs an audit event.
        """
        fb = UserFeedback(
            company_id=company_id,
            user_id=user_id,
            lead_id=lead_id,
            feedback_type=feedback_type,
            target_id=target_id,
            rating=rating,
            comment=comment,
            actual_outcome=actual_outcome,
        )
        db.add(fb)

        # If caller explicitly corrected final lead outcome (won/lost/disqualified), sync Lead status safely
        if actual_outcome:
            norm = actual_outcome.strip().lower()
            lead = db.query(Lead).filter(Lead.id == lead_id).first()
            if lead and norm in ("won", "lost", "qualified", "disqualified"):
                lead.status = norm

        db.add(AuditLog(
            company_id=company_id,
            event_type="PREDICTION_FEEDBACK",
            actor=str(user_id) if user_id else "Sales Rep",
            target_entity="Lead",
            target_id=str(lead_id),
            action_details={
                "feedback_type": feedback_type,
                "prediction_target_id": target_id,
                "rating": rating,
                "actual_outcome": actual_outcome,
            },
            status="SUCCESS",
        ))
        db.commit()
        db.refresh(fb)
        return fb

    @classmethod
    def list_feedback(
        cls,
        db: Session,
        lead_id: Optional[UUID] = None,
        company_id: Optional[int] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        q = db.query(UserFeedback)
        if company_id:
            q = q.filter(UserFeedback.company_id == company_id)
        if lead_id:
            q = q.filter(UserFeedback.lead_id == lead_id)

        rows = q.order_by(UserFeedback.created_at.desc()).limit(limit).all()
        return [
            {
                "id": str(r.id),
                "lead_id": str(r.lead_id),
                "user_id": str(r.user_id) if r.user_id else None,
                "feedback_type": r.feedback_type,
                "target_id": r.target_id,
                "rating": r.rating,
                "comment": r.comment,
                "actual_outcome": r.actual_outcome,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
