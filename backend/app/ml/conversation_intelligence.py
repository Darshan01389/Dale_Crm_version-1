from __future__ import annotations

import logging
import math
import re
from typing import Any, Dict, List, Optional

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from app.ml.sentiment_transformer import TransformerSentimentClassifier

log = logging.getLogger(__name__)

_vader = SentimentIntensityAnalyzer()

ASPECT_KEYWORDS = {
    "product_quality": [
        "quality", "reliable", "bug", "glitch", "crash", "performance", "fast", "slow",
        "stable", "robust", "feature", "capability", "user experience", "ux", "ui",
    ],
    "pricing": [
        "price", "pricing", "cost", "expensive", "cheap", "affordable", "quote",
        "discount", "budget", "roi", "value", "subscription", "per user", "license",
    ],
    "customer_service": [
        "service", "support", "help", "responsive", "assistance", "representative",
        "account manager", "delayed", "quick", "polite", "rude", "ticket",
    ],
    "delivery": [
        "delivery", "shipping", "timeline", "turnaround", "deadline", "deployment",
        "onboarding", "schedule", "rollout", "implementation", "go-live",
    ],
    "product_requirements": [
        "requirement", "specification", "api", "integration", "compliance", "security",
        "gdpr", "soc2", "cloud", "on-premise", "export", "webhook", "customization",
    ],
    "competitor_comparison": [
        "hubspot", "salesforce", "zoho", "freshsales", "pipedrive", "competitor",
        "alternative", "switch", "compared to", "versus", "vs", "market alternative",
    ],
}

INTENT_PATTERNS = [
    (r"(buy|purchase|sign|contract|procure|msa|invoice|ready to proceed|close deal)", "Ready to Purchase / Contracting"),
    (r"(price|quote|cost|pricing|budget|discount|how much)", "Pricing & Budget Inquiry"),
    (r"(demo|walkthrough|presentation|show me|screen share|trial)", "Product Demo Request"),
    (r"(integrate|api|export|custom|support for|compatible|soc2|webhook)", "Technical & Compatibility Validation"),
    (r"(compare|salesforce|hubspot|zoho|better than)", "Competitor Evaluation"),
    (r"(problem|not working|issue|refund|cancel|complaint|frustrated|bug)", "Customer Support & Issue Resolution"),
    (r"(explore|curious|learn more|information|overview)", "Initial Discovery & Information Gathering"),
]

OBJECTION_PATTERNS = [
    (r"(expensive|costly|tight budget|no budget|over (our |the )?(approved )?budget|cannot afford|high price|steep|too much)", "Budget Constraint", "Pricing exceeds current approved allocation."),
    (r"(next year|not now|bad timing|delay|postpone|hold off|freeze)", "Timeline Postponement", "Prospect indicated rollout may be deferred."),
    (r"(already using|happy with|locked into|contract with) (salesforce|hubspot|zoho|pipedrive|vendor)", "Competitor Lock-in", "Active commitment with incumbent vendor."),
    (r"(need (approval|signoff|sign-off|board|boss|ceo|cfo|vp)|not my decision|check with)", "Authority / Decision Maker Gap", "Primary contact requires stakeholder approval."),
    (r"(missing|lacks|doesn't support|does not support|no integration with|can't connect)", "Feature / Integration Gap", "Required enterprise integration or capability is missing."),
]

BUYING_SIGNAL_PATTERNS = [
    (r"(send (over )?(the )?(contract|msa|agreement|invoice|order form)|ready to sign|ready to proceed|finalize this week)", "Contract & Procurement Readiness", "HIGH"),
    (r"(for \d+\s*(seats|users|licenses|reps|team members)|per seat|annual plan|volume discount)", "Active Sizing / Commercial Scoping", "HIGH"),
    (r"(security review|soc2|dpa|gdpr|it audit|vendor onboarding)", "Procurement & Security Clearance", "MEDIUM"),
    (r"(when can we start|onboarding|implementation plan|kickoff|go[- ]live|pilot)", "Implementation Planning", "HIGH"),
    (r"(schedule (a )?demo|walkthrough|trial|sandbox|stakeholder call|bring in our)", "Multi-Stakeholder Engagement / Demo", "MEDIUM"),
]


class ConversationIntelligenceEngine:
    """
    Aspect-Based Sentiment Analysis, Dual Transformer + VADER Sentiment,
    Message-Level Sentiment Timeline, Explicit BANT Extraction, Buying Signals,
    Intent Classification, Objection Extraction, and Actionable Recommendations.
    """

    @staticmethod
    def _split_sentences(text: str) -> List[str]:
        return [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text.strip()) if len(s.strip()) > 2]

    @classmethod
    def analyze_aspect_sentiment(cls, text: str) -> Dict[str, Dict[str, Any]]:
        sentences = re.split(r"[.!?\n]+", text.lower())
        aspect_results = {}

        negative_aspect_markers = {
            "pricing": ["expensive", "costly", "over budget", "over our approved budget", "tight budget", "too high", "cannot afford", "steep"],
            "product_quality": ["bug", "glitch", "crash", "slow", "poor", "broken", "laggy", "unstable", "failing"],
            "customer_service": ["delayed", "unresponsive", "rude", "poor service", "long wait", "ignored", "terrible support", "frustrated"],
            "delivery": ["delayed", "late", "missed deadline", "slow rollout", "postponed", "overdue"],
            "product_requirements": ["missing", "lacks", "incompatible", "no integration", "unsupported", "does not support"],
            "competitor_comparison": ["prefer competitor", "switching to", "better alternative", "already using"],
        }

        for aspect, keywords in ASPECT_KEYWORDS.items():
            matched_sentences = [
                s.strip()
                for s in sentences
                if any(k in s for k in keywords) and len(s.strip()) > 3
            ]
            if matched_sentences:
                compounds = []
                for s in matched_sentences:
                    v_score = _vader.polarity_scores(s)["compound"]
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
    def extract_bant(
        cls,
        text: str,
        messages: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """
        Extract explicit Budget, Authority, Need, and Timeline fields.
        Strictly marks absent dimensions as status='not_provided' (provided=False).
        """
        if messages:
            combined_parts = [str(m.get("text") or m.get("content") or "") for m in messages if m.get("text") or m.get("content")]
            source_text = "\n".join(combined_parts)
        else:
            source_text = text or ""

        sentences = cls._split_sentences(source_text)

        # 1. BUDGET
        budget_money_re = re.compile(
            r"(?:[\$₹€£]\s*\d[\d,]*(?:\.\d+)?\s*(?:k|m|l|lac|lakh|lakhs|cr|crore)?|\b\d[\d,]*(?:\.\d+)?\s*(?:usd|inr|eur|k|lakhs?|crores?)\b)",
            re.IGNORECASE,
        )
        budget_phrase_re = re.compile(
            r"\b(budget|allocated|allocation|approved spend|price ceiling|cap at|spend up to|funding|afford)\b",
            re.IGNORECASE,
        )
        budget_evidence = None
        budget_value = None
        for sent in sentences:
            m_money = budget_money_re.search(sent)
            if m_money or budget_phrase_re.search(sent):
                budget_evidence = sent[:220]
                budget_value = m_money.group(0).strip() if m_money else "Budget criteria discussed"
                if re.search(r"(over budget|no budget|tight budget|cannot afford|too expensive)", sent, re.IGNORECASE):
                    budget_value = f"Constrained ({budget_value})"
                break

        budget_obj = (
            {
                "status": "extracted",
                "provided": True,
                "value": budget_value,
                "confidence": 0.9 if budget_money_re.search(budget_evidence or "") else 0.72,
                "evidence": budget_evidence,
                "summary": budget_value,
            }
            if budget_evidence
            else {
                "status": "not_provided",
                "provided": False,
                "value": None,
                "confidence": 0.0,
                "evidence": None,
                "summary": "Not provided by customer",
            }
        )

        # 2. AUTHORITY
        auth_role_re = re.compile(
            r"\b(ceo|cfo|cto|coo|cro|vp|vice president|director|head of\s+\w+|founder|managing partner|owner|procurement|committee|board)\b",
            re.IGNORECASE,
        )
        auth_action_re = re.compile(
            r"\b(decision maker|final say|sign[- ]off|approve|approval|authorized to|i can sign|my boss|stakeholder|executive sponsor)\b",
            re.IGNORECASE,
        )
        auth_evidence = None
        auth_value = None
        for sent in sentences:
            m_role = auth_role_re.search(sent)
            m_act = auth_action_re.search(sent)
            if m_role or m_act:
                auth_evidence = sent[:220]
                if re.search(r"(need approval|check with|not my decision|wait for|sign[- ]off from)", sent, re.IGNORECASE):
                    role_txt = m_role.group(0) if m_role else "Stakeholder"
                    auth_value = f"Escalation Required ({role_txt})"
                elif m_role:
                    auth_value = f"Decision Stakeholder ({m_role.group(0)})"
                else:
                    auth_value = "Direct Purchasing Authority"
                break

        authority_obj = (
            {
                "status": "extracted",
                "provided": True,
                "value": auth_value,
                "confidence": 0.85 if auth_role_re.search(auth_evidence or "") else 0.7,
                "evidence": auth_evidence,
                "summary": auth_value,
            }
            if auth_evidence
            else {
                "status": "not_provided",
                "provided": False,
                "value": None,
                "confidence": 0.0,
                "evidence": None,
                "summary": "Not provided by customer",
            }
        )

        # 3. NEED
        need_re = re.compile(
            r"\b(we\s+need|need(?:\s+to|\s+a|\s+an|\s+for)?|looking for|want\s+to|require|requirements?|struggling with|pain point|challenge|bottleneck|automate|replace|migrate from|solve|improve|manual process|spreadsheets|visibility|integrate\s+with|integration)\b",
            re.IGNORECASE,
        )
        need_evidence = None
        need_value = None
        for sent in sentences:
            if need_re.search(sent):
                need_evidence = sent[:220]
                interests = cls.extract_interests(sent)
                need_value = ", ".join(interests) if interests and interests != ["Core CRM Features"] else sent[:90]
                break

        need_obj = (
            {
                "status": "extracted",
                "provided": True,
                "value": need_value,
                "confidence": 0.84,
                "evidence": need_evidence,
                "summary": need_value,
            }
            if need_evidence
            else {
                "status": "not_provided",
                "provided": False,
                "value": None,
                "confidence": 0.0,
                "evidence": None,
                "summary": "Not provided by customer",
            }
        )

        # 4. TIMELINE
        timeline_re = re.compile(
            r"\b(q[1-4](?:\s*20\d{2})?|within\s+\d+\s+(?:days?|weeks?|months?)|in\s+\d+\s+(?:days?|weeks?|months?)|next\s+(?:week|month|quarter|year)|this\s+(?:week|month|quarter|friday)|end of\s+(?:month|quarter|year)|by\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{1,2})?|immediately|asap|right away|go[- ]live|deadline)\b",
            re.IGNORECASE,
        )
        timeline_evidence = None
        timeline_value = None
        for sent in sentences:
            m_time = timeline_re.search(sent)
            if m_time:
                timeline_evidence = sent[:220]
                timeline_value = m_time.group(0).strip()
                break

        timeline_obj = (
            {
                "status": "extracted",
                "provided": True,
                "value": timeline_value,
                "confidence": 0.88,
                "evidence": timeline_evidence,
                "summary": timeline_value,
            }
            if timeline_evidence
            else {
                "status": "not_provided",
                "provided": False,
                "value": None,
                "confidence": 0.0,
                "evidence": None,
                "summary": "Not provided by customer",
            }
        )

        bant_dict = {
            "budget": budget_obj,
            "authority": authority_obj,
            "need": need_obj,
            "timeline": timeline_obj,
        }
        provided_dims = [k for k, v in bant_dict.items() if v["provided"]]
        missing_dims = [k for k, v in bant_dict.items() if not v["provided"]]

        return {
            "bant": bant_dict,
            "completeness": {
                "provided_count": len(provided_dims),
                "total_count": 4,
                "percentage": int(round((len(provided_dims) / 4) * 100)),
                "provided_dimensions": provided_dims,
                "missing_dimensions": missing_dims,
            },
        }

    @classmethod
    def extract_buying_signals(cls, text: str) -> List[Dict[str, str]]:
        sentences = cls._split_sentences(text)
        signals: List[Dict[str, str]] = []
        seen_types = set()
        for sent in sentences:
            lower = sent.lower()
            for pattern, signal_type, strength in BUYING_SIGNAL_PATTERNS:
                if signal_type not in seen_types and re.search(pattern, lower):
                    seen_types.add(signal_type)
                    signals.append({
                        "signal_type": signal_type,
                        "strength": strength,
                        "evidence": sent[:180],
                    })
        return signals

    @classmethod
    def analyze_message_timeline(
        cls,
        text: str,
        messages: Optional[List[Dict[str, Any]]] = None,
        model_mode: str = "auto",
        local_only: bool = False,
    ) -> Dict[str, Any]:
        """
        Parse ordered messages/turns and compute message-level sentiment and trend across conversation.
        """
        turns: List[Dict[str, Any]] = []
        if messages and len(messages) > 0:
            for idx, m in enumerate(messages):
                msg_text = str(m.get("text") or m.get("content") or "").strip()
                if not msg_text:
                    continue
                turns.append({
                    "index": idx + 1,
                    "speaker": str(m.get("speaker") or m.get("sender") or f"Turn {idx + 1}"),
                    "timestamp": m.get("timestamp"),
                    "text": msg_text,
                })
        else:
            raw_lines = [ln.strip() for ln in (text or "").splitlines() if ln.strip()]
            if len(raw_lines) <= 1:
                raw_lines = cls._split_sentences(text or "")
            speaker_re = re.compile(r"^([A-Za-z][A-Za-z0-9 _-]{1,24}):\s+(.+)$")
            for idx, line in enumerate(raw_lines):
                m_spk = speaker_re.match(line)
                if m_spk:
                    speaker = m_spk.group(1).strip()
                    msg_text = m_spk.group(2).strip()
                else:
                    speaker = f"Message {idx + 1}"
                    msg_text = line
                turns.append({
                    "index": idx + 1,
                    "speaker": speaker,
                    "timestamp": None,
                    "text": msg_text,
                })

        timeline: List[Dict[str, Any]] = []
        active_scores: List[float] = []
        for turn in turns:
            vader_pred = TransformerSentimentClassifier.predict_vader(turn["text"])
            trans_pred = (
                None
                if model_mode == "vader"
                else TransformerSentimentClassifier.predict_transformer(turn["text"], local_only=local_only)
            )
            active = trans_pred if trans_pred is not None else vader_pred
            active_scores.append(active.score)
            timeline.append({
                "index": turn["index"],
                "speaker": turn["speaker"],
                "timestamp": turn["timestamp"],
                "text": turn["text"][:220],
                "sentiment_label": active.label,
                "sentiment_score": active.score,
                "confidence": active.confidence,
                "engine": active.engine,
                "vader_label": vader_pred.label,
                "vader_score": vader_pred.score,
                "transformer_label": trans_pred.label if trans_pred else None,
                "transformer_score": trans_pred.score if trans_pred else None,
            })

        n = len(active_scores)
        if n == 0:
            trend = {
                "direction": "stable",
                "slope": 0.0,
                "start_score": 0.0,
                "end_score": 0.0,
                "average_score": 0.0,
                "volatility": 0.0,
                "message_count": 0,
            }
        else:
            start_s = active_scores[0]
            end_s = active_scores[-1]
            avg_s = sum(active_scores) / n
            if n >= 2:
                xs = list(range(n))
                x_mean = (n - 1) / 2.0
                denom = sum((x - x_mean) ** 2 for x in xs) or 1.0
                slope = sum((x - x_mean) * (y - avg_s) for x, y in zip(xs, active_scores)) / denom
                volatility = math.sqrt(sum((y - avg_s) ** 2 for y in active_scores) / n)
            else:
                slope = 0.0
                volatility = 0.0

            if slope >= 0.06 or (end_s - start_s) >= 0.25:
                direction = "improving"
            elif slope <= -0.06 or (end_s - start_s) <= -0.25:
                direction = "declining"
            else:
                direction = "stable"

            trend = {
                "direction": direction,
                "slope": round(slope, 4),
                "start_score": round(start_s, 3),
                "end_score": round(end_s, 3),
                "average_score": round(avg_s, 3),
                "volatility": round(volatility, 3),
                "message_count": n,
            }

        return {"timeline": timeline, "trend": trend}

    @classmethod
    def recommend_next_action(
        cls,
        bant_result: Dict[str, Any],
        objections: List[Dict[str, str]],
        buying_signals: List[Dict[str, str]],
        overall_sentiment: str,
        primary_intent: str,
    ) -> Dict[str, Any]:
        missing = bant_result["completeness"]["missing_dimensions"]
        obj_types = {o["objection_type"] for o in objections}

        if overall_sentiment == "NEGATIVE" and "Budget Constraint" in obj_types:
            action = "Share ROI justification & flexible payment tier deck"
            rationale = "Prospect expressed pricing concern; address budget objection before pushing close."
            urgency = "HIGH"
        elif overall_sentiment == "NEGATIVE":
            action = "Schedule empathetic discovery/escalation call to resolve friction"
            rationale = f"Negative sentiment detected under '{primary_intent}'; stabilize relationship first."
            urgency = "HIGH"
        elif any(s["strength"] == "HIGH" for s in buying_signals) and len(missing) <= 1:
            action = "Send commercial proposal & MSA for final signature"
            rationale = "High buying signals with strong BANT qualification coverage."
            urgency = "IMMEDIATE"
        elif "authority" in missing:
            action = "Request multi-threaded intro to economic buyer / decision stakeholder"
            rationale = "Purchasing authority has not been confirmed yet."
            urgency = "MEDIUM"
        elif missing:
            missing_str = ", ".join(dim.capitalize() for dim in missing)
            action = f"Run structured follow-up to qualify missing BANT fields: {missing_str}"
            rationale = f"Only {bant_result['completeness']['provided_count']}/4 BANT criteria provided by customer."
            urgency = "MEDIUM"
        else:
            action = "Book implementation kickoff & technical onboarding walkthrough"
            rationale = "All 4 BANT dimensions confirmed with positive alignment."
            urgency = "HIGH"

        return {
            "action": action,
            "rationale": rationale,
            "urgency": urgency,
            "missing_bant_dimensions": missing,
        }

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
            ("CRM Automation", ["automation", "workflow", "automated", "crm"]),
            ("Voice AI & Calling", ["voice", "call", "audio", "recording", "transcription"]),
            ("WhatsApp Business", ["whatsapp", "chat", "messaging"]),
            ("Enterprise Analytics", ["analytics", "reporting", "forecast", "dashboard", "visibility"]),
            ("Multi-Tenant & Security", ["security", "tenant", "compliance", "sso", "soc2"]),
            ("Pipeline Management", ["pipeline", "deals", "stages", "kanban"]),
            ("API & Integrations", ["api", "webhook", "integrate", "integration"]),
        ]
        interests = [topic for topic, kws in topics if any(k in text_lower for k in kws)]
        return interests if interests else ["Core CRM Features"]

    @classmethod
    def generate_summary(cls, text: str, title: Optional[str] = None) -> str:
        cleaned = text.strip()
        if not cleaned:
            return "No conversation transcript or notes recorded."

        sentences = [s.strip() for s in re.split(r"[.!?\n]+", cleaned) if len(s.strip()) > 8]
        if not sentences:
            return cleaned[:250]

        intent = cls.identify_intent(cleaned)
        objections = cls.extract_objections(cleaned)
        obj_summary = (
            f" Objections raised: {', '.join(o['objection_type'] for o in objections)}."
            if objections
            else " No significant objections recorded."
        )

        preview = " ".join(sentences[:2])
        if len(preview) > 200:
            preview = preview[:197] + "..."

        return f"Summary: Contact ({title or 'Prospect'}) engaged regarding {intent}. {preview}.{obj_summary}"

    @classmethod
    def analyze_communication(
        cls,
        text: str,
        title: Optional[str] = None,
        voice_features: Optional[Dict[str, Any]] = None,
        messages: Optional[List[Dict[str, Any]]] = None,
        model_mode: str = "auto",
        local_only: bool = False,
    ) -> Dict[str, Any]:
        """
        Upgraded Conversation Intelligence pipeline returning:
        - Dual Transformer (RoBERTa/DistilBERT) + VADER baseline sentiment
        - Positive/Negative/Neutral 3-class classification & probabilities
        - Message-level sentiment timeline & conversation trend
        - Explicit BANT extraction (Budget, Authority, Need, Timeline) distinguishing extracted vs not_provided
        - Buying signals, objections, customer intent, aspect sentiments, summary, and recommended next action
        """
        combined_text = text or ""
        if messages:
            msg_blob = "\n".join(str(m.get("text") or m.get("content") or "") for m in messages if m.get("text") or m.get("content"))
            if not combined_text.strip():
                combined_text = msg_blob

        if not combined_text.strip():
            empty_bant = cls.extract_bant("", messages=None)
            return {
                "overall_sentiment": "NEUTRAL",
                "sentiment_score": 0.0,
                "active_sentiment_engine": "vader",
                "sentiment_probabilities": {"POSITIVE": 0.0, "NEGATIVE": 0.0, "NEUTRAL": 1.0},
                "vader_baseline": {"label": "NEUTRAL", "score": 0.0, "confidence": 1.0, "engine": "vader"},
                "transformer_sentiment": {"available": False},
                "primary_intent": "General Inquiry",
                "aspect_sentiments": {},
                "identified_objections": [],
                "buying_signals": [],
                "extracted_interests": ["General"],
                "bant": empty_bant["bant"],
                "bant_completeness": empty_bant["completeness"],
                "message_timeline": [],
                "sentiment_trend": {"direction": "stable", "slope": 0.0, "message_count": 0},
                "recommended_next_action": cls.recommend_next_action(empty_bant, [], [], "NEUTRAL", "General Inquiry"),
                "summary": "No communication content available for analysis.",
            }

        dual = TransformerSentimentClassifier.analyze_both(combined_text, local_only=local_only)
        if model_mode == "vader":
            active = dual["vader"]
        else:
            active = dual["active"]

        aspects = cls.analyze_aspect_sentiment(combined_text)
        intent = cls.identify_intent(combined_text)
        objections = cls.extract_objections(combined_text)
        buying_signals = cls.extract_buying_signals(combined_text)
        interests = cls.extract_interests(combined_text)
        bant_bundle = cls.extract_bant(combined_text, messages=messages)
        msg_analysis = cls.analyze_message_timeline(
            combined_text, messages=messages, model_mode=model_mode, local_only=local_only
        )
        summary = cls.generate_summary(combined_text, title=title)
        next_action = cls.recommend_next_action(
            bant_bundle, objections, buying_signals, active["label"], intent
        )

        result: Dict[str, Any] = {
            "overall_sentiment": active["label"],
            "sentiment_score": round(float(active["score"]), 3),
            "active_sentiment_engine": active["engine"],
            "sentiment_probabilities": active.get("probabilities", {}),
            "vader_baseline": dual["vader"],
            "transformer_sentiment": dual["transformer"],
            "primary_intent": intent,
            "aspect_sentiments": aspects,
            "identified_objections": objections,
            "buying_signals": buying_signals,
            "extracted_interests": interests,
            "bant": bant_bundle["bant"],
            "bant_completeness": bant_bundle["completeness"],
            "message_timeline": msg_analysis["timeline"],
            "sentiment_trend": msg_analysis["trend"],
            "recommended_next_action": next_action,
            "summary": summary,
        }

        if voice_features:
            result["multimodal_telemetry"] = {
                "speaking_rate": voice_features.get("speaking_rate"),
                "hesitation_index": voice_features.get("pause_duration_mean"),
                "pitch_mean": voice_features.get("pitch_mean"),
                "turn_taking_ratio": voice_features.get("turn_taking_ratio"),
            }

        return result
