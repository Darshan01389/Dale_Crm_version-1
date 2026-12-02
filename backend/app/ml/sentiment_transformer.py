from __future__ import annotations

import logging
import math
import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Sequence

from sklearn.metrics import classification_report, f1_score
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from app.core.config import settings

log = logging.getLogger(__name__)

_vader = SentimentIntensityAnalyzer()


@dataclass
class SentimentPrediction:
    label: str  # POSITIVE | NEGATIVE | NEUTRAL
    score: float  # signed compound-like score in [-1.0, 1.0]
    confidence: float
    probabilities: Dict[str, float]
    engine: str


class TransformerSentimentClassifier:
    """
    Hugging Face Transformer sentiment classifier (RoBERTa / DistilBERT) with lazy CPU loading,
    VADER baseline support, 3-class normalization (POSITIVE/NEGATIVE/NEUTRAL), and Macro-F1 evaluation.
    """

    _pipeline = None
    _loaded_model_name: Optional[str] = None
    _load_error: Optional[str] = None
    _load_attempted: bool = False

    # Realistic labeled B2B sales conversation benchmark for comparing VADER vs Transformer Macro-F1
    LABELED_BENCHMARK: List[Dict[str, str]] = [
        {"text": "We loved the live walkthrough and want to sign the annual agreement this Friday.", "label": "POSITIVE"},
        {"text": "Your implementation team has been super responsive and the dashboard solves our bottleneck.", "label": "POSITIVE"},
        {"text": "Great ROI on the automation module, our VP approved the budget for 40 seats.", "label": "POSITIVE"},
        {"text": "Onboarding was smooth and our reps already improved response time significantly.", "label": "POSITIVE"},
        {"text": "Yes, send over the MSA and invoice so procurement can finalize today.", "label": "POSITIVE"},
        {"text": "The pricing is far too steep and your API lacks the webhook integration we require.", "label": "NEGATIVE"},
        {"text": "We are frustrated with the constant delays and poor customer support last week.", "label": "NEGATIVE"},
        {"text": "Not going to happen right now, it is way over our approved budget and buggy.", "label": "NEGATIVE"},
        {"text": "Unfortunately we are locked into Salesforce and cannot justify switching.", "label": "NEGATIVE"},
        {"text": "Very disappointed with the call drop issues during our evaluation trial.", "label": "NEGATIVE"},
        {"text": "Can you share the SOC2 security documentation and current license tiers?", "label": "NEUTRAL"},
        {"text": "We have 12 sales reps and are reviewing three CRM vendors this quarter.", "label": "NEUTRAL"},
        {"text": "Please send the calendar invite for Tuesday at 2 PM EST.", "label": "NEUTRAL"},
        {"text": "Our team currently tracks leads in spreadsheets and exports weekly CSVs.", "label": "NEUTRAL"},
        {"text": "Let me forward your technical architecture PDF to our IT administrator.", "label": "NEUTRAL"},
    ]

    @classmethod
    def _load_pipeline(cls, local_only: bool = False):
        if not settings.ENABLE_TRANSFORMER_SENTIMENT:
            return None
        model_name = settings.TRANSFORMER_SENTIMENT_MODEL
        if cls._pipeline is not None and (cls._loaded_model_name == model_name or cls._loaded_model_name is None):
            return cls._pipeline
        if cls._load_attempted and cls._loaded_model_name == model_name and cls._pipeline is None:
            return None

        cls._loaded_model_name = model_name
        cls._load_attempted = True
        try:
            from transformers import pipeline

            kwargs: Dict[str, Any] = {
                "task": "sentiment-analysis",
                "model": model_name,
                "tokenizer": model_name,
                "device": -1,  # CPU inference
                "top_k": None,
            }
            if local_only:
                kwargs["model_kwargs"] = {"local_files_only": True}

            cls._pipeline = pipeline(**kwargs)
            cls._load_error = None
            return cls._pipeline
        except Exception as exc:
            cls._load_error = str(exc)
            log.warning("Transformer pipeline '%s' unavailable (%s); using fallback.", model_name, exc)
            return None

    @classmethod
    def predict_vader(cls, text: str) -> SentimentPrediction:
        cleaned = (text or "").strip()
        if not cleaned:
            return SentimentPrediction(
                label="NEUTRAL",
                score=0.0,
                confidence=1.0,
                probabilities={"POSITIVE": 0.0, "NEGATIVE": 0.0, "NEUTRAL": 1.0},
                engine="vader",
            )
        scores = _vader.polarity_scores(cleaned)
        compound = float(scores["compound"])
        if compound >= 0.05:
            label = "POSITIVE"
        elif compound <= -0.05:
            label = "NEGATIVE"
        else:
            label = "NEUTRAL"
        confidence = round(max(float(scores["pos"]), float(scores["neg"]), float(scores["neu"])), 4)
        return SentimentPrediction(
            label=label,
            score=round(compound, 4),
            confidence=confidence,
            probabilities={
                "POSITIVE": round(float(scores["pos"]), 4),
                "NEGATIVE": round(float(scores["neg"]), 4),
                "NEUTRAL": round(float(scores["neu"]), 4),
            },
            engine="vader",
        )

    @classmethod
    def _normalize_hf_scores(cls, raw_outputs: Any) -> SentimentPrediction:
        """
        Normalize both 3-class RoBERTa outputs (positive/neutral/negative, LABEL_0/1/2)
        and 2-class SST-2 outputs (POSITIVE/NEGATIVE) into POSITIVE/NEGATIVE/NEUTRAL.
        """
        items = raw_outputs[0] if isinstance(raw_outputs, list) and raw_outputs and isinstance(raw_outputs[0], list) else raw_outputs
        probs = {"POSITIVE": 0.0, "NEGATIVE": 0.0, "NEUTRAL": 0.0}

        label_map = {
            "POS": "POSITIVE",
            "POSITIVE": "POSITIVE",
            "LABEL_2": "POSITIVE",
            "NEG": "NEGATIVE",
            "NEGATIVE": "NEGATIVE",
            "LABEL_0": "NEGATIVE",
            "NEU": "NEUTRAL",
            "NEUTRAL": "NEUTRAL",
            "LABEL_1": "NEUTRAL",
        }

        has_explicit_neutral = False
        for entry in items:
            raw_lbl = str(entry.get("label", "")).upper().strip()
            mapped = label_map.get(raw_lbl, raw_lbl)
            score_val = float(entry.get("score", 0.0))
            if mapped in probs:
                probs[mapped] = max(probs[mapped], score_val)
            if mapped == "NEUTRAL":
                has_explicit_neutral = True

        # Binary models (e.g. DistilBERT-SST2): treat uncertain margin as NEUTRAL
        if not has_explicit_neutral:
            margin = abs(probs["POSITIVE"] - probs["NEGATIVE"])
            if margin < 0.25:
                probs["NEUTRAL"] = round(1.0 - margin, 4)

        total = sum(probs.values()) or 1.0
        probs = {k: round(v / total, 4) for k, v in probs.items()}

        best_label = max(probs.items(), key=lambda kv: kv[1])[0]
        signed_score = round(probs["POSITIVE"] - probs["NEGATIVE"], 4)
        return SentimentPrediction(
            label=best_label,
            score=signed_score,
            confidence=round(probs[best_label], 4),
            probabilities=probs,
            engine=f"transformer:{settings.TRANSFORMER_SENTIMENT_MODEL}",
        )

    @classmethod
    def predict_transformer(cls, text: str, local_only: bool = False) -> Optional[SentimentPrediction]:
        cleaned = (text or "").strip()
        if not cleaned:
            return SentimentPrediction(
                label="NEUTRAL",
                score=0.0,
                confidence=1.0,
                probabilities={"POSITIVE": 0.0, "NEGATIVE": 0.0, "NEUTRAL": 1.0},
                engine=f"transformer:{settings.TRANSFORMER_SENTIMENT_MODEL}",
            )

        pipe = cls._load_pipeline(local_only=local_only)
        if pipe is None:
            return None

        try:
            truncated = cleaned[:1500]
            raw = pipe(truncated, truncation=True, max_length=256)
            return cls._normalize_hf_scores(raw)
        except Exception as exc:
            cls._load_error = str(exc)
            log.warning("Transformer inference failed (%s)", exc)
            return None

    @classmethod
    def analyze_both(cls, text: str, local_only: bool = False) -> Dict[str, Any]:
        vader_pred = cls.predict_vader(text)
        trans_pred = cls.predict_transformer(text, local_only=local_only)

        active = trans_pred if trans_pred is not None else vader_pred
        return {
            "active": {
                "label": active.label,
                "score": active.score,
                "confidence": active.confidence,
                "probabilities": active.probabilities,
                "engine": active.engine,
            },
            "vader": {
                "label": vader_pred.label,
                "score": vader_pred.score,
                "confidence": vader_pred.confidence,
                "probabilities": vader_pred.probabilities,
                "engine": "vader",
            },
            "transformer": (
                {
                    "available": True,
                    "model": settings.TRANSFORMER_SENTIMENT_MODEL,
                    "label": trans_pred.label,
                    "score": trans_pred.score,
                    "confidence": trans_pred.confidence,
                    "probabilities": trans_pred.probabilities,
                }
                if trans_pred is not None
                else {
                    "available": False,
                    "model": settings.TRANSFORMER_SENTIMENT_MODEL,
                    "reason": cls._load_error or "Disabled or offline cache unavailable; fell back to VADER.",
                }
            ),
        }

    @classmethod
    def compare_macro_f1(
        cls,
        samples: Optional[Sequence[Dict[str, str]]] = None,
        local_only: bool = False,
    ) -> Dict[str, Any]:
        """
        Evaluate both VADER baseline and Hugging Face Transformer sentiment models on
        labeled utterances and report genuine Macro-F1 scores and per-class breakdown.
        """
        dataset = list(samples or cls.LABELED_BENCHMARK)
        y_true = [str(row["label"]).upper() for row in dataset]
        labels = ["POSITIVE", "NEGATIVE", "NEUTRAL"]

        vader_preds = [cls.predict_vader(row["text"]).label for row in dataset]
        vader_macro_f1 = round(float(f1_score(y_true, vader_preds, labels=labels, average="macro", zero_division=0)), 4)
        vader_rep = classification_report(y_true, vader_preds, labels=labels, output_dict=True, zero_division=0)

        trans_preds: List[str] = []
        transformer_available = True
        for row in dataset:
            tp = cls.predict_transformer(row["text"], local_only=local_only)
            if tp is None:
                transformer_available = False
                break
            trans_preds.append(tp.label)

        result: Dict[str, Any] = {
            "sample_count": len(dataset),
            "labels": labels,
            "vader": {
                "model": "vaderSentiment",
                "macro_f1": vader_macro_f1,
                "accuracy": round(float(vader_rep.get("accuracy", 0.0)), 4),
                "per_class_f1": {
                    lbl: round(float(vader_rep.get(lbl, {}).get("f1-score", 0.0)), 4) for lbl in labels
                },
            },
        }

        if transformer_available and len(trans_preds) == len(y_true):
            trans_macro_f1 = round(float(f1_score(y_true, trans_preds, labels=labels, average="macro", zero_division=0)), 4)
            trans_rep = classification_report(y_true, trans_preds, labels=labels, output_dict=True, zero_division=0)
            result["transformer"] = {
                "available": True,
                "model": settings.TRANSFORMER_SENTIMENT_MODEL,
                "macro_f1": trans_macro_f1,
                "accuracy": round(float(trans_rep.get("accuracy", 0.0)), 4),
                "per_class_f1": {
                    lbl: round(float(trans_rep.get(lbl, {}).get("f1-score", 0.0)), 4) for lbl in labels
                },
            }
            result["winner"] = (
                settings.TRANSFORMER_SENTIMENT_MODEL
                if trans_macro_f1 >= vader_macro_f1
                else "vaderSentiment"
            )
            result["macro_f1_delta"] = round(trans_macro_f1 - vader_macro_f1, 4)
        else:
            result["transformer"] = {
                "available": False,
                "model": settings.TRANSFORMER_SENTIMENT_MODEL,
                "macro_f1": None,
                "reason": cls._load_error or "Transformer weights not available offline.",
            }
            result["winner"] = "vaderSentiment (fallback)"
            result["macro_f1_delta"] = None

        return result
