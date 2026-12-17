# -*- coding: utf-8 -*-
"""Kindergarten (Trường Mầm non - MN) nut milk preparation, food allergy registry,
incident tracking (Forms 01 & 02), summary analytics, and Excel export."""
import io
import re
from datetime import datetime
from typing import Optional

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.orm import Session

from auth import audit, get_current_user, is_admin, require, require_block, scope_commune
from database import get_db
from models import Commune, Household, MnChildAllergy, MnGardenLog, MnIncident, MnMilkLog, MnTeacherProfile, Village

router = APIRouter(prefix="/api/mn", tags=["kindergarten"])

HL_SITES = [
    "A Xóc – Cha Lỳ",
    "Cù Bai",
    "Tà Păng",
    "Tà Leng",
    "Sê Pu",
    "Cuôi",
    "Tri",
]

MN_FORMULAS = [
    {"code": "CT01", "vi": "Đậu nành + Óc chó + Ngô tươi", "en": "Soybean + Walnut + Sweet Corn"},
    {"code": "CT02", "vi": "Đậu đỏ + Hạt điều + Bí ngô", "en": "Red Bean + Cashew + Pumpkin"},
    {"code": "CT03", "vi": "Đậu xanh + Lạc + Ngô tươi", "en": "Mung Bean + Peanut + Sweet Corn"},
    {"code": "CT04", "vi": "Đậu đen + Lạc + Cà rốt", "en": "Black Bean + Peanut + Carrot"},
    {"code": "CT05", "vi": "Đậu nành + Lạc + Khoai lang", "en": "Soybean + Peanut + Sweet Potato"},
]


_FORMULA_PREFIXES = ("=", "+", "-", "@")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _safe_excel(val):
    if isinstance(val, str) and val and val.lstrip().startswith(_FORMULA_PREFIXES):
        return "'" + val
    return val


def _validate_iso_date(v: str, label: str = "date") -> str:
    s = (v or "").strip()
    if not _ISO_DATE_RE.match(s):
        raise ValueError(f"{label} phải đúng định dạng YYYY-MM-DD / must be YYYY-MM-DD")
    try:
        datetime.strptime(s, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"{label} không hợp lệ / invalid date") from exc
    return s


def _check_mn_access(user):
    require_block(user, "MN")


def _ensure_mn_schools(db: Session):
    existing = db.query(Household).filter(
        Household.target_group_code == "MN",
        Household.archived_at.is_(None),
    ).count()
    if existing > 0:
        return
    defaults = [
        ("MNHP-001", "HP", "Trường Mầm non Hướng Phùng", "Ban Giám hiệu Mầm non Hướng Phùng", 16.6980, 106.5910),
        ("MNHL-001", "HL", "Trường Mầm non Hướng Lập", "Ban Giám hiệu Mầm non Hướng Lập", 16.8420, 106.5610),
    ]
    for sid, com_code, name_vi, woman_lbl, lat, lng in defaults:
        if db.query(Household).filter(Household.smart_id == sid).first():
            continue
        v = (
            db.query(Village)
            .join(Commune)
            .filter(Commune.code == com_code)
            .order_by(Village.id.asc())
            .first()
        )
        if not v:
            v = db.query(Village).order_by(Village.id.asc()).first()
        if not v:
            continue
        db.add(Household(
            smart_id=sid,
            target_group_code="MN",
            cha_id=f"{v.code}-MN-01",
            model_type="Sữa hạt & Dinh dưỡng học đường",
            village_id=v.id,
            head_name=name_vi,
            beneficiary_woman_name=woman_lbl,
            is_woman_headed=True,
            ethnicity="Vân Kiều",
            poverty_status="Trường học",
            member_count=1,
            lat=lat,
            lng=lng,
            status="Đang triển khai",
            verified=True,
        ))
    db.commit()


def _school_map(db: Session, user=None) -> dict:
    _ensure_mn_schools(db)
    q = db.query(Household).filter(
        Household.target_group_code == "MN",
        Household.archived_at.is_(None),
    )
    sc = scope_commune(user) if user is not None else None
    if sc:
        q = q.join(Village).join(Commune).filter(Commune.code == sc)
    schools = q.order_by(Household.id).all()
    return {s.id: s for s in schools}


def _verify_school_access(db: Session, user, school_id: int) -> Household:
    _ensure_mn_schools(db)
    s = db.query(Household).filter(
        Household.id == school_id,
        Household.archived_at.is_(None),
    ).first()
    if not s:
        raise HTTPException(404, "Không tìm thấy trường Mầm non / Kindergarten school not found")
    if (s.target_group_code or "").upper() != "MN":
        raise HTTPException(400, "Đối tượng được chọn không thuộc khối Mầm non (MN)")
    sc = scope_commune(user)
    if sc:
        com_code = s.village.commune.code if s.village and s.village.commune else ""
        if com_code != sc:
            raise HTTPException(403, "Trường Mầm non nằm ngoài xã được phân công / School is outside your assigned commune")
    return s


def _apply_school_scope(q, model_cls, schools: dict, school_id: Optional[int], user):
    sc = scope_commune(user)
    if school_id:
        if sc and school_id not in schools:
            raise HTTPException(403, "Trường Mầm non nằm ngoài xã được phân công / School is outside your assigned commune")
        q = q.filter(model_cls.school_id == school_id)
    elif sc:
        allowed_ids = list(schools.keys())
        if allowed_ids:
            q = q.filter(model_cls.school_id.in_(allowed_ids))
        else:
            q = q.filter(model_cls.id == -1)
    return q


class MilkLogIn(BaseModel):
    school_id: int = Field(..., ge=1)
    site_name: str = ""
    log_date: str
    formula_code: str = Field(..., min_length=1, max_length=20)
    weighed_correctly: str = "Đúng"
    batches: int = Field(1, ge=0, le=500)
    output_liters: float = Field(0.0, ge=0.0, le=10000.0)
    hygiene_ok: str = "Đạt"
    children_present: int = Field(0, ge=0, le=5000)
    drank_full: int = Field(0, ge=0, le=5000)
    drank_partial: int = Field(0, ge=0, le=5000)
    refused: int = Field(0, ge=0, le=5000)
    leftover_liters: float = Field(0.0, ge=0.0, le=10000.0)
    registered_children: int = Field(0, ge=0, le=5000)
    active_machines: int = Field(1, ge=0, le=200)
    main_in_charge: str = ""
    recorded_by: str = ""
    notes: str = ""
    lat: Optional[float] = Field(None, ge=-90.0, le=90.0)
    lng: Optional[float] = Field(None, ge=-180.0, le=180.0)

    @field_validator("log_date")
    @classmethod
    def _chk_log_date(cls, v):
        return _validate_iso_date(v, "log_date")

    @field_validator("formula_code")
    @classmethod
    def _chk_formula(cls, v):
        s = (v or "").strip()
        if not s:
            raise ValueError("Mã công thức không được để trống")
        return s


class AllergyIn(BaseModel):
    school_id: int = Field(..., ge=1)
    site_name: str = ""
    school_year: str = "2026 - 2027"
    child_name: str = Field(..., min_length=1, max_length=140)
    class_age: str = ""
    allergens: str = ""
    avoid_formulas: str = ""
    alternative_plan: str = ""
    in_charge_teacher: str = ""
    is_active: bool = True

    @field_validator("child_name")
    @classmethod
    def _chk_child(cls, v):
        s = (v or "").strip()
        if not s:
            raise ValueError("Tên trẻ không được để trống")
        return s


class IncidentIn(BaseModel):
    school_id: int = Field(..., ge=1)
    site_name: str = ""
    incident_date: str
    detected_time: str = ""
    incident_group: str = "Sức khỏe"
    formula_code: str = ""
    description: str = ""
    action_taken: str = ""
    outcome: str = ""
    reported_by: str = ""
    lat: Optional[float] = Field(None, ge=-90.0, le=90.0)
    lng: Optional[float] = Field(None, ge=-180.0, le=180.0)

    @field_validator("incident_date")
    @classmethod
    def _chk_inc_date(cls, v):
        return _validate_iso_date(v, "incident_date")


class GardenLogIn(BaseModel):
    school_id: int = Field(..., ge=1)
    site_name: str = ""
    log_date: str
    crop_type: str = ""
    area_m2: float = Field(0.0, ge=0.0, le=1_000_000.0)
    activity_type: str = "Chăm sóc"
    harvest_kg: float = Field(0.0, ge=0.0, le=100_000.0)
    used_for_kitchen_kg: float = Field(0.0, ge=0.0, le=100_000.0)
    hygiene_ok: str = "Đạt"
    teacher_in_charge: str = ""
    notes: str = ""
    lat: Optional[float] = Field(None, ge=-90.0, le=90.0)
    lng: Optional[float] = Field(None, ge=-180.0, le=180.0)

    @field_validator("log_date")
    @classmethod
    def _chk_g_date(cls, v):
        return _validate_iso_date(v, "log_date")

    @model_validator(mode="after")
    def _chk_kitchen_vs_harvest(self):
        if self.used_for_kitchen_kg > self.harvest_kg:
            raise ValueError("Lượng rau dùng cho bếp không thể lớn hơn sản lượng thu hoạch / used_for_kitchen_kg <= harvest_kg")
        return self


class TeacherProfileIn(BaseModel):
    school_id: int = Field(..., ge=1)
    site_name: str = Field(..., min_length=1, max_length=160)
    teacher_code: str = ""
    username: str = ""
    full_name: str = Field(..., min_length=1, max_length=120)
    phone: str = ""
    email: str = ""
    class_name: str = ""
    children_count: Optional[int] = Field(None, ge=0, le=5000)
    ethnic_children_count: Optional[int] = Field(None, ge=0, le=5000)
    machine_count: Optional[int] = Field(None, ge=0, le=200)
    garden_area_m2: Optional[float] = Field(None, ge=0.0, le=1_000_000.0)
    water_electric_status: str = ""
    allergy_notes: str = ""
    support_needs: str = ""
    lat: Optional[float] = Field(None, ge=-90.0, le=90.0)
    lng: Optional[float] = Field(None, ge=-180.0, le=180.0)

    @field_validator("site_name", "full_name")
    @classmethod
    def _chk_non_empty(cls, v):
        s = (v or "").strip()
        if not s:
            raise ValueError("Trường bắt buộc không được để trống")
        return s

    @model_validator(mode="after")
    def _chk_ethnic_vs_children(self):
        if (
            self.children_count is not None
            and self.ethnic_children_count is not None
            and self.ethnic_children_count > self.children_count
        ):
            raise ValueError("Số trẻ DTTS không thể lớn hơn tổng số trẻ / ethnic_children_count <= children_count")
        return self


@router.get("/summary")
def mn_summary(
    school_id: Optional[int] = Query(None),
    site_name: Optional[str] = Query(None),
    month: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    _check_mn_access(user)
    require(user, "view", "view_summary")
    schools = _school_map(db, user)
    q_logs = _apply_school_scope(db.query(MnMilkLog), MnMilkLog, schools, school_id, user)
    q_all = _apply_school_scope(
        db.query(MnChildAllergy).filter(MnChildAllergy.is_active == True),  # noqa: E712
        MnChildAllergy, schools, school_id, user,
    )
    q_inc = _apply_school_scope(db.query(MnIncident), MnIncident, schools, school_id, user)
    q_grd = _apply_school_scope(db.query(MnGardenLog), MnGardenLog, schools, school_id, user)
    if site_name:
        q_logs = q_logs.filter(MnMilkLog.site_name == site_name)
        q_all = q_all.filter(MnChildAllergy.site_name == site_name)
        q_inc = q_inc.filter(MnIncident.site_name == site_name)
        q_grd = q_grd.filter(MnGardenLog.site_name == site_name)
    if month:
        q_logs = q_logs.filter(MnMilkLog.log_date.startswith(month))
        q_inc = q_inc.filter(MnIncident.incident_date.startswith(month))
        q_grd = q_grd.filter(MnGardenLog.log_date.startswith(month))

    logs = q_logs.all()
    gardens = q_grd.all()
    total_sessions = len(logs)
    hygiene_pass = sum(1 for r in logs if r.hygiene_ok == "Đạt")
    total_liters = round(sum(r.output_liters or 0 for r in logs), 2)
    total_present = sum(r.children_present or 0 for r in logs)
    total_full = sum(r.drank_full or 0 for r in logs)
    full_rate = round((total_full * 100.0 / total_present), 1) if total_present > 0 else 0.0
    hygiene_rate = round((hygiene_pass * 100.0 / total_sessions), 1) if total_sessions > 0 else 0.0
    garden_harvest_kg = round(sum(r.harvest_kg or 0 for r in gardens), 2)
    garden_kitchen_kg = round(sum(r.used_for_kitchen_kg or 0 for r in gardens), 2)
    q_tch = _apply_school_scope(db.query(MnTeacherProfile), MnTeacherProfile, schools, school_id, user)
    if site_name:
        q_tch = q_tch.filter(MnTeacherProfile.site_name == site_name)
    my_tch = db.query(MnTeacherProfile).filter(MnTeacherProfile.username == user.username).first()

    return {
        "schools": [
            {"id": s.id, "smart_id": s.smart_id, "name": s.head_name, "commune": s.village.commune.code if s.village and s.village.commune else ""}
            for s in schools.values()
        ],
        "hl_sites": HL_SITES,
        "my_teacher_site": {"school_id": my_tch.school_id, "site_name": my_tch.site_name, "teacher_code": my_tch.teacher_code} if my_tch else None,
        "formulas": MN_FORMULAS,
        "kpis": {
            "total_sessions": total_sessions,
            "hygiene_pass": hygiene_pass,
            "hygiene_rate": hygiene_rate,
            "total_liters": total_liters,
            "total_present": total_present,
            "total_full": total_full,
            "full_rate": full_rate,
            "active_allergies": q_all.count(),
            "total_incidents": q_inc.count(),
            "garden_logs": len(gardens),
            "garden_harvest_kg": garden_harvest_kg,
            "garden_kitchen_kg": garden_kitchen_kg,
            "teacher_count": q_tch.count(),
        },
    }


@router.get("/milk-logs")
def list_milk_logs(
    school_id: Optional[int] = Query(None),
    site_name: Optional[str] = Query(None),
    month: Optional[str] = Query(None),
    formula_code: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    _check_mn_access(user)
    require(user, "view")
    schools = _school_map(db, user)
    q = _apply_school_scope(db.query(MnMilkLog), MnMilkLog, schools, school_id, user)
    if site_name:
        q = q.filter(MnMilkLog.site_name == site_name)
    if month:
        q = q.filter(MnMilkLog.log_date.startswith(month))
    if formula_code:
        q = q.filter(MnMilkLog.formula_code == formula_code)
    rows = q.order_by(MnMilkLog.log_date.desc(), MnMilkLog.id.desc()).all()
    return {
        "items": [
            {
                "id": r.id,
                "school_id": r.school_id,
                "school_name": schools[r.school_id].head_name if r.school_id in schools else "",
                "site_name": r.site_name,
                "log_date": r.log_date,
                "formula_code": r.formula_code,
                "weighed_correctly": r.weighed_correctly,
                "batches": r.batches,
                "output_liters": r.output_liters,
                "hygiene_ok": r.hygiene_ok,
                "children_present": r.children_present,
                "drank_full": r.drank_full,
                "drank_partial": r.drank_partial,
                "refused": r.refused,
                "leftover_liters": r.leftover_liters,
                "registered_children": r.registered_children,
                "active_machines": r.active_machines,
                "main_in_charge": r.main_in_charge,
                "recorded_by": r.recorded_by,
                "notes": r.notes,
            }
            for r in rows
        ]
    }


def _save_silent_campus_gps(db: Session, user, school_id: int, site_name: str, lat: Optional[float], lng: Optional[float]):
    """Silently update campus GPS coordinates on MnTeacherProfile when teachers submit data."""
    if lat is None or lng is None:
        return
    if not (10.0 <= float(lat) <= 25.0 and 100.0 <= float(lng) <= 115.0):
        return
    prof = None
    if site_name:
        prof = db.query(MnTeacherProfile).filter(
            MnTeacherProfile.school_id == school_id,
            MnTeacherProfile.site_name == site_name,
        ).first()
    if not prof:
        prof = db.query(MnTeacherProfile).filter(MnTeacherProfile.username == user.username).first()
    if prof:
        prof.lat = round(float(lat), 6)
        prof.lng = round(float(lng), 6)


@router.post("/milk-logs")
def create_milk_log(payload: MilkLogIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "create", "edit")
    _verify_school_access(db, user, payload.school_id)
    if payload.drank_full + payload.drank_partial + payload.refused != payload.children_present:
        raise HTTPException(
            400,
            "Kiểm tra số trẻ: Uống hết + Uống 1 phần + Từ chối phải bằng Số trẻ có mặt / "
            "Full + Partial + Refused must equal Children Present",
        )
    data = payload.model_dump()
    lat, lng = data.pop("lat", None), data.pop("lng", None)
    row = MnMilkLog(**data, created_by=user.id)
    if not row.recorded_by:
        row.recorded_by = user.full_name
    _save_silent_campus_gps(db, user, row.school_id, row.site_name, lat, lng)
    db.add(row)
    db.flush()
    audit(db, user, "create", "mn_milk_logs", row.id, f"{row.log_date} {row.formula_code} ({row.output_liters}L)")
    db.commit()
    return {"id": row.id}


@router.put("/milk-logs/{item_id}")
def update_milk_log(item_id: int, payload: MilkLogIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "edit")
    if payload.drank_full + payload.drank_partial + payload.refused != payload.children_present:
        raise HTTPException(
            400,
            "Kiểm tra số trẻ: Uống hết + Uống 1 phần + Từ chối phải bằng Số trẻ có mặt / "
            "Full + Partial + Refused must equal Children Present",
        )
    row = db.query(MnMilkLog).filter(MnMilkLog.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    _verify_school_access(db, user, payload.school_id)
    data = payload.model_dump()
    lat, lng = data.pop("lat", None), data.pop("lng", None)
    for k, v in data.items():
        setattr(row, k, v)
    _save_silent_campus_gps(db, user, row.school_id, row.site_name, lat, lng)
    audit(db, user, "update", "mn_milk_logs", item_id, f"{row.log_date} {row.formula_code}")
    db.commit()
    return {"ok": True}


@router.delete("/milk-logs/{item_id}")
def delete_milk_log(item_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "delete")
    row = db.query(MnMilkLog).filter(MnMilkLog.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    db.delete(row)
    audit(db, user, "delete", "mn_milk_logs", item_id, f"Deleted milk log {item_id}")
    db.commit()
    return {"ok": True}


@router.get("/allergies")
def list_allergies(school_id: Optional[int] = Query(None), db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "view")
    schools = _school_map(db, user)
    q = _apply_school_scope(db.query(MnChildAllergy), MnChildAllergy, schools, school_id, user)
    rows = q.order_by(MnChildAllergy.id.desc()).all()
    return {
        "items": [
            {
                "id": r.id,
                "school_id": r.school_id,
                "school_name": schools[r.school_id].head_name if r.school_id in schools else "",
                "site_name": r.site_name,
                "school_year": r.school_year,
                "child_name": r.child_name,
                "class_age": r.class_age,
                "allergens": r.allergens,
                "avoid_formulas": r.avoid_formulas,
                "alternative_plan": r.alternative_plan,
                "in_charge_teacher": r.in_charge_teacher,
                "is_active": r.is_active,
            }
            for r in rows
        ]
    }


@router.post("/allergies")
def create_allergy(payload: AllergyIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "create", "edit")
    _verify_school_access(db, user, payload.school_id)
    row = MnChildAllergy(**payload.model_dump(), created_by=user.id)
    db.add(row)
    db.flush()
    audit(db, user, "create", "mn_child_allergies", row.id, f"{row.child_name} ({row.avoid_formulas})")
    db.commit()
    return {"id": row.id}


@router.put("/allergies/{item_id}")
def update_allergy(item_id: int, payload: AllergyIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "edit")
    row = db.query(MnChildAllergy).filter(MnChildAllergy.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    _verify_school_access(db, user, payload.school_id)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    audit(db, user, "update", "mn_child_allergies", item_id, row.child_name)
    db.commit()
    return {"ok": True}


@router.delete("/allergies/{item_id}")
def delete_allergy(item_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "delete")
    row = db.query(MnChildAllergy).filter(MnChildAllergy.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    db.delete(row)
    audit(db, user, "delete", "mn_child_allergies", item_id, f"Deleted allergy {item_id}")
    db.commit()
    return {"ok": True}


@router.get("/incidents")
def list_incidents(school_id: Optional[int] = Query(None), db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "view")
    schools = _school_map(db, user)
    q = _apply_school_scope(db.query(MnIncident), MnIncident, schools, school_id, user)
    rows = q.order_by(MnIncident.incident_date.desc(), MnIncident.id.desc()).all()
    return {
        "items": [
            {
                "id": r.id,
                "school_id": r.school_id,
                "school_name": schools[r.school_id].head_name if r.school_id in schools else "",
                "site_name": r.site_name,
                "incident_date": r.incident_date,
                "detected_time": r.detected_time,
                "incident_group": r.incident_group,
                "formula_code": r.formula_code,
                "description": r.description,
                "action_taken": r.action_taken,
                "outcome": r.outcome,
                "reported_by": r.reported_by,
            }
            for r in rows
        ]
    }


@router.post("/incidents")
def create_incident(payload: IncidentIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "create", "edit")
    _verify_school_access(db, user, payload.school_id)
    data = payload.model_dump()
    lat, lng = data.pop("lat", None), data.pop("lng", None)
    row = MnIncident(**data, created_by=user.id)
    if not row.reported_by:
        row.reported_by = user.full_name
    _save_silent_campus_gps(db, user, row.school_id, row.site_name, lat, lng)
    db.add(row)
    db.flush()
    audit(db, user, "create", "mn_incidents", row.id, f"{row.incident_date} {row.incident_group}")
    db.commit()
    return {"id": row.id}


@router.put("/incidents/{item_id}")
def update_incident(item_id: int, payload: IncidentIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "edit")
    row = db.query(MnIncident).filter(MnIncident.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    _verify_school_access(db, user, payload.school_id)
    data = payload.model_dump()
    lat, lng = data.pop("lat", None), data.pop("lng", None)
    for k, v in data.items():
        setattr(row, k, v)
    _save_silent_campus_gps(db, user, row.school_id, row.site_name, lat, lng)
    audit(db, user, "update", "mn_incidents", item_id, f"{row.incident_date} {row.incident_group}")
    db.commit()
    return {"ok": True}


@router.delete("/incidents/{item_id}")
def delete_incident(item_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "delete")
    row = db.query(MnIncident).filter(MnIncident.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    db.delete(row)
    audit(db, user, "delete", "mn_incidents", item_id, f"Deleted incident {item_id}")
    db.commit()
    return {"ok": True}


@router.get("/garden")
def list_garden_logs(
    school_id: Optional[int] = Query(None),
    site_name: Optional[str] = Query(None),
    month: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    _check_mn_access(user)
    require(user, "view")
    schools = _school_map(db, user)
    q = _apply_school_scope(db.query(MnGardenLog), MnGardenLog, schools, school_id, user)
    if site_name:
        q = q.filter(MnGardenLog.site_name == site_name)
    if month:
        q = q.filter(MnGardenLog.log_date.startswith(month))
    rows = q.order_by(MnGardenLog.log_date.desc(), MnGardenLog.id.desc()).all()
    return {
        "items": [
            {
                "id": r.id,
                "school_id": r.school_id,
                "school_name": schools[r.school_id].head_name if r.school_id in schools else "",
                "site_name": r.site_name,
                "log_date": r.log_date,
                "crop_type": r.crop_type,
                "area_m2": r.area_m2,
                "activity_type": r.activity_type,
                "harvest_kg": r.harvest_kg,
                "used_for_kitchen_kg": r.used_for_kitchen_kg,
                "hygiene_ok": r.hygiene_ok,
                "teacher_in_charge": r.teacher_in_charge,
                "notes": r.notes,
            }
            for r in rows
        ]
    }


@router.post("/garden")
def create_garden_log(payload: GardenLogIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "create", "edit")
    _verify_school_access(db, user, payload.school_id)
    data = payload.model_dump()
    lat, lng = data.pop("lat", None), data.pop("lng", None)
    row = MnGardenLog(**data, created_by=user.id)
    if not row.teacher_in_charge:
        row.teacher_in_charge = user.full_name
    _save_silent_campus_gps(db, user, row.school_id, row.site_name, lat, lng)
    db.add(row)
    db.flush()
    audit(db, user, "create", "mn_garden_logs", row.id, f"{row.log_date} {row.crop_type}")
    db.commit()
    return {"id": row.id}


@router.put("/garden/{item_id}")
def update_garden_log(item_id: int, payload: GardenLogIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "edit")
    row = db.query(MnGardenLog).filter(MnGardenLog.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    _verify_school_access(db, user, payload.school_id)
    data = payload.model_dump()
    lat, lng = data.pop("lat", None), data.pop("lng", None)
    for k, v in data.items():
        setattr(row, k, v)
    _save_silent_campus_gps(db, user, row.school_id, row.site_name, lat, lng)
    audit(db, user, "update", "mn_garden_logs", item_id, f"{row.log_date} {row.crop_type}")
    db.commit()
    return {"ok": True}


@router.delete("/garden/{item_id}")
def delete_garden_log(item_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "delete")
    row = db.query(MnGardenLog).filter(MnGardenLog.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    db.delete(row)
    audit(db, user, "delete", "mn_garden_logs", item_id, f"Deleted garden log {item_id}")
    db.commit()
    return {"ok": True}


@router.get("/teachers")
def list_teachers(
    school_id: Optional[int] = Query(None),
    site_name: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    _check_mn_access(user)
    require(user, "view")
    schools = _school_map(db, user)
    q = _apply_school_scope(db.query(MnTeacherProfile), MnTeacherProfile, schools, school_id, user)
    if site_name:
        q = q.filter(MnTeacherProfile.site_name == site_name)
    rows = q.order_by(MnTeacherProfile.id.asc()).all()
    return {
        "items": [
            {
                "id": r.id,
                "school_id": r.school_id,
                "school_name": schools[r.school_id].head_name if r.school_id in schools else "",
                "site_name": r.site_name,
                "teacher_code": r.teacher_code or "",
                "username": r.username,
                "full_name": r.full_name,
                "phone": r.phone,
                "email": r.email,
                "photo_url": getattr(r, "photo_url", None) or "",
                "class_name": r.class_name,
                "children_count": r.children_count,
                "ethnic_children_count": r.ethnic_children_count,
                "machine_count": r.machine_count,
                "garden_area_m2": r.garden_area_m2,
                "water_electric_status": r.water_electric_status,
                "allergy_notes": r.allergy_notes,
                "support_needs": r.support_needs,
                "lat": r.lat,
                "lng": r.lng,
                "updated_by": r.updated_by,
                "updated_at": r.updated_at.strftime("%Y-%m-%d %H:%M") if r.updated_at else "",
            }
            for r in rows
        ]
    }


def _next_teacher_code(db: Session) -> str:
    existing = {r[0] for r in db.query(MnTeacherProfile.teacher_code).all() if r[0]}
    n = 1
    while f"MN-{n:03d}" in existing:
        n += 1
    return f"MN-{n:03d}"


@router.post("/teachers")
def create_teacher(payload: TeacherProfileIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "create", "edit")
    _verify_school_access(db, user, payload.school_id)
    data = payload.model_dump()
    if not is_admin(user):
        # Never allow non-admin users to bind a teacher profile to another user's username
        if data.get("username") and data["username"] != user.username:
            data["username"] = ""
    if not data.get("teacher_code"):
        data["teacher_code"] = _next_teacher_code(db)
    row = MnTeacherProfile(**data, updated_by=user.full_name, updated_at=datetime.utcnow())
    db.add(row)
    db.flush()
    audit(db, user, "create", "mn_teacher_profiles", row.id, f"{row.site_name} - {row.full_name}")
    db.commit()
    return {"id": row.id}


@router.put("/teachers/{item_id}")
def update_teacher(item_id: int, payload: TeacherProfileIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    row = db.query(MnTeacherProfile).filter(MnTeacherProfile.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    _verify_school_access(db, user, payload.school_id)
    admin_flag = is_admin(user)
    is_owner = bool(row.username and row.username == user.username)
    if not (admin_flag or is_owner):
        require(user, "edit")
    data = payload.model_dump()
    if not admin_flag:
        # CRITICAL: never allow non-admin users to modify row.username
        data.pop("username", None)
    changes = []
    for k, v in data.items():
        old_v = getattr(row, k, None)
        if old_v != v:
            changes.append(f"{k}: '{'trống' if old_v in (None, '') else old_v}' → '{'trống' if v in (None, '') else v}'")
        setattr(row, k, v)
    row.updated_by = user.full_name
    row.updated_at = datetime.utcnow()
    # Sync back to User strictly only if admin OR strictly self
    if row.username and (admin_flag or row.username == user.username):
        from models import User
        u = db.query(User).filter(User.username == row.username).first()
        if u:
            u.full_name = row.full_name or u.full_name
            u.phone = row.phone or ""
            u.email = row.email or ""
    audit(db, user, "UPDATE", "mn_teacher_profiles", item_id, f"Cập nhật GV {row.site_name} - {row.full_name}: {'; '.join(changes) or 'không đổi'}")
    db.commit()
    return {"ok": True}


@router.post("/teachers/{item_id}/photo")
async def upload_teacher_photo(
    item_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    import os
    import time
    from PIL import Image, ImageOps
    import media as media_store

    _check_mn_access(user)
    row = db.query(MnTeacherProfile).filter(MnTeacherProfile.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    admin_flag = is_admin(user)
    is_owner = bool(row.username and row.username == user.username)
    if not (admin_flag or is_owner):
        require(user, "edit")
    raw = await file.read()
    if not raw or len(raw) > 15 * 1024 * 1024:
        raise HTTPException(400, "Ảnh không hợp lệ hoặc vượt quá 15MB")
    if not media_store.is_readable_image(raw):
        raise HTTPException(400, "Tệp tải lên không phải là ảnh hợp lệ")
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
        im.thumbnail((400, 400))
    except Exception:
        raise HTTPException(400, "Không thể đọc tệp ảnh")
    av_dir = os.path.join(media_store.UPLOAD_DIR, "avatars")
    os.makedirs(av_dir, exist_ok=True)
    fname = f"mn_{row.id}_{int(time.time())}.jpg"
    im.save(os.path.join(av_dir, fname), format="JPEG", quality=86)
    old_p = getattr(row, "photo_url", None) or ""
    row.photo_url = f"/media/avatars/{fname}"
    row.updated_by = user.full_name
    row.updated_at = datetime.utcnow()
    if row.username and (admin_flag or row.username == user.username):
        from models import User
        u = db.query(User).filter(User.username == row.username).first()
        if u:
            u.avatar_url = row.photo_url
    audit(db, user, "UPDATE", "mn_teacher_profiles", row.id, f"Cập nhật ảnh GV {row.full_name}: '{old_p or 'trống'}' → '{row.photo_url}'")
    db.commit()
    return {"photo_url": row.photo_url}


@router.delete("/teachers/{item_id}")
def delete_teacher(item_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    _check_mn_access(user)
    require(user, "delete")
    row = db.query(MnTeacherProfile).filter(MnTeacherProfile.id == item_id).first()
    if not row:
        raise HTTPException(404, "Not found")
    _verify_school_access(db, user, row.school_id)
    db.delete(row)
    audit(db, user, "delete", "mn_teacher_profiles", item_id, f"Deleted teacher {item_id}")
    db.commit()
    return {"ok": True}


@router.get("/export-excel")
def export_mn_excel(
    lang: str = Query("vi"),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    _check_mn_access(user)
    require(user, "export")
    en = (lang or "vi").strip().lower().startswith("en")
    schools = _school_map(db, user)
    logs = _apply_school_scope(db.query(MnMilkLog), MnMilkLog, schools, None, user).order_by(MnMilkLog.log_date, MnMilkLog.id).all()
    allergies = _apply_school_scope(
        db.query(MnChildAllergy).filter(MnChildAllergy.is_active == True),  # noqa: E712
        MnChildAllergy, schools, None, user,
    ).order_by(MnChildAllergy.id).all()
    incidents = _apply_school_scope(db.query(MnIncident), MnIncident, schools, None, user).order_by(MnIncident.incident_date, MnIncident.id).all()
    gardens = _apply_school_scope(db.query(MnGardenLog), MnGardenLog, schools, None, user).order_by(MnGardenLog.log_date, MnGardenLog.id).all()
    teachers = _apply_school_scope(db.query(MnTeacherProfile), MnTeacherProfile, schools, None, user).order_by(MnTeacherProfile.id).all()

    wb = openpyxl.Workbook()
    wb.properties.creator = "Lộc Vũ Trung"
    wb.properties.lastModifiedBy = "Lộc Vũ Trung"

    hdr_fill = PatternFill("solid", fgColor="1B5E20")
    hdr_font = Font(name="Arial", size=10, bold=True, color="FFFFFF")
    thin = Border(*(Side(style="thin", color="D0D7DE"),) * 4)

    def _style_sheet(ws, headers):
        ws.append(headers)
        for c in ws[1]:
            c.fill = hdr_fill
            c.font = hdr_font
            c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            c.border = thin

    def _append_safe(ws, values):
        ws.append([_safe_excel(v) for v in values])

    # Sheet 1: Summary using live formulas
    ws0 = wb.active
    ws0.title = "01_TongHop_MamNon"
    _style_sheet(ws0, ["Summary Indicator", "Value", "Notes"] if en else ["Chỉ tiêu tổng hợp", "Giá trị", "Ghi chú"])
    n_logs = max(2, len(logs) + 1)
    n_all = max(2, len(allergies) + 1)
    n_inc = max(2, len(incidents) + 1)
    n_grd = max(2, len(gardens) + 1)
    n_tch = max(2, len(teachers) + 1)
    summary_rows = [
        (
            "Total nut-milk sessions (Form 01)" if en else "Tổng số buổi chế biến & uống sữa (Mẫu 01)",
            f"=COUNTA('02_SuaHat_Mau01'!A2:A{n_logs})" if logs else 0,
            "Count from Form 01 log" if en else "Đếm theo nhật ký Mẫu 01",
        ),
        (
            "Total cooking batches" if en else "Tổng số mẻ nấu",
            f"=SUM('02_SuaHat_Mau01'!F2:F{n_logs})" if logs else 0,
            "Sum of Batches" if en else "Tổng hợp cột Số mẻ nấu",
        ),
        (
            "Total nut-milk output (Liters)" if en else "Tổng sản lượng sữa thành phẩm (Lít)",
            f"=SUM('02_SuaHat_Mau01'!G2:G{n_logs})" if logs else 0,
            "Sum of Output (L)" if en else "Tổng hợp cột Thành phẩm (Lít)",
        ),
        (
            "Hygiene & quality passed sessions" if en else "Số buổi đạt cảm quan & vệ sinh",
            f"=COUNTIF('02_SuaHat_Mau01'!H2:H{n_logs},\"Đạt\")" if logs else 0,
            "Count of Passed status" if en else "Đếm trạng thái Đạt",
        ),
        (
            "Children drinking full portion (150 ml)" if en else "Tổng lượt trẻ uống hết (150 ml)",
            f"=SUM('02_SuaHat_Mau01'!J2:J{n_logs})" if logs else 0,
            "Sum of Drank Full" if en else "Tổng hợp cột Uống hết",
        ),
        (
            "Total leftover milk (Liters)" if en else "Tổng lượng sữa thừa (Lít)",
            f"=SUM('02_SuaHat_Mau01'!M2:M{n_logs})" if logs else 0,
            "Sum of Leftover" if en else "Tổng hợp cột Sữa thừa",
        ),
        (
            "Active allergy cases (Form 02 - P1)" if en else "Số trẻ có tiền sử dị ứng đang theo dõi (Mẫu 02 - P1)",
            f"=COUNTA('03_TreDiUng_Mau02'!A2:A{n_all})" if allergies else 0,
            "Active allergy registry" if en else "Danh sách trẻ đang theo dõi",
        ),
        (
            "Adverse incidents (Form 02 - P2)" if en else "Số sự cố phát sinh (Mẫu 02 - P2)",
            f"=COUNTA('04_NhatKySuCo_Mau02'!A2:A{n_inc})" if incidents else 0,
            "Incident log" if en else "Nhật ký sự cố bất lợi",
        ),
        (
            "Clean vegetable garden logs" if en else "Số nhật ký vườn rau sạch",
            f"=COUNTA('05_VuonRau_Sach'!A2:A{n_grd})" if gardens else 0,
            "Garden activity entries" if en else "Đếm nhật ký vườn rau",
        ),
        (
            "Total vegetable harvest (kg)" if en else "Tổng sản lượng rau thu hoạch (kg)",
            f"=SUM('05_VuonRau_Sach'!G2:G{n_grd})" if gardens else 0,
            "Sum of Harvest (kg)" if en else "Tổng hợp cột Thu hoạch (kg)",
        ),
        (
            "Vegetables supplied to school kitchen (kg)" if en else "Rau sạch cấp cho bếp ăn (kg)",
            f"=SUM('05_VuonRau_Sach'!H2:H{n_grd})" if gardens else 0,
            "Sum of Kitchen Supply (kg)" if en else "Tổng hợp cột Cấp bếp ăn (kg)",
        ),
        (
            "Teachers & school sites" if en else "Số giáo viên / điểm trường",
            f"=COUNTA('06_GiaoVien_DiemTruong'!A2:A{n_tch})" if teachers else 0,
            "Teacher profiles count" if en else "Tổng hồ sơ giáo viên điểm trường",
        ),
    ]
    for r in summary_rows:
        ws0.append(list(r))

    # Sheet 2: Form 01
    ws1 = wb.create_sheet("02_SuaHat_Mau01")
    _style_sheet(
        ws1,
        [
            "Date", "Kindergarten", "Site", "Formula", "Weighed Correctly",
            "Batches", "Output (L)", "Hygiene", "Children Present",
            "Drank Full (150ml)", "Drank Partial", "Refused", "Leftover (L)", "Recorded By", "Notes",
        ] if en else [
            "Ngày", "Trường Mầm non", "Điểm trường", "Mã CT", "Cân đúng định mức",
            "Số mẻ nấu", "Thành phẩm (Lít)", "Cảm quan & Vệ sinh", "Số trẻ có mặt",
            "Uống hết (150ml)", "Uống 1 phần", "Từ chối uống", "Sữa thừa (Lít)", "Người điền", "Ghi chú",
        ],
    )
    for r in logs:
        _append_safe(ws1, [
            r.log_date, schools[r.school_id].head_name if r.school_id in schools else "",
            r.site_name, r.formula_code, r.weighed_correctly, r.batches, r.output_liters,
            r.hygiene_ok, r.children_present, r.drank_full, r.drank_partial, r.refused,
            r.leftover_liters, r.recorded_by, r.notes,
        ])
    if logs:
        end_r = len(logs) + 1
        ws1.append([
            "TOTAL" if en else "TỔNG CỘNG", "", "", "", "",
            f"=SUM(F2:F{end_r})", f"=SUM(G2:G{end_r})", "", f"=SUM(I2:I{end_r})",
            f"=SUM(J2:J{end_r})", f"=SUM(K2:K{end_r})", f"=SUM(L2:L{end_r})",
            f"=SUM(M2:M{end_r})", "", "",
        ])

    # Sheet 3: Form 02 Part 1 (Active allergies only)
    ws2 = wb.create_sheet("03_TreDiUng_Mau02")
    _style_sheet(
        ws2,
        [
            "Child Name", "Kindergarten", "Site", "School Year", "Class / Age",
            "Allergens", "Formulas to Avoid", "Alternative Plan", "Teacher in Charge",
        ] if en else [
            "Họ và tên trẻ", "Trường Mầm non", "Điểm trường", "Năm học", "Lớp / Tuổi",
            "Thành phần gây dị ứng", "Mã CT cần tránh", "Biện pháp thay thế", "Giáo viên phụ trách",
        ],
    )
    for r in allergies:
        _append_safe(ws2, [
            r.child_name, schools[r.school_id].head_name if r.school_id in schools else "",
            r.site_name, r.school_year, r.class_age, r.allergens, r.avoid_formulas,
            r.alternative_plan, r.in_charge_teacher,
        ])

    # Sheet 4: Form 02 Part 2
    ws3 = wb.create_sheet("04_NhatKySuCo_Mau02")
    _style_sheet(
        ws3,
        [
            "Date", "Time", "Kindergarten", "Site", "Incident Group",
            "Related Formula", "Description", "Action Taken", "Outcome", "Reported By",
        ] if en else [
            "Ngày", "Giờ", "Trường Mầm non", "Điểm trường", "Nhóm sự cố",
            "Mã CT liên quan", "Diễn biến cụ thể", "Biện pháp xử trí", "Kết quả", "Người báo cáo",
        ],
    )
    for r in incidents:
        _append_safe(ws3, [
            r.incident_date, r.detected_time, schools[r.school_id].head_name if r.school_id in schools else "",
            r.site_name, r.incident_group, r.formula_code, r.description, r.action_taken,
            r.outcome, r.reported_by,
        ])

    # Sheet 5: Clean Vegetable Garden
    ws4 = wb.create_sheet("05_VuonRau_Sach")
    _style_sheet(
        ws4,
        [
            "Date", "Kindergarten", "Site", "Crop Type", "Area (m²)",
            "Activity Type", "Harvest (kg)", "Kitchen Supply (kg)", "Hygiene", "Teacher in Charge", "Notes",
        ] if en else [
            "Ngày", "Trường Mầm non", "Điểm trường", "Loại rau màu", "Diện tích (m²)",
            "Hoạt động", "Thu hoạch (kg)", "Cấp bếp ăn (kg)", "Vệ sinh vườn", "Giáo viên phụ trách", "Ghi chú",
        ],
    )
    for r in gardens:
        _append_safe(ws4, [
            r.log_date, schools[r.school_id].head_name if r.school_id in schools else "",
            r.site_name, r.crop_type, r.area_m2 or 0.0, r.activity_type,
            r.harvest_kg or 0.0, r.used_for_kitchen_kg or 0.0, r.hygiene_ok,
            r.teacher_in_charge, r.notes,
        ])
    if gardens:
        end_g = len(gardens) + 1
        ws4.append([
            "TOTAL" if en else "TỔNG CỘNG", "", "", "",
            f"=SUM(E2:E{end_g})", "", f"=SUM(G2:G{end_g})", f"=SUM(H2:H{end_g})", "", "", "",
        ])

    # Sheet 6: Teachers & Sites
    ws5 = wb.create_sheet("06_GiaoVien_DiemTruong")
    _style_sheet(
        ws5,
        [
            "Teacher Code", "Kindergarten", "Site", "Full Name", "Phone", "Email",
            "Class", "Total Children", "Ethnic Children", "Machines", "Garden Area (m²)",
            "Water / Electricity", "Allergy Notes", "Support Needs",
        ] if en else [
            "Mã GV", "Trường Mầm non", "Điểm trường", "Họ và tên", "Điện thoại", "Email",
            "Lớp phụ trách", "Tổng số trẻ", "Trẻ DTTS", "Số máy sữa", "Diện tích vườn (m²)",
            "Điện / Nước", "Ghi chú dị ứng", "Nhu cầu hỗ trợ",
        ],
    )
    for r in teachers:
        _append_safe(ws5, [
            r.teacher_code or "", schools[r.school_id].head_name if r.school_id in schools else "",
            r.site_name, r.full_name, r.phone, r.email, r.class_name,
            r.children_count if r.children_count is not None else 0,
            r.ethnic_children_count if r.ethnic_children_count is not None else 0,
            r.machine_count if r.machine_count is not None else 0,
            r.garden_area_m2 if r.garden_area_m2 is not None else 0.0,
            r.water_electric_status, r.allergy_notes, r.support_needs,
        ])
    if teachers:
        end_t = len(teachers) + 1
        ws5.append([
            "TOTAL" if en else "TỔNG CỘNG", "", "", "", "", "", "",
            f"=SUM(H2:H{end_t})", f"=SUM(I2:I{end_t})", f"=SUM(J2:J{end_t})", f"=SUM(K2:K{end_t})",
            "", "", "",
        ])

    for ws in wb.worksheets:
        for row in ws.iter_rows(min_row=2):
            for cell in row:
                cell.font = Font(name="Arial", size=10)
                cell.border = thin
                cell.alignment = Alignment(vertical="center")
        for col in ws.columns:
            max_len = max((len(str(c.value or "")) for c in col), default=10)
            ws.column_dimensions[col[0].column_letter].width = min(max(max_len + 3, 12), 42)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="PROPOOR_MamNon_Mau01_Mau02.xlsx"'},
    )
