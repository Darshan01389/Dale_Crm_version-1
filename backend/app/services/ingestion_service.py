import re
import uuid
import logging
from datetime import datetime
from typing import Optional, Tuple, Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import func, or_

from app.models.lead import Lead
from app.models.company import Company
from app.models.utm_tracking import UTMTracking
from app.models.intelligence import CustomerInteraction, AuditLog
from app.schemas.ingestion import (
    MultiSourceIngestRequest,
    IngestionResponse,
    BatchIngestRequest,
    BatchIngestResponse,
)

log = logging.getLogger(__name__)


class IngestionService:
    """
    Multi-source data ingestion, normalisation, deduplication, identity matching,
    and audit tracking across Web, WhatsApp, Forms, Social, Calls, and Webhooks.
    """

    @staticmethod
    def normalize_email(email: Optional[str]) -> Optional[str]:
        if not email:
            return None
        cleaned = email.strip().lower()
        if "@" in cleaned and "." in cleaned:
            return cleaned
        return None

    @staticmethod
    def normalize_phone(phone: Optional[str]) -> Optional[str]:
        if not phone:
            return None
        cleaned = phone.strip()
        # Keep leading + if present
        has_plus = cleaned.startswith("+")
        digits = re.sub(r"[^\d]", "", cleaned)
        if not digits:
            return None
        # Normalise 10-digit Indian/US numbers or international
        if has_plus:
            return f"+{digits}"
        if len(digits) == 10:
            return f"+91{digits}" if digits[0] in "6789" else f"+1{digits}"
        return f"+{digits}"

    @staticmethod
    def normalize_name(name: str) -> str:
        if not name:
            return "Anonymous Lead"
        cleaned = " ".join(name.strip().split())
        return cleaned.title()

    @classmethod
    def find_existing_lead(
        cls,
        db: Session,
        normalized_email: Optional[str],
        normalized_phone: Optional[str],
        name: str,
        company_name: Optional[str],
        company_id: Optional[int] = None,
    ) -> Tuple[Optional[Lead], str]:
        """
        Duplicate detection with multi-tier customer identity matching:
        1. Exact email match
        2. Exact phone match
        3. Name + Company match
        """
        # Tier 1: Email matching
        if normalized_email:
            query = db.query(Lead).filter(func.lower(Lead.email) == normalized_email)
            if company_id:
                query = query.filter(Lead.company_id == company_id)
            existing = query.first()
            if existing:
                return existing, "email_match"

        # Tier 2: Phone matching
        if normalized_phone:
            # Match either exact phone or raw digits ending
            clean_digits = re.sub(r"[^\d]", "", normalized_phone)[-10:]
            query = db.query(Lead).filter(
                or_(
                    Lead.phone == normalized_phone,
                    Lead.phone.like(f"%{clean_digits}")
                )
            )
            if company_id:
                query = query.filter(Lead.company_id == company_id)
            existing = query.first()
            if existing:
                return existing, "phone_match"

        # Tier 3: Name + Company exact match
        if name and company_name and len(name.strip()) > 2 and len(company_name.strip()) > 1:
            norm_name = cls.normalize_name(name)
            query = db.query(Lead).filter(
                func.lower(Lead.title) == norm_name.lower(),
                func.lower(Lead.lead_company_name) == company_name.strip().lower()
            )
            if company_id:
                query = query.filter(Lead.company_id == company_id)
            existing = query.first()
            if existing:
                return existing, "name_company_match"

        return None, "none"

    @classmethod
    def ingest_lead(
        cls,
        db: Session,
        req: MultiSourceIngestRequest,
        owner_id: uuid.UUID,
        company_id: Optional[int] = None,
    ) -> IngestionResponse:
        """
        Validates, normalises, and ingests a single lead or attaches an interaction to an existing lead.
        """
        norm_email = cls.normalize_email(req.email)
        norm_phone = cls.normalize_phone(req.phone)
        norm_name = cls.normalize_name(req.title)
        occurred = req.occurred_at or datetime.utcnow()

        # Step 1: Duplicate check & identity matching
        existing_lead, match_type = cls.find_existing_lead(
            db, norm_email, norm_phone, norm_name, req.company_name, company_id=company_id
        )

        interaction_content = req.notes or f"Inquiry received via {req.channel} ({req.source_platform})"

        if existing_lead:
            # Existing lead: append new interaction and update engagement telemetry
            log.info(f"Duplicate lead detected via {match_type} for '{norm_name}' (ID: {existing_lead.id})")
            
            # Update engagement stats
            if req.channel == "website":
                existing_lead.website_visits = (existing_lead.website_visits or 0) + 1
                existing_lead.last_website_visit_at = occurred
            existing_lead.last_contacted_at = occurred
            existing_lead.updated_at = datetime.utcnow()
            
            if req.deal_value and req.deal_value > (existing_lead.deal_value or 0):
                existing_lead.deal_value = req.deal_value

            # Record customer interaction
            interaction = CustomerInteraction(
                company_id=company_id or existing_lead.company_id,
                lead_id=existing_lead.id,
                user_id=owner_id,
                channel=req.channel,
                interaction_type="repeat_inquiry",
                direction="inbound",
                summary=f"Subsequent inquiry via {req.channel}",
                content=interaction_content,
                channel_metadata=req.channel_metadata,
                external_reference_id=req.external_reference_id,
                occurred_at=occurred,
            )
            db.add(interaction)
            
            # Audit log
            audit = AuditLog(
                company_id=company_id or existing_lead.company_id,
                user_id=owner_id,
                event_type="DATA_INGESTION",
                actor="System Ingestion Engine",
                target_entity="Lead",
                target_id=str(existing_lead.id),
                action_details={
                    "channel": req.channel,
                    "action": "duplicate_interaction_appended",
                    "match_type": match_type,
                },
                status="SUCCESS",
            )
            db.add(audit)
            db.commit()
            db.refresh(interaction)

            return IngestionResponse(
                success=True,
                lead_id=existing_lead.id,
                is_duplicate=True,
                match_type=match_type,
                interaction_id=interaction.id,
                normalized_email=norm_email,
                normalized_phone=norm_phone,
                status=existing_lead.status,
                message=f"Existing customer record matched via {match_type}. Interaction appended.",
            )

        # Step 2: Create new lead record
        new_lead = Lead(
            owner_id=owner_id,
            company_id=company_id,
            title=norm_name,
            lead_company_name=req.company_name,
            email=norm_email,
            phone=norm_phone,
            status="new",
            source=req.channel,
            source_platform=req.source_platform,
            notes=req.notes,
            occupation=req.occupation,
            education=req.education,
            age=req.age,
            deal_value=req.deal_value or 0.0,
            website_visits=1 if req.channel == "website" else 0,
            last_website_visit_at=occurred if req.channel == "website" else None,
            last_contacted_at=occurred,
            created_at=occurred,
            updated_at=datetime.utcnow(),
        )
        db.add(new_lead)
        db.flush()  # populate new_lead.id

        # Step 3: Record initial customer interaction
        interaction = CustomerInteraction(
            company_id=company_id,
            lead_id=new_lead.id,
            user_id=owner_id,
            channel=req.channel,
            interaction_type="initial_inquiry",
            direction="inbound",
            summary=f"First inquiry via {req.channel} ({req.source_platform})",
            content=interaction_content,
            channel_metadata=req.channel_metadata,
            external_reference_id=req.external_reference_id,
            occurred_at=occurred,
        )
        db.add(interaction)

        # Step 4: Record UTM tracking if provided
        if req.utm_source or req.utm_medium or req.utm_campaign:
            utm = UTMTracking(
                lead_id=new_lead.id,
                utm_source=req.utm_source,
                utm_medium=req.utm_medium,
                utm_campaign=req.utm_campaign,
                landing_page=req.page_url,
                created_at=occurred,
            )
            db.add(utm)

        # Step 5: Audit Log
        audit = AuditLog(
            company_id=company_id,
            user_id=owner_id,
            event_type="DATA_INGESTION",
            actor="System Ingestion Engine",
            target_entity="Lead",
            target_id=str(new_lead.id),
            action_details={
                "channel": req.channel,
                "source_platform": req.source_platform,
                "action": "new_lead_created",
            },
            status="SUCCESS",
        )
        db.add(audit)
        db.commit()
        db.refresh(new_lead)
        db.refresh(interaction)

        return IngestionResponse(
            success=True,
            lead_id=new_lead.id,
            is_duplicate=False,
            match_type="none",
            interaction_id=interaction.id,
            normalized_email=norm_email,
            normalized_phone=norm_phone,
            status=new_lead.status,
            message="New lead successfully ingested and normalized.",
        )

    @classmethod
    def batch_ingest(
        cls,
        db: Session,
        batch: BatchIngestRequest,
        owner_id: uuid.UUID,
        company_id: Optional[int] = None,
    ) -> BatchIngestResponse:
        results: List[IngestionResponse] = []
        created_count = 0
        duplicates_count = 0
        errors_count = 0

        for item in batch.leads:
            try:
                res = cls.ingest_lead(db, item, owner_id=owner_id, company_id=company_id)
                results.append(res)
                if res.is_duplicate:
                    duplicates_count += 1
                else:
                    created_count += 1
            except Exception as e:
                db.rollback()
                log.error(f"Failed to ingest lead '{item.title}': {e}")
                errors_count += 1

        return BatchIngestResponse(
            total=len(batch.leads),
            created=created_count,
            duplicates_updated=duplicates_count,
            errors=errors_count,
            results=results,
        )
