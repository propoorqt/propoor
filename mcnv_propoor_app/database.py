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
    """create_all never alters existing tables: add columns introduced after the first release."""
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    if "households" in insp.get_table_names():
        cols = {c["name"] for c in insp.get_columns("households")}
        if "verified" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE households ADD COLUMN verified BOOLEAN DEFAULT 0"))


def get_db():
    """Yield a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

