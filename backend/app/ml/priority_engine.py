from __future__ import annotations

import logging
from typing import Dict, Any, List, Optional
from datetime import datetime
from sqlalchemy.orm import Session

from app.models.lead import Lead
from app.models.activity import Activity
from app.models.task import Task
from app.models.intelligence import LeadPriorityHistory

log = logging.getLogger(__name__)


class DynamicLeadPriorityEngine:
    """
    Module 3.B: Dynamic Lead Priority Scoring Engine.
    Operates independently from the ML conversion probability model.
    Combines Engagement, Recency, Intent, Pipeline Stage, Sentiment, Follow-up Urgency,
    and Conversion Probability into a transparent 0-100 priority score with explicit explanations.
    """

    HIGH_THRESHOLD = 70.0
    MEDIUM_THRESHOLD = 40.0

    @classmethod
    def calculate_priority(
        cls,
        lead_dict: Dict[str, Any],
        conversion_probability: float,
        sentiment_score: Optional[float] = None,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        """
        Computes dynamic lead priority score, level (HIGH, MEDIUM, LOW), urgency, and explanations.
        """
        reasons: List[str] = []
        breakdown: Dict[str, float] = {}

        # 1. Conversion Probability Contribution (Weight: 25%)
        # Conversion prob is an input factor, but NOT the sole determinant
        conv_pts = (conversion_probability / 100.0) * 25.0
        breakdown["conversion_probability_factor"] = round(conv_pts, 2)
        if conversion_probability >= 75.0:
            reasons.append(f"Strong conversion probability ({conversion_probability:.1f}%) contributes +{conv_pts:.1f} pts")
        elif conversion_probability <= 25.0:
            reasons.append(f"Low historical conversion probability ({conversion_probability:.1f}%) moderates score")

        # 2. Interaction Recency & Urgency (Weight: 25%)
        days_since = float(lead_dict.get("days_since_last_contact") or 14.0)
        if days_since <= 2.0:
            recency_pts = 25.0
            urgency = "IMMEDIATE"
            reasons.append(f"Active engagement in the last 48 hours ({days_since:.1f} days ago) indicates high urgency (+25.0 pts)")
        elif days_since <= 7.0:
            recency_pts = 18.0
            urgency = "HIGH"
            reasons.append(f"Recent communication within the past week (+18.0 pts)")
        elif days_since <= 21.0:
            recency_pts = 10.0
            urgency = "NORMAL"
            reasons.append(f"Moderate follow-up interval ({int(days_since)} days since last contact) (+10.0 pts)")
        else:
            recency_pts = 3.0
            urgency = "LOW"
            reasons.append(f"Lead is cooling off ({int(days_since)} days without contact, follow-up required)")
        breakdown["recency_urgency_factor"] = recency_pts

        # 3. Customer Intent & Buying Signals (Weight: 20%)
        notes = str(lead_dict.get("notes") or "").lower()
        title = str(lead_dict.get("title") or "").lower()
        occupation = str(lead_dict.get("occupation") or "").lower()
        
        high_intent_terms = ["pricing", "demo", "proposal", "budget", "quote", "buy", "purchase", "enterprise", "immediate", "ready"]
        matches = [term for term in high_intent_terms if term in notes or term in title]
        
        intent_pts = 5.0  # base
        if len(matches) >= 3:
            intent_pts = 20.0
            reasons.append(f"High purchase intent detected with multiple buying keywords ({', '.join(matches[:3])}) (+20.0 pts)")
        elif len(matches) >= 1:
            intent_pts = 14.0
            reasons.append(f"Active buying interest signal detected ({matches[0]}) (+14.0 pts)")
        else:
            intent_pts = 6.0

        # Decision maker title bonus
        if any(t in occupation for t in ["ceo", "cto", "vp", "director", "founder", "head", "manager"]):
            intent_pts = min(20.0, intent_pts + 4.0)
            reasons.append(f"Decision maker verified ({occupation.title()}) (+4.0 pts)")
        breakdown["customer_intent_factor"] = intent_pts

        # 4. Sales Pipeline Stage Progression (Weight: 15%)
        stage = str(lead_dict.get("status") or "new").lower()
        stage_weights = {
            "negotiation": 15.0,
            "proposal": 13.0,
            "qualified": 10.0,
            "contacted": 7.0,
            "new": 5.0,
            "won": 2.0,
            "lost": 0.0,
        }
        stage_pts = stage_weights.get(stage, 5.0)
        breakdown["pipeline_stage_factor"] = stage_pts
        if stage in ["proposal", "negotiation"]:
            reasons.append(f"Advanced pipeline stage '{stage.title()}' requires expedited closing priority (+{stage_pts:.1f} pts)")
        elif stage == "qualified":
            reasons.append(f"Qualified lead progressing through evaluation stage (+{stage_pts:.1f} pts)")

        # 5. Customer Engagement Depth (Weight: 10%)
        visits = int(lead_dict.get("website_visits") or 0)
        deal_value = float(lead_dict.get("deal_value") or 0.0)
        
        engagement_pts = 2.0
        if visits >= 5:
            engagement_pts += 5.0
            reasons.append(f"Frequent website engagement ({visits} visits) (+5.0 pts)")
        elif visits >= 2:
            engagement_pts += 3.0
            
        if deal_value >= 200000.0:
            engagement_pts += 3.0
            reasons.append(f"High-value prospective deal size (₹{int(deal_value):,}) (+3.0 pts)")
        elif deal_value >= 50000.0:
            engagement_pts += 2.0
            
        engagement_pts = min(10.0, engagement_pts)
        breakdown["engagement_depth_factor"] = engagement_pts

        # 6. Customer Sentiment Adjustment (Weight: 5%)
        sentiment_compound = float(sentiment_score if sentiment_score is not None else lead_dict.get("sentiment_compound") or 0.0)
        if sentiment_compound >= 0.4:
            sentiment_pts = 5.0
            reasons.append(f"Positive customer sentiment (compound: +{sentiment_compound:.2f}) indicates receptive buyer (+5.0 pts)")
        elif sentiment_compound <= -0.3:
            sentiment_pts = 1.0
            reasons.append(f"Negative sentiment identified (compound: {sentiment_compound:.2f}) — requires careful objection resolution")
        else:
            sentiment_pts = 3.0
        breakdown["sentiment_modifier_factor"] = sentiment_pts

        # Calculate Total Dynamic Priority Score
        total_score = sum(breakdown.values())
        total_score = max(5.0, min(99.0, total_score))

        # Determine Priority Category (respect tenant DomainSchemaConfig thresholds if present)
        high_th = cls.HIGH_THRESHOLD
        med_th = cls.MEDIUM_THRESHOLD
        company_id = lead_dict.get("company_id")
        if db is not None and company_id is not None:
            try:
                from app.models.domain_schema import DomainSchemaConfig
                cfg = (
                    db.query(DomainSchemaConfig)
                    .filter(
                        DomainSchemaConfig.company_id == company_id,
                        DomainSchemaConfig.is_active == True,
                    )
                    .first()
                )
                if cfg and isinstance(cfg.priority_thresholds, dict):
                    high_th = float(cfg.priority_thresholds.get("high_min", high_th))
                    med_th = float(cfg.priority_thresholds.get("medium_min", med_th))
            except Exception:
                pass

        if total_score >= high_th:
            priority_level = "HIGH"
        elif total_score >= med_th:
            priority_level = "MEDIUM"
        else:
            priority_level = "LOW"

        return {
            "priority_level": priority_level,
            "priority_score": round(total_score, 1),
            "urgency_level": urgency,
            "conversion_probability": round(conversion_probability, 1),
            "reasons": reasons,
            "breakdown": breakdown,
            "calculated_at": datetime.utcnow().isoformat(),
        }

    @classmethod
    def record_priority_history(
        cls,
        db: Session,
        lead_id: Any,
        priority_result: Dict[str, Any],
        company_id: Optional[int] = None,
    ) -> LeadPriorityHistory:
        """
        Persists calculated dynamic priority and explanatory rationales into audit history.
        """
        history = LeadPriorityHistory(
            company_id=company_id,
            lead_id=lead_id,
            priority_level=priority_result["priority_level"],
            priority_score=priority_result["priority_score"],
            urgency_level=priority_result.get("urgency_level", "NORMAL"),
            reasons=priority_result.get("reasons", []),
            calculated_by="dynamic_priority_engine_v2",
        )
        db.add(history)
        db.commit()
        db.refresh(history)
        return history
