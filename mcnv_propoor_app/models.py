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
    address = Column(String(255), default="")
    avatar_url = Column(String(255), default="")
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=False)
    assigned_commune = Column(String(20), default="ALL")  # ALL, HP, HL
    allowed_blocks = Column(Text, default="ALL")  # ALL or comma-separated: THT,HO,NT,MN
    custom_permissions_json = Column(Text, default="")  # JSON per-user views & per-view/block actions
    is_active = Column(Boolean, default=True)
    must_change_password = Column(Boolean, default=False, server_default="0")  # set by an administrator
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
    short_code = Column(String(12), default="")
    old_villages = Column(Text, default="")
    total_households = Column(Integer, default=0)
    poor_households = Column(Integer, default=0)
    leader_name = Column(String(120), default="")
    leader_phone = Column(String(30), default="")
    leader_address = Column(String(200), default="")
    leader_photo_url = Column(String(255), default="")

    commune = relationship("Commune", back_populates="villages")
    households = relationship("Household", back_populates="village")


class Household(Base):
    """Beneficiary household profile with Smart ID."""
    __tablename__ = "households"

    id = Column(Integer, primary_key=True, index=True)
    smart_id = Column(String(30), unique=True, nullable=False, index=True)
    target_group_code = Column(String(10), default="HO", index=True)  # THT, HO, NT, MN, TYT
    cha_id = Column(String(30), default="", index=True)  # e.g. HP04-HO-01
    model_type = Column(String(80), nullable=False, index=True)  # livelihood model group, free text (e.g. "Nuôi lợn")
    village_id = Column(Integer, ForeignKey("villages.id"), nullable=False, index=True)
    head_name = Column(String(120), nullable=False)
    beneficiary_woman_name = Column(String(120), nullable=False)
    is_woman_headed = Column(Boolean, default=False)
    ethnicity = Column(String(50), default="Vân Kiều")
    poverty_status = Column(String(50), default="Hộ nghèo")
    member_count = Column(Integer, default=4)
    phone = Column(String(30), default="")
    photo_url = Column(String(255), default="")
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
    version = Column(Integer, nullable=False, default=1, server_default="1")  # bumped on every edit
    archived_at = Column(DateTime, nullable=True)  # archived households are hidden, never erased
    archived_by = Column(Integer, nullable=True)
    archive_reason = Column(Text, nullable=True)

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
    difficulties = Column(Text, default="")
    version = Column(Integer, nullable=False, default=1, server_default="1")  # bumped on every edit
    created_at = Column(DateTime, default=datetime.utcnow)
    update_frequency = Column(String(20), default="monthly")  # monthly/quarterly
    field_officer_name = Column(String(120), default="")
    form_progress_pct = Column(Integer, default=0)
    next_due_date = Column(String(20), nullable=True)  # YYYY-MM-DD, mirrors monitoring_date's string convention
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)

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
    version = Column(Integer, nullable=False, default=1, server_default="1")  # bumped on every edit
    created_at = Column(DateTime, default=datetime.utcnow)

    household = relationship("Household", back_populates="support_packages")


class GisFeature(Base):
    """Spatial features (Point, Line, Polygon) for GIS mapping — owned by a Household or saved as Draft (household_id=None).
    - Point: representative interview/monitoring GPS points (per survey round) or field waypoints.
    - Line / Polygon: measured boundaries, farm plots, livestock zones, roads, water lines (household or draft)."""
    __tablename__ = "gis_features"

    id = Column(Integer, primary_key=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=True, index=True)
    created_by = Column(Integer, nullable=True)
    feature_type = Column(String(20), nullable=False)  # Point, Line, Polygon
    geojson = Column(Text, nullable=False)
    area_ha = Column(Float, default=0.0)
    length_m = Column(Float, default=0.0)
    label = Column(String(150), default="")
    category = Column(String(40), default="other")  # interview_gps, farm_plot, livestock_zone, water_infra, access_road, garden_school, tht_production, other
    round_number = Column(Integer, nullable=True)  # linked interview / monitoring round (1..4+)
    survey_date = Column(String(20), default="")  # YYYY-MM-DD
    notes = Column(Text, default="")
    attributes_json = Column(Text, default="{}")  # flexible per-feature attributes (crop, condition, year, linked_module...)
    gps_accuracy_m = Column(Float, nullable=True)
    captured_offline = Column(Boolean, default=False)
    photo_url = Column(String(255), default="")
    updated_at = Column(DateTime, nullable=True)
    deleted_at = Column(DateTime, nullable=True)  # hidden, never erased
    deleted_by = Column(Integer, nullable=True)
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
    deleted_at = Column(DateTime, nullable=True)  # hidden, never erased
    deleted_by = Column(Integer, nullable=True)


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



class RecordRevision(Base):
    """The state of a record as it was before a change, so nothing a person typed is ever lost."""
    __tablename__ = "record_revisions"

    id = Column(Integer, primary_key=True, index=True)
    entity = Column(String(40), nullable=False, index=True)
    entity_id = Column(Integer, nullable=False, index=True)
    household_id = Column(Integer, nullable=True, index=True)
    version = Column(Integer, default=1)
    action = Column(String(20), nullable=False)  # update, archive, restore, delete
    data_json = Column(Text, nullable=False)
    changed_by = Column(Integer, nullable=True)
    changed_at = Column(DateTime, default=datetime.utcnow)


class FormSubmission(Base):
    """One filled planning form (see form_templates.py); answers and computed totals as JSON."""
    __tablename__ = "form_submissions"

    id = Column(Integer, primary_key=True, index=True)
    template_code = Column(String(40), nullable=False, index=True)
    template_version = Column(Integer, nullable=False, default=1)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=True, index=True)
    village_id = Column(Integer, ForeignKey("villages.id"), nullable=False, index=True)
    title = Column(String(200), default="")
    status = Column(String(20), nullable=False, default="draft", index=True)
    data_json = Column(Text, nullable=False)
    version = Column(Integer, nullable=False, default=1, server_default="1")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_by = Column(Integer, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow)
    submitted_at = Column(DateTime, nullable=True)
    submitted_by = Column(Integer, nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    reviewed_by = Column(Integer, nullable=True)
    review_note = Column(Text, default="")
    archived_at = Column(DateTime, nullable=True)
    archived_by = Column(Integer, nullable=True)
    archive_reason = Column(Text, nullable=True)


class ClientOperation(Base):
    """One row per write a device may retry; saved in the same transaction as the write itself,
    so a replayed request returns the first result instead of saving twice."""
    __tablename__ = "client_operations"

    op_id = Column(String(64), primary_key=True)
    user_id = Column(Integer, nullable=False)
    kind = Column(String(40), nullable=False)
    ref_id = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class TargetGroup(Base):
    """05 normalized target groups: THT, HO, NT, MN, TYT."""
    __tablename__ = "target_groups"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(10), unique=True, nullable=False, index=True)
    sort_order = Column(Integer, default=1)
    name_vi = Column(String(120), nullable=False)
    name_en = Column(String(120), nullable=False)
    description_vi = Column(Text, default="")
    description_en = Column(Text, default="")
    unit_vi = Column(String(60), default="")
    unit_en = Column(String(60), default="")
    image_url = Column(String(255), default="")


class MeIndicator(Base):
    """Normalized M&E indicators (Common vs Specific; One-time vs Periodic)."""
    __tablename__ = "me_indicators"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False, index=True)
    scope = Column(String(20), nullable=False, default="Chung")  # Chung / Riêng
    applicable_groups = Column(String(60), default="ALL")  # e.g. THT,HO,NT
    frequency = Column(String(40), default="Theo giai đoạn")  # 1 lần / Theo giai đoạn
    name_vi = Column(String(250), nullable=False)
    name_en = Column(String(250), default="")
    unit = Column(String(60), default="")
    baseline_value = Column(String(120), default="")
    target_value = Column(String(120), default="")
    storage_level = Column(String(40), default="Bảng Chắt")
    source_ref = Column(String(120), default="")


class MePeriodicRecord(Base):
    """Great-grandchild table (Bang Chat): periodic M&E measurements over time."""
    __tablename__ = "me_periodic_records"

    id = Column(Integer, primary_key=True, index=True)
    chat_id = Column(String(30), unique=True, nullable=False, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=True, index=True)
    cha_id = Column(String(30), default="", index=True)
    con_id = Column(String(40), default="", index=True)
    indicator_code = Column(String(20), ForeignKey("me_indicators.code"), nullable=False, index=True)
    period_code = Column(String(40), nullable=False)
    collected_date = Column(String(20), default="")
    value_num = Column(Float, nullable=True)
    value_text = Column(Text, default="")
    unit = Column(String(60), default="")
    note = Column(Text, default="")
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class CoordinationMember(Base):
    """Project Coordination Board (MCNV, Commune PC, DoFA / So Ngoai vu) + permission delegates."""
    __tablename__ = "coordination_board"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    organization = Column(String(120), nullable=False)  # MCNV, UBND xã Hướng Lập, Sở Ngoại vụ tỉnh QT...
    role_title = Column(String(120), default="")
    phone = Column(String(30), default="")
    email = Column(String(120), default="")
    photo_url = Column(String(255), default="")
    cccd = Column(String(30), default="")
    bank_account = Column(String(50), default="")
    bank_name = Column(String(60), default="")
    can_assign_permissions = Column(Boolean, default=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    is_active = Column(Boolean, default=True)
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)


class ProjectActivity(Base):
    """Project activities & workplan builder (time, location, staff, indicators, budget)."""
    __tablename__ = "project_activities"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(30), unique=True, nullable=False, index=True)
    title_vi = Column(String(220), nullable=False)
    title_en = Column(String(220), default="")
    target_group_code = Column(String(10), default="ALL", index=True)  # THT, HO, NT, MN, TYT, ALL
    commune_code = Column(String(10), default="ALL")  # HP, HL, ALL
    village_code = Column(String(20), default="")
    location_detail = Column(String(200), default="")
    start_date = Column(String(20), default="")
    end_date = Column(String(20), default="")
    participants = Column(Text, default="")
    indicator_codes = Column(Text, default="")  # comma-separated CS-xxx
    budget_source = Column(String(60), default="MCNV")
    budget_planned = Column(Integer, default=0)
    budget_actual = Column(Integer, default=0)
    status = Column(String(30), default="planned")  # planned, in_progress, completed
    notes = Column(Text, default="")
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow)


class BudgetItem(Base):
    """Project budget ledger linked to activities and target groups."""
    __tablename__ = "budget_items"

    id = Column(Integer, primary_key=True, index=True)
    activity_id = Column(Integer, ForeignKey("project_activities.id"), nullable=True, index=True)
    target_group_code = Column(String(10), default="ALL", index=True)
    dot_ho_tro = Column(String(60), default="")
    category = Column(String(140), nullable=False)
    source = Column(String(60), default="MCNV")  # MCNV, Đối ứng, Khác
    planned_vnd = Column(Integer, default=0)
    disbursed_vnd = Column(Integer, default=0)
    notes = Column(Text, default="")


class ActivityEvaluation(Base):
    """Monitoring & evaluation records per activity across the 4 thematic groups."""
    __tablename__ = "activity_evaluations"

    id = Column(Integer, primary_key=True, index=True)
    activity_id = Column(Integer, ForeignKey("project_activities.id"), nullable=False, index=True)
    target_group_code = Column(String(10), default="ALL", index=True)
    eval_phase = Column(String(40), default="Theo hoạt động kế hoạch")  # Đầu kỳ (Baseline), Giữa kỳ (Midline), Cuối kỳ (Endline), Theo hoạt động kế hoạch
    eval_date = Column(String(20), default="")
    evaluator_name = Column(String(120), default="")
    progress_pct = Column(Integer, default=0)
    indicator_values_json = Column(Text, default="")  # JSON list of recorded indicator values
    result_summary = Column(Text, default="")
    issues = Column(Text, default="")
    status = Column(String(30), default="Đang triển khai")
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class MnMilkLog(Base):
    """Form 01: Daily nut milk preparation & distribution log for Kindergartens (MN)."""
    __tablename__ = "mn_milk_logs"

    id = Column(Integer, primary_key=True, index=True)
    school_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    site_name = Column(String(160), default="")
    log_date = Column(String(20), nullable=False, index=True)
    formula_code = Column(String(10), nullable=False)  # CT01..CT05
    weighed_correctly = Column(String(30), default="Đúng")  # Đúng / Điều chỉnh
    batches = Column(Integer, default=1)
    output_liters = Column(Float, default=0.0)
    hygiene_ok = Column(String(20), default="Đạt")  # Đạt / Không
    children_present = Column(Integer, default=0)
    drank_full = Column(Integer, default=0)
    drank_partial = Column(Integer, default=0)
    refused = Column(Integer, default=0)
    leftover_liters = Column(Float, default=0.0)
    registered_children = Column(Integer, default=0)
    active_machines = Column(Integer, default=1)
    main_in_charge = Column(String(120), default="")
    recorded_by = Column(String(120), default="")
    notes = Column(Text, default="")
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class MnChildAllergy(Base):
    """Form 02 Part 1: Food allergy registry for Kindergarten children."""
    __tablename__ = "mn_child_allergies"

    id = Column(Integer, primary_key=True, index=True)
    school_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    site_name = Column(String(160), default="")
    school_year = Column(String(30), default="2026 - 2027")
    child_name = Column(String(140), nullable=False)
    class_age = Column(String(80), default="")
    allergens = Column(String(200), default="")
    avoid_formulas = Column(String(80), default="")  # comma-separated CT01..CT05
    alternative_plan = Column(Text, default="")
    in_charge_teacher = Column(String(120), default="")
    is_active = Column(Boolean, default=True)
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class MnIncident(Base):
    """Form 02 Part 2: Incident & adverse situation log for Kindergartens."""
    __tablename__ = "mn_incidents"

    id = Column(Integer, primary_key=True, index=True)
    school_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    site_name = Column(String(160), default="")
    incident_date = Column(String(20), nullable=False, index=True)
    detected_time = Column(String(20), default="")
    incident_group = Column(String(40), default="Sức khỏe")  # Sức khỏe / ATTP / Máy / Điện / Thời tiết
    formula_code = Column(String(20), default="")  # CT01..CT05 or Không
    description = Column(Text, default="")
    action_taken = Column(Text, default="")
    outcome = Column(Text, default="")
    reported_by = Column(String(120), default="")
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class MnGardenLog(Base):
    """Clean vegetable garden activity & harvest log for Kindergartens (MN)."""
    __tablename__ = "mn_garden_logs"

    id = Column(Integer, primary_key=True, index=True)
    school_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    site_name = Column(String(160), default="")
    log_date = Column(String(20), nullable=False, index=True)
    crop_type = Column(String(120), default="")  # Rau cải, mồng tơi, rau dền, bầu bí...
    area_m2 = Column(Float, default=0.0)
    activity_type = Column(String(60), default="Chăm sóc")  # Gieo trồng / Chăm sóc / Thu hoạch / Vệ sinh vườn
    harvest_kg = Column(Float, default=0.0)
    used_for_kitchen_kg = Column(Float, default=0.0)
    hygiene_ok = Column(String(20), default="Đạt")  # Đạt / Cần cải thiện
    teacher_in_charge = Column(String(120), default="")
    notes = Column(Text, default="")
    created_by = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class MnTeacherProfile(Base):
    """Teacher & campus profile for Kindergarten (MN) sites — includes fields awaiting teacher data entry."""
    __tablename__ = "mn_teacher_profiles"

    id = Column(Integer, primary_key=True, index=True)
    school_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    site_name = Column(String(160), nullable=False, index=True)
    teacher_code = Column(String(30), default="", index=True)
    username = Column(String(80), default="", index=True)
    full_name = Column(String(120), nullable=False)
    phone = Column(String(30), default="")
    email = Column(String(120), default="")
    photo_url = Column(String(255), default="")
    class_name = Column(String(120), default="")
    children_count = Column(Integer, nullable=True)
    ethnic_children_count = Column(Integer, nullable=True)
    machine_count = Column(Integer, nullable=True)
    garden_area_m2 = Column(Float, nullable=True)
    water_electric_status = Column(String(160), default="")
    allergy_notes = Column(Text, default="")
    support_needs = Column(Text, default="")
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    updated_by = Column(String(120), default="")
    updated_at = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)


class FieldPhotoLog(Base):
    """Field photo log with automatic GPS, location, photographer watermark (max 500px)."""
    __tablename__ = "field_photo_logs"

    id = Column(Integer, primary_key=True, index=True)
    target_group_code = Column(String(10), default="ALL", index=True)  # THT, HO, NT, MN, ALL
    commune_code = Column(String(10), default="")
    village_code = Column(String(30), default="")
    village_name = Column(String(140), default="", index=True)
    location_label = Column(String(200), default="")
    caption = Column(Text, default="")
    capture_source = Column(String(20), default="camera")  # camera | upload
    photographer_name = Column(String(120), default="")
    photographer_username = Column(String(80), default="")
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    taken_at = Column(String(30), default="")
    image_url = Column(String(255), nullable=False)
    width = Column(Integer, default=0)
    height = Column(Integer, default=0)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class CooperativeTeam(Base):
    """5 specialized THT teams (Nursery, Peanut Oil, Bamboo Shoot, Coffee Compost, CBT)."""
    __tablename__ = "tht_teams"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(30), unique=True, nullable=False, index=True)
    name_vi = Column(String(180), nullable=False)
    team_type = Column(String(80), nullable=False)
    commune_code = Column(String(10), default="HP")
    village_code = Column(String(30), default="")
    village_name = Column(String(120), default="")
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    photo_url = Column(String(255), default="")
    leader_name = Column(String(120), default="")
    member_households_json = Column(Text, default="[]")
    status = Column(String(40), default="Đang hoạt động")
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)


class HouseholdMember(Base):
    """Family members participating in household / nursery / THT models."""
    __tablename__ = "household_members"

    id = Column(Integer, primary_key=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    full_name = Column(String(120), nullable=False)
    relation = Column(String(40), default="Thành viên")
    birth_year = Column(Integer, nullable=True)
    gender = Column(String(10), default="Nữ")
    role_in_model = Column(String(100), default="")
    phone = Column(String(30), default="")
    photo_url = Column(String(255), default="")
    created_at = Column(DateTime, default=datetime.utcnow)


class FinancialLogEntry(Base):
    """Financial Logbook (Money In/Out, Project/Family/THT Capital) for HO & THT."""
    __tablename__ = "financial_logbooks"

    id = Column(Integer, primary_key=True, index=True)
    scope_type = Column(String(10), default="HO", index=True)  # HO | THT
    household_id = Column(Integer, ForeignKey("households.id"), nullable=True, index=True)
    team_id = Column(Integer, ForeignKey("tht_teams.id"), nullable=True, index=True)
    entry_date = Column(String(20), nullable=False)
    direction = Column(String(10), default="out")  # in | out
    source_type = Column(String(20), default="project")  # project | family | tht
    category = Column(String(140), nullable=False)
    amount_vnd = Column(Integer, default=0)
    note = Column(Text, default="")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class AttendanceLog(Base):
    """Half-day (Sáng / Chiều = 0.5 day) labor attendance per household member."""
    __tablename__ = "attendance_logs"

    id = Column(Integer, primary_key=True, index=True)
    team_id = Column(Integer, ForeignKey("tht_teams.id"), nullable=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=True, index=True)
    work_date = Column(String(20), nullable=False, index=True)
    session = Column(String(20), default="Sáng")  # Sáng (4h) | Chiều (4h) | Cả ngày (8h)
    member_name = Column(String(120), nullable=False)
    task_note = Column(String(200), default="")
    wage_vnd = Column(Integer, default=0)
    base_hours = Column(Float, default=4.0)
    deducted_hours = Column(Float, default=0.0)
    actual_hours = Column(Float, default=4.0)
    attendance_status = Column(String(30), default="Có mặt")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ProductionLog(Base):
    """Production log, fixed assets, nursery/HO supplies & Kindergarten materials/tech."""
    __tablename__ = "production_logs"

    id = Column(Integer, primary_key=True, index=True)
    scope_type = Column(String(10), default="THT", index=True)  # THT | HO | MN
    team_id = Column(Integer, ForeignKey("tht_teams.id"), nullable=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=True, index=True)
    log_date = Column(String(20), nullable=False)
    log_kind = Column(String(30), default="production")  # production | fixed_asset | nursery_supply | supply | mn_raw | mn_tech
    item_name = Column(String(180), nullable=False)
    quantity = Column(Float, default=0.0)
    unit = Column(String(40), default="")
    value_vnd = Column(Integer, default=0)
    status = Column(String(40), default="Tốt")
    notes = Column(Text, default="")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ProjectDocument(Base):
    """Uploaded training, production plan, THT charter/contracts & scanned forms."""
    __tablename__ = "project_documents"

    id = Column(Integer, primary_key=True, index=True)
    scope_type = Column(String(10), default="THT", index=True)  # THT | HO | ALL
    team_id = Column(Integer, ForeignKey("tht_teams.id"), nullable=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=True, index=True)
    doc_category = Column(String(80), nullable=False)
    title = Column(String(200), nullable=False)
    file_url = Column(String(255), nullable=False)
    file_name = Column(String(180), default="")
    notes = Column(Text, default="")
    uploaded_by = Column(String(120), default="")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class LeaderCheckLog(Base):
    """Village Leader / Checkpoint inspection for Households & Livestock (Chăn nuôi)."""
    __tablename__ = "leader_check_logs"

    id = Column(Integer, primary_key=True, index=True)
    village_id = Column(Integer, ForeignKey("villages.id"), nullable=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=False, index=True)
    check_type = Column(String(20), default="ho")  # ho | chan_nuoi
    check_date = Column(String(20), nullable=False)
    inspector_name = Column(String(120), default="")
    breed_support_ok = Column(Boolean, default=False)
    material_support_ok = Column(Boolean, default=False)
    counterpart_ok = Column(Boolean, default=False)
    training_round = Column(String(60), default="")
    plan_support_ok = Column(Boolean, default=False)
    progress_pct = Column(Integer, default=0)
    notes = Column(Text, default="")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class HouseholdProductionPlan(Base):
    """Digitized Individual Household (HO) Production Plans (Beef, Pig, Poultry, Fish)."""
    __tablename__ = "household_production_plans"

    id = Column(Integer, primary_key=True, index=True)
    household_id = Column(Integer, ForeignKey("households.id"), nullable=True, index=True)
    category = Column(String(80), nullable=False, index=True)
    woman_name = Column(String(120), nullable=False)
    birth_year_woman = Column(String(10), default="")
    head_name = Column(String(120), default="")
    birth_year_head = Column(String(10), default="")
    phone = Column(String(30), default="")
    village_name = Column(String(100), default="")
    commune_name = Column(String(100), default="")
    members_count = Column(Integer, default=4)
    labor_count = Column(Integer, default=2)
    current_income = Column(String(160), default="")
    model_title = Column(String(220), default="")
    reason = Column(Text, default="")
    objective = Column(Text, default="")
    advantages = Column(Text, default="")
    difficulties = Column(Text, default="")
    mcnv_support_vnd = Column(Integer, default=0)
    counterpart_vnd = Column(Integer, default=0)
    total_invest_vnd = Column(Integer, default=0)
    year1_vnd = Column(Integer, default=0)
    year2_vnd = Column(Integer, default=0)
    year3_vnd = Column(Integer, default=0)
    expected_income_text = Column(String(255), default="")
    payback_period = Column(String(120), default="")
    budget_rows_json = Column(Text, default="[]")
    risk_rows_json = Column(Text, default="[]")
    doc_url = Column(String(255), default="")
    pdf_url = Column(String(255), default="")
    cycle_label = Column(String(60), default="Chu kỳ 1 (2026-2029)")
    status = Column(String(40), default="Đã phê duyệt")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class EmailOtp(Base):
    """6-digit email OTP for account registration and password recovery."""
    __tablename__ = "email_otps"

    id = Column(Integer, primary_key=True, index=True)
    purpose = Column(String(20), nullable=False, index=True)  # register | reset
    username = Column(String(80), default="", index=True)
    email = Column(String(120), nullable=False, index=True)
    code_hash = Column(String(128), nullable=False)
    payload_json = Column(Text, default="{}")
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    failed_attempts = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)


class UserSession(Base):
    """Persistent bearer sessions stored in SQLite (SHA-256 token hash only) so restarts never drop active users."""
    __tablename__ = "user_sessions"

    token_hash = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    expires_at = Column(Float, nullable=False, index=True)
    restricted = Column(Boolean, default=False, nullable=False)
    ip_address = Column(String(64), default="")
    user_agent = Column(String(200), default="")
    created_at = Column(DateTime, default=datetime.utcnow)


class FeedbackReport(Base):
    """Fix Center user error / feedback reports (Webapp & Android APK)."""
    __tablename__ = "feedback_reports"

    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(String(40), default="", index=True)
    source = Column(String(30), default="webapp")  # webapp | apk
    report_type = Column(String(20), default="manual")  # crash | manual
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    username = Column(String(80), default="")
    module_name = Column(String(80), default="")
    error_message = Column(Text, default="")
    stack_trace = Column(Text, default="")
    user_note = Column(Text, default="")
    app_version = Column(String(40), default="")
    device_info = Column(String(240), default="")
    screenshot_path = Column(String(255), default="")
    status = Column(String(30), default="open")
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class DeletedRecordVault(Base):
    """Immutable recovery vault: captures every deleted row so any record can always be restored."""
    __tablename__ = "deleted_records_vault"

    id = Column(Integer, primary_key=True, index=True)
    table_name = Column(String(80), nullable=False, index=True)
    record_id = Column(Integer, nullable=True, index=True)
    summary_label = Column(String(240), default="")
    snapshot_json = Column(Text, nullable=False)
    deleted_by_id = Column(Integer, nullable=True)
    deleted_by_name = Column(String(120), default="")
    deleted_at = Column(DateTime, default=datetime.utcnow, index=True)
    restored_at = Column(DateTime, nullable=True)
    restored_by = Column(String(120), default="")
