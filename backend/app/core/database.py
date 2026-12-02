import logging
import os
from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import settings

log = logging.getLogger(__name__)

# In TESTING mode or explicitly configured SQLite development URL, use SQLite.
if os.environ.get("TESTING"):
    db_url = os.environ.get("TEST_DATABASE_URL", "sqlite:///./test.db")
    engine = create_engine(db_url, connect_args={"check_same_thread": False})
    log.info("TESTING mode active: using %s", db_url)
else:
    db_url = settings.DATABASE_URL
    is_sqlite = db_url.strip().lower().startswith("sqlite")

    if is_sqlite:
        if not settings.DEBUG:
            raise RuntimeError(
                "SQLite DATABASE_URL is disallowed when DEBUG=False. Configure PostgreSQL via DATABASE_URL in .env."
            )
        log.warning("Development SQLite DATABASE_URL configured explicitly (%s).", db_url)
        engine = create_engine(db_url, connect_args={"check_same_thread": False})
    else:
        # PostgreSQL primary database: NEVER silently fall back to SQLite in production.
        engine_kwargs = {
            "pool_pre_ping": True,
            "pool_size": 5,
            "max_overflow": 10,
            "pool_recycle": 1800,
        }
        engine = create_engine(db_url, **engine_kwargs)
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception as exc:
            log.error("PostgreSQL primary database connection failed (%s). Refusing silent SQLite fallback.", exc)
            raise

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
