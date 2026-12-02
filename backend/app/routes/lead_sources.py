import io
import re
from typing import Any, Dict, List, Optional
from uuid import UUID

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.lead_source import LeadSource
from app.models.user import User
from app.schemas.lead_source import LeadSourceCreate, LeadSourceResponse, LeadSourceUpdate
from app.services.ingestion_service import IngestionService

router = APIRouter(prefix="/lead-sources", tags=["Lead Sources"])

SECRET_AUTH_KEYS = {
    "database_url",
    "connection_url",
    "db_url",
    "password",
    "api_key",
    "access_token",
    "refresh_token",
    "client_secret",
    "oauth_token",
    "webhook_secret",
    "bearer_token",
    "service_account_json",
    "secret",
}


def _mask_auth_config(cfg: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not cfg:
        return None
    masked: Dict[str, Any] = {}
    for k, v in cfg.items():
        if any(sk in k.lower() for sk in SECRET_AUTH_KEYS) and v:
            masked[k] = "••••••••"
        else:
            masked[k] = v
    return masked


def _to_safe_response(source: LeadSource) -> Dict[str, Any]:
    return {
        "id": source.id,
        "name": source.name,
        "platform_type": source.platform_type,
        "status": source.status,
        "auth_config": _mask_auth_config(source.auth_config),
        "field_mapping": source.field_mapping,
        "sync_schedule": source.sync_schedule,
        "is_active": source.is_active,
        "last_sync_at": source.last_sync_at,
        "created_at": source.created_at,
        "updated_at": source.updated_at,
    }


@router.get("/", response_model=List[LeadSourceResponse])
def get_lead_sources(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    sources = db.query(LeadSource).order_by(LeadSource.created_at.desc()).all()
    return [_to_safe_response(s) for s in sources]


@router.post("/", response_model=LeadSourceResponse, status_code=status.HTTP_201_CREATED)
def create_lead_source(
    source_in: LeadSourceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    new_source = LeadSource(**source_in.model_dump())
    db.add(new_source)
    db.commit()
    db.refresh(new_source)
    return _to_safe_response(new_source)


@router.get("/{source_id}", response_model=LeadSourceResponse)
def get_lead_source(
    source_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    source = db.query(LeadSource).filter(LeadSource.id == source_id).first()
    if not source:
        raise HTTPException(status_code=404, detail="Lead source not found")
    return _to_safe_response(source)


@router.put("/{source_id}", response_model=LeadSourceResponse)
def update_lead_source(
    source_id: UUID,
    source_update: LeadSourceUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    source = db.query(LeadSource).filter(LeadSource.id == source_id).first()
    if not source:
        raise HTTPException(status_code=404, detail="Lead source not found")

    update_data = source_update.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if key == "auth_config" and isinstance(value, dict):
            existing = dict(source.auth_config or {})
            for ak, av in value.items():
                # Do not overwrite real stored secrets with placeholder mask
                if av != "••••••••":
                    existing[ak] = av
            setattr(source, key, existing)
        else:
            setattr(source, key, value)

    db.commit()
    db.refresh(source)
    return _to_safe_response(source)


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lead_source(
    source_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    source = db.query(LeadSource).filter(LeadSource.id == source_id).first()
    if not source:
        raise HTTPException(status_code=404, detail="Lead source not found")

    db.delete(source)
    db.commit()
    return None


@router.post("/ingest/file")
async def ingest_csv_or_excel_file(
    file: UploadFile = File(...),
    channel: str = Form("csv_excel"),
    source_platform: str = Form("CSV/Excel Upload"),
    quarantine_duplicates: bool = Form(True),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Parse CSV or Excel (.xlsx / .xls) files, validate each row, ingest valid leads,
    and persist invalid/duplicate rows to RejectedLead queue instead of discarding.
    """
    filename = (file.filename or "").lower()
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        if filename.endswith((".xlsx", ".xls")):
            df = pd.read_excel(io.BytesIO(raw_bytes))
        elif filename.endswith(".csv"):
            df = pd.read_csv(io.BytesIO(raw_bytes))
        else:
            raise HTTPException(status_code=400, detail="Unsupported file type. Upload .csv, .xlsx, or .xls.")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse spreadsheet: {exc}")

    df = df.where(pd.notnull(df), None)
    records = df.to_dict(orient="records")

    ingested_count = 0
    quarantined_count = 0
    results = []

    for idx, row in enumerate(records):
        clean_row = {str(k).strip().lower(): v for k, v in row.items()}
        outcome = IngestionService.ingest_raw_record_or_quarantine(
            db=db,
            raw=clean_row,
            channel=channel,
            owner_id=current_user.id,
            company_id=current_user.company_id,
            source_platform=source_platform,
            quarantine_duplicates=quarantine_duplicates,
        )
        outcome["row_index"] = idx + 1
        results.append(outcome)
        if outcome["accepted"]:
            ingested_count += 1
        else:
            quarantined_count += 1

    return {
        "total_rows": len(records),
        "ingested": ingested_count,
        "quarantined": quarantined_count,
        "results": results,
    }


class ConnectorRecordsPayload(BaseModel):
    records: List[Dict[str, Any]] = Field(..., min_length=1)
    quarantine_duplicates: bool = True


@router.post("/{source_id}/google-forms/ingest")
def ingest_google_forms_records(
    source_id: UUID,
    payload: ConnectorRecordsPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ingests mapped responses from a Google Forms LeadSource connector."""
    source = db.query(LeadSource).filter(LeadSource.id == source_id).first()
    if not source:
        raise HTTPException(status_code=404, detail="Lead source not found")

    mapping = source.field_mapping or {}
    ingested = 0
    quarantined = 0
    details = []

    for item in payload.records:
        mapped_row = dict(item)
        for ext_key, crm_key in mapping.items():
            if ext_key in item and crm_key not in mapped_row:
                mapped_row[crm_key] = item[ext_key]

        res = IngestionService.ingest_raw_record_or_quarantine(
            db=db,
            raw=mapped_row,
            channel="google_forms",
            owner_id=current_user.id,
            company_id=current_user.company_id,
            source_platform=source.name,
            lead_source_id=source.id,
            quarantine_duplicates=payload.quarantine_duplicates,
        )
        details.append(res)
        if res["accepted"]:
            ingested += 1
        else:
            quarantined += 1

    return {"source_id": str(source.id), "ingested": ingested, "quarantined": quarantined, "details": details}


@router.post("/{source_id}/external-api/ingest")
def ingest_external_api_records(
    source_id: UUID,
    payload: ConnectorRecordsPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ingests leads from a configured External API LeadSource."""
    source = db.query(LeadSource).filter(LeadSource.id == source_id).first()
    if not source:
        raise HTTPException(status_code=404, detail="Lead source not found")

    mapping = source.field_mapping or {}
    ingested = 0
    quarantined = 0
    for item in payload.records:
        mapped = dict(item)
        for ext_key, crm_key in mapping.items():
            if ext_key in item and crm_key not in mapped:
                mapped[crm_key] = item[ext_key]
        res = IngestionService.ingest_raw_record_or_quarantine(
            db=db,
            raw=mapped,
            channel="external_api",
            owner_id=current_user.id,
            company_id=current_user.company_id,
            source_platform=source.name,
            lead_source_id=source.id,
            quarantine_duplicates=payload.quarantine_duplicates,
        )
        if res["accepted"]:
            ingested += 1
        else:
            quarantined += 1

    return {"source_id": str(source.id), "ingested": ingested, "quarantined": quarantined}


class ExternalDBSyncRequest(BaseModel):
    table_name: str = Field(..., pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
    limit: int = Field(50, ge=1, le=500)


@router.post("/{source_id}/external-db/sync")
def sync_external_database_source(
    source_id: UUID,
    payload: ExternalDBSyncRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Safely reads validated tabular leads from an encrypted External Database URL source
    without exposing credentials or unrestricted SQL execution.
    """
    source = db.query(LeadSource).filter(LeadSource.id == source_id).first()
    if not source:
        raise HTTPException(status_code=404, detail="Lead source not found")

    cfg = source.auth_config or {}
    db_url = cfg.get("database_url") or cfg.get("connection_url")
    if not db_url:
        raise HTTPException(status_code=400, detail="No database_url configured on this source.")
    if not re.match(r"^(postgresql|postgres|mysql|sqlite)", str(db_url).lower()):
        raise HTTPException(status_code=400, detail="Unsupported database dialect in external DB URL.")

    try:
        ext_engine = create_engine(db_url)
        with ext_engine.connect() as conn:
            stmt = text(f"SELECT * FROM {payload.table_name} LIMIT :lim")
            rows = conn.execute(stmt, {"lim": payload.limit}).mappings().all()
        ext_engine.dispose()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"External database connection/query failed: {exc}")

    ingested = 0
    quarantined = 0
    for row in rows:
        res = IngestionService.ingest_raw_record_or_quarantine(
            db=db,
            raw=dict(row),
            channel="external_db",
            owner_id=current_user.id,
            company_id=current_user.company_id,
            source_platform=source.name,
            lead_source_id=source.id,
        )
        if res["accepted"]:
            ingested += 1
        else:
            quarantined += 1

    return {"source_id": str(source.id), "fetched": len(rows), "ingested": ingested, "quarantined": quarantined}
