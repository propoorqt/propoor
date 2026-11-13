# -*- coding: utf-8 -*-
import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"sqlite:///{os.path.join(BASE_DIR, 'mcnv_propoor.db')}"
)

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args, echo=False)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_schema():
    """create_all never alters existing tables: add columns/indexes introduced after the first release."""
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    tables = insp.get_table_names()
    if "households" in tables:
        cols = {c["name"] for c in insp.get_columns("households")}
        if "verified" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE households ADD COLUMN verified BOOLEAN DEFAULT 0"))
        if "import_ref" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE households ADD COLUMN import_ref VARCHAR(40)"))

    # FK lookup indexes added after the first release (Base.metadata.create_all only applies index=True to new tables)
    fk_indexes = {
        "households": "village_id",
        "livelihood_models": "household_id",
        "monitoring_rounds": "household_id",
        "gis_features": "household_id",
    }
    with engine.begin() as conn:
        for table, col in fk_indexes.items():
            if table in tables:
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{table}_{col} ON {table} ({col})"))
        if "households" in tables:
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_households_import_ref ON households (import_ref)"))


def get_db():
    """Yield a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

