# -*- coding: utf-8 -*-
import logging
import os
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, declarative_base

from paths import DATA_DIR

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"sqlite:///{os.path.join(DATA_DIR, 'mcnv_propoor.db')}"
)

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args, echo=False)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _durable_sqlite(dbapi_connection, _record):
        cur = dbapi_connection.cursor()
        cur.execute("PRAGMA foreign_keys=ON")     # no orphaned household data
        cur.execute("PRAGMA synchronous=FULL")    # a confirmed save survives a power cut
        cur.execute("PRAGMA busy_timeout=15000")  # concurrent savers wait instead of failing
        cur.close()


# Columns added after the first release, per table: (column, SQL type). create_all() never
# alters an existing table, so these are applied by hand via ALTER TABLE on every startup.
_VERSION = ("version", "INTEGER NOT NULL DEFAULT 1")
_SOFT_DELETE = [("deleted_at", "DATETIME"), ("deleted_by", "INTEGER")]
_NEW_COLUMNS = {
    "households": [
        ("verified", "BOOLEAN DEFAULT 0"), ("import_ref", "VARCHAR(40)"),
        ("target_group_code", "VARCHAR(10) DEFAULT 'HO'"), ("cha_id", "VARCHAR(30) DEFAULT ''"),
        ("key_person_name", "VARCHAR(120) DEFAULT ''"), ("key_person_phone", "VARCHAR(30) DEFAULT ''"),
        ("current_cycle", "INTEGER DEFAULT 1"), ("current_stage", "VARCHAR(30) DEFAULT 'cap_phat'"),
        ("household_status", "VARCHAR(30) DEFAULT 'tot'"), ("last_updated_at", "DATETIME"),
        _VERSION, ("archived_at", "DATETIME"), ("archived_by", "INTEGER"), ("archive_reason", "TEXT"),
    ],
    "villages": [
        ("short_code", "VARCHAR(12) DEFAULT ''"), ("old_villages", "TEXT DEFAULT ''"),
        ("total_households", "INTEGER DEFAULT 0"), ("poor_households", "INTEGER DEFAULT 0"),
        ("leader_name", "VARCHAR(120) DEFAULT ''"), ("leader_phone", "VARCHAR(30) DEFAULT ''"),
        ("leader_address", "VARCHAR(200) DEFAULT ''"), ("leader_photo_url", "VARCHAR(255) DEFAULT ''"),
    ],
    "users": [("must_change_password", "BOOLEAN DEFAULT 0")],
    "media_attachments": [("mime_type", "VARCHAR(60)"), ("description", "TEXT"), ("uploaded_by", "INTEGER"), *_SOFT_DELETE],
    "gis_features": [*_SOFT_DELETE],
    "support_packages": [_VERSION],
    "monitoring_rounds": [
        ("update_frequency", "VARCHAR(20) DEFAULT 'monthly'"), ("field_officer_name", "VARCHAR(120) DEFAULT ''"),
        ("form_progress_pct", "INTEGER DEFAULT 0"), ("next_due_date", "VARCHAR(20)"),
        ("difficulties", "TEXT DEFAULT ''"), ("lat", "FLOAT"), ("lng", "FLOAT"), _VERSION,
    ],
    "me_periodic_records": [
        ("lat", "FLOAT"), ("lng", "FLOAT"),
    ],
    "attendance_logs": [
        ("base_hours", "FLOAT DEFAULT 4.0"),
        ("deducted_hours", "FLOAT DEFAULT 0.0"),
        ("actual_hours", "FLOAT DEFAULT 4.0"),
        ("attendance_status", "VARCHAR(30) DEFAULT 'Có mặt'"),
    ],
    "mn_teacher_profiles": [
        ("teacher_code", "VARCHAR(30) DEFAULT ''"),
        ("photo_url", "VARCHAR(255) DEFAULT ''"),
        ("lat", "FLOAT"),
        ("lng", "FLOAT"),
    ],
    "households": [
        ("photo_url", "VARCHAR(255) DEFAULT ''"),
    ],
    "users": [
        ("avatar_url", "VARCHAR(255) DEFAULT ''"),
        ("address", "VARCHAR(255) DEFAULT ''"),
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


def pending_changes(bind=None) -> list:
    """Schema changes the next startup would make to an existing database (empty for a new one)."""
    from sqlalchemy import inspect
    insp = inspect(bind or engine)
    tables = set(insp.get_table_names())
    if not tables:
        return []
    missing = [f"table {t}" for t in Base.metadata.tables if t not in tables]
    for table, columns in _NEW_COLUMNS.items():
        if table in tables:
            existing = {c["name"] for c in insp.get_columns(table)}
            missing += [f"{table}.{col}" for col, _ in columns if col not in existing]
    return missing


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
            existing = {c["name"] for c in inspect(conn).get_columns(table)}
            for col in cols:
                if col in existing:
                    conn.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{table}_{col} ON {table} ({col})"))
        # one record per household and visit number, enforced by the database where the data allows it
        if "monitoring_rounds" in tables and "round_number" in {c["name"] for c in inspect(conn).get_columns("monitoring_rounds")}:
            duplicated = conn.execute(text("SELECT 1 FROM monitoring_rounds GROUP BY household_id, round_number "
                                           "HAVING COUNT(*) > 1 LIMIT 1")).first()
            if duplicated:
                logging.getLogger("mcnv").warning("Duplicate monitoring rounds exist; unique index not created")
            else:
                conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ux_round ON monitoring_rounds (household_id, round_number)"))
        # Backfill real emails for core admin/test accounts when missing or placeholder
        if "users" in tables:
            for uname, real_email in (
                ("locvutrung", "locvutrung@gmail.com"),
                ("trung", "locvutrung@gmail.com"),
                ("tung", "thanhtung@mcnv.vn"),
            ):
                conn.execute(
                    text("UPDATE users SET email = :email WHERE username = :uname AND (email IS NULL OR email = '' OR email LIKE '%@mcnv-propoor.vn')"),
                    {"email": real_email, "uname": uname},
                )
            # Ensure second super-admin account nguyenthanhtung exists
            has_ntt = conn.execute(text("SELECT 1 FROM users WHERE username = 'nguyenthanhtung'")).first()
            if not has_ntt and "roles" in tables:
                adm_row = conn.execute(text("SELECT id FROM roles WHERE code = 'admin'")).first()
                if adm_row:
                    from auth import hash_password
                    conn.execute(
                        text(
                            "INSERT INTO users (username, password_hash, full_name, email, phone, address, avatar_url, role_id, assigned_commune, allowed_blocks, custom_permissions_json, is_active, must_change_password) "
                            "VALUES (:u, :pw, :fn, :em, '', '', '', :rid, 'ALL', 'ALL', '', 1, 1)"
                        ),
                        {"u": "nguyenthanhtung", "pw": hash_password("mcnv2026"), "fn": "Nguyễn Thanh Tùng", "em": "thanhtung@mcnv.vn", "rid": adm_row[0]},
                    )


def _capture_deleted_records(session, flush_context, instances):
    """Immutable safety net: snapshot every deleted ORM row into deleted_records_vault before deletion."""
    if not session.deleted:
        return
    import json
    from datetime import date, datetime
    from models import DeletedRecordVault
    skip_tables = {"deleted_records_vault", "email_otps", "audit_logs"}
    for obj in list(session.deleted):
        tbl = getattr(obj, "__table__", None)
        if tbl is None or tbl.name in skip_tables:
            continue
        snap = {}
        for col in tbl.columns:
            val = getattr(obj, col.name, None)
            if isinstance(val, (datetime, date)):
                val = val.isoformat()
            snap[col.name] = val
        lbl_parts = [
            str(snap.get(k)) for k in (
                "smart_id", "code", "teacher_code", "username", "full_name",
                "woman_name", "head_name", "name_vi", "title", "title_vi",
                "crop_type", "child_name", "log_date", "site_name",
            ) if snap.get(k)
        ]
        actor = session.info.get("actor_name", "")
        actor_id = session.info.get("actor_id", None)
        session.add(DeletedRecordVault(
            table_name=tbl.name,
            record_id=snap.get("id") if isinstance(snap.get("id"), int) else None,
            summary_label=" • ".join(lbl_parts)[:235] or f"{tbl.name} #{snap.get('id', '')}",
            snapshot_json=json.dumps(snap, ensure_ascii=False),
            deleted_by_id=actor_id,
            deleted_by_name=actor,
        ))


from sqlalchemy import event
event.listen(SessionLocal, "before_flush", _capture_deleted_records)


def get_db():
    """Yield a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
