from __future__ import annotations

import logging
from typing import Dict, Any, List, Optional
from datetime import datetime
from uuid import UUID
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models.lead import Lead
from app.models.activity import Activity
from app.models.task import Task
from app.models.user import User
from app.models.ai_recommendation import AIRecommendation
from app.models.intelligence import (
    CustomerInteraction,
    ConversationInsight,
    AuditLog,
)
from app.ml.conversion_engine import conversion_ml_service
from app.ml.priority_engine import DynamicLeadPriorityEngine
from app.ml.conversation_intelligence import ConversationIntelligenceEngine

log = logging.getLogger(__name__)


class DecisionEngine:
    """
    Module 6: Context-Aware Decision Engine.
    Synthesizes customer profile, interaction history, conversion probability, dynamic lead priority,
    sentiment, customer intent, and sales pipeline stage into grounded, actionable CRM recommendations.
    """

    @classmethod
    def evaluate_lead(
        cls,
        db: Session,
        lead_id: UUID,
        company_id: Optional[int] = None,
        persist_recommendations: bool = True,
    ) -> Dict[str, Any]:
        """
        Executes multi-factor analysis on a lead and generates contextual CRM recommendations.
        """
        lead = db.query(Lead).filter(Lead.id == lead_id).first()
        if not lead:
            raise ValueError(f"Lead with ID {lead_id} not found.")

        # 1. Gather interaction history
        interactions = (
            db.query(CustomerInteraction)
            .filter(CustomerInteraction.lead_id == lead_id)
            .order_by(CustomerInteraction.occurred_at.desc())
            .all()
        )
        activities = (
            db.query(Activity)
            .filter(Activity.lead_id == lead_id)
            .order_by(Activity.occurred_at.desc())
            .all()
        )
        tasks = (
            db.query(Task)
            .filter(Task.lead_id == lead_id)
            .order_by(Task.due_date.asc())
            .all()
        )

        # Calculate recency of contact
        days_since = 14.0
        timestamps = [lead.last_contacted_at, lead.updated_at]
        if interactions:
            timestamps.append(interactions[0].occurred_at)
        if activities:
            timestamps.append(activities[0].occurred_at)
        valid_ts = [t for t in timestamps if t is not None]
        if valid_ts:
            latest = max(valid_ts)
            if latest.tzinfo is not None:
                latest = latest.replace(tzinfo=None)
            days_since = max(0.0, (datetime.utcnow() - latest).total_seconds() / 86400.0)

        # 2. Extract sentiment & conversation intelligence
        combined_text = lead.notes or ""
        if interactions:
            recent_texts = [i.content for i in interactions[:3] if i.content]
            combined_text = " ".join(recent_texts) + " " + combined_text

        intelligence = ConversationIntelligenceEngine.analyze_communication(
            combined_text, title=lead.title
        )

        sentiment_score = intelligence["sentiment_score"]
        intent = intelligence["primary_intent"]
        objections = intelligence["identified_objections"]

        # 3. Compute Conversion Probability (Model 3.A)
        lead_dict = {
            "id": str(lead.id),
            "title": lead.title,
            "email": lead.email,
            "phone": lead.phone,
            "lead_company_name": lead.lead_company_name,
            "status": lead.status,
            "source": lead.source,
            "source_platform": lead.source_platform,
            "occupation": lead.occupation,
            "education": lead.education,
            "age": lead.age,
            "deal_value": lead.deal_value or 0.0,
            "website_visits": lead.website_visits or 0,
            "days_since_last_contact": days_since,
            "num_contacts": len(interactions) + len(activities) + (lead.website_visits or 0),
            "num_prev_contacts": len(activities),
            "sentiment_compound": sentiment_score,
            "notes": combined_text,
        }

        conversion_data = conversion_ml_service.predict_conversion_probability(lead_dict, db=db)
        conv_prob = conversion_data["conversion_probability"]
        lead_quality = conversion_ml_service.calculate_lead_quality(lead_dict)

        # 4. Compute Dynamic Lead Priority (Model 3.B)
        priority_data = DynamicLeadPriorityEngine.calculate_priority(
            lead_dict,
            conversion_probability=conv_prob,
            sentiment_score=sentiment_score,
            db=db,
        )

        # 5. Generate Grounded Contextual Recommendations
        recommendations: List[Dict[str, Any]] = []

        # Rule 1: High Priority + Inactive Follow-up
        if priority_data["priority_level"] == "HIGH" and days_since >= 2.0:
            recommendations.append({
                "type": "FOLLOW_UP_REQUIRED",
                "priority": "HIGH",
                "title": f"Immediate Follow-up Required ({lead.title})",
                "description": f"Lead holds HIGH priority ({priority_data['priority_score']} pts) with {int(days_since)} days without contact.",
                "suggested_action": "schedule_follow_up",
                "tool_arguments": {
                    "lead_id": str(lead.id),
                    "lead_name": lead.title,
                    "channel": "phone_or_whatsapp",
                    "reason": f"High priority deal with elapsed touchpoint ({int(days_since)} days)",
                },
                "confidence": 0.94,
            })

        # Rule 2: Review Negative Interaction or Significant Objection
        if sentiment_score <= -0.25 or len(objections) > 0:
            obj_text = f" Identified objections: {', '.join(o['objection_type'] for o in objections)}." if objections else ""
            recommendations.append({
                "type": "REVIEW_NEGATIVE_INTERACTION",
                "priority": "HIGH" if sentiment_score <= -0.4 else "MEDIUM",
                "title": f"Review Negative Sentiment & Resolve Objections",
                "description": f"Customer sentiment score is negative ({sentiment_score:.2f}).{obj_text} Direct executive intervention suggested.",
                "suggested_action": "draft_objection_response",
                "tool_arguments": {
                    "lead_id": str(lead.id),
                    "sentiment_score": sentiment_score,
                    "objections": objections,
                },
                "confidence": 0.88,
            })

        # Rule 3: Prioritise High-Intent Lead
        if "Purchase" in intent or "Demo" in intent or (lead.deal_value and lead.deal_value >= 150000.0):
            recommendations.append({
                "type": "PRIORITIZE_HIGH_INTENT",
                "priority": "HIGH",
                "title": f"Fast-Track High Intent Buyer ({intent})",
                "description": f"Strong buying intent identified ('{intent}') with deal size ₹{int(lead.deal_value or 0):,}. Schedule demo/proposal within 24 hours.",
                "suggested_action": "update_lead_status",
                "tool_arguments": {
                    "lead_id": str(lead.id),
                    "new_status": "proposal" if lead.status in ["new", "contacted"] else lead.status,
                },
                "confidence": 0.91,
            })

        # Rule 4: Unassigned Lead Assignment
        if lead.assigned_to is None:
            recommendations.append({
                "type": "ASSIGN_SALES_REP",
                "priority": "HIGH" if priority_data["priority_level"] == "HIGH" else "MEDIUM",
                "title": "Assign Lead to Representative",
                "description": "Lead is currently unassigned. Routing to available team member recommended based on territory and workload.",
                "suggested_action": "assign_lead",
                "tool_arguments": {
                    "lead_id": str(lead.id),
                    "lead_name": lead.title,
                },
                "confidence": 0.95,
            })

        # Rule 5: Schedule Reminder for Stale Lead
        if days_since >= 7.0 and not any(not t.is_completed for t in tasks):
            recommendations.append({
                "type": "SCHEDULE_REMINDER",
                "priority": "MEDIUM",
                "title": "Set Re-engagement Reminder",
                "description": f"No active pending tasks for lead inactive for {int(days_since)} days.",
                "suggested_action": "create_task",
                "tool_arguments": {
                    "lead_id": str(lead.id),
                    "title": f"Re-engage {lead.title}",
                    "due_in_days": 1,
                },
                "confidence": 0.85,
            })

        # Fallback general recommendation if none triggered
        if not recommendations:
            recommendations.append({
                "type": "GENERAL_NURTURE",
                "priority": "LOW",
                "title": "Maintain Scheduled Communications",
                "description": f"Lead in '{lead.status}' stage is on track. Continue standard marketing nurture sequence.",
                "suggested_action": "log_activity",
                "tool_arguments": {"lead_id": str(lead.id)},
                "confidence": 0.75,
            })

        # Update lead cache fields in DB
        lead.conversion_probability = conv_prob
        lead.ai_score = priority_data["priority_score"]
        lead.sentiment_label = intelligence["overall_sentiment"].capitalize()
        lead.sentiment_compound = sentiment_score
        lead.updated_at = datetime.utcnow()
        db.commit()

        # Persist recommendations to DB if requested
        persisted_ids = []
        if persist_recommendations:
            for rec in recommendations:
                ai_rec = AIRecommendation(
                    campaign_id=None,
                    insight_type=rec["type"],
                    message=f"{rec['title']}: {rec['description']}",
                    is_implemented=False,
                    is_dismissed=False,
                )
                db.add(ai_rec)
                db.flush()
                persisted_ids.append(str(ai_rec.id))
            db.commit()

        return {
            "lead_id": str(lead.id),
            "lead_title": lead.title,
            "status": lead.status,
            "conversion_probability": conv_prob,
            "lead_quality": lead_quality,
            "priority": priority_data,
            "intelligence": intelligence,
            "recommendations": recommendations,
            "persisted_recommendation_ids": persisted_ids,
            "evaluated_at": datetime.utcnow().isoformat(),
        }
