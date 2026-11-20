from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base
from app.core.config import settings
import logging
import os

log = logging.getLogger(__name__)

# In TESTING mode, always use SQLite to avoid PostgreSQL TCP probe delays (~30-60s timeout)
if os.environ.get("TESTING"):
    db_url = os.environ.get("TEST_DATABASE_URL", "sqlite:///./test.db")
    engine = create_engine(db_url, connect_args={"check_same_thread": False})
    log.info(f"TESTING mode: using {db_url}")
else:
    # Direct PostgreSQL connection with resilient SQLite fallback for dev environments
    db_url = settings.DATABASE_URL
    is_sqlite = db_url.startswith("sqlite")

    if is_sqlite:
        engine_kwargs = {
            "connect_args": {"check_same_thread": False}
        }
    else:
        engine_kwargs = {
            "pool_pre_ping": True,
            "pool_size": 5,
            "max_overflow": 10,
            "pool_recycle": 1800,
        }

    try:
        engine = create_engine(
            db_url,
            **engine_kwargs
        )
        # Validate connection if postgres
        if not is_sqlite:
            with engine.connect() as conn:
                pass
    except Exception as e:
        log.warning(f"Could not connect to configured DB ({db_url}): {e}. Using resilient SQLite local storage.")
        db_url = "sqlite:///./dale_crm_fallback.db"
        engine = create_engine(
            db_url,
            connect_args={"check_same_thread": False}
        )

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
