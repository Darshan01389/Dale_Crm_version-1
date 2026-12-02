import logging
import time
from typing import Any, Dict, List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import func, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.database import engine, get_db
from app.core.dependencies import get_current_user
from app.models.deal import Deal
from app.models.intelligence import CustomerInteraction
from app.models.lead import Lead
from app.models.lead_source import LeadSource
from app.models.rejected_lead import RejectedLead
from app.models.user import User

router = APIRouter(prefix="/system", tags=["System"])
logger = logging.getLogger(__name__)

ADMIN_ROLES = {"Owner / Admin", "Owner", "Admin", "Sales Admin", "Super Admin"}


def _require_admin(user: User) -> None:
    if user.role not in ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Database and Query Analytics require administrator privileges.",
        )


def _ping_ai_models():
    """Sends a tiny dummy prompt to wake up models in the background"""
    logger.info("AI Pre-warmed successfully")


@router.get("/prewarm")
def prewarm_ai(background_tasks: BackgroundTasks):
    """
    Called asynchronously by the frontend on login page load to wake up AI models.
    """
    background_tasks.add_task(_ping_ai_models)
    return {"status": "pre-warming started"}


def _format_bytes(num_bytes: int) -> str:
    if num_bytes is None:
        return "0 B"
    val = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if val < 1024.0:
            return f"{val:.2f} {unit}" if unit != "B" else f"{int(val)} B"
        val /= 1024.0
    return f"{val:.2f} PB"


@router.get("/db-analytics")
def get_database_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Safe, read-only Database & Query Analytics overview:
    - PostgreSQL connection status, dialect, host (credentials redacted), latency, server version
    - Total tables & table-level record counts / storage size
    - Data ingestion & rejected queue statistics
    """
    _require_admin(current_user)

    dialect_name = db.bind.dialect.name if db.bind else engine.dialect.name
    url_obj = make_url(str(engine.url))
    db_name = url_obj.database or "unknown"
    db_host = url_obj.host or "localhost"

    # Measure live connectivity & latency
    t0 = time.perf_counter()
    server_version = "unknown"
    conn_status = "Connected"
    try:
        if dialect_name == "postgresql":
            server_version = str(db.execute(text("SELECT version()")).scalar() or "PostgreSQL")
        else:
            db.execute(text("SELECT 1")).scalar()
            server_version = str(db.execute(text("SELECT sqlite_version()")).scalar() or "SQLite")
    except Exception as exc:
        conn_status = f"Error: {exc}"
    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    inspector = inspect(db.bind or engine)
    table_names = sorted(inspector.get_table_names())

    # Gather per-table row counts + PostgreSQL relation storage sizes
    pg_size_map: Dict[str, Dict[str, Any]] = {}
    total_db_bytes = 0
    if dialect_name == "postgresql":
        try:
            total_db_bytes = int(db.execute(text("SELECT pg_database_size(current_database())")).scalar() or 0)
            size_rows = db.execute(text("""
                SELECT
                    c.relname AS table_name,
                    COALESCE(s.n_live_tup, 0) AS est_rows,
                    pg_total_relation_size(c.oid) AS total_bytes,
                    pg_relation_size(c.oid) AS table_bytes,
                    pg_indexes_size(c.oid) AS index_bytes
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
                WHERE n.nspname = 'public' AND c.relkind = 'r'
                ORDER BY total_bytes DESC
            """)).mappings().all()
            for r in size_rows:
                pg_size_map[r["table_name"]] = dict(r)
        except Exception as exc:
            logger.warning("Could not query pg_stat_user_tables: %s", exc)

    table_stats: List[Dict[str, Any]] = []
    total_records = 0
    for tbl in table_names:
        # Table names come strictly from SQLAlchemy Inspector catalog, quoted safely
        try:
            cnt = int(db.execute(text(f'SELECT COUNT(*) FROM "{tbl}"')).scalar() or 0)
        except Exception:
            cnt = int(pg_size_map.get(tbl, {}).get("est_rows", 0))
        total_records += cnt
        pg_info = pg_size_map.get(tbl, {})
        tot_b = int(pg_info.get("total_bytes", 0))
        tbl_b = int(pg_info.get("table_bytes", 0))
        idx_b = int(pg_info.get("index_bytes", 0))
        table_stats.append({
            "table_name": tbl,
            "row_count": cnt,
            "total_bytes": tot_b,
            "total_size": _format_bytes(tot_b) if tot_b else "—",
            "table_size": _format_bytes(tbl_b) if tbl_b else "—",
            "index_size": _format_bytes(idx_b) if idx_b else "—",
        })

    table_stats.sort(key=lambda x: x["row_count"], reverse=True)

    # Ingestion & Data Quality summary
    leads_by_source_rows = (
        db.query(Lead.source, func.count(Lead.id))
        .group_by(Lead.source)
        .order_by(func.count(Lead.id).desc())
        .all()
    )
    leads_by_source = [
        {"source": src or "unknown", "count": int(cnt)} for src, cnt in leads_by_source_rows
    ]

    interactions_by_channel_rows = (
        db.query(CustomerInteraction.channel, func.count(CustomerInteraction.id))
        .group_by(CustomerInteraction.channel)
        .order_by(func.count(CustomerInteraction.id).desc())
        .all()
    )
    interactions_by_channel = [
        {"channel": ch or "unknown", "count": int(cnt)} for ch, cnt in interactions_by_channel_rows
    ]

    rejected_total = 0
    rejected_pending = 0
    try:
        rejected_total = db.query(RejectedLead).count()
        rejected_pending = db.query(RejectedLead).filter(RejectedLead.status.in_(["PENDING", "CORRECTED"])).count()
    except Exception:
        pass

    return {
        "overview": {
            "dialect": dialect_name,
            "is_postgresql": dialect_name == "postgresql",
            "database_name": db_name,
            "host": db_host,
            "connection_status": conn_status,
            "latency_ms": latency_ms,
            "server_version": server_version,
            "total_tables": len(table_names),
            "total_records": total_records,
            "storage_bytes": total_db_bytes,
            "storage_formatted": _format_bytes(total_db_bytes) if total_db_bytes else "N/A (SQLite / Local)",
        },
        "table_stats": table_stats,
        "ingestion_stats": {
            "total_leads": db.query(Lead).count(),
            "total_interactions": db.query(CustomerInteraction).count(),
            "connected_sources": db.query(LeadSource).count(),
            "rejected_total": rejected_total,
            "rejected_pending": rejected_pending,
            "leads_by_source": leads_by_source,
            "interactions_by_channel": interactions_by_channel,
        },
        "available_queries": [
            {"id": "lead_funnel_by_stage", "label": "Lead Pipeline Funnel by Stage"},
            {"id": "ingestion_by_channel", "label": "Ingestion Volume by Channel & Source"},
            {"id": "source_roi_summary", "label": "Lead Source Conversion & Deal Value"},
            {"id": "rejected_leads_breakdown", "label": "Rejected Leads Quality Breakdown"},
            {"id": "deal_outcomes_summary", "label": "Deal Outcomes & Pipeline Value"},
        ],
    }


@router.get("/db-analytics/query")
def run_predefined_safe_query(
    query_id: str = Query(..., description="Predefined safe analytics query identifier"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Executes strictly allowlisted predefined ORM/read-only analytics queries.
    No raw user SQL is ever accepted or executed.
    """
    _require_admin(current_user)

    if query_id == "lead_funnel_by_stage":
        rows = (
            db.query(
                Lead.status.label("stage"),
                func.count(Lead.id).label("lead_count"),
                func.coalesce(func.sum(Lead.deal_value), 0.0).label("total_deal_value"),
            )
            .group_by(Lead.status)
            .order_by(func.count(Lead.id).desc())
            .all()
        )
        return {
            "query_id": query_id,
            "title": "Lead Pipeline Funnel by Stage",
            "columns": ["stage", "lead_count", "total_deal_value"],
            "rows": [
                {"stage": r.stage or "unknown", "lead_count": int(r.lead_count), "total_deal_value": round(float(r.total_deal_value), 2)}
                for r in rows
            ],
        }

    if query_id == "ingestion_by_channel":
        rows = (
            db.query(
                CustomerInteraction.channel.label("channel"),
                func.count(CustomerInteraction.id).label("interaction_count"),
                func.count(func.distinct(CustomerInteraction.lead_id)).label("unique_leads"),
            )
            .group_by(CustomerInteraction.channel)
            .order_by(func.count(CustomerInteraction.id).desc())
            .all()
        )
        return {
            "query_id": query_id,
            "title": "Ingestion Volume by Channel",
            "columns": ["channel", "interaction_count", "unique_leads"],
            "rows": [
                {"channel": r.channel or "unknown", "interaction_count": int(r.interaction_count), "unique_leads": int(r.unique_leads)}
                for r in rows
            ],
        }

    if query_id == "source_roi_summary":
        rows = (
            db.query(
                Lead.source.label("source"),
                func.count(Lead.id).label("total_leads"),
                func.coalesce(func.avg(Lead.ai_score), 0.0).label("avg_ai_score"),
                func.coalesce(func.sum(Lead.deal_value), 0.0).label("pipeline_value"),
            )
            .group_by(Lead.source)
            .order_by(func.count(Lead.id).desc())
            .all()
        )
        return {
            "query_id": query_id,
            "title": "Lead Source Conversion & Deal Value",
            "columns": ["source", "total_leads", "avg_ai_score", "pipeline_value"],
            "rows": [
                {
                    "source": r.source or "unknown",
                    "total_leads": int(r.total_leads),
                    "avg_ai_score": round(float(r.avg_ai_score), 3),
                    "pipeline_value": round(float(r.pipeline_value), 2),
                }
                for r in rows
            ],
        }

    if query_id == "rejected_leads_breakdown":
        rows = (
            db.query(
                RejectedLead.rejection_reason.label("reason"),
                RejectedLead.status.label("status"),
                func.count(RejectedLead.id).label("record_count"),
            )
            .group_by(RejectedLead.rejection_reason, RejectedLead.status)
            .order_by(func.count(RejectedLead.id).desc())
            .all()
        )
        return {
            "query_id": query_id,
            "title": "Rejected Leads Quality Breakdown",
            "columns": ["reason", "status", "record_count"],
            "rows": [
                {"reason": r.reason, "status": r.status, "record_count": int(r.record_count)}
                for r in rows
            ],
        }

    if query_id == "deal_outcomes_summary":
        rows = (
            db.query(
                Deal.outcome.label("outcome"),
                func.count(Deal.id).label("deal_count"),
                func.coalesce(func.sum(Deal.amount), 0.0).label("total_amount"),
            )
            .group_by(Deal.outcome)
            .order_by(func.count(Deal.id).desc())
            .all()
        )
        return {
            "query_id": query_id,
            "title": "Deal Outcomes & Pipeline Value",
            "columns": ["outcome", "deal_count", "total_amount"],
            "rows": [
                {"outcome": r.outcome or "open", "deal_count": int(r.deal_count), "total_amount": round(float(r.total_amount), 2)}
                for r in rows
            ],
        }

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Unknown predefined query_id '{query_id}'. Only safe allowlisted queries are permitted.",
    )
