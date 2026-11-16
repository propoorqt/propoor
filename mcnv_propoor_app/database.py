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


# Columns added after the first release, per table: (column, SQL type). create_all() never
# alters an existing table, so these are applied by hand via ALTER TABLE on every startup.
_NEW_COLUMNS = {
    "households": [
        ("verified", "BOOLEAN DEFAULT 0"), ("import_ref", "VARCHAR(40)"),
        ("key_person_name", "VARCHAR(120) DEFAULT ''"), ("key_person_phone", "VARCHAR(30) DEFAULT ''"),
        ("current_cycle", "INTEGER DEFAULT 1"), ("current_stage", "VARCHAR(30) DEFAULT 'cap_phat'"),
        ("household_status", "VARCHAR(30) DEFAULT 'tot'"), ("last_updated_at", "DATETIME"),
    ],
    "media_attachments": [("mime_type", "VARCHAR(60)"), ("description", "TEXT"), ("uploaded_by", "INTEGER")],
    "monitoring_rounds": [
        ("update_frequency", "VARCHAR(20) DEFAULT 'monthly'"), ("field_officer_name", "VARCHAR(120) DEFAULT ''"),
        ("form_progress_pct", "INTEGER DEFAULT 0"), ("next_due_date", "VARCHAR(20)"),
    ],
}

# FK lookup indexes added after the first release (Base.metadata.create_all only applies index=True to new tables)
_NEW_INDEXES = {
    "households": ["village_id", "import_ref"],
    "livelihood_models": ["household_id"],
    "monitoring_rounds": ["household_id"],
    "gis_features": ["household_id"],
    "media_attachments": ["household_id"],
    "support_packages": ["household_id"],
}


def ensure_schema():
    """create_all never alters existing tables: add columns/indexes introduced after the first release."""
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    tables = insp.get_table_names()

    with engine.begin() as conn:
        for table, columns in _NEW_COLUMNS.items():
            if table not in tables:
                continue
            existing = {c["name"] for c in insp.get_columns(table)}
            for col, sql_type in columns:
                if col not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {sql_type}"))
        for table, cols in _NEW_INDEXES.items():
            if table not in tables:
                continue
            for col in cols:
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{table}_{col} ON {table} ({col})"))


def get_db():
    """Yield a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

