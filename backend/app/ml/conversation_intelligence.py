from __future__ import annotations

import re
import uuid
import logging
from typing import Dict, Any, List, Optional
from datetime import datetime

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
from app.core.config import settings

log = logging.getLogger(__name__)

_vader = SentimentIntensityAnalyzer()

ASPECT_KEYWORDS = {
    "product_quality": [
        "quality", "reliable", "bug", "glitch", "crash", "performance", "fast", "slow", 
        "stable", "robust", "feature", "capability", "user experience", "ux", "ui"
    ],
    "pricing": [
        "price", "pricing", "cost", "expensive", "cheap", "affordable", "quote", 
        "discount", "budget", "roi", "value", "subscription", "per user", "license"
    ],
    "customer_service": [
        "service", "support", "help", "responsive", "assistance", "representative", 
        "account manager", "delayed", "quick", "polite", "rude", "ticket"
    ],
    "delivery": [
        "delivery", "shipping", "timeline", "turnaround", "deadline", "deployment", 
        "onboarding", "schedule", "rollout", "implementation"
    ],
    "product_requirements": [
        "requirement", "specification", "api", "integration", "compliance", "security", 
        "gdpr", "soc2", "cloud", "on-premise", "export", "webhook", "customization"
    ],
    "competitor_comparison": [
        "hubspot", "salesforce", "zoho", "freshsales", "pipedrive", "competitor", 
        "alternative", "switch", "compared to", "versus", "vs", "market alternative"
    ],
}

INTENT_PATTERNS = [
    (r"(price|quote|cost|pricing|budget|discount|how much)", "Pricing & Budget Inquiry"),
    (r"(demo|walkthrough|presentation|show me|screen share)", "Product Demo Request"),
    (r"(buy|purchase|sign|contract|procure|ready to proceed|close deal)", "Ready to Purchase / Contracting"),
    (r"(integrate|api|export|custom|support for|compatible)", "Technical & Compatibility Validation"),
    (r"(compare|salesforce|hubspot|zoho|better than)", "Competitor Evaluation"),
    (r"(problem|not working|issue|refund|cancel|complaint)", "Customer Support & Issue Resolution"),
    (r"(explore|curious|learn more|information|overview)", "Initial Discovery & Information Gathering"),
]

OBJECTION_PATTERNS = [
    (r"(expensive|costly|tight budget|no budget|over (our |the )?(approved )?budget|cannot afford|high price|steep)", "Budget Constraint", "Pricing exceeds current approved allocation."),
    (r"(next quarter|next year|not now|bad timing|delay|postpone|hold off)", "Timeline Postponement", "Prospect delayed rollout to a future quarter."),
    (r"(already using|happy with|locked into|contract with) (salesforce|hubspot|zoho|vendor)", "Competitor Lock-in", "Active multi-year commitment with incumbent vendor."),
    (r"(need (approval|signoff|board|boss|ceo|cfo)|not my decision)", "Authority / Decision Maker Gap", "Primary contact lacks unilateral purchasing authority."),
    (r"(missing|lacks|doesn't support|no integration with|can't connect)", "Feature / Integration Gap", "Required enterprise integration or functionality is missing."),
]


class ConversationIntelligenceEngine:
    """
    Module 4: Aspect-Based Sentiment Analysis, Intent Classification,
    Objection Extraction, and Conversation Summarisation.
    """

    @classmethod
    def analyze_aspect_sentiment(cls, text: str) -> Dict[str, Dict[str, Any]]:
        """
        Decomposes customer communications across product quality, pricing, service,
        delivery, requirements, and competitor comparisons.
        """
        sentences = re.split(r"[.!?\n]+", text.lower())
        aspect_results = {}

        negative_aspect_markers = {
            "pricing": ["expensive", "costly", "over budget", "over our approved budget", "tight budget", "too high", "cannot afford", "steep"],
            "product_quality": ["bug", "glitch", "crash", "slow", "poor", "broken", "laggy", "unstable", "failing"],
            "customer_service": ["delayed", "unresponsive", "rude", "poor service", "long wait", "ignored", "terrible support"],
            "delivery": ["delayed", "late", "missed deadline", "slow rollout", "postponed", "overdue"],
            "product_requirements": ["missing", "lacks", "incompatible", "no integration", "unsupported", "does not support"],
            "competitor_comparison": ["prefer competitor", "switching to", "better alternative", "already using"],
        }

        for aspect, keywords in ASPECT_KEYWORDS.items():
            matched_sentences = [
                s.strip() for s in sentences 
                if any(k in s for k in keywords) and len(s.strip()) > 3
            ]
            if matched_sentences:
                compounds = []
                for s in matched_sentences:
                    v_score = _vader.polarity_scores(s)["compound"]
                    # If strong domain-specific negative indicators present, penalise score
                    if any(marker in s for marker in negative_aspect_markers.get(aspect, [])):
                        v_score = min(-0.35, v_score - 0.45)
                    compounds.append(v_score)

                avg_compound = float(sum(compounds) / len(compounds))
                if avg_compound >= 0.15:
                    label = "POSITIVE"
                elif avg_compound <= -0.15:
                    label = "NEGATIVE"
                else:
                    label = "NEUTRAL"
                aspect_results[aspect] = {
                    "score": round(avg_compound, 2),
                    "label": label,
                    "evidence_snippet": matched_sentences[0][:150],
                }
            else:
                aspect_results[aspect] = {
                    "score": 0.0,
                    "label": "NOT_MENTIONED",
                    "evidence_snippet": None,
                }

        return aspect_results

    @classmethod
    def identify_intent(cls, text: str) -> str:
        text_lower = text.lower()
        for pattern, intent_name in INTENT_PATTERNS:
            if re.search(pattern, text_lower):
                return intent_name
        return "General Sales Inquiry"

    @classmethod
    def extract_objections(cls, text: str) -> List[Dict[str, str]]:
        text_lower = text.lower()
        found = []
        for pattern, obj_type, desc in OBJECTION_PATTERNS:
            if re.search(pattern, text_lower):
                found.append({
                    "objection_type": obj_type,
                    "description": desc,
                })
        return found

    @classmethod
    def extract_interests(cls, text: str) -> List[str]:
        text_lower = text.lower()
        topics = [
            ("CRM Automation", ["automation", "workflow", "automated"]),
            ("Voice AI & Calling", ["voice", "call", "audio", "recording", "transcription"]),
            ("WhatsApp Business", ["whatsapp", "chat", "messaging"]),
            ("Enterprise Analytics", ["analytics", "reporting", "forecast", "dashboard"]),
            ("Multi-Tenant & Security", ["security", "tenant", "compliance", "sso"]),
            ("Pipeline Management", ["pipeline", "deals", "stages", "kanban"]),
        ]
        interests = [topic for topic, kws in topics if any(k in text_lower for k in kws)]
        return interests if interests else ["Core CRM Features"]

    @classmethod
    def generate_summary(cls, text: str, title: Optional[str] = None) -> str:
        """
        Synthesizes conversation text into an actionable executive summary.
        """
        cleaned = text.strip()
        if not cleaned:
            return "No conversation transcript or notes recorded."
        
        sentences = [s.strip() for s in re.split(r"[.!?\n]+", cleaned) if len(s.strip()) > 8]
        if not sentences:
            return cleaned[:250]
        
        intent = cls.identify_intent(cleaned)
        objections = cls.extract_objections(cleaned)
        obj_summary = f" Objections raised: {', '.join(o['objection_type'] for o in objections)}." if objections else " No significant objections recorded."
        
        preview = " ".join(sentences[:2])
        if len(preview) > 200:
            preview = preview[:197] + "..."
            
        summary = f"Summary: Contact ({title or 'Prospect'}) engaged regarding {intent}. {preview}.{obj_summary}"
        return summary

    @classmethod
    def analyze_communication(
        cls,
        text: str,
        title: Optional[str] = None,
        voice_features: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Complete Conversation Intelligence pipeline returning:
        - Overall sentiment score (-1.0 to 1.0) and category (POSITIVE, NEGATIVE, NEUTRAL)
        - Aspect sentiments across 6 core operational domains
        - Customer intent
        - Identified objections
        - Extracted interests
        - Executive summary
        - Multimodal acoustic hesitation indicators (if voice recording supplied)
        """
        if not text or not text.strip():
            return {
                "overall_sentiment": "NEUTRAL",
                "sentiment_score": 0.0,
                "primary_intent": "General Inquiry",
                "aspect_sentiments": {},
                "identified_objections": [],
                "extracted_interests": ["General"],
                "summary": "No communication content available for analysis.",
            }

        scores = _vader.polarity_scores(text)
        compound = float(scores["compound"])
        if compound >= 0.05:
            cat = "POSITIVE"
        elif compound <= -0.05:
            cat = "NEGATIVE"
        else:
            cat = "NEUTRAL"

        aspects = cls.analyze_aspect_sentiment(text)
        intent = cls.identify_intent(text)
        objections = cls.extract_objections(text)
        interests = cls.extract_interests(text)
        summary = cls.generate_summary(text, title=title)

        result: Dict[str, Any] = {
            "overall_sentiment": cat,
            "sentiment_score": round(compound, 3),
            "primary_intent": intent,
            "aspect_sentiments": aspects,
            "identified_objections": objections,
            "extracted_interests": interests,
            "summary": summary,
        }

        # If acoustic features exist from Faster-Whisper / Audio engine, incorporate them
        if voice_features:
            result["multimodal_telemetry"] = {
                "speaking_rate": voice_features.get("speaking_rate"),
                "hesitation_index": voice_features.get("pause_duration_mean"),
                "pitch_mean": voice_features.get("pitch_mean"),
                "turn_taking_ratio": voice_features.get("turn_taking_ratio"),
            }

        return result
