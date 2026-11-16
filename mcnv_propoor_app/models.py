# -*- coding: utf-8 -*-
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, Boolean, Text, DateTime, ForeignKey
)
from sqlalchemy.orm import relationship
from database import Base


class Role(Base):
    """5-tier RBAC roles for MCNV PRO-POOR M&E."""
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True, nullable=False, index=True)
    name_vi = Column(String(120), nullable=False)
    name_en = Column(String(120), nullable=False)
    description_vi = Column(Text, default="")
    description_en = Column(Text, default="")
    permissions = Column(Text, default="")  # comma-separated capabilities

    users = relationship("User", back_populates="role")


class User(Base):
    """System users with role-based access control."""
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    password_hash = Column(String(128), nullable=False)
    full_name = Column(String(120), nullable=False)
    email = Column(String(120), default="")
    phone = Column(String(30), default="")
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=False)
    assigned_commune = Column(String(20), default="ALL")  # ALL, HP, HL
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    role = relationship("Role", back_populates="users")


class Commune(Base):
    """Administrative communes (Huong Phung, Huong Lap)."""
    __tablename__ = "communes"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(10), unique=True, nullable=False)
    name_vi = Column(String(100), nullable=False)
    name_en = Column(String(100), nullable=False)

    villages = relationship("Village", back_populates="commune")


class Village(Base):
    """Target villages in Huong Hoa, Quang Tri."""
    __tablename__ = "villages"

    id = Column(Integer, primary_key=True, index=True)
    commune_id = Column(Integer, ForeignKey("communes.id"), nullable=False)
    code = Column(String(10), unique=True, nullable=False)
    name_vi = Column(String(100), nullable=False)
    name_en = Column(String(100), nullable=False)

    commune = relationship("Commune", back_populates="villages")
    households = relationship("Household", back_populates="village")


class Household(Base):
    """Beneficiary household profile with Smart ID."""
    __tablename__ = "households"

    id = Column(Integer, primary_key=True, index=True)
    smart_id = Column(String(30), unique=True, nullable=False, index=True)
    model_type = Column(String(80), nullable=False, index=True)  # livelihood model group, free text (e.g. "Nuôi lợn")
    village_id = Column(Integer, ForeignKey("villages.id"), nullable=False, index=True)
    head_name = Column(String(120), nullable=False)
    beneficiary_woman_name = Column(String(120), nullable=False)
    is_woman_headed = Column(Boolean, default=False)
    ethnicity = Column(String(50), default="Vân Kiều")
    poverty_status = Column(String(50), default="Hộ nghèo")
    member_count = Column(Integer, default=4)
    phone = Column(String(30), default="")
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    status = Column(String(50), default="Đang triển khai")
    verified = Column(Boolean, default=False, server_default="0")  # profile + GPS verified by staff
    import_ref = Column(String(40), unique=True, nullable=True)  # source row id for idempotent bulk imports
    created_at = Column(DateTime, default=datetime.utcnow)
    key_person_name = Column(String(120), default="")
    key_person_phone = Column(String(30), default="")
    current_cycle = Column(Integer, default=1)
    current_stage = Column(String(30), default="cap_phat")  # cap_phat/theo_doi_3m/theo_doi_6m/nghiem_thu
    household_status = Column(String(30), default="tot")  # tot/can_ho_tro/rui_ro
    last_updated_at = Column(DateTime, nullable=True)

    village = relationship("Village", back_populates="households")
    livelihood_models = relationship("LivelihoodModel", back_populates="household")
    monitoring_rounds = relationship("MonitoringRound", back_populates="household")
    gis_features = relationship("GisFeature", back_populates="household")
    support_packages = relationship("SupportPackage", back_populates="household")


class LivelihoodModel(Base):
    """Livelihood intervention details and funding."""
    __tablename__ = "livelihood_models"

    id = Column(Integer, primary_key=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    model_code = Column(String(80), nullable=False)  # mirrors Household.model_type
    activity_name_vi = Column(String(200), nullable=False)
    activity_name_en = Column(String(200), nullable=False)
    scale_description = Column(Text, default="")
    support_amount_vnd = Column(Integer, default=0)
    counterpart_description = Column(Text, default="")
    disbursement_status = Column(String(50), default="Đã giải ngân")
    created_at = Column(DateTime, default=datetime.utcnow)

    household = relationship("Household", back_populates="livelihood_models")


class MonitoringRound(Base):
    """4-round M&E monitoring records."""
    __tablename__ = "monitoring_rounds"

    id = Column(Integer, primary_key=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    round_number = Column(Integer, nullable=False)  # 1, 2, 3, 4
    monitoring_date = Column(String(20), nullable=False)
    monitor_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    progress_percent = Column(Integer, default=0)
    health_status = Column(String(80), default="Bình thường")
    risk_flag = Column(Boolean, default=False)
    notes = Column(Text, default="")
    needs_support = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)
    update_frequency = Column(String(20), default="monthly")  # monthly/quarterly
    field_officer_name = Column(String(120), default="")
    form_progress_pct = Column(Integer, default=0)
    next_due_date = Column(String(20), nullable=True)  # YYYY-MM-DD, mirrors monitoring_date's string convention

    household = relationship("Household", back_populates="monitoring_rounds")


class SupportPackage(Base):
    """A single disbursement/package of financial or in-kind support plus the household's
    counterpart contribution; a household can have more than one (different funding sources)."""
    __tablename__ = "support_packages"

    id = Column(Integer, primary_key=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    funding_source = Column(String(120), nullable=False)
    support_cash_vnd = Column(Float, default=0.0)
    support_inkind_desc = Column(Text, default="")
    support_inkind_value_vnd = Column(Float, default=0.0)
    counterpart_vnd = Column(Float, default=0.0)
    disbursement_status = Column(String(30), default="chua_giai_ngan")  # chua_giai_ngan/da_giai_ngan_1/hoan_thanh
    disbursed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    household = relationship("Household", back_populates="support_packages")


class GisFeature(Base):
    """Spatial features (Point, Line, Polygon) for GIS mapping."""
    __tablename__ = "gis_features"

    id = Column(Integer, primary_key=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    feature_type = Column(String(20), nullable=False)  # Point, Line, Polygon
    geojson = Column(Text, nullable=False)
    area_ha = Column(Float, default=0.0)
    length_m = Column(Float, default=0.0)
    label = Column(String(150), default="")
    created_at = Column(DateTime, default=datetime.utcnow)

    household = relationship("Household", back_populates="gis_features")


class MediaAttachment(Base):
    """Evidence photos (optionally GPS/date watermarked) and audio notes for a household or
    one of its monitoring rounds. file_path is a random on-disk filename (see media.py) --
    never derived from user input -- served only via the authenticated /api/media/{id}/file."""
    __tablename__ = "media_attachments"

    id = Column(Integer, primary_key=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    round_id = Column(Integer, ForeignKey("monitoring_rounds.id"), nullable=True)
    media_type = Column(String(20), nullable=False)  # photo, audio
    file_path = Column(String(255), nullable=False)
    mime_type = Column(String(60), default="")
    description = Column(Text, default="")
    uploaded_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    watermark_gps = Column(String(120), default="")
    captured_at = Column(DateTime, default=datetime.utcnow)
    transcript_text = Column(Text, default="")


class AuditLog(Base):
    """Audit trail for security and MCNV compliance."""
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    action = Column(String(80), nullable=False)
    target_table = Column(String(80), default="")
    target_id = Column(String(80), default="")
    detail = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)

