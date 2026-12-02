import re
import uuid
import logging
from datetime import datetime, timezone
from typing import Optional, Tuple, Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import func, or_

from app.models.lead import Lead
from app.models.company import Company
from app.models.utm_tracking import UTMTracking
from app.models.intelligence import CustomerInteraction, AuditLog
from app.models.rejected_lead import RejectedLead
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

    EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")

    @classmethod
    def _build_audit_entry(cls, action: str, actor: str, details: str) -> Dict[str, Any]:
        return {
            "action": action,
            "actor": actor,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "details": details,
        }

    @classmethod
    def validate_raw_record(
        cls,
        raw: Dict[str, Any],
        db: Optional[Session] = None,
        company_id: Optional[int] = None,
        check_duplicate: bool = True,
    ) -> Dict[str, Any]:
        """
        Validate an incoming raw lead payload against CRM data quality rules
        (required fields, email/phone/numeric formatting, and tenant domain schema if configured)
        and detect duplicates.
        """
        errors: List[str] = []
        rejection_reason: Optional[str] = None

        raw_title = (raw.get("title") or raw.get("name") or raw.get("full_name") or "").strip()
        raw_email = (raw.get("email") or "").strip() or None
        raw_phone = (str(raw.get("phone") or "").strip()) or None
        raw_company = (raw.get("company_name") or raw.get("company") or "").strip() or None
        raw_deal_val = raw.get("deal_value")

        if not raw_title or len(raw_title) < 2:
            errors.append("Missing required field: 'title' (or 'name') must be at least 2 characters.")
            rejection_reason = "missing_required_fields"

        if not raw_email and not raw_phone:
            errors.append("Missing required contact channel: at least one of 'email' or 'phone' is required.")
            rejection_reason = rejection_reason or "missing_required_fields"

        norm_email = None
        if raw_email:
            if not cls.EMAIL_REGEX.match(raw_email):
                errors.append(f"Invalid email format: '{raw_email}'.")
                rejection_reason = rejection_reason or "invalid_format"
            else:
                norm_email = raw_email.lower()

        norm_phone = None
        if raw_phone:
            digits = re.sub(r"[^\d]", "", raw_phone)
            if len(digits) < 7 or len(digits) > 15:
                errors.append(f"Invalid phone number '{raw_phone}': expected 7 to 15 digits.")
                rejection_reason = rejection_reason or "invalid_format"
            else:
                norm_phone = cls.normalize_phone(raw_phone)

        deal_value_float = None
        if raw_deal_val is not None and str(raw_deal_val).strip() != "":
            try:
                deal_value_float = float(raw_deal_val)
                if deal_value_float < 0:
                    errors.append("Field 'deal_value' must be non-negative.")
                    rejection_reason = rejection_reason or "invalid_format"
            except (TypeError, ValueError):
                errors.append(f"Invalid numeric value for 'deal_value': '{raw_deal_val}'.")
                rejection_reason = rejection_reason or "invalid_format"

        # Tenant-configured Domain Schema validation (optional, integrated smoothly with Phase G)
        if db is not None and company_id is not None:
            try:
                from app.models.domain_schema import DomainSchemaConfig
                schema_cfg = (
                    db.query(DomainSchemaConfig)
                    .filter(
                        DomainSchemaConfig.company_id == company_id,
                        DomainSchemaConfig.is_active == True,
                    )
                    .first()
                )
                if schema_cfg:
                    for req_field in (schema_cfg.required_fields or []):
                        val = raw.get(req_field)
                        if req_field == "title" and raw_title:
                            val = raw_title
                        if val is None or (isinstance(val, str) and not val.strip()):
                            errors.append(f"Domain schema ({schema_cfg.domain}) requires field '{req_field}'.")
                            rejection_reason = rejection_reason or "schema_validation_error"
                    for rule_field, rule_spec in (schema_cfg.validation_rules or {}).items():
                        val = raw.get(rule_field)
                        if val is None or not isinstance(rule_spec, dict):
                            continue
                        if "min" in rule_spec or "max" in rule_spec:
                            try:
                                num_val = float(val)
                                if "min" in rule_spec and num_val < float(rule_spec["min"]):
                                    errors.append(f"Field '{rule_field}' below minimum {rule_spec['min']}.")
                                    rejection_reason = rejection_reason or "schema_validation_error"
                                if "max" in rule_spec and num_val > float(rule_spec["max"]):
                                    errors.append(f"Field '{rule_field}' exceeds maximum {rule_spec['max']}.")
                                    rejection_reason = rejection_reason or "schema_validation_error"
                            except (TypeError, ValueError):
                                pass
                        if "regex" in rule_spec and rule_spec["regex"]:
                            if not re.match(str(rule_spec["regex"]), str(val)):
                                errors.append(f"Field '{rule_field}' failed pattern rule.")
                                rejection_reason = rejection_reason or "schema_validation_error"
            except Exception:
                # DomainSchemaConfig may not exist yet before Phase G migration
                pass

        duplicate_lead_id = None
        if not errors and db is not None and check_duplicate:
            existing, match_type = cls.find_existing_lead(
                db, norm_email, norm_phone, raw_title, raw_company, company_id=company_id
            )
            if existing:
                duplicate_lead_id = existing.id
                errors.append(f"Duplicate lead detected ({match_type}) matching existing lead {existing.id}.")
                rejection_reason = "duplicate"

        normalized = {
            "title": raw_title or "Unnamed Lead",
            "company_name": raw_company,
            "email": norm_email,
            "phone": norm_phone,
            "notes": raw.get("notes") or raw.get("message"),
            "occupation": raw.get("occupation"),
            "education": raw.get("education"),
            "deal_value": deal_value_float,
            "utm_source": raw.get("utm_source"),
            "utm_medium": raw.get("utm_medium"),
            "utm_campaign": raw.get("utm_campaign"),
        }

        return {
            "valid": len(errors) == 0,
            "rejection_reason": rejection_reason,
            "errors": errors,
            "normalized": normalized,
            "duplicate_lead_id": duplicate_lead_id,
        }

    @classmethod
    def quarantine_record(
        cls,
        db: Session,
        raw: Dict[str, Any],
        channel: str,
        rejection_reason: str,
        validation_errors: List[str],
        normalized_payload: Optional[Dict[str, Any]] = None,
        duplicate_lead_id: Optional[uuid.UUID] = None,
        source_platform: Optional[str] = None,
        lead_source_id: Optional[uuid.UUID] = None,
        company_id: Optional[int] = None,
        actor: str = "IngestionValidator",
    ) -> RejectedLead:
        record = RejectedLead(
            company_id=company_id,
            lead_source_id=lead_source_id,
            channel=channel,
            source_platform=source_platform or channel,
            raw_payload=raw,
            normalized_payload=normalized_payload,
            rejection_reason=rejection_reason,
            validation_errors=validation_errors,
            duplicate_lead_id=duplicate_lead_id,
            status="PENDING",
            audit_trail=[
                cls._build_audit_entry(
                    "QUARANTINED",
                    actor,
                    f"Flagged during {channel} ingestion ({rejection_reason}): {'; '.join(validation_errors)}",
                )
            ],
        )
        db.add(record)
        db.flush()

        db.add(AuditLog(
            company_id=company_id,
            event_type="LEAD_REJECTED",
            actor=actor,
            target_entity="RejectedLead",
            target_id=str(record.id),
            action_details={
                "channel": channel,
                "rejection_reason": rejection_reason,
                "errors": validation_errors,
            },
            status="SUCCESS",
        ))
        db.commit()
        db.refresh(record)
        return record

    @classmethod
    def ingest_raw_record_or_quarantine(
        cls,
        db: Session,
        raw: Dict[str, Any],
        channel: str,
        owner_id: uuid.UUID,
        company_id: Optional[int] = None,
        source_platform: Optional[str] = None,
        lead_source_id: Optional[uuid.UUID] = None,
        quarantine_duplicates: bool = True,
    ) -> Dict[str, Any]:
        validation = cls.validate_raw_record(
            raw, db=db, company_id=company_id, check_duplicate=quarantine_duplicates
        )
        if not validation["valid"]:
            rej = cls.quarantine_record(
                db=db,
                raw=raw,
                channel=channel,
                rejection_reason=validation["rejection_reason"] or "invalid_format",
                validation_errors=validation["errors"],
                normalized_payload=validation["normalized"],
                duplicate_lead_id=validation["duplicate_lead_id"],
                source_platform=source_platform,
                lead_source_id=lead_source_id,
                company_id=company_id,
            )
            return {
                "accepted": False,
                "rejected_lead_id": str(rej.id),
                "rejection_reason": rej.rejection_reason,
                "validation_errors": rej.validation_errors,
                "status": "QUARANTINED",
            }

        norm = validation["normalized"]
        req = MultiSourceIngestRequest(
            channel=channel,
            source_platform=source_platform or channel,
            title=norm["title"],
            company_name=norm["company_name"],
            email=norm["email"],
            phone=norm["phone"],
            notes=norm["notes"],
            occupation=norm["occupation"],
            education=norm["education"],
            deal_value=norm["deal_value"],
            utm_source=norm["utm_source"],
            utm_medium=norm["utm_medium"],
            utm_campaign=norm["utm_campaign"],
            channel_metadata=raw,
        )
        ingested = cls.ingest_lead(db, req, owner_id=owner_id, company_id=company_id)
        return {
            "accepted": True,
            "lead_id": str(ingested.lead_id),
            "is_duplicate": ingested.is_duplicate,
            "status": "INGESTED",
            "message": ingested.message,
        }

    @classmethod
    def _serialize_rejected(cls, r: RejectedLead) -> Dict[str, Any]:
        return {
            "id": str(r.id),
            "company_id": r.company_id,
            "lead_source_id": str(r.lead_source_id) if r.lead_source_id else None,
            "channel": r.channel,
            "source_platform": r.source_platform,
            "raw_payload": r.raw_payload,
            "normalized_payload": r.normalized_payload,
            "rejection_reason": r.rejection_reason,
            "validation_errors": r.validation_errors or [],
            "duplicate_lead_id": str(r.duplicate_lead_id) if r.duplicate_lead_id else None,
            "status": r.status,
            "audit_trail": r.audit_trail or [],
            "resolved_by": str(r.resolved_by) if r.resolved_by else None,
            "resolved_at": r.resolved_at.isoformat() if r.resolved_at else None,
            "created_at": r.created_at.isoformat(),
            "updated_at": r.updated_at.isoformat() if r.updated_at else None,
        }

    @classmethod
    def list_rejected_leads(
        cls,
        db: Session,
        company_id: Optional[int] = None,
        status_filter: Optional[str] = None,
        reason_filter: Optional[str] = None,
        channel_filter: Optional[str] = None,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        q = db.query(RejectedLead)
        if company_id:
            q = q.filter(RejectedLead.company_id == company_id)
        if status_filter:
            q = q.filter(RejectedLead.status == status_filter)
        if reason_filter:
            q = q.filter(RejectedLead.rejection_reason == reason_filter)
        if channel_filter:
            q = q.filter(RejectedLead.channel == channel_filter)
        rows = q.order_by(RejectedLead.created_at.desc()).limit(limit).all()
        return [cls._serialize_rejected(r) for r in rows]

    @classmethod
    def get_rejected_stats(cls, db: Session, company_id: Optional[int] = None) -> Dict[str, Any]:
        q = db.query(RejectedLead)
        if company_id:
            q = q.filter(RejectedLead.company_id == company_id)
        all_rows = q.all()
        by_status: Dict[str, int] = {}
        by_reason: Dict[str, int] = {}
        by_channel: Dict[str, int] = {}
        for r in all_rows:
            by_status[r.status] = by_status.get(r.status, 0) + 1
            by_reason[r.rejection_reason] = by_reason.get(r.rejection_reason, 0) + 1
            by_channel[r.channel] = by_channel.get(r.channel, 0) + 1
        return {
            "total": len(all_rows),
            "pending": by_status.get("PENDING", 0) + by_status.get("CORRECTED", 0),
            "reingested": by_status.get("REINGESTED", 0),
            "dismissed": by_status.get("DISMISSED", 0),
            "by_status": by_status,
            "by_reason": by_reason,
            "by_channel": by_channel,
        }

    @classmethod
    def update_rejected_record(
        cls,
        db: Session,
        record_id: uuid.UUID,
        updated_payload: Dict[str, Any],
        actor_name: str,
        company_id: Optional[int] = None,
    ) -> Optional[Dict[str, Any]]:
        q = db.query(RejectedLead).filter(RejectedLead.id == record_id)
        if company_id:
            q = q.filter(RejectedLead.company_id == company_id)
        rec = q.first()
        if not rec:
            return None

        merged = dict(rec.raw_payload or {})
        merged.update(updated_payload)
        rec.raw_payload = merged
        rec.status = "CORRECTED"
        trail = list(rec.audit_trail or [])
        trail.append(cls._build_audit_entry("EDITED", actor_name, f"Updated fields: {', '.join(updated_payload.keys())}"))
        rec.audit_trail = trail
        rec.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(rec)
        return cls._serialize_rejected(rec)

    @classmethod
    def revalidate_rejected_record(
        cls,
        db: Session,
        record_id: uuid.UUID,
        actor_name: str,
        company_id: Optional[int] = None,
        check_duplicate: bool = True,
    ) -> Optional[Dict[str, Any]]:
        q = db.query(RejectedLead).filter(RejectedLead.id == record_id)
        if company_id:
            q = q.filter(RejectedLead.company_id == company_id)
        rec = q.first()
        if not rec:
            return None

        validation = cls.validate_raw_record(
            rec.raw_payload or {},
            db=db,
            company_id=rec.company_id,
            check_duplicate=check_duplicate,
        )
        rec.normalized_payload = validation["normalized"]
        rec.validation_errors = validation["errors"]
        rec.duplicate_lead_id = validation["duplicate_lead_id"]
        if validation["valid"]:
            rec.status = "CORRECTED"
        elif validation["rejection_reason"]:
            rec.rejection_reason = validation["rejection_reason"]

        trail = list(rec.audit_trail or [])
        trail.append(cls._build_audit_entry(
            "REVALIDATED",
            actor_name,
            "Passed validation checks." if validation["valid"] else f"Failed validation: {'; '.join(validation['errors'])}",
        ))
        rec.audit_trail = trail
        rec.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(rec)
        out = cls._serialize_rejected(rec)
        out["is_valid"] = validation["valid"]
        return out

    @classmethod
    def reingest_rejected_record(
        cls,
        db: Session,
        record_id: uuid.UUID,
        owner_id: uuid.UUID,
        actor_name: str,
        company_id: Optional[int] = None,
        override_duplicate: bool = False,
    ) -> Dict[str, Any]:
        q = db.query(RejectedLead).filter(RejectedLead.id == record_id)
        if company_id:
            q = q.filter(RejectedLead.company_id == company_id)
        rec = q.first()
        if not rec:
            return {"success": False, "error": "Rejected record not found"}

        validation = cls.validate_raw_record(
            rec.raw_payload or {},
            db=db,
            company_id=rec.company_id,
            check_duplicate=not override_duplicate,
        )
        if not validation["valid"]:
            rec.validation_errors = validation["errors"]
            rec.rejection_reason = validation["rejection_reason"] or rec.rejection_reason
            trail = list(rec.audit_trail or [])
            trail.append(cls._build_audit_entry(
                "REINGEST_BLOCKED",
                actor_name,
                f"Blocked re-ingestion: {'; '.join(validation['errors'])}",
            ))
            rec.audit_trail = trail
            db.commit()
            return {
                "success": False,
                "errors": validation["errors"],
                "record": cls._serialize_rejected(rec),
            }

        norm = validation["normalized"]
        req = MultiSourceIngestRequest(
            channel=rec.channel,
            source_platform=rec.source_platform or rec.channel,
            title=norm["title"],
            company_name=norm["company_name"],
            email=norm["email"],
            phone=norm["phone"],
            notes=norm["notes"],
            occupation=norm["occupation"],
            education=norm["education"],
            deal_value=norm["deal_value"],
            utm_source=norm["utm_source"],
            utm_medium=norm["utm_medium"],
            utm_campaign=norm["utm_campaign"],
            channel_metadata=rec.raw_payload,
        )
        ingested = cls.ingest_lead(db, req, owner_id=owner_id, company_id=rec.company_id or company_id)

        rec.status = "REINGESTED"
        rec.validation_errors = []
        rec.resolved_by = owner_id
        rec.resolved_at = datetime.utcnow()
        trail = list(rec.audit_trail or [])
        trail.append(cls._build_audit_entry(
            "REINGESTED",
            actor_name,
            f"Successfully re-ingested as Lead {ingested.lead_id}",
        ))
        rec.audit_trail = trail
        rec.updated_at = datetime.utcnow()

        db.add(AuditLog(
            company_id=rec.company_id or company_id,
            user_id=owner_id,
            event_type="REJECTED_LEAD_REINGESTED",
            actor=actor_name,
            target_entity="Lead",
            target_id=str(ingested.lead_id),
            action_details={"rejected_lead_id": str(rec.id), "channel": rec.channel},
            status="SUCCESS",
        ))
        db.commit()
        db.refresh(rec)
        return {
            "success": True,
            "lead_id": str(ingested.lead_id),
            "record": cls._serialize_rejected(rec),
        }

    @classmethod
    def dismiss_rejected_record(
        cls,
        db: Session,
        record_id: uuid.UUID,
        actor_name: str,
        company_id: Optional[int] = None,
        reason: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        q = db.query(RejectedLead).filter(RejectedLead.id == record_id)
        if company_id:
            q = q.filter(RejectedLead.company_id == company_id)
        rec = q.first()
        if not rec:
            return None

        rec.status = "DISMISSED"
        rec.resolved_at = datetime.utcnow()
        trail = list(rec.audit_trail or [])
        trail.append(cls._build_audit_entry("DISMISSED", actor_name, reason or "Dismissed by reviewer"))
        rec.audit_trail = trail
        rec.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(rec)
        return cls._serialize_rejected(rec)
