# -*- coding: utf-8 -*-
import csv
import hashlib
import html as _html_escape
import io
import json
import os
import re
import secrets
import shutil
import tempfile
import threading
import time
import unicodedata
import urllib.request
import zipfile
from datetime import date, datetime, timedelta
from typing import Annotated, Optional, Literal

from fastapi import FastAPI, Depends, HTTPException, Header, Query, Request, UploadFile, File, Form
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, Response, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StringConstraints, field_validator
from starlette.background import BackgroundTask
from sqlalchemy import and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

import safety
from auth import (
    ACTIVE_TOKENS, DEFAULT_PASSWORD, MIN_PASSWORD, RESTRICTED_TOKENS, TOKEN_TTL_SECONDS,
    allowed_blocks_of, audit, check_scope, create_session, delete_session, get_client_ip,
    get_current_user, is_admin, is_read_only_role, lookup_session, password_problem, perms_of,
    require, require_block, require_commune, require_view, revoke_sessions, scope_commune,
    strict_passwords, token_from, unrestrict_session, user_custom_perms, user_payload,
)
from database import engine, Base, get_db, SessionLocal, ensure_schema, pending_changes
from integrity import apply_snapshot, claim, conflict, operation_id, remember, replayed, snapshot
from models import (
    Role, User, Commune, Village, Household, EmailOtp, FeedbackReport,
    LivelihoodModel, MonitoringRound, GisFeature, MediaAttachment, AuditLog, SupportPackage, RecordRevision
)
from seed_data import seed_database, fix_legacy_model_groups, import_field_households
from field_data import MODEL_GROUPS
from excel_export import build_households_workbook
from security import hash_password, verify_password, LoginThrottle
from geo import validate_geometry, line_length_m, ring_area_m2
import media as media_store
from routes_forms import router as forms_router, list_templates, form_dict, _visible_forms
from routes_propoor import router as propoor_router
from routes_mn import router as mn_router
from routes_operations import router as ops_router
from routes_ho_plans import router as ho_plans_router
from propoor_seed import seed_propoor_normalized

def ensure_review_permission(db: Session):
    """Roles created before form review existed gain the "approve" permission."""
    for role in db.query(Role).filter(Role.code.in_(("admin", "project_manager"))).all():
        perms = [p for p in role.permissions.split(",") if p]
        if "approve" not in perms:
            role.permissions = ",".join(perms + ["approve"])
    db.commit()


# Back up an existing database before touching its schema, then create tables, add late columns and seed
safety.backup_before_migration(engine, pending_changes(), media_store.UPLOAD_DIR)
Base.metadata.create_all(bind=engine)
ensure_schema()
with SessionLocal() as _db:
    seed_database(_db)
    fix_legacy_model_groups(_db)
    ensure_review_permission(_db)
    seed_propoor_normalized(_db)
    existing_tung = _db.query(User).filter(User.username == "nguyenthanhtung").first()
    if not existing_tung:
        adm_role = _db.query(Role).filter(Role.code == "admin").first()
        if adm_role:
            _db.add(User(
                username="nguyenthanhtung",
                password_hash=hash_password("mcnv2026"),
                full_name="Nguyễn Thanh Tùng (Điều phối viên dự án)",
                email="thanhtung@mcnv.vn",
                phone="",
                address="",
                avatar_url="",
                role_id=adm_role.id,
                assigned_commune="ALL",
                allowed_blocks="ALL",
                custom_permissions_json="",
                is_active=True,
                must_change_password=True,
            ))
            _db.commit()
    else:
        existing_tung.full_name = "Nguyễn Thanh Tùng (Điều phối viên dự án)"
        _db.commit()
    # Ensure MCNV Vietnam Director read-only role & leadership accounts (Pham Dung, Nguyen Thi Lan Phuong)
    dir_role = _db.query(Role).filter(Role.code == "director").first()
    if not dir_role:
        dir_role = Role(
            code="director",
            name_vi="Giám đốc MCNV Việt Nam (Chỉ xem toàn bộ)",
            name_en="MCNV Vietnam Director (Read-Only All)",
            description_vi="Quyền truy cập xem toàn bộ 04 chuyên đề, 02 xã, nhật ký, người dùng và xuất báo cáo; tuyệt đối không được thêm, sửa, xóa hoặc cập nhật.",
            description_en="Highest read-only & export access across all modules and communes; strictly no create, edit, update, or delete.",
            permissions="view,export,print,view_audit",
        )
        _db.add(dir_role)
        _db.flush()
    obs_role = _db.query(Role).filter(Role.code == "mcnv_observer").first()
    if not obs_role:
        obs_role = Role(
            code="mcnv_observer",
            name_vi="Cán bộ MCNV (Chỉ xem toàn bộ)",
            name_en="MCNV Staff (Read-Only All)",
            description_vi="Quyền truy cập xem toàn bộ 04 chuyên đề, 02 xã, nhật ký, người dùng và xuất báo cáo; tuyệt đối không được thêm, sửa, xóa hoặc cập nhật.",
            description_en="Highest read-only & export access across all modules and communes; strictly no create, edit, update, or delete.",
            permissions="view,export,print,view_audit",
        )
        _db.add(obs_role)
        _db.flush()
    mcnv_hn = "ỦY BAN Y TẾ HÀ LAN – VIỆT NAM (MCNV) • Phòng 204, Nhà E4b, Khu ngoại giao đoàn Trung Tự, số 6 Đặng Văn Ngữ, Phường Kim Liên, Tp. Hà Nội • ĐT CQ: 024 3835 9005"
    mcnv_qt = "ỦY BAN Y TẾ HÀ LAN – VIỆT NAM (MCNV) • Văn phòng Đông Hà, tỉnh Quảng Trị"
    for uname, fname, phone, email, addr, r_id in (
        ("phamdung", "Ông Phạm Dũng (Giám đốc MCNV Việt Nam)", "0914923242", "dung.pham@mcnv.vn", mcnv_hn, dir_role.id),
        ("lanphuong", "Nguyễn Thị Lan Phương (Quản lý tài chính)", "0916840098", "lanphuong@mcnv.vn", mcnv_qt, obs_role.id),
    ):
        existing_u = _db.query(User).filter(User.username == uname).first()
        if not existing_u:
            _db.add(User(
                username=uname,
                password_hash=hash_password("mcnv2026"),
                full_name=fname,
                email=email,
                phone=phone,
                address=addr,
                avatar_url="",
                role_id=r_id,
                assigned_commune="ALL",
                allowed_blocks="ALL",
                custom_permissions_json="",
                is_active=True,
                must_change_password=True,
            ))
        elif uname == "lanphuong":
            existing_u.full_name = "Nguyễn Thị Lan Phương (Quản lý tài chính)"
            existing_u.address = mcnv_qt
            existing_u.role_id = obs_role.id
    _db.commit()
safety.start_daily_backups(engine, media_store.UPLOAD_DIR)

_API_DOCS = os.getenv("MCNV_API_DOCS") == "1"
app = FastAPI(
    title="Pro Poor Project",
    description="Bilingual (VI/EN) Web Application for Pro Poor Project",
    version="2.0.0",
    docs_url="/docs" if _API_DOCS else None, redoc_url=None,
    openapi_url="/openapi.json" if _API_DOCS else None,
)

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
os.makedirs(STATIC_DIR, exist_ok=True)
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
app.include_router(forms_router)
app.include_router(propoor_router)
app.include_router(mn_router)
app.include_router(ops_router)
app.include_router(ho_plans_router)

LOGIN_THROTTLE = LoginThrottle(max_attempts=5, window_seconds=600, lockout_seconds=600)
OTP_THROTTLE = LoginThrottle(max_attempts=5, window_seconds=600, lockout_seconds=600)
MAX_OTP_VERIFY_ATTEMPTS = 5


# Everything runs from this server; only map tiles come from outside. An AI proxy must be allowed explicitly.
TILE_HOSTS = ("https://mt1.google.com https://server.arcgisonline.com "
              "https://*.basemaps.cartocdn.com https://*.tile.openstreetmap.org")


def content_security_policy() -> str:
    proxy = os.getenv("MCNV_AI_PROXY_ORIGIN", "").strip()
    connect = f"'self' {proxy}" if proxy else "'self'"
    return ("default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
            f"img-src 'self' data: blob: {TILE_HOSTS}; media-src 'self' blob:; connect-src {connect}; "
            "worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; "
            "frame-ancestors 'none'; form-action 'self'")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    is_doc_frame = request.url.path.startswith(("/media/docs/", "/media/ho_docs/"))
    response.headers["X-Frame-Options"] = "SAMEORIGIN" if is_doc_frame else "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(), payment=(), geolocation=(self)"
    csp = content_security_policy()
    if is_doc_frame:
        csp = csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'")
    response.headers["Content-Security-Policy"] = csp
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"  # personal data must not sit in browser caches
    is_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto", "") == "https"
    if is_https:
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
    return response


@app.exception_handler(IntegrityError)
async def duplicate_write(request: Request, exc: IntegrityError):
    """Differentiate FK constraint violations from duplicate/unique write conflicts."""
    msg = str(getattr(exc, "orig", exc)).lower()
    if "foreign key" in msg:
        return JSONResponse(status_code=409, content={"detail": {
            "code": "foreign_key",
            "message": "Không thể thực hiện vì còn dữ liệu liên quan tham chiếu tới bản ghi này / Referenced by related records",
        }})
    return JSONResponse(status_code=409, content={"detail": {
        "code": "duplicate", "message": "Dữ liệu vừa được lưu bởi yêu cầu khác, hãy tải lại / Saved by another request, reload"}})


DELAY_THRESHOLD = 70  # latest progress below this % counts as "delayed"
STATUSES = ("Đang triển khai", "Hoàn thành", "Tạm dừng")
TARGET_HOUSEHOLDS = 300
STAGES = ("cap_phat", "theo_doi_3m", "theo_doi_6m", "nghiem_thu")
HH_STATUSES = ("tot", "can_ho_tro", "rui_ro")
DISBURSEMENT_STATUSES = ("chua_giai_ngan", "da_giai_ngan_1", "hoan_thanh")
# values of LivelihoodModel.disbursement_status (stored as Vietnamese text since the first release)
LM_DISBURSEMENT = ("Chưa giải ngân", "Đã giải ngân một phần", "Đã giải ngân")
# Timestamps are stored as naive UTC; people read them in Vietnam (UTC+7, no daylight saving).
VN_OFFSET = timedelta(hours=7)
# Smart ID = highest sequence + 1, so allocation and insert must not interleave between requests.
# In-process lock: same single-process scope as ACTIVE_TOKENS.
SMART_ID_LOCK = threading.Lock()


def fmt_local(dt, fmt="%Y-%m-%d %H:%M"):
    return (dt + VN_OFFSET).strftime(fmt) if dt else None


def local_today() -> str:
    return fmt_local(datetime.utcnow(), "%Y-%m-%d")


# --- Pydantic Schemas ---
class LoginRequest(BaseModel):
    username: str
    password: str


# required free text: surrounding blanks are trimmed and an all-blank value is rejected
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Group = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Activity = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class SupportPackageCreate(BaseModel):
    funding_source: Name
    support_cash_vnd: float = Field(0, ge=0)
    support_inkind_desc: str = ""
    support_inkind_value_vnd: float = Field(0, ge=0)
    counterpart_vnd: float = Field(0, ge=0)
    disbursement_status: str = "chua_giai_ngan"
    disbursed_at: Optional[date] = None
    base_version: Optional[int] = None


class ArchiveRequest(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class PasswordCheck(BaseModel):
    password: str


class HouseholdCreate(BaseModel):
    model_type: Group  # livelihood model group, e.g. "Nuôi lợn" (see field_data.MODEL_GROUPS)
    target_group_code: str = "HO"
    village_code: str
    head_name: Name
    beneficiary_woman_name: Name
    is_woman_headed: bool = False
    ethnicity: Name = "Vân Kiều"
    poverty_status: Name = "Hộ nghèo"
    member_count: int = Field(4, ge=1, le=30)
    phone: str = ""
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lng: Optional[float] = Field(None, ge=-180, le=180)
    activity_name_vi: Activity
    activity_name_en: str = ""
    support_amount_vnd: int = Field(0, ge=0)  # approved budget; never invented
    counterpart_description: str = ""
    disbursement_status: str = "Chưa giải ngân"
    initial_support: Optional[SupportPackageCreate] = None  # saved in the same transaction as the household
    verified: bool = False
    key_person_name: str = ""
    key_person_phone: str = ""
    current_stage: str = "cap_phat"
    household_status: str = "tot"


class HouseholdUpdate(BaseModel):
    """smart_id, model_type and village are immutable (the Smart ID encodes them)."""
    target_group_code: Optional[str] = None
    head_name: Optional[Name] = None
    beneficiary_woman_name: Optional[Name] = None
    is_woman_headed: Optional[bool] = None
    ethnicity: Optional[Name] = None
    poverty_status: Optional[Name] = None
    member_count: Optional[int] = Field(None, ge=1, le=30)
    phone: Optional[str] = None
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lng: Optional[float] = Field(None, ge=-180, le=180)
    status: Optional[str] = None
    verified: Optional[bool] = None
    activity_name_vi: Optional[Activity] = None
    activity_name_en: Optional[str] = None
    support_amount_vnd: Optional[int] = Field(None, ge=0)
    counterpart_description: Optional[str] = None
    disbursement_status: Optional[str] = None
    key_person_name: Optional[str] = None
    key_person_phone: Optional[str] = None
    current_cycle: Optional[int] = Field(None, ge=1)
    current_stage: Optional[str] = None
    household_status: Optional[str] = None
    base_version: Optional[int] = None


GIS_CATEGORIES = (
    "interview_gps",
    "farm_plot",
    "livestock_zone",
    "water_infra",
    "access_road",
    "garden_school",
    "tht_production",
    "other",
)


class GisFeatureCreate(BaseModel):
    household_id: Optional[int] = None  # None or 0 -> Draft feature (assignable to household later)
    feature_type: Literal["Point", "Line", "Polygon"]
    geometry: dict
    label: str = Field("", max_length=150)
    category: str = Field("other", max_length=40)
    round_number: Optional[int] = Field(None, ge=1, le=20)
    survey_date: str = Field("", max_length=20)
    notes: str = Field("", max_length=2000)
    attributes: dict = Field(default_factory=dict)
    gps_accuracy_m: Optional[float] = Field(None, ge=0, le=50000)
    captured_offline: bool = False
    set_household_gps: bool = False


class GisFeatureUpdate(BaseModel):
    household_id: Optional[int] = None
    geometry: Optional[dict] = None
    label: Optional[str] = Field(None, max_length=150)
    category: Optional[str] = Field(None, max_length=40)
    round_number: Optional[int] = Field(None, ge=1, le=20)
    survey_date: Optional[str] = Field(None, max_length=20)
    notes: Optional[str] = Field(None, max_length=2000)
    attributes: Optional[dict] = None
    gps_accuracy_m: Optional[float] = Field(None, ge=0, le=50000)
    captured_offline: Optional[bool] = None
    set_household_gps: bool = False


class MonitoringRoundCreate(BaseModel):
    round_number: int = Field(ge=1, le=4)
    monitoring_date: str = Field(min_length=1, max_length=20)
    progress_percent: int = Field(ge=0, le=100)
    health_status: str = Field("Bình thường", max_length=80)
    risk_flag: bool = False
    notes: str = ""
    needs_support: str = ""
    difficulties: str = ""
    update_frequency: Literal["monthly", "quarterly"] = "monthly"
    field_officer_name: str = ""
    form_progress_pct: int = Field(0, ge=0, le=100)
    next_due_date: Optional[str] = None
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lng: Optional[float] = Field(None, ge=-180, le=180)
    base_version: Optional[int] = None  # 0 = "this visit does not exist yet"

    @field_validator("monitoring_date", "next_due_date")
    @classmethod
    def _real_date(cls, v, info):
        if not v and info.field_name == "next_due_date":
            return None
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
            raise ValueError("date must be YYYY-MM-DD")
        date.fromisoformat(v)  # raises ValueError for e.g. 2026-02-30
        return v


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=MIN_PASSWORD)


class UserUpdate(BaseModel):
    full_name: Optional[Name] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    role_code: Optional[str] = None
    assigned_commune: Optional[Literal["ALL", "HP", "HL"]] = None
    allowed_blocks: Optional[str] = None
    custom_permissions_json: Optional[str] = None
    is_active: Optional[bool] = None
    new_password: Optional[str] = Field(None, min_length=MIN_PASSWORD)


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=MIN_PASSWORD)
    full_name: str
    email: str = ""
    phone: str = ""
    address: str = ""
    role_code: str
    assigned_commune: Literal["ALL", "HP", "HL"] = "ALL"
    allowed_blocks: str = "ALL"
    custom_permissions_json: str = ""


# --- HTML Routes ---
def _serve(name: str, fallback: str) -> HTMLResponse:
    path = os.path.join(STATIC_DIR, name)
    if not os.path.exists(path):
        return HTMLResponse(fallback)
    with open(path, "r", encoding="utf-8") as f:
        return HTMLResponse(f.read(), headers={"Cache-Control": "no-cache"})


@app.api_route("/", methods=["GET", "HEAD"], response_class=HTMLResponse)
def serve_dashboard():
    return _serve("index.html", "<h1>MCNV PRO-POOR M&E</h1><p>UI initializing...</p>")


@app.get("/login", response_class=HTMLResponse)
def serve_login():
    return _serve("login.html", "<h1>Login</h1>")


@app.get("/sw.js", include_in_schema=False)
def service_worker():
    """Served from the root so it can cover every page; always revalidated so updates reach devices."""
    return FileResponse(os.path.join(STATIC_DIR, "sw.js"), media_type="application/javascript",
                        headers={"Cache-Control": "no-cache"})


def _set_session_cookie(response: Response, request: Request, token: str):
    is_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto", "") == "https"
    response.set_cookie(
        key="mcnv_session",
        value=token,
        httponly=True,
        secure=is_https,
        samesite="lax",
        max_age=TOKEN_TTL_SECONDS,
        path="/",
    )


def _require_media_token(request: Request, db: Session, require_view_perm: bool = True) -> User:
    tok = ""
    auth_hdr = request.headers.get("authorization", "")
    if auth_hdr.lower().startswith("bearer "):
        tok = auth_hdr[7:].strip()
    if not tok:
        tok = request.cookies.get("mcnv_session", "").strip()
    sess = lookup_session(db, tok)
    if not sess:
        raise HTTPException(status_code=401, detail="Authentication required")
    uid, _exp, is_restricted = sess
    if is_restricted:
        raise HTTPException(status_code=403, detail="password_change_required")
    user = db.query(User).filter(User.id == uid, User.is_active == True).first()  # noqa: E712
    if not user:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    if require_view_perm:
        require(user, "view")
    return user


# --- Auth API ---
@app.post("/api/auth/login")
def login(req: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    username = req.username.strip()
    throttle_key = f"{username}:{get_client_ip(request)}"
    wait = LOGIN_THROTTLE.blocked_seconds(throttle_key)
    if wait:
        raise HTTPException(status_code=429, detail=f"Too many failed attempts. Try again in {wait}s")

    user = db.query(User).filter(User.username == username).first()
    valid, needs_rehash = verify_password(req.password, user.password_hash) if user else (False, False)
    if not user or not valid:
        LOGIN_THROTTLE.register_failure(throttle_key)
        raise HTTPException(status_code=401, detail="Invalid username or password")
    LOGIN_THROTTLE.clear(throttle_key)
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")
    if needs_rehash:
        user.password_hash = hash_password(req.password)

    token = secrets.token_urlsafe(32)
    must_change = bool(strict_passwords() and (req.password == DEFAULT_PASSWORD or user.must_change_password))
    create_session(
        db,
        user.id,
        token,
        restricted=must_change,
        ip=get_client_ip(request),
        user_agent=(request.headers.get("user-agent") or "")[:200],
    )
    audit(db, user, "LOGIN", "users", user.id, f"User {user.username} logged in")
    db.commit()
    _set_session_cookie(response, request, token)
    return {"token": token, "user": user_payload(user, token)}


@app.get("/api/public-config")
def public_config():
    return {"demo": os.getenv("MCNV_DEMO") == "1"}


@app.get("/api/public/mn-schools")
def public_mn_schools(db: Session = Depends(get_db)):
    from routes_mn import HL_SITES, _school_map
    schools = _school_map(db)
    return {
        "schools": [{"id": s.id, "name": s.head_name} for s in schools.values()],
        "sites": ["Toàn trường / Cụm trường", "Điểm trường chính", *HL_SITES],
    }


@app.post("/api/auth/guest")
def guest_session():
    """Guest access is disabled: only provisioned accounts may sign in."""
    raise HTTPException(status_code=403, detail="Vui lòng đăng nhập bằng tài khoản được cấp quyền.")


@app.post("/api/auth/logout")
def logout(response: Response, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    token = token_from(authorization)
    delete_session(db, token)
    response.delete_cookie("mcnv_session", path="/")
    return {"status": "logged_out"}


@app.get("/api/auth/me")
def get_me(request: Request, response: Response, authorization: str = Header(...), user: User = Depends(get_current_user)):
    tok = token_from(authorization)
    if request.cookies.get("mcnv_session") != tok:
        _set_session_cookie(response, request, tok)
    return user_payload(user, tok)


def _confirm_password(user: User, password: str):
    key = f"password:{user.id}"
    wait = LOGIN_THROTTLE.blocked_seconds(key)
    if wait:
        raise HTTPException(status_code=429, detail=f"Too many failed attempts. Try again in {wait}s")
    if not verify_password(password, user.password_hash)[0]:
        LOGIN_THROTTLE.register_failure(key)
        raise HTTPException(status_code=400, detail="Mật khẩu hiện tại không đúng / Current password is wrong")
    LOGIN_THROTTLE.clear(key)


@app.post("/api/auth/verify-password")
def verify_own_password(req: PasswordCheck, user: User = Depends(get_current_user)):
    """Used before the device is allowed to keep an encrypted offline copy."""
    _confirm_password(user, req.password)
    return {"status": "ok"}


@app.post("/api/auth/change-password")
def change_password(req: PasswordChange, authorization: str = Header(...),
                    user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _confirm_password(user, req.current_password)
    problem = password_problem(req.new_password, user.username)
    if problem or req.new_password == req.current_password:
        raise HTTPException(status_code=400, detail=problem or "Mật khẩu mới phải khác mật khẩu cũ / Choose a different password")
    user.password_hash = hash_password(req.new_password)
    user.must_change_password = False
    audit(db, user, "UPDATE", "users", user.id, "Changed own password")
    db.commit()
    token = token_from(authorization)
    unrestrict_session(db, token)
    revoke_sessions(user.id, keep=token, db=db)  # sign out other devices
    return {"status": "changed"}


def _is_super_admin(user: User) -> bool:
    uname = (user.username or "").strip().lower()
    if uname in ("locvutrung", "nguyenthanhtung"):
        return True
    return bool(user.role and user.role.code == "admin")


def _diff_audit(changes: list) -> str:
    parts = []
    for label, old_v, new_v in changes:
        o_str = "trống" if old_v in (None, "") else str(old_v)
        n_str = "trống" if new_v in (None, "") else str(new_v)
        if o_str != n_str:
            parts.append(f"{label}: '{o_str}' → '{n_str}'")
    return "; ".join(parts)


class ProfileUpdateIn(BaseModel):
    full_name: str
    email: str = ""
    phone: str = ""
    address: str = ""


@app.put("/api/auth/profile")
def update_own_profile(
    req: ProfileUpdateIn,
    authorization: str = Header(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not req.full_name.strip():
        raise HTTPException(400, "Họ tên không được để trống")
    old_fn, old_em, old_ph = user.full_name, user.email or "", user.phone or ""
    old_addr = getattr(user, "address", None) or ""
    user.full_name = req.full_name.strip()
    user.email = req.email.strip()
    user.phone = req.phone.strip()
    user.address = req.address.strip()
    diff = _diff_audit([
        ("Họ tên", old_fn, user.full_name),
        ("Email", old_em, user.email),
        ("SĐT", old_ph, user.phone),
        ("Địa chỉ", old_addr, user.address),
    ])
    from models import MnTeacherProfile
    tp = db.query(MnTeacherProfile).filter(MnTeacherProfile.username == user.username).first()
    if tp:
        tp.full_name = user.full_name
        tp.email = user.email
        tp.phone = user.phone
        tp.updated_by = user.full_name
        tp.updated_at = datetime.utcnow()
        if diff:
            audit(db, user, "UPDATE", "mn_teacher_profiles", tp.id, f"Đồng bộ từ tài khoản {user.username}: {diff}")
    audit(db, user, "UPDATE", "users", user.id, f"Chính chủ cập nhật ({user.username}): {diff or 'không đổi'}")
    db.commit()
    return {"user": user_payload(user, token_from(authorization))}


@app.post("/api/auth/avatar")
async def upload_own_avatar(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from PIL import Image, ImageOps
    raw = await file.read()
    if not raw or len(raw) > 15 * 1024 * 1024:
        raise HTTPException(400, "Ảnh không hợp lệ hoặc vượt quá 15MB")
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
        im.thumbnail((400, 400))
    except Exception:
        raise HTTPException(400, "Không thể đọc tệp ảnh")
    av_dir = os.path.join(media_store.UPLOAD_DIR, "avatars")
    os.makedirs(av_dir, exist_ok=True)
    fname = f"u_{user.id}_{int(time.time())}.jpg"
    im.save(os.path.join(av_dir, fname), format="JPEG", quality=86)
    old_av = getattr(user, "avatar_url", None) or ""
    user.avatar_url = f"/media/avatars/{fname}"
    from models import MnTeacherProfile
    tp = db.query(MnTeacherProfile).filter(MnTeacherProfile.username == user.username).first()
    if tp:
        tp.photo_url = user.avatar_url
        tp.updated_by = user.full_name
        tp.updated_at = datetime.utcnow()
    audit(db, user, "UPDATE", "users", user.id, f"Chính chủ cập nhật ảnh đại diện ({user.username}): '{old_av or 'trống'}' → '{user.avatar_url}'")
    db.commit()
    return {"avatar_url": user.avatar_url}


@app.get("/media/avatars/{fname}")
def serve_user_avatar(fname: str, request: Request, db: Session = Depends(get_db)):
    _require_media_token(request, db, require_view_perm=False)
    safe = os.path.basename(fname)
    path = os.path.join(media_store.UPLOAD_DIR, "avatars", safe)
    if not os.path.isfile(path):
        raise HTTPException(404, "Avatar not found")
    return FileResponse(path, headers={"Cache-Control": "private, max-age=3600"})


# --- Email OTP: Registration & Password Recovery via propoorqt@gmail.com ---
def _send_email_smtp(to_email: str, subject: str, html_body: str, text_body: str = ""):
    import smtplib
    from email.message import EmailMessage
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_pass = os.getenv("SMTP_PASS", "").strip()
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_from = os.getenv("SMTP_FROM", smtp_user).strip()
    if not smtp_user or not smtp_pass:
        raise HTTPException(503, "Hệ thống chưa cấu hình máy chủ gửi email (SMTP).")
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = smtp_from
    msg["To"] = to_email
    msg.set_content(text_body or re.sub(r"<[^>]+>", "", html_body))
    msg.add_alternative(html_body, subtype="html")
    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as s:
        s.starttls()
        s.login(smtp_user, smtp_pass)
        s.send_message(msg)


def _otp_hash(code: str, email: str) -> str:
    import hashlib
    return hashlib.sha256(f"{email.lower().strip()}:{code.strip()}".encode("utf-8")).hexdigest()


class RegisterRequestIn(BaseModel):
    username: str
    full_name: str
    email: str
    phone: str = ""
    password: str
    requested_commune: str = "ALL"
    requested_block: str = "ALL"
    school_id: Optional[int] = None
    site_name: str = ""


class RegisterVerifyIn(BaseModel):
    email: str
    code: str


class ForgotPasswordIn(BaseModel):
    identifier: str


class ResetPasswordIn(BaseModel):
    identifier: str
    code: str
    new_password: str


@app.post("/api/auth/register/request")
def register_request(req: RegisterRequestIn, request: Request, db: Session = Depends(get_db)):
    uname = req.username.strip().lower()
    email = req.email.strip().lower()
    if not re.match(r"^[a-z0-9_.-]{3,32}$", uname):
        raise HTTPException(400, "Tên đăng nhập 3-32 ký tự (chữ thường, số, _, ., -)")
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(400, "Địa chỉ email không hợp lệ")
    prob = password_problem(req.password, uname)
    if prob:
        raise HTTPException(400, prob)
    if db.query(User).filter(User.username == uname).first():
        raise HTTPException(400, "Tên đăng nhập đã tồn tại")
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(400, "Email này đã được đăng ký tài khoản")

    client_ip = get_client_ip(request)
    t_key = f"reg:{client_ip}"
    wait = OTP_THROTTLE.blocked_seconds(t_key)
    if wait:
        raise HTTPException(429, f"Thử lại sau {wait} giây / Try again in {wait}s")
    OTP_THROTTLE.register_failure(t_key)

    code = f"{secrets.randbelow(900000) + 100000}"
    safe_full_name = _html_escape.escape(req.full_name.strip())
    payload = {
        "username": uname,
        "full_name": req.full_name.strip(),
        "email": email,
        "phone": req.phone.strip(),
        "password_hash": hash_password(req.password),
        "requested_commune": req.requested_commune if req.requested_commune in ("HP", "HL", "ALL") else "ALL",
        "requested_block": req.requested_block if req.requested_block in ("HO", "THT", "NT", "MN", "ALL") else "ALL",
        "school_id": req.school_id,
        "site_name": req.site_name.strip(),
    }
    db.add(EmailOtp(
        purpose="register",
        username=uname,
        email=email,
        code_hash=_otp_hash(code, email),
        payload_json=json.dumps(payload, ensure_ascii=False),
        expires_at=datetime.utcnow() + timedelta(minutes=10),
        failed_attempts=0,
    ))
    db.commit()

    _send_email_smtp(
        email,
        "[PRO-POOR MCNV] Mã xác thực đăng ký tài khoản",
        f"""<div style="font-family:Arial,sans-serif;max-width:520px;line-height:1.6;">
        <h3 style="color:#1B5E20;">Xác thực đăng ký tài khoản PRO-POOR MCNV</h3>
        <p>Xin chào <b>{safe_full_name}</b>,</p>
        <p>Mã OTP xác thực đăng ký tài khoản <code>{_html_escape.escape(uname)}</code> của bạn là:</p>
        <div style="font-size:26px;font-weight:bold;letter-spacing:4px;color:#1B5E20;background:#F0FDF4;padding:12px 18px;border-radius:8px;display:inline-block;">{code}</div>
        <p>Mã có hiệu lực trong <b>10 phút</b>. Sau khi xác thực, tài khoản sẽ được gửi tới Quản trị viên phê duyệt trước khi đăng nhập.</p>
        </div>""",
    )
    return {"status": "otp_sent", "message": "Đã gửi mã OTP 6 số về Gmail của bạn."}


@app.post("/api/auth/register/verify")
def register_verify(req: RegisterVerifyIn, request: Request, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    v_key = f"reg_verify:{email}:{get_client_ip(request)}"
    wait = OTP_THROTTLE.blocked_seconds(v_key)
    if wait:
        raise HTTPException(429, f"Thử lại sau {wait} giây / Try again in {wait}s")

    h = _otp_hash(req.code, email)
    otp = (
        db.query(EmailOtp)
        .filter(EmailOtp.purpose == "register", EmailOtp.email == email, EmailOtp.used_at.is_(None))
        .order_by(EmailOtp.id.desc())
        .first()
    )
    if not otp or otp.expires_at < datetime.utcnow():
        OTP_THROTTLE.register_failure(v_key)
        raise HTTPException(400, "Mã OTP không đúng hoặc đã hết hạn")
    if (otp.failed_attempts or 0) >= MAX_OTP_VERIFY_ATTEMPTS:
        raise HTTPException(429, "Mã OTP đã bị khóa do nhập sai quá nhiều lần. Vui lòng yêu cầu mã mới.")
    if not secrets.compare_digest(otp.code_hash, h):
        otp.failed_attempts = (otp.failed_attempts or 0) + 1
        if otp.failed_attempts >= MAX_OTP_VERIFY_ATTEMPTS:
            otp.used_at = datetime.utcnow()
        db.commit()
        OTP_THROTTLE.register_failure(v_key)
        raise HTTPException(400, "Mã OTP không đúng hoặc đã hết hạn")
    OTP_THROTTLE.clear(v_key)

    data = json.loads(otp.payload_json or "{}")
    if db.query(User).filter(User.username == data.get("username")).first():
        raise HTTPException(400, "Tên đăng nhập đã được đăng ký")

    role = db.query(Role).filter(Role.code == "field_officer").first() or db.query(Role).first()
    u = User(
        username=data["username"],
        password_hash=data["password_hash"],
        full_name=data["full_name"],
        email=email,
        phone=data.get("phone", ""),
        role_id=role.id,
        assigned_commune=data.get("requested_commune", "ALL"),
        allowed_blocks=data.get("requested_block", "ALL"),
        is_active=False,  # Pending admin approval
        must_change_password=False,
    )
    db.add(u)
    if u.allowed_blocks == "MN" and data.get("school_id"):
        from models import MnTeacherProfile
        from routes_mn import _next_teacher_code
        if not db.query(MnTeacherProfile).filter(MnTeacherProfile.username == u.username).first():
            db.add(MnTeacherProfile(
                school_id=int(data["school_id"]),
                site_name=data.get("site_name") or "Toàn trường / Cụm trường",
                teacher_code=_next_teacher_code(db),
                username=u.username,
                full_name=u.full_name,
                phone=u.phone,
                email=u.email,
                updated_by=u.full_name,
            ))
    otp.used_at = datetime.utcnow()
    db.commit()

    approvers = ["thanhtung@mcnv.vn", "locvutrung@gmail.com"]
    for admin_email in approvers:
        try:
            _send_email_smtp(
                admin_email,
                f"[PRO-POOR] Tài khoản mới chờ duyệt: {u.username}",
                f"""<div style="font-family:Arial,sans-serif;line-height:1.6;">
                <h3 style="color:#1B5E20;">Yêu cầu duyệt tài khoản mới trên propoorqt.vn</h3>
                <ul>
                  <li><b>Họ tên:</b> {_html_escape.escape(u.full_name or '')}</li>
                  <li><b>Tên đăng nhập:</b> {_html_escape.escape(u.username)}</li>
                  <li><b>Email:</b> {_html_escape.escape(u.email or '')}</li>
                  <li><b>SĐT:</b> {_html_escape.escape(u.phone or '—')}</li>
                  <li><b>Phạm vi đề nghị:</b> Xã {_html_escape.escape(u.assigned_commune or '')} | Khối {_html_escape.escape(u.allowed_blocks or '')}</li>
                </ul>
                <p>Vui lòng đăng nhập <b>https://propoorqt.vn/</b> → mục <b>Người dùng &amp; Phân quyền</b> để bấm <b>Duyệt kích hoạt</b>.</p>
                </div>""",
            )
        except Exception:
            pass
    return {"status": "pending_approval", "message": "Đã xác thực email! Yêu cầu tạo tài khoản đã được gửi tới Quản trị viên phê duyệt."}


@app.post("/api/auth/forgot-password")
def forgot_password(req: ForgotPasswordIn, request: Request, db: Session = Depends(get_db)):
    ident = req.identifier.strip().lower()
    if not ident:
        raise HTTPException(400, "Vui lòng nhập Tên đăng nhập hoặc Gmail")
    f_key = f"forgot:{get_client_ip(request)}:{ident[:40]}"
    wait = OTP_THROTTLE.blocked_seconds(f_key)
    if wait:
        raise HTTPException(429, f"Thử lại sau {wait} giây / Try again in {wait}s")
    OTP_THROTTLE.register_failure(f_key)

    user = db.query(User).filter(User.username == ident).first() or db.query(User).filter(User.email == ident).first()
    if user and user.email and user.is_active:
        code = f"{secrets.randbelow(900000) + 100000}"
        db.add(EmailOtp(
            purpose="reset",
            username=user.username,
            email=user.email.lower(),
            code_hash=_otp_hash(code, user.email),
            expires_at=datetime.utcnow() + timedelta(minutes=10),
            failed_attempts=0,
        ))
        db.commit()
        _send_email_smtp(
            user.email,
            "[PRO-POOR MCNV] Mã OTP khôi phục mật khẩu",
            f"""<div style="font-family:Arial,sans-serif;max-width:520px;line-height:1.6;">
            <h3 style="color:#1B5E20;">Khôi phục mật khẩu PRO-POOR MCNV</h3>
            <p>Xin chào <b>{_html_escape.escape(user.full_name or '')}</b> (tài khoản <code>{_html_escape.escape(user.username)}</code>),</p>
            <p>Mã OTP khôi phục mật khẩu của bạn là:</p>
            <div style="font-size:26px;font-weight:bold;letter-spacing:4px;color:#1B5E20;background:#F0FDF4;padding:12px 18px;border-radius:8px;display:inline-block;">{code}</div>
            <p>Mã có hiệu lực trong <b>10 phút</b>. Nếu không phải bạn yêu cầu, vui lòng bỏ qua email này.</p>
            </div>""",
        )
    return {"status": "ok", "message": "Nếu tài khoản hợp lệ và có Gmail, mã OTP khôi phục đã được gửi."}


@app.post("/api/auth/reset-password")
def reset_password(req: ResetPasswordIn, request: Request, db: Session = Depends(get_db)):
    ident = req.identifier.strip().lower()
    r_key = f"reset:{get_client_ip(request)}:{ident[:40]}"
    wait = OTP_THROTTLE.blocked_seconds(r_key)
    if wait:
        raise HTTPException(429, f"Thử lại sau {wait} giây / Try again in {wait}s")

    user = db.query(User).filter(User.username == ident).first() or db.query(User).filter(User.email == ident).first()
    if not user or not user.email:
        OTP_THROTTLE.register_failure(r_key)
        raise HTTPException(400, "Thông tin tài khoản hoặc mã OTP không hợp lệ")
    prob = password_problem(req.new_password, user.username)
    if prob:
        raise HTTPException(400, prob)
    h = _otp_hash(req.code, user.email)
    otp = (
        db.query(EmailOtp)
        .filter(
            EmailOtp.purpose == "reset",
            EmailOtp.username == user.username,
            EmailOtp.email == user.email.lower(),
            EmailOtp.used_at.is_(None),
        )
        .order_by(EmailOtp.id.desc())
        .first()
    )
    if not otp or otp.expires_at < datetime.utcnow():
        OTP_THROTTLE.register_failure(r_key)
        raise HTTPException(400, "Mã OTP không đúng hoặc đã hết hạn")
    if (otp.failed_attempts or 0) >= MAX_OTP_VERIFY_ATTEMPTS:
        raise HTTPException(429, "Mã OTP đã bị khóa do nhập sai quá nhiều lần. Vui lòng yêu cầu mã mới.")
    if not secrets.compare_digest(otp.code_hash, h):
        otp.failed_attempts = (otp.failed_attempts or 0) + 1
        if otp.failed_attempts >= MAX_OTP_VERIFY_ATTEMPTS:
            otp.used_at = datetime.utcnow()
        db.commit()
        OTP_THROTTLE.register_failure(r_key)
        raise HTTPException(400, "Mã OTP không đúng hoặc đã hết hạn")
    OTP_THROTTLE.clear(r_key)

    user.password_hash = hash_password(req.new_password)
    user.must_change_password = False
    otp.used_at = datetime.utcnow()
    audit(db, user, "UPDATE", "users", user.id, "Reset password via email OTP")
    db.commit()
    revoke_sessions(user.id)
    return {"status": "reset_ok", "message": "Khôi phục mật khẩu thành công! Bạn có thể đăng nhập ngay."}


def _current_web_version(default: int = 164) -> int:
    sw_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "sw.js")
    try:
        with open(sw_path, "r", encoding="utf-8") as f:
            m = re.search(r"mcnv-shell-v(\d+)", f.read())
            if m:
                return int(m.group(1))
    except Exception:
        pass
    return default


@app.get("/api/app/version.json")
def android_app_version():
    apk_dir = os.path.join(media_store.UPLOAD_DIR, "apk")
    meta_path = os.path.join(apk_dir, "version.json")
    web_ver = _current_web_version(164)
    apk_path = os.path.join(apk_dir, "propoor-latest.apk")
    data = {
        "versionCode": 137,
        "versionName": "1.3.7",
        "webVersion": web_ver,
        "apkUrl": "https://propoorqt.vn/downloads/propoor-latest.apk",
        "changelog": "Có bản cập nhật mới",
        "available": os.path.isfile(apk_path),
        "sha256": "",
    }
    if os.path.isfile(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                loaded = json.load(f)
                data.update(loaded)
                data["webVersion"] = web_ver
        except Exception:
            pass
    # Always keep public update notice concise without leaking change details
    data["changelog"] = "Có bản cập nhật mới"
    data["changelog_vi"] = "Có bản cập nhật mới"
    data["changelog_en"] = "New update available"
    data.pop("releaseNotes", None)
    if os.path.isfile(apk_path) and not data.get("sha256"):
        try:
            h = hashlib.sha256()
            with open(apk_path, "rb") as af:
                for chunk in iter(lambda: af.read(65536), b""):
                    h.update(chunk)
            data["sha256"] = h.hexdigest()
        except Exception:
            pass
    return data


_TEMP_DL_DIR = os.path.join(tempfile.gettempdir(), "propoor_dl_tmp")
_TEMP_DL_TTL_SEC = 180
_TEMP_DL_ALLOWED_EXTS = (".xlsx", ".csv", ".kml", ".geojson", ".json", ".zip", ".docx", ".pdf")


def _cleanup_temp_downloads():
    if not os.path.isdir(_TEMP_DL_DIR):
        return
    now = time.time()
    try:
        for fn in os.listdir(_TEMP_DL_DIR):
            p = os.path.join(_TEMP_DL_DIR, fn)
            try:
                if os.path.isfile(p) and (now - os.path.getmtime(p)) > (_TEMP_DL_TTL_SEC + 30):
                    os.remove(p)
            except OSError:
                pass
    except OSError:
        pass


@app.post("/api/downloads/temp")
async def create_temp_download(
    request: Request,
    filename: str = Query("export.xlsx", max_length=160),
    user: User = Depends(get_current_user),
):
    """Store an authenticated export blob briefly so Android APK WebView can download via real HTTPS URL."""
    _cleanup_temp_downloads()
    raw = await request.body()
    if not raw or len(raw) > 25 * 1024 * 1024:
        raise HTTPException(400, "Tệp xuất trống hoặc vượt quá 25MB")
    base = re.sub(r"[^A-Za-z0-9._-]+", "_", os.path.basename(filename or "export.xlsx")).strip("._") or "export.xlsx"
    if not base.lower().endswith(_TEMP_DL_ALLOWED_EXTS):
        base += ".xlsx"
    ext = os.path.splitext(base)[1].lower()
    mime_map = {
        ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ".csv": "text/csv; charset=utf-8",
        ".kml": "application/vnd.google-earth.kml+xml; charset=utf-8",
        ".geojson": "application/geo+json; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".zip": "application/zip",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".pdf": "application/pdf",
    }
    media_type = mime_map.get(ext, "application/octet-stream")
    os.makedirs(_TEMP_DL_DIR, exist_ok=True)
    tok = secrets.token_urlsafe(32)
    data_path = os.path.join(_TEMP_DL_DIR, f"{tok}.bin")
    meta_path = os.path.join(_TEMP_DL_DIR, f"{tok}.json")
    with open(data_path, "wb") as f:
        f.write(raw)
    with open(meta_path, "w", encoding="utf-8") as mf:
        json.dump({"filename": base, "media_type": media_type, "exp": time.time() + _TEMP_DL_TTL_SEC}, mf)
    return {"url": f"/api/downloads/temp/{tok}/{base}", "filename": base}


@app.api_route("/api/downloads/temp/{tok}/{fname}", methods=["GET", "HEAD"])
def fetch_temp_download(tok: str, fname: str):
    if not re.fullmatch(r"[A-Za-z0-9_-]{24,80}", tok or ""):
        raise HTTPException(404, "Download link invalid")
    meta_path = os.path.join(_TEMP_DL_DIR, f"{tok}.json")
    data_path = os.path.join(_TEMP_DL_DIR, f"{tok}.bin")
    if not (os.path.isfile(meta_path) and os.path.isfile(data_path)):
        raise HTTPException(404, "Download link expired")
    try:
        meta = json.load(open(meta_path, "r", encoding="utf-8"))
    except Exception:
        raise HTTPException(404, "Download link expired")
    if time.time() > float(meta.get("exp") or 0):
        raise HTTPException(410, "Download link expired")
    safe_name = meta.get("filename") or "export.xlsx"
    media_type = meta.get("media_type") or "application/octet-stream"
    return FileResponse(
        data_path,
        media_type=media_type,
        filename=safe_name,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@app.api_route("/downloads/{fname}", methods=["GET", "HEAD"])
def download_apk_file(fname: str):
    safe = os.path.basename(fname)
    if safe == "PRO-POOR.url":
        body = "[InternetShortcut]\r\nURL=https://propoorqt.vn/\r\nIconIndex=0\r\n"
        return Response(
            content=body,
            media_type="application/octet-stream",
            headers={"Content-Disposition": 'attachment; filename="PRO-POOR.url"', "Cache-Control": "no-cache"},
        )
    if safe == "PRO-POOR.webloc":
        body = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>URL</key><string>https://propoorqt.vn/</string></dict></plist>\n'
        return Response(
            content=body,
            media_type="application/octet-stream",
            headers={"Content-Disposition": 'attachment; filename="PRO-POOR.webloc"', "Cache-Control": "no-cache"},
        )
    if not safe.lower().endswith(".apk"):
        raise HTTPException(404, "File not found")
    path = os.path.join(media_store.UPLOAD_DIR, "apk", safe)
    if not os.path.isfile(path):
        raise HTTPException(404, "APK not found")
    return FileResponse(
        path,
        media_type="application/vnd.android.package-archive",
        headers={"Content-Disposition": f'attachment; filename="{safe}"', "Cache-Control": "no-cache"},
    )


# --- Household serialisation ---
def _latest_round(h: Household):
    rounds = sorted(h.monitoring_rounds, key=lambda r: r.round_number)
    return rounds, (rounds[-1] if rounds else None)


def household_dict(h: Household) -> dict:
    lm = h.livelihood_models[0] if h.livelihood_models else None
    rounds, last = _latest_round(h)
    progress = last.progress_percent if last else 0
    return {
        "id": h.id,
        "version": h.version,
        "smart_id": h.smart_id,
        "target_group_code": h.target_group_code or "HO",
        "cha_id": h.cha_id or h.smart_id,
        "model_type": h.model_type,
        "archived_at": fmt_local(h.archived_at),
        "archive_reason": h.archive_reason or "",
        # money actually handed over (support packages), kept apart from the approved budget
        "delivered_vnd": int(round(sum((p.support_cash_vnd or 0) + (p.support_inkind_value_vnd or 0) for p in h.support_packages))),
        "counterpart_total_vnd": int(round(sum(p.counterpart_vnd or 0 for p in h.support_packages))),
        "counterpart_vnd": int(round(sum(p.counterpart_vnd or 0 for p in h.support_packages))),
        "total_invest_vnd": int(round((lm.support_amount_vnd if lm else 0) + sum(p.counterpart_vnd or 0 for p in h.support_packages))),
        "commune_code": h.village.commune.code,
        "commune_vi": h.village.commune.name_vi,
        "commune_en": h.village.commune.name_en,
        "village_code": h.village.code,
        "village_vi": h.village.name_vi,
        "village_en": h.village.name_en,
        "head_name": h.head_name,
        "beneficiary_woman_name": h.beneficiary_woman_name,
        "is_woman_headed": bool(h.is_woman_headed),
        "ethnicity": h.ethnicity,
        "poverty_status": h.poverty_status,
        "member_count": h.member_count,
        "phone": h.phone,
        "photo_url": getattr(h, "photo_url", None) or "",
        "lat": h.lat,
        "lng": h.lng,
        "activity_vi": lm.activity_name_vi if lm else "",
        "activity_en": lm.activity_name_en if lm else "",
        "support_amount_vnd": lm.support_amount_vnd if lm else 0,
        "counterpart_description": (lm.counterpart_description or "") if lm else "",
        "disbursement_status": (lm.disbursement_status or "") if lm else "",
        "status": h.status,
        "verified": bool(h.verified),
        "key_person_name": h.key_person_name or "",
        "key_person_phone": h.key_person_phone or "",
        "current_cycle": h.current_cycle,
        "current_stage": h.current_stage,
        "household_status": h.household_status,
        "last_updated_at": fmt_local(h.last_updated_at),
        # M&E summary (from the latest monitoring round)
        "rounds_done": len(rounds),
        "monitored": bool(rounds),
        "last_round_date": last.monitoring_date if last else None,
        "progress": progress,
        "health_status": last.health_status if last else "",
        "needs_support": last.needs_support if last else "",
        "risk_flag": bool(last.risk_flag) if last else False,
        "delayed": bool(last) and progress < DELAY_THRESHOLD,
        "address": f"{h.village.name_vi}, {h.village.commune.name_vi}",
        "next_due_date": last.next_due_date if last else None,
        "overdue": bool(last and last.next_due_date) and last.next_due_date < local_today(),
    }


def _household_query(db: Session):
    return (
        db.query(Household).join(Village).join(Commune)
        .options(
            selectinload(Household.village).selectinload(Village.commune),
            selectinload(Household.livelihood_models),
            selectinload(Household.monitoring_rounds),
            selectinload(Household.support_packages),
        )
        .order_by(Household.smart_id)
    )


def scoped_households(user: User, db: Session, search=None, commune=None, model_type=None,
                       current_stage=None, household_status=None, funding_source=None, archived=False):
    q = _household_query(db).filter(Household.archived_at.isnot(None) if archived else Household.archived_at.is_(None))
    sc = scope_commune(user)
    if sc:
        q = q.filter(Commune.code == sc)
    elif commune and commune != "ALL":
        q = q.filter(Commune.code == commune)
    blks = allowed_blocks_of(user)
    if blks:
        q = q.filter(Household.target_group_code.in_(list(blks)))
    if model_type and model_type != "ALL":
        q = q.filter(Household.model_type == model_type)
    if current_stage and current_stage != "ALL":
        q = q.filter(Household.current_stage == current_stage)
    if household_status and household_status != "ALL":
        q = q.filter(Household.household_status == household_status)
    if funding_source and funding_source != "ALL":
        q = q.filter(Household.support_packages.any(SupportPackage.funding_source == funding_source))
    rows = q.all()
    if search:
        s = search.lower().strip()
        rows = [
            h for h in rows
            if s in h.smart_id.lower() or s in h.head_name.lower()
            or s in h.beneficiary_woman_name.lower() or s in h.village.name_vi.lower()
            or s in (h.key_person_name or "").lower() or s in (h.key_person_phone or "")
        ]
    return rows


def get_household_or_404(db: Session, hh_id: int) -> Household:
    h = _household_query(db).filter(Household.id == hh_id).first()
    if not h:
        raise HTTPException(status_code=404, detail="Household not found")
    return h


def accessible_household(db: Session, user: User, hh_id: int, write: bool = False) -> Household:
    """The household, if this user may see it. Archived records are read-only and administrator-only."""
    h = get_household_or_404(db, hh_id)
    check_scope(user, h)
    if h.archived_at:
        if "delete" not in perms_of(user):
            raise HTTPException(status_code=404, detail="Household not found")
        if write:
            raise HTTPException(status_code=409, detail="Hộ đã lưu trữ, hãy khôi phục trước khi sửa / Restore the archived household first")
    return h


# --- Meta (communes / villages for forms and filters) ---
@app.get("/api/meta")
def meta(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sc = scope_commune(user)
    communes = db.query(Commune).order_by(Commune.id).all()
    out_c, out_v = [], []
    for c in communes:
        if sc and c.code != sc:
            continue
        out_c.append({"code": c.code, "name_vi": c.name_vi, "name_en": c.name_en})
        for v in sorted(c.villages, key=lambda x: x.id):
            out_v.append({"code": v.code, "commune_code": c.code,
                          "name_vi": v.name_vi, "name_en": v.name_en})

    # the catalog plus any group already used in the data (covers legacy rows and ad-hoc additions)
    used_groups = {g for (g,) in db.query(Household.model_type).distinct().all()}
    model_groups = sorted(used_groups | set(MODEL_GROUPS))

    return {"communes": out_c, "villages": out_v, "statuses": list(STATUSES), "model_groups": model_groups,
            "target_households": TARGET_HOUSEHOLDS, "delay_threshold": DELAY_THRESHOLD}


# --- Dashboard KPI & Charts API ---
@app.get("/api/dashboard/summary")
def dashboard_summary(
    target_group_code: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "view", "view_summary")
    import json, re
    from models import CooperativeTeam, HouseholdMember
    all_rows = scoped_households(user, db)
    sc_tht = scope_commune(user)
    tht_q = db.query(CooperativeTeam)
    if sc_tht:
        tht_q = tht_q.filter(CooperativeTeam.commune_code == sc_tht)
    tht_teams = tht_q.all()
    tht_hh_total = 0
    for tm in tht_teams:
        try:
            m_ids = json.loads(tm.member_households_json or "[]")
        except Exception:
            m_ids = []
        if not m_ids:
            continue
        mems = db.query(HouseholdMember).filter(HouseholdMember.household_id.in_(m_ids)).all()
        if mems:
            grp_keys = set()
            for idx_m, m in enumerate(mems):
                mt = re.search(r"(Hộ\s*\d+)", m.relation or "", re.IGNORECASE)
                grp_keys.add(mt.group(1).lower() if mt else f"m_{m.id or idx_m}")
            tht_hh_total += len(grp_keys)
        else:
            tht_hh_total += len(m_ids)
    block_counts = {
        "HO": sum(1 for r in all_rows if (r.target_group_code or "HO") == "HO"),
        "THT": max(
            sum(1 for r in all_rows if (r.target_group_code or "HO") == "THT"),
            len(tht_teams),
        ),
        "THT_households": tht_hh_total,
        "NT": sum(1 for r in all_rows if (r.target_group_code or "HO") == "NT"),
        "MN": sum(1 for r in all_rows if (r.target_group_code or "HO") == "MN"),
    }
    if target_group_code and target_group_code != "ALL":
        rows = [h for h in all_rows if (h.target_group_code or "HO") == target_group_code]
    else:
        # Exclude kindergartens (MN) from household KPIs so schools are never counted as individual households.
        rows = [h for h in all_rows if (h.target_group_code or "HO") != "MN"]
    items = [household_dict(h) for h in rows]
    total = len(items)
    woman_headed = sum(1 for h in items if h["is_woman_headed"])
    total_budget = sum(h["support_amount_vnd"] for h in items)
    total_delivered = sum(h["delivered_vnd"] for h in items)
    total_counterpart = sum(h["counterpart_vnd"] for h in items)
    total_invest = total_budget + total_counterpart

    model_counts = {}  # dynamic livelihood model groups, e.g. "Nuôi lợn" — no longer a fixed H/T/N set
    status_counts = {}
    commune_counts = {}
    for h in items:
        model_counts[h["model_type"]] = model_counts.get(h["model_type"], 0) + 1
        status_counts[h["status"]] = status_counts.get(h["status"], 0) + 1
        commune_counts[h["commune_code"]] = commune_counts.get(h["commune_code"], 0) + 1

    sc = scope_commune(user)
    village_stats = []
    for v in db.query(Village).order_by(Village.id).all():
        if sc and v.commune.code != sc:
            continue
        v_items = [h for h in items if h["village_code"] == v.code]
        village_stats.append({
            "code": v.code,
            "commune_code": v.commune.code,
            "name_vi": v.name_vi,
            "name_en": v.name_en,
            "count": len(v_items),
            "monitored": sum(1 for h in v_items if h["monitored"]),
            "budget_m": round(sum(h["support_amount_vnd"] for h in v_items) / 1_000_000, 2),
            "delivered_m": round(sum(h["delivered_vnd"] for h in v_items) / 1_000_000, 2),
        })

    attention = []
    if "view" in perms_of(user):
        attention = [
            {"smart_id": h["smart_id"], "head_name": h["head_name"], "village_vi": h["village_vi"],
             "village_en": h["village_en"], "progress": h["progress"], "risk_flag": h["risk_flag"],
             "delayed": h["delayed"], "needs_support": h["needs_support"]}
            for h in items if h["risk_flag"] or h["delayed"]
        ]

    monitored = sum(1 for h in items if h["monitored"])
    return {
        "kpis": {
            "total_households": total,
            "target_households": total if (target_group_code and target_group_code != "ALL") else TARGET_HOUSEHOLDS,
            "verified_households": sum(1 for h in items if h["verified"]),
            "unlocated_households": sum(1 for h in items if h["lat"] is None or h["lng"] is None),
            "total_budget_m": round(total_budget / 1_000_000, 2),
            "total_delivered_m": round(total_delivered / 1_000_000, 2),
            "total_counterpart_m": round(total_counterpart / 1_000_000, 2),
            "total_invest_m": round(total_invest / 1_000_000, 2),
            "total_budget_vnd": int(round(total_budget)),
            "total_delivered_vnd": int(round(total_delivered)),
            "total_counterpart_vnd": int(round(total_counterpart)),
            "total_invest_vnd": int(round(total_invest)),
            "woman_headed_pct": round(woman_headed / total * 100, 1) if total else 0,
            "monitored_households": monitored,
            "not_monitored_households": total - monitored,
            "risk_alerts": sum(1 for h in items if h["risk_flag"]),
            "delayed_households": sum(1 for h in items if h["delayed"]),
            "delay_threshold": DELAY_THRESHOLD,
        },
        "block_counts": block_counts,
        "charts": {
            "model_distribution": model_counts,
            "status_distribution": status_counts,
            "commune_distribution": commune_counts,
            "village_stats": village_stats,
        },
        "attention": attention,
    }


# --- Households API ---
@app.get("/api/households")
def list_households(
    search: Optional[str] = None,
    commune: Optional[str] = None,
    model_type: Optional[str] = None,
    current_stage: Optional[str] = None,
    household_status: Optional[str] = None,
    funding_source: Optional[str] = None,
    target_group_code: Optional[str] = None,
    archived: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "delete" if archived else "view")
    rows = scoped_households(
        user, db, search, commune, model_type, current_stage, household_status, funding_source, archived)
    if target_group_code and target_group_code != "ALL":
        rows = [h for h in rows if (h.target_group_code or "HO") == target_group_code]
    return [household_dict(h) for h in rows]


def round_dict(r: MonitoringRound, monitor_names: dict) -> dict:
    return {
        "id": r.id,
        "version": r.version,
        "round_number": r.round_number,
        "monitoring_date": r.monitoring_date,
        "monitor_name": monitor_names.get(r.monitor_user_id, ""),
        "progress_percent": r.progress_percent,
        "health_status": r.health_status,
        "risk_flag": bool(r.risk_flag),
        "notes": r.notes,
        "needs_support": r.needs_support,
        "difficulties": r.difficulties or "",
        "update_frequency": r.update_frequency,
        "field_officer_name": r.field_officer_name,
        "form_progress_pct": r.form_progress_pct,
        "next_due_date": r.next_due_date,
        "overdue": bool(r.next_due_date) and r.next_due_date < local_today(),
        "lat": r.lat,
        "lng": r.lng,
    }


def detail_dict(db: Session, h: Household) -> dict:
    data = household_dict(h)
    lm = h.livelihood_models[0] if h.livelihood_models else None
    data["livelihood"] = {
        "scale_description": lm.scale_description if lm else "",
        "counterpart_description": lm.counterpart_description if lm else "",
        "disbursement_status": lm.disbursement_status if lm else "",
    }
    rounds, _ = _latest_round(h)
    monitor_ids = {r.monitor_user_id for r in rounds if r.monitor_user_id}
    names = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(monitor_ids)).all()} if monitor_ids else {}
    data["rounds"] = [round_dict(r, names) for r in rounds]
    data["gis_features"] = [gis_dict(g) for g in h.gis_features if not g.deleted_at]
    data["support_packages"] = [support_package_dict(p) for p in h.support_packages]

    # Single-source per-batch budget breakdown for Household Detail View
    from models import HouseholdProductionPlan
    from routes_ho_plans import batch_code_for_cycle, batch_display_label
    plans = (
        db.query(HouseholdProductionPlan)
        .filter(HouseholdProductionPlan.household_id == h.id)
        .order_by(HouseholdProductionPlan.id.asc())
        .all()
    )
    budget_batches = []
    if plans:
        for p in plans:
            mcnv_v = int(p.mcnv_support_vnd or 0)
            cp_v = int(p.counterpart_vnd or 0)
            tot_v = mcnv_v + cp_v
            try:
                b_rows = json.loads(p.budget_rows_json or "[]")
            except Exception:
                b_rows = []
            budget_batches.append({
                "plan_id": p.id,
                "batch_code": batch_code_for_cycle(p.cycle_label),
                "batch_label": batch_display_label(p.cycle_label),
                "cycle_label": p.cycle_label or "",
                "category": p.category or "",
                "model_title": p.model_title or "",
                "status": p.status or "",
                "mcnv_support_vnd": mcnv_v,
                "counterpart_vnd": cp_v,
                "total_invest_vnd": tot_v,
                "budget_rows": b_rows,
                "pdf_url": p.pdf_url or "",
                "doc_url": p.doc_url or "",
            })
        sum_mcnv = sum(b["mcnv_support_vnd"] for b in budget_batches)
        sum_cp = sum(b["counterpart_vnd"] for b in budget_batches)
        sum_tot = sum_mcnv + sum_cp
    else:
        for idx_p, pkg in enumerate(h.support_packages, start=1):
            mcnv_v = int(round((pkg.support_cash_vnd or 0) + (pkg.support_inkind_value_vnd or 0)))
            cp_v = int(round(pkg.counterpart_vnd or 0))
            budget_batches.append({
                "plan_id": None,
                "batch_code": f"PKG-{pkg.id}",
                "batch_label": f"Đợt {idx_p}" + (f" ({pkg.disbursed_at})" if pkg.disbursed_at else ""),
                "cycle_label": pkg.disbursed_at or f"Đợt {idx_p}",
                "category": h.model_type or "",
                "model_title": (lm.activity_name_vi if lm else "") or (pkg.support_inkind_desc or ""),
                "status": pkg.disbursement_status or "",
                "mcnv_support_vnd": mcnv_v,
                "counterpart_vnd": cp_v,
                "total_invest_vnd": mcnv_v + cp_v,
                "budget_rows": [],
                "pdf_url": "",
                "doc_url": "",
            })
        sum_mcnv = sum(b["mcnv_support_vnd"] for b in budget_batches) if budget_batches else int(data.get("support_amount_vnd") or 0)
        sum_cp = sum(b["counterpart_vnd"] for b in budget_batches) if budget_batches else int(data.get("counterpart_total_vnd") or 0)
        sum_tot = sum_mcnv + sum_cp

    data["budget_batches"] = budget_batches
    data["budget_summary"] = {
        "mcnv_support_vnd": sum_mcnv,
        "counterpart_vnd": sum_cp,
        "total_invest_vnd": sum_tot,
        "delivered_vnd": int(data.get("delivered_vnd") or 0),
        "batch_count": len(budget_batches),
    }
    data["support_amount_vnd"] = sum_mcnv
    data["counterpart_vnd"] = sum_cp
    data["counterpart_total_vnd"] = sum_cp
    data["total_invest_vnd"] = sum_tot
    return data


@app.get("/api/households/{hh_id}")
def household_detail(hh_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    return detail_dict(db, accessible_household(db, user, hh_id))


def _next_smart_id(db: Session, village: Village) -> str:
    """{Commune}{Village}-{seq:03d}. Mirrored in seed_data.py for the field-household import,
    which runs before any API request, so both must stay in sync."""
    existing = {sid for (sid,) in db.query(Household.smart_id).all()}  # one query
    n = max((int(sid.rsplit("-", 1)[-1]) for sid in existing if sid.rsplit("-", 1)[-1].isdigit()), default=0)
    while True:
        n += 1
        vcode = village.code or ""
        ccode = village.commune.code or ""
        prefix = vcode if vcode.upper().startswith(ccode.upper()) else f"{ccode}{vcode}"
        sid = f"{prefix}-{n:03d}"
        if sid not in existing:
            return sid


@app.post("/api/households")
def create_household(
    req: HouseholdCreate,
    op_id: Optional[str] = Depends(operation_id),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "create")
    village = db.query(Village).filter(Village.code == req.village_code).first()
    if not village:
        raise HTTPException(status_code=400, detail="Invalid village code")
    sc = scope_commune(user)
    if sc and village.commune.code != sc:
        raise HTTPException(status_code=403, detail="Village is outside your assigned commune")
    if (req.lat is None) != (req.lng is None):
        raise HTTPException(status_code=400, detail="lat and lng must be provided together")
    if req.current_stage not in STAGES:
        raise HTTPException(status_code=400, detail="Invalid current_stage")
    if req.household_status not in HH_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid household_status")
    if req.disbursement_status not in LM_DISBURSEMENT:
        raise HTTPException(status_code=400, detail="Invalid disbursement_status")
    if req.initial_support and req.initial_support.disbursement_status not in DISBURSEMENT_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid disbursement_status")

    with SMART_ID_LOCK:
        done = replayed(db, user, op_id, "household.create")
        if done:
            return household_dict(accessible_household(db, user, done))
        return _insert_household(db, user, req, village, op_id)


def _insert_household(db: Session, user: User, req: HouseholdCreate, village: Village, op_id: Optional[str]) -> dict:
    smart_id = _next_smart_id(db, village)
    hh = Household(
        smart_id=smart_id,
        target_group_code=(req.target_group_code or "HO").upper(),
        model_type=req.model_type,
        village_id=village.id,
        head_name=req.head_name.strip(),
        beneficiary_woman_name=req.beneficiary_woman_name.strip(),
        is_woman_headed=req.is_woman_headed,
        ethnicity=req.ethnicity,
        poverty_status=req.poverty_status,
        member_count=req.member_count,
        phone=req.phone,
        lat=req.lat,
        lng=req.lng,
        status="Đang triển khai",
        verified=req.verified,
        key_person_name=req.key_person_name.strip(),
        key_person_phone=req.key_person_phone.strip(),
        current_stage=req.current_stage,
        household_status=req.household_status,
        last_updated_at=datetime.utcnow(),
    )
    db.add(hh)
    db.flush()
    db.add(LivelihoodModel(
        household_id=hh.id,
        model_code=req.model_type,
        activity_name_vi=req.activity_name_vi,
        activity_name_en=req.activity_name_en or req.activity_name_vi,
        support_amount_vnd=req.support_amount_vnd,
        counterpart_description=req.counterpart_description,
        disbursement_status=req.disbursement_status,
    ))
    if req.initial_support:
        db.add(SupportPackage(household_id=hh.id, **_package_values(req.initial_support)))
    if req.lat is not None:
        db.add(GisFeature(
            household_id=hh.id, feature_type="Point",
            geojson=json.dumps({"type": "Point", "coordinates": [req.lng, req.lat]}),
            label=smart_id,  # no personal names in feature labels
        ))
    audit(db, user, "CREATE", "households", hh.id, f"Created {smart_id}")
    remember(db, user, op_id, "household.create", hh.id)
    db.commit()
    return household_dict(hh)  # lets the client append to its local state instead of refetching the whole list


def livelihood_state(h: Household) -> dict:
    lm = h.livelihood_models[0] if h.livelihood_models else None
    return {k: getattr(lm, k) for k in ("activity_name_vi", "activity_name_en", "support_amount_vnd",
                                        "counterpart_description", "disbursement_status")} if lm else {}


def move_home_point(h: Household, lat, lng):
    """Keeps the auto-created Point feature with the household when its location changes."""
    if h.lat is None or lat is None:
        return
    for g in h.gis_features:
        if g.feature_type != "Point" or g.deleted_at:
            continue
        c = json.loads(g.geojson).get("coordinates", [])
        if len(c) >= 2 and abs(c[0] - h.lng) < 1e-9 and abs(c[1] - h.lat) < 1e-9:
            g.geojson = json.dumps({"type": "Point", "coordinates": [lng, lat]})


def _current_lm_status(h: Household):
    return h.livelihood_models[0].disbursement_status if h.livelihood_models else None


@app.put("/api/households/{hh_id}")
def update_household(
    hh_id: int,
    req: HouseholdUpdate,
    op_id: Optional[str] = Depends(operation_id),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = accessible_household(db, user, hh_id, write=True)
    if replayed(db, user, op_id, "household.update"):
        return household_dict(h)
    data = req.model_dump(exclude_unset=True, exclude={"base_version"})

    if "status" in data and data["status"] not in STATUSES:
        raise HTTPException(status_code=400, detail="Invalid status")
    if "current_stage" in data and data["current_stage"] not in STAGES:
        raise HTTPException(status_code=400, detail="Invalid current_stage")
    if "household_status" in data and data["household_status"] not in HH_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid household_status")
    if data.get("disbursement_status") is not None and data["disbursement_status"] != _current_lm_status(h) \
            and data["disbursement_status"] not in LM_DISBURSEMENT:
        raise HTTPException(status_code=400, detail="Invalid disbursement_status")
    if ("lat" in data) != ("lng" in data):
        raise HTTPException(status_code=400, detail="lat and lng must be updated together")
    if "lat" in data and (data["lat"] is None) != (data["lng"] is None):
        raise HTTPException(status_code=400, detail="lat and lng must be provided together")

    before = livelihood_state(h)
    claim(db, h, req.base_version, lambda: household_dict(h))
    snapshot(db, user, "household", h, household_id=h.id, extra={"version": h.version - 1, "livelihood": before})
    if "lat" in data and (data["lat"], data["lng"]) != (h.lat, h.lng):
        move_home_point(h, data["lat"], data["lng"])

    changes = []
    for k in ("head_name", "beneficiary_woman_name", "is_woman_headed", "ethnicity",
              "poverty_status", "member_count", "phone", "lat", "lng", "status", "verified",
              "key_person_name", "key_person_phone", "current_cycle", "current_stage",
              "household_status", "target_group_code"):
        if k in data and (data[k] is not None or k in ("lat", "lng")):
            if k == "target_group_code":
                require_block(user, data[k])
            old_val = getattr(h, k, None)
            if old_val != data[k]:
                changes.append((k, old_val, data[k]))
            setattr(h, k, data[k])
    h.last_updated_at = datetime.utcnow()

    lm_fields = {k: data[k] for k in ("activity_name_vi", "activity_name_en", "support_amount_vnd",
                                      "counterpart_description", "disbursement_status")
                 if k in data and data[k] is not None}
    if lm_fields:
        lm = h.livelihood_models[0] if h.livelihood_models else None
        if not lm:
            lm = LivelihoodModel(household_id=h.id, model_code=h.model_type,
                                 activity_name_vi=lm_fields.get("activity_name_vi", ""),
                                 activity_name_en=lm_fields.get("activity_name_en", ""))
            db.add(lm)
        for k, v in lm_fields.items():
            old_val = getattr(lm, k, None)
            if old_val != v:
                changes.append((k, old_val, v))
            setattr(lm, k, v)

    diff = _diff_audit(changes)
    audit(db, user, "UPDATE", "households", h.id, f"Cập nhật hộ {h.smart_id}: {diff or ', '.join(sorted(data))}")
    remember(db, user, op_id, "household.update", h.id)
    db.commit()
    return household_dict(h)  # lets the client patch its local state instead of refetching the whole list


@app.post("/api/households/{hh_id}/photo")
async def upload_household_photo(
    hh_id: int,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require(user, "edit")
    h = accessible_household(db, user, hh_id, write=True)
    from PIL import Image, ImageOps
    raw = await file.read()
    if not raw or len(raw) > 15 * 1024 * 1024:
        raise HTTPException(400, "Ảnh không hợp lệ hoặc vượt quá 15MB")
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
        im.thumbnail((600, 600))
    except Exception:
        raise HTTPException(400, "Không thể đọc tệp ảnh")
    av_dir = os.path.join(media_store.UPLOAD_DIR, "avatars")
    os.makedirs(av_dir, exist_ok=True)
    fname = f"hh_{h.id}_{int(time.time())}.jpg"
    im.save(os.path.join(av_dir, fname), format="JPEG", quality=86)
    old_p = getattr(h, "photo_url", None) or ""
    h.photo_url = f"/media/avatars/{fname}"
    h.last_updated_at = datetime.utcnow()
    audit(db, user, "UPDATE", "households", h.id, f"Cập nhật ảnh hộ {h.smart_id}: '{old_p or 'trống'}' → '{h.photo_url}'")
    db.commit()
    return {"photo_url": h.photo_url, "household": household_dict(h)}


# --- M&E monitoring rounds (ToR §4.2: date, officer, progress, findings, next support need) ---
@app.post("/api/households/{hh_id}/rounds")
def upsert_monitoring_round(
    hh_id: int,
    req: MonitoringRoundCreate,
    op_id: Optional[str] = Depends(operation_id),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = accessible_household(db, user, hh_id, write=True)
    if replayed(db, user, op_id, "round.save"):
        return household_dict(h)

    existing = next((r for r in h.monitoring_rounds if r.round_number == req.round_number), None)

    def current():
        r = db.query(MonitoringRound).filter_by(household_id=hh_id, round_number=req.round_number).first()
        return round_dict(r, {}) if r else {"version": 0}

    if existing:
        if req.base_version == 0:
            raise conflict(current())
        before = {"version": existing.version}
        claim(db, existing, req.base_version, current)
        snapshot(db, user, "monitoring_round", existing, household_id=h.id, extra=before)
        for k, v in req.model_dump(exclude={"round_number", "base_version"}, exclude_unset=True).items():
            setattr(existing, k, v)
        existing.monitor_user_id = user.id
        action = "UPDATE"
    else:
        if req.base_version:
            raise conflict(current())
        db.add(MonitoringRound(household_id=h.id, monitor_user_id=user.id, **req.model_dump(exclude={"base_version"})))
        action = "CREATE"

    # Record / update representative interview GPS point on the household's spatial layer
    if req.lat is not None and req.lng is not None:
        pt_geom = json.dumps({"type": "Point", "coordinates": [round(float(req.lng), 7), round(float(req.lat), 7)]})
        iv_feat = (
            db.query(GisFeature)
            .filter(
                GisFeature.household_id == h.id,
                GisFeature.feature_type == "Point",
                GisFeature.category == "interview_gps",
                GisFeature.round_number == req.round_number,
                GisFeature.deleted_at.is_(None),
            )
            .first()
        )
        if iv_feat:
            iv_feat.geojson = pt_geom
            iv_feat.survey_date = req.monitoring_date or iv_feat.survey_date
            iv_feat.notes = (req.notes or "")[:2000]
            iv_feat.updated_at = datetime.utcnow()
        else:
            db.add(GisFeature(
                household_id=h.id,
                feature_type="Point",
                category="interview_gps",
                round_number=req.round_number,
                survey_date=req.monitoring_date or local_today(),
                geojson=pt_geom,
                area_ha=0.0,
                length_m=0.0,
                label=f"Phỏng vấn Đợt {req.round_number} - {h.smart_id}",
                notes=(req.notes or "")[:2000],
                attributes_json=json.dumps({
                    "officer": req.field_officer_name or (user.full_name or user.username),
                    "progress_percent": req.progress_percent,
                    "health_status": req.health_status,
                }, ensure_ascii=False),
            ))
        if h.lat is None or h.lng is None:
            h.lat = float(req.lat)
            h.lng = float(req.lng)

    h.last_updated_at = datetime.utcnow()
    audit(db, user, action, "monitoring_rounds", hh_id, f"Round {req.round_number} for {h.smart_id}")
    remember(db, user, op_id, "round.save", h.id)
    db.commit()
    db.refresh(h)
    return household_dict(h)


@app.get("/api/analytics/overview")
def analytics_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view", "view_summary")
    rows = scoped_households(user, db)
    items = [household_dict(h) for h in rows]

    by_model = {}
    for item in items:
        by_model[item["model_type"]] = by_model.get(item["model_type"], 0) + 1

    by_funding_source = {}
    for h in rows:
        for p in h.support_packages:
            bucket = by_funding_source.setdefault(p.funding_source, {"count": 0, "support_vnd": 0.0, "counterpart_vnd": 0.0})
            bucket["count"] += 1
            bucket["support_vnd"] += (p.support_cash_vnd or 0.0) + (p.support_inkind_value_vnd or 0.0)
            bucket["counterpart_vnd"] += (p.counterpart_vnd or 0.0)
    totals = {
        "support_vnd": sum(b["support_vnd"] for b in by_funding_source.values()),
        "counterpart_vnd": sum(b["counterpart_vnd"] for b in by_funding_source.values()),
    }

    today = local_today()
    on_time = overdue = no_schedule = 0
    for h in rows:
        _, last = _latest_round(h)
        if not last:
            continue
        if not last.next_due_date:
            no_schedule += 1
        elif last.next_due_date < today:
            overdue += 1
        else:
            on_time += 1
    risk_flagged = sum(1 for item in items if item["risk_flag"])

    return {
        "by_model": by_model,
        "by_funding_source": by_funding_source,
        "totals": totals,
        "me_progress": {"on_time": on_time, "overdue": overdue, "no_schedule": no_schedule, "risk_flagged": risk_flagged},
    }


def support_package_dict(p: SupportPackage) -> dict:
    return {
        "id": p.id,
        "version": p.version,
        "funding_source": p.funding_source,
        "support_cash_vnd": p.support_cash_vnd,
        "support_inkind_desc": p.support_inkind_desc,
        "support_inkind_value_vnd": p.support_inkind_value_vnd,
        "counterpart_vnd": p.counterpart_vnd,
        "disbursement_status": p.disbursement_status,
        "disbursed_at": p.disbursed_at.strftime("%Y-%m-%d") if p.disbursed_at else None,  # a calendar date, no offset
        "created_at": fmt_local(p.created_at),
    }


def _package_values(req: SupportPackageCreate, only_sent: bool = False) -> dict:
    values = req.model_dump(exclude_unset=only_sent, exclude={"base_version"})
    if values.get("disbursed_at"):
        values["disbursed_at"] = datetime.combine(values["disbursed_at"], datetime.min.time())
    return values


# --- Financial support packages (ToR §4.2/4.3: funding source, cash/in-kind support, counterpart) ---
@app.post("/api/households/{hh_id}/support")
def create_support_package(
    hh_id: int,
    req: SupportPackageCreate,
    op_id: Optional[str] = Depends(operation_id),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = accessible_household(db, user, hh_id, write=True)
    if replayed(db, user, op_id, "support.create"):
        return household_dict(h)
    if req.disbursement_status not in DISBURSEMENT_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid disbursement_status")

    db.add(SupportPackage(household_id=h.id, **_package_values(req)))
    h.last_updated_at = datetime.utcnow()
    audit(db, user, "CREATE", "support_packages", h.id, f"{req.funding_source} for {h.smart_id}")
    remember(db, user, op_id, "support.create", h.id)
    db.commit()
    db.refresh(h)
    return household_dict(h)


@app.put("/api/households/{hh_id}/support/{package_id}")
def update_support_package(
    hh_id: int,
    package_id: int,
    req: SupportPackageCreate,
    op_id: Optional[str] = Depends(operation_id),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = accessible_household(db, user, hh_id, write=True)
    pkg = next((p for p in h.support_packages if p.id == package_id), None)
    if not pkg:
        raise HTTPException(status_code=404, detail="Support package not found")
    if replayed(db, user, op_id, "support.update"):
        return household_dict(h)
    values = _package_values(req, only_sent=True)
    if values.get("disbursement_status", pkg.disbursement_status) not in DISBURSEMENT_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid disbursement_status")
    changes = ", ".join(f"{k}: {getattr(pkg, k)} -> {v}" for k, v in values.items() if getattr(pkg, k) != v)
    before = {"version": pkg.version}
    claim(db, pkg, req.base_version, lambda: support_package_dict(db.get(SupportPackage, package_id)))
    snapshot(db, user, "support_package", pkg, household_id=h.id, extra=before)
    for k, v in values.items():
        setattr(pkg, k, v)
    h.last_updated_at = datetime.utcnow()
    audit(db, user, "UPDATE", "support_packages", pkg.id, f"{h.smart_id}: {changes}")
    remember(db, user, op_id, "support.update", pkg.id)
    db.commit()
    db.refresh(h)
    return household_dict(h)


# --- Evidence photos & audio notes (ToR §4.2: "Quản lý hình ảnh/tệp đính kèm") ---
# Files are stored outside static/ and served only through the authenticated endpoint below,
# so RBAC/commune scoping applies to photos too -- never a public static mount for these.
def media_dict(m: MediaAttachment, round_number_by_id: dict) -> dict:
    return {
        "id": m.id,
        "household_id": m.household_id,
        "round_number": round_number_by_id.get(m.round_id),
        "media_type": m.media_type,
        "mime_type": m.mime_type,
        "description": m.description,
        "watermark_gps": m.watermark_gps,
        "captured_at": fmt_local(m.captured_at) or "",
    }


@app.post("/api/households/{hh_id}/media")
async def upload_media(
    hh_id: int,
    file: UploadFile = File(...),
    media_type: Literal["photo", "audio"] = Form(...),
    description: str = Form(""),
    round_number: Optional[int] = Form(None),
    lat: Optional[float] = Form(None),
    lng: Optional[float] = Form(None),
    watermark: bool = Form(False),
    captured_at_client: Optional[str] = Form(None),
    op_id: Optional[str] = Depends(operation_id),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = accessible_household(db, user, hh_id, write=True)
    done = replayed(db, user, op_id, "media.create")
    if done:
        return media_dict(db.get(MediaAttachment, done), {r.id: r.round_number for r in h.monitoring_rounds})
    if len(description) > 300:
        raise HTTPException(status_code=400, detail="Mô tả tối đa 300 ký tự")

    round_id = None
    if round_number is not None:
        rnd = next((r for r in h.monitoring_rounds if r.round_number == round_number), None)
        if not rnd:
            raise HTTPException(status_code=400, detail="Đợt giám sát không tồn tại cho hộ này")
        round_id = rnd.id

    data = await file.read()
    try:
        ext = media_store.validate_upload(file.content_type, len(data), media_type)
    except media_store.MediaError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if media_type == "photo" and not media_store.is_readable_image(data):
        raise HTTPException(status_code=400, detail="Không đọc được tệp ảnh")

    watermark_gps = ""
    captured_at = datetime.utcnow()
    if captured_at_client:
        try:
            parsed_dt = datetime.fromisoformat(captured_at_client.strip().replace("Z", "+00:00"))
            if parsed_dt.tzinfo is not None:
                parsed_dt = parsed_dt.utctimetuple()
                captured_at = datetime(*parsed_dt[:6])
            else:
                captured_at = parsed_dt
        except Exception:
            captured_at = datetime.utcnow()
    if media_type == "photo" and watermark:
        if lat is None or lng is None:
            raise HTTPException(status_code=400, detail="Cần tọa độ GPS để đóng dấu lên ảnh")
        try:
            data = media_store.watermark_jpeg(data, lat, lng, captured_at + VN_OFFSET)
            ext = ".jpg"
        except Exception:
            raise HTTPException(status_code=400, detail="Không đọc được tệp ảnh")
        watermark_gps = f"{lat:.5f},{lng:.5f}"

    filename = media_store.save_file(data, ext)
    m = MediaAttachment(
        household_id=h.id, round_id=round_id, media_type=media_type, file_path=filename,
        mime_type="image/jpeg" if (media_type == "photo" and watermark) else file.content_type,
        description=description.strip(), uploaded_by=user.id, watermark_gps=watermark_gps, captured_at=captured_at,
    )
    db.add(m)
    db.flush()
    h.last_updated_at = datetime.utcnow()
    audit(db, user, "CREATE", "media_attachments", m.id, f"{media_type} for {h.smart_id}")
    remember(db, user, op_id, "media.create", m.id)
    db.commit()
    return media_dict(m, {r.id: r.round_number for r in h.monitoring_rounds})


def _media_query(db: Session, hh_id: int, deleted: bool = False):
    state = MediaAttachment.deleted_at.isnot(None) if deleted else MediaAttachment.deleted_at.is_(None)
    return db.query(MediaAttachment).filter(MediaAttachment.household_id == hh_id, state) \
        .order_by(MediaAttachment.captured_at.desc())


@app.get("/api/households/{hh_id}/media")
def list_media(hh_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    h = accessible_household(db, user, hh_id)
    rounds_by_id = {r.id: r.round_number for r in h.monitoring_rounds}
    return [media_dict(m, rounds_by_id) for m in _media_query(db, h.id)]


def _get_media_or_404(db: Session, user: User, media_id: int, write: bool = False) -> MediaAttachment:
    m = db.get(MediaAttachment, media_id)
    if not m or (m.deleted_at and "delete" not in perms_of(user)):
        raise HTTPException(status_code=404, detail="Media not found")
    accessible_household(db, user, m.household_id, write)
    return m


@app.get("/media/leaders/{fname}")
def serve_leader_photo(fname: str, request: Request, db: Session = Depends(get_db)):
    _require_media_token(request, db, require_view_perm=True)
    safe = os.path.basename(fname)
    path = os.path.join(media_store.UPLOAD_DIR, "leaders", safe)
    if not os.path.isfile(path):
        raise HTTPException(404, "Photo not found")
    return FileResponse(path, headers={"Cache-Control": "private, max-age=3600"})


@app.get("/media/field_logs/{fname}")
def serve_field_log_photo(fname: str, request: Request, db: Session = Depends(get_db)):
    _require_media_token(request, db, require_view_perm=True)
    safe = os.path.basename(fname)
    path = os.path.join(media_store.UPLOAD_DIR, "field_logs", safe)
    if not os.path.isfile(path):
        raise HTTPException(404, "Photo not found")
    return FileResponse(path, headers={"Cache-Control": "private, max-age=3600"})


def _pdf_inline_headers(safe: str) -> dict:
    from urllib.parse import quote
    ascii_name = safe.encode("ascii", "ignore").decode("ascii").strip() or "document.pdf"
    if not ascii_name.lower().endswith(".pdf"):
        ascii_name += ".pdf"
    utf8_name = quote(safe)
    return {
        "Content-Disposition": f'inline; filename="{ascii_name}"; filename*=UTF-8\'\'{utf8_name}',
        "Cache-Control": "private, max-age=3600",
    }


def _safe_attachment_headers(safe: str) -> dict:
    from urllib.parse import quote
    ascii_name = re.sub(r"[^A-Za-z0-9._-]+", "_", safe).strip("._") or "download.bin"
    return {
        "Content-Disposition": f'attachment; filename="{ascii_name}"; filename*=UTF-8\'\'{quote(safe)}',
        "Cache-Control": "private, max-age=3600",
    }


@app.get("/media/docs/{fname}")
def serve_project_doc(fname: str, request: Request, db: Session = Depends(get_db)):
    _require_media_token(request, db, require_view_perm=True)
    safe = os.path.basename(fname)
    path = os.path.join(media_store.UPLOAD_DIR, "docs", safe)
    if not os.path.isfile(path):
        raise HTTPException(404, "Document not found")
    if safe.lower().endswith(".pdf"):
        return FileResponse(path, media_type="application/pdf", headers=_pdf_inline_headers(safe))
    if safe.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
        return FileResponse(path, headers={"Cache-Control": "private, max-age=3600"})
    return FileResponse(path, media_type="application/octet-stream", headers=_safe_attachment_headers(safe))


@app.get("/media/ho_docs/{fname}")
def serve_ho_plan_doc(fname: str, request: Request, db: Session = Depends(get_db)):
    _require_media_token(request, db, require_view_perm=True)
    safe = os.path.basename(fname)
    path = os.path.join(media_store.UPLOAD_DIR, "ho_docs", safe)
    if not os.path.isfile(path):
        raise HTTPException(404, "Document not found")
    if safe.lower().endswith(".pdf"):
        return FileResponse(path, media_type="application/pdf", headers=_pdf_inline_headers(safe))
    return FileResponse(path, media_type="application/octet-stream", headers=_safe_attachment_headers(safe))


@app.get("/api/media/{media_id}/file")
def get_media_file(media_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    m = _get_media_or_404(db, user, media_id)
    path = os.path.join(media_store.UPLOAD_DIR, m.file_path)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path, media_type=m.mime_type or "application/octet-stream")


def _set_media_deleted(db: Session, user: User, media_id: int, deleted: bool):
    m = _get_media_or_404(db, user, media_id, write=True)
    snapshot(db, user, "media", m, "delete" if deleted else "restore", household_id=m.household_id)
    m.deleted_at = datetime.utcnow() if deleted else None
    m.deleted_by = user.id if deleted else None
    get_household_or_404(db, m.household_id).last_updated_at = datetime.utcnow()
    audit(db, user, "DELETE" if deleted else "RESTORE", "media_attachments", m.id, f"{m.media_type} id={m.id}")
    db.commit()


@app.delete("/api/media/{media_id}")
def delete_media(media_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Hides the attachment; the evidence file is kept and an administrator can restore it."""
    require(user, "edit")
    _set_media_deleted(db, user, media_id, True)
    return {"status": "deleted"}


@app.post("/api/media/{media_id}/restore")
def restore_media(media_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "delete")
    _set_media_deleted(db, user, media_id, False)
    return {"status": "restored"}


# --- GIS Features API (drawn points / lines / polygons, always owned by a household) ---
def _safe_gis_attrs(raw: Optional[str]) -> dict:
    if not raw:
        return {}
    try:
        v = json.loads(raw)
        return v if isinstance(v, dict) else {}
    except Exception:
        return {}


def _norm_gis_category(cat: Optional[str], feature_type: str = "") -> str:
    c = (cat or "").strip().lower()
    if c in GIS_CATEGORIES:
        return c
    return "interview_gps" if feature_type == "Point" else "other"


def _compute_gis_metrics(feature_type: str, geometry: dict) -> tuple:
    coords, err = validate_geometry(feature_type, geometry)
    if err:
        raise HTTPException(status_code=400, detail=err)
    length = area = 0.0
    norm_geom = geometry
    if feature_type == "Line":
        length = line_length_m(coords)
    elif feature_type == "Polygon":
        area = ring_area_m2(coords) / 10_000
        ring = coords + [coords[0]] if coords[0] != coords[-1] else coords
        length = line_length_m(ring)
        norm_geom = {"type": "Polygon", "coordinates": [ring]}
    return norm_geom, round(area, 4), round(length, 1), coords


def gis_dict(g: GisFeature) -> dict:
    hh = g.household
    is_draft = g.household_id is None
    return {
        "id": g.id,
        "household_id": g.household_id,
        "is_draft": is_draft,
        "created_by": getattr(g, "created_by", None),
        "smart_id": hh.smart_id if hh else "DRAFT",
        "head_name": hh.head_name if hh else "",
        "target_group_code": (hh.target_group_code or "HO") if hh else "DRAFT",
        "commune_code": (hh.village.commune.code if hh and hh.village and hh.village.commune else ""),
        "village_vi": (hh.village.name_vi if hh and hh.village else ""),
        "feature_type": g.feature_type,
        "geometry": json.loads(g.geojson),
        "area_ha": g.area_ha or 0.0,
        "length_m": g.length_m or 0.0,
        "label": g.label or "",
        "category": getattr(g, "category", None) or ("interview_gps" if g.feature_type == "Point" else "other"),
        "round_number": getattr(g, "round_number", None),
        "survey_date": getattr(g, "survey_date", None) or "",
        "notes": getattr(g, "notes", None) or "",
        "attributes": _safe_gis_attrs(getattr(g, "attributes_json", None)),
        "gps_accuracy_m": getattr(g, "gps_accuracy_m", None),
        "captured_offline": bool(getattr(g, "captured_offline", False)),
        "photo_url": getattr(g, "photo_url", None) or "",
        "created_at": fmt_local(g.created_at) if g.created_at else "",
        "updated_at": fmt_local(g.updated_at) if getattr(g, "updated_at", None) else "",
    }


def _get_feature(db: Session, user: User, fid: int, allow_deleted: bool = False) -> GisFeature:
    g = db.get(GisFeature, fid)
    if not g:
        raise HTTPException(status_code=404, detail="Feature not found")
    if g.deleted_at:
        can_see_deleted = allow_deleted and ("delete" in perms_of(user) or g.deleted_by == user.id)
        if not can_see_deleted and "delete" not in perms_of(user):
            raise HTTPException(status_code=404, detail="Feature not found")
    if g.household_id is not None:
        accessible_household(db, user, g.household_id, write=True)
    return g


@app.get("/api/gis-features")
def list_gis_features(
    household_id: Optional[int] = None,
    category: Optional[str] = None,
    draft_only: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require(user, "view")
    sc = scope_commune(user)
    blks = allowed_blocks_of(user)
    q = (
        db.query(GisFeature)
        .outerjoin(Household, GisFeature.household_id == Household.id)
        .outerjoin(Village, Household.village_id == Village.id)
        .outerjoin(Commune, Village.commune_id == Commune.id)
        .filter(GisFeature.deleted_at.is_(None))
    )
    if draft_only:
        q = q.filter(GisFeature.household_id.is_(None))
    elif household_id is not None:
        q = q.filter(GisFeature.household_id == household_id, Household.archived_at.is_(None))
        if sc:
            q = q.filter(Commune.code == sc)
        if blks:
            q = q.filter(Household.target_group_code.in_(list(blks)))
    else:
        hh_conds = [Household.archived_at.is_(None)]
        if sc:
            hh_conds.append(Commune.code == sc)
        if blks:
            hh_conds.append(Household.target_group_code.in_(list(blks)))
        q = q.filter(or_(GisFeature.household_id.is_(None), and_(*hh_conds)))
    if category and category not in ("ALL", "DRAFT"):
        q = q.filter(GisFeature.category == category)
    elif category == "DRAFT":
        q = q.filter(GisFeature.household_id.is_(None))
    return [gis_dict(g) for g in q.order_by(GisFeature.id).all()]


@app.post("/api/gis-features")
def create_gis_feature(
    req: GisFeatureCreate,
    op_id: Optional[str] = Depends(operation_id),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    hh_id = req.household_id if (req.household_id and req.household_id > 0) else None
    h = accessible_household(db, user, hh_id, write=True) if hh_id is not None else None
    done = replayed(db, user, op_id, "gis.create")
    if done:
        return gis_dict(db.get(GisFeature, done))
    norm_geom, area, length, coords = _compute_gis_metrics(req.feature_type, req.geometry)
    cat = _norm_gis_category(req.category, req.feature_type)
    if h is not None:
        default_label = (
            f"Phỏng vấn Đợt {req.round_number} - {h.smart_id}" if (cat == "interview_gps" and req.round_number)
            else h.smart_id
        )
    else:
        type_lbl = {"Point": "Điểm", "Line": "Đường", "Polygon": "Vùng"}.get(req.feature_type, req.feature_type)
        default_label = f"Bản nháp {type_lbl} ({local_today()})"
    g = GisFeature(
        household_id=h.id if h is not None else None,
        created_by=user.id,
        feature_type=req.feature_type,
        geojson=json.dumps(norm_geom),
        area_ha=area,
        length_m=length,
        label=req.label.strip() or default_label,
        category=cat,
        round_number=req.round_number,
        survey_date=(req.survey_date or local_today())[:20],
        notes=(req.notes or "").strip()[:2000],
        attributes_json=json.dumps(req.attributes or {}, ensure_ascii=False),
        gps_accuracy_m=req.gps_accuracy_m,
        captured_offline=bool(req.captured_offline),
        updated_at=datetime.utcnow(),
    )
    db.add(g)
    if h is not None and req.feature_type == "Point" and (req.set_household_gps or (h.lat is None and h.lng is None)):
        lng_v, lat_v = coords[0]
        h.lat = float(lat_v)
        h.lng = float(lng_v)
        h.last_updated_at = datetime.utcnow()
    db.flush()
    owner_tag = h.smart_id if h is not None else "DRAFT"
    audit(db, user, "CREATE", "gis_features", g.id, f"{req.feature_type} [{cat}] for {owner_tag}")
    remember(db, user, op_id, "gis.create", g.id)
    db.commit()
    db.refresh(g)
    return gis_dict(g)


@app.put("/api/gis-features/{fid}")
def update_gis_feature(
    fid: int,
    req: GisFeatureUpdate,
    op_id: Optional[str] = Depends(operation_id),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require(user, "edit")
    g = _get_feature(db, user, fid)
    if replayed(db, user, op_id, "gis.update"):
        return gis_dict(g)
    snapshot(db, user, "gis_feature", g, household_id=g.household_id)
    data = req.model_dump(exclude_unset=True)
    changes = []
    if "household_id" in data:
        new_hid = data["household_id"]
        if new_hid is None or new_hid <= 0:
            if g.household_id is not None:
                changes.append(f"household:{g.household_id}->DRAFT")
                g.household_id = None
        elif new_hid != g.household_id:
            new_hh = accessible_household(db, user, new_hid, write=True)
            changes.append(f"household:{g.household_id or 'DRAFT'}->{new_hh.id}")
            g.household_id = new_hh.id
    if "geometry" in data and data["geometry"] is not None:
        norm_geom, area, length, coords = _compute_gis_metrics(g.feature_type, data["geometry"])
        g.geojson = json.dumps(norm_geom)
        g.area_ha = area
        g.length_m = length
        changes.append("geometry")
        if g.feature_type == "Point" and data.get("set_household_gps") and g.household_id:
            hh_target = db.get(Household, g.household_id)
            if hh_target:
                hh_target.lng, hh_target.lat = float(coords[0][0]), float(coords[0][1])
                hh_target.last_updated_at = datetime.utcnow()
    elif g.feature_type == "Point" and data.get("set_household_gps") and g.household_id:
        try:
            geom = json.loads(g.geojson)
            if geom.get("type") == "Point" and geom.get("coordinates"):
                hh_target = db.get(Household, g.household_id)
                if hh_target:
                    hh_target.lng, hh_target.lat = float(geom["coordinates"][0]), float(geom["coordinates"][1])
                    hh_target.last_updated_at = datetime.utcnow()
                    changes.append("set_household_gps")
        except Exception:
            pass
    if "label" in data and data["label"] is not None:
        g.label = data["label"].strip()
        changes.append("label")
    if "category" in data and data["category"] is not None:
        g.category = _norm_gis_category(data["category"], g.feature_type)
        changes.append(f"category:{g.category}")
    if "round_number" in data:
        g.round_number = data["round_number"]
        changes.append("round_number")
    if "survey_date" in data and data["survey_date"] is not None:
        g.survey_date = data["survey_date"].strip()[:20]
        changes.append("survey_date")
    if "notes" in data and data["notes"] is not None:
        g.notes = data["notes"].strip()[:2000]
        changes.append("notes")
    if "attributes" in data and data["attributes"] is not None:
        g.attributes_json = json.dumps(data["attributes"], ensure_ascii=False)
        changes.append("attributes")
    if "gps_accuracy_m" in data:
        g.gps_accuracy_m = data["gps_accuracy_m"]
    if "captured_offline" in data and data["captured_offline"] is not None:
        g.captured_offline = bool(data["captured_offline"])
    g.updated_at = datetime.utcnow()
    audit(db, user, "UPDATE", "gis_features", g.id, f"Updated GIS feature ({', '.join(changes) or 'no-op'})")
    remember(db, user, op_id, "gis.update", g.id)
    db.commit()
    db.refresh(g)
    return gis_dict(g)


@app.post("/api/gis-features/{fid}/photo")
async def upload_gis_feature_photo(
    fid: int,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require(user, "edit")
    g = _get_feature(db, user, fid)
    from PIL import Image, ImageOps
    raw = await file.read()
    if not raw or len(raw) > 15 * 1024 * 1024:
        raise HTTPException(400, "Ảnh không hợp lệ hoặc vượt quá 15MB")
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
        im.thumbnail((1280, 1280))
    except Exception:
        raise HTTPException(400, "Không thể đọc tệp ảnh")
    gdir = os.path.join(media_store.UPLOAD_DIR, "gis_photos")
    os.makedirs(gdir, exist_ok=True)
    fname = f"gis_{g.id}_{int(time.time())}.jpg"
    im.save(os.path.join(gdir, fname), format="JPEG", quality=85)
    g.photo_url = f"/media/gis_photos/{fname}"
    g.updated_at = datetime.utcnow()
    audit(db, user, "UPDATE", "gis_features", g.id, f"Attached photo {g.photo_url}")
    db.commit()
    db.refresh(g)
    return gis_dict(g)


@app.post("/api/gis-features/import")
async def import_gis_features_for_household(
    file: UploadFile = File(...),
    household_id: Optional[str] = Form(None),
    category: str = Form("farm_plot"),
    round_number: Optional[int] = Form(None),
    survey_date: str = Form(""),
    notes: str = Form(""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Import Point/Line/Polygon features from GeoJSON or KML — bind to a Household or save as Draft."""
    require(user, "edit")
    hh_id_int = None
    if household_id is not None and str(household_id).strip():
        try:
            v = int(str(household_id).strip())
            if v > 0:
                hh_id_int = v
        except ValueError:
            raise HTTPException(400, "household_id không hợp lệ")
    h = accessible_household(db, user, hh_id_int, write=True) if hh_id_int is not None else None
    raw = await file.read()
    if not raw or len(raw) > 10 * 1024 * 1024:
        raise HTTPException(400, "Tệp bản đồ trống hoặc vượt quá 10MB")
    fname = (file.filename or "").lower()
    extracted = []

    def _collect_geojson(obj, fallback_label):
        t = (obj or {}).get("type")
        if t == "FeatureCollection":
            for f in obj.get("features") or []:
                _collect_geojson(f, fallback_label)
        elif t == "Feature":
            props = obj.get("properties") or {}
            lbl = str(props.get("name") or props.get("label") or props.get("Name") or fallback_label or "").strip()
            geom = obj.get("geometry") or {}
            _collect_geojson({"_lbl": lbl, **geom}, lbl)
        elif t == "Point":
            extracted.append(("Point", {"type": "Point", "coordinates": obj["coordinates"][:2]}, obj.get("_lbl") or fallback_label))
        elif t == "LineString":
            extracted.append(("Line", {"type": "LineString", "coordinates": [c[:2] for c in obj["coordinates"]]}, obj.get("_lbl") or fallback_label))
        elif t == "MultiLineString":
            for ln in obj.get("coordinates") or []:
                extracted.append(("Line", {"type": "LineString", "coordinates": [c[:2] for c in ln]}, obj.get("_lbl") or fallback_label))
        elif t == "Polygon":
            ring = [c[:2] for c in (obj.get("coordinates") or [[]])[0]]
            extracted.append(("Polygon", {"type": "Polygon", "coordinates": [ring]}, obj.get("_lbl") or fallback_label))
        elif t == "MultiPolygon":
            for poly in obj.get("coordinates") or []:
                if poly:
                    ring = [c[:2] for c in poly[0]]
                    extracted.append(("Polygon", {"type": "Polygon", "coordinates": [ring]}, obj.get("_lbl") or fallback_label))

    def _parse_kml_coords(text: str) -> list:
        out = []
        for tok in (text or "").replace("\n", " ").replace("\t", " ").split():
            parts = tok.split(",")
            if len(parts) >= 2:
                try:
                    out.append([float(parts[0]), float(parts[1])])
                except ValueError:
                    pass
        return out

    if fname.endswith(".kml") or raw.lstrip().startswith(b"<"):
        import xml.etree.ElementTree as ET
        try:
            root = ET.fromstring(raw.decode("utf-8", errors="replace"))
        except Exception:
            raise HTTPException(400, "Tệp KML không hợp lệ")
        for pm in root.iter():
            if not pm.tag.endswith("Placemark"):
                continue
            name_el = next((c for c in pm if c.tag.endswith("name")), None)
            lbl = (name_el.text or "").strip() if name_el is not None else ""
            for el in pm.iter():
                if el.tag.endswith("Point"):
                    ce = next((c for c in el.iter() if c.tag.endswith("coordinates")), None)
                    pts = _parse_kml_coords(ce.text if ce is not None else "")
                    if pts:
                        extracted.append(("Point", {"type": "Point", "coordinates": pts[0]}, lbl))
                elif el.tag.endswith("LineString"):
                    ce = next((c for c in el.iter() if c.tag.endswith("coordinates")), None)
                    pts = _parse_kml_coords(ce.text if ce is not None else "")
                    if len(pts) >= 2:
                        extracted.append(("Line", {"type": "LineString", "coordinates": pts}, lbl))
                elif el.tag.endswith("Polygon"):
                    ce = next((c for c in el.iter() if c.tag.endswith("coordinates")), None)
                    pts = _parse_kml_coords(ce.text if ce is not None else "")
                    if len(pts) >= 3:
                        extracted.append(("Polygon", {"type": "Polygon", "coordinates": [pts]}, lbl))
    else:
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except Exception:
            raise HTTPException(400, "Chỉ hỗ trợ tệp .geojson, .json hoặc .kml hợp lệ")
        _collect_geojson(parsed, h.smart_id)

    if not extracted:
        raise HTTPException(400, "Không tìm thấy đối tượng Điểm/Tuyến/Vùng hợp lệ trong tệp")
    if len(extracted) > 200:
        raise HTTPException(400, "Tệp vượt quá giới hạn 200 đối tượng mỗi lần nhập")

    created = []
    for idx, (ftype, geom, lbl) in enumerate(extracted, start=1):
        try:
            norm_geom, area, length, _coords = _compute_gis_metrics(ftype, geom)
        except HTTPException:
            continue
        cat = _norm_gis_category(category, ftype)
        g = GisFeature(
            household_id=h.id if h is not None else None,
            created_by=user.id,
            feature_type=ftype,
            geojson=json.dumps(norm_geom),
            area_ha=area,
            length_m=length,
            label=(lbl or f"{(h.smart_id if h is not None else 'Bản nháp')} #{idx}")[:150],
            category=cat,
            round_number=round_number,
            survey_date=(survey_date or local_today())[:20],
            notes=(notes or f"Imported from {file.filename or 'file'}")[:2000],
            attributes_json=json.dumps({"import_file": file.filename or ""}, ensure_ascii=False),
            updated_at=datetime.utcnow(),
        )
        db.add(g)
        db.flush()
        created.append(g)

    if not created:
        raise HTTPException(400, "Không có hình học hợp lệ nào được nhập (kiểm tra tọa độ trong vùng Việt Nam/WGS84)")
    owner_tag = h.smart_id if h is not None else "DRAFT"
    audit(db, user, "CREATE", "gis_features", h.id if h is not None else created[0].id, f"Imported {len(created)} GIS features from {file.filename} for {owner_tag}")
    db.commit()
    return {"imported": len(created), "features": [gis_dict(g) for g in created]}


@app.get("/api/export/gis.kml")
def export_gis_kml(
    household_id: Optional[int] = None,
    commune: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Export scoped household points and GIS features (including Drafts) as styled KML for Google Earth & QGIS/LVT4U."""
    require(user, "export")
    from xml.sax.saxutils import escape as _xesc
    rows = scoped_households(user, db, commune=commune)
    if household_id is not None:
        rows = [h for h in rows if h.id == household_id]
    hh_ids = {h.id for h in rows}
    gis_q = db.query(GisFeature).filter(GisFeature.deleted_at.is_(None))
    if household_id is not None:
        gis_q = gis_q.filter(GisFeature.household_id == household_id)
    else:
        gis_q = gis_q.filter(or_(GisFeature.household_id.in_(list(hh_ids) or [-1]), GisFeature.household_id.is_(None)))
    gis_rows = gis_q.order_by(GisFeature.id).all()
    styles = {
        "interview_gps": ("ff0284c7", "660284c7"),
        "farm_plot": ("ff15803d", "5522c55e"),
        "livestock_zone": ("ff0c58ea", "550c58ea"),
        "water_infra": ("ffdb7706", "55db7706"),
        "access_road": ("ff2626dc", "552626dc"),
        "garden_school": ("ff9333ea", "559333ea"),
        "tht_production": ("ff0d9488", "550d9488"),
        "other": ("ff1b5e20", "5522c55e"),
    }
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>',
        '<name>MCNV PRO-POOR WebGIS Export</name>',
    ]
    for skey, (line_col, poly_col) in styles.items():
        parts.append(
            f'<Style id="st_{skey}"><LineStyle><color>{line_col}</color><width>2.5</width></LineStyle>'
            f'<PolyStyle><color>{poly_col}</color></PolyStyle></Style>'
        )
    parts.append('<Folder><name>Households (GPS)</name>')
    for h in rows:
        if h.lat is None or h.lng is None:
            continue
        desc = (
            f"<table><tr><td><b>Smart ID</b></td><td>{_xesc(h.smart_id or '')}</td></tr>"
            f"<tr><td><b>Xã / Thôn</b></td><td>{_xesc((h.village.commune.name_vi if h.village and h.village.commune else '') + ' - ' + (h.village.name_vi if h.village else ''))}</td></tr>"
            f"<tr><td><b>Mô hình</b></td><td>{_xesc(h.model_type or '')}</td></tr>"
            f"<tr><td><b>Trạng thái</b></td><td>{_xesc(h.status or '')}</td></tr></table>"
        )
        parts.append(
            f'<Placemark><name>{_xesc(h.smart_id or str(h.id))}</name>'
            f'<description><![CDATA[{desc}]]></description>'
            f'<styleUrl>#st_interview_gps</styleUrl>'
            f'<Point><coordinates>{h.lng},{h.lat},0</coordinates></Point></Placemark>'
        )
    parts.append('</Folder><Folder><name>GIS Features (Points / Lines / Polygons)</name>')
    for g in gis_rows:
        try:
            geom = json.loads(g.geojson)
        except Exception:
            continue
        cat = _norm_gis_category(getattr(g, "category", None), g.feature_type)
        desc = (
            f"<table><tr><td><b>Hộ (Smart ID)</b></td><td>{_xesc(g.household.smart_id if g.household else 'Bản nháp (Draft)')}</td></tr>"
            f"<tr><td><b>Phân loại</b></td><td>{_xesc(cat)}</td></tr>"
            f"<tr><td><b>Đợt / Ngày</b></td><td>{_xesc(str(g.round_number or '') + ' ' + (g.survey_date or ''))}</td></tr>"
            f"<tr><td><b>Diện tích / Dài</b></td><td>{g.area_ha or 0:.3f} ha / {g.length_m or 0:.1f} m</td></tr>"
            f"<tr><td><b>Ghi chú</b></td><td>{_xesc(g.notes or '')}</td></tr></table>"
        )
        g_xml = ""
        if geom.get("type") == "Point":
            c = geom["coordinates"]
            g_xml = f"<Point><coordinates>{c[0]},{c[1]},0</coordinates></Point>"
        elif geom.get("type") == "LineString":
            cs = " ".join(f"{c[0]},{c[1]},0" for c in geom["coordinates"])
            g_xml = f"<LineString><tessellate>1</tessellate><coordinates>{cs}</coordinates></LineString>"
        elif geom.get("type") == "Polygon":
            ring = (geom.get("coordinates") or [[]])[0]
            cs = " ".join(f"{c[0]},{c[1]},0" for c in ring)
            g_xml = f"<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>{cs}</coordinates></LinearRing></outerBoundaryIs></Polygon>"
        if g_xml:
            parts.append(
                f'<Placemark><name>{_xesc(g.label or (g.household.smart_id if g.household else str(g.id)))}</name>'
                f'<description><![CDATA[{desc}]]></description>'
                f'<styleUrl>#st_{cat}</styleUrl>{g_xml}</Placemark>'
            )
    parts.append('</Folder></Document></kml>')
    audit(db, user, "EXPORT", "gis_features", "kml", f"{len(rows)} hh, {len(gis_rows)} features")
    db.commit()
    return Response(
        content="\n".join(parts),
        media_type="application/vnd.google-earth.kml+xml; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="MCNV_PROPOOR_gis.kml"'},
    )


def _set_feature_deleted(db: Session, user: User, fid: int, deleted: bool):
    g = _get_feature(db, user, fid, allow_deleted=(not deleted))
    snapshot(db, user, "gis_feature", g, "delete" if deleted else "restore", household_id=g.household_id)
    g.deleted_at = datetime.utcnow() if deleted else None
    g.deleted_by = user.id if deleted else None
    owner_lbl = g.household.smart_id if g.household else "DRAFT"
    audit(db, user, "DELETE" if deleted else "RESTORE", "gis_features", g.id, f"{g.feature_type} of {owner_lbl}")
    db.commit()


@app.delete("/api/gis-features/{fid}")
def delete_gis_feature(fid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "edit")
    _set_feature_deleted(db, user, fid, True)
    return {"status": "deleted"}


@app.post("/api/gis-features/{fid}/restore")
def restore_gis_feature(fid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "edit", "delete")
    _set_feature_deleted(db, user, fid, False)
    return {"status": "restored"}


# --- Archive, history and restore (nothing a person recorded is ever erased) ---
def _set_archived(db: Session, user: User, hh_id: int, reason: Optional[str]):
    h = get_household_or_404(db, hh_id)
    check_scope(user, h)
    archiving = reason is not None
    if bool(h.archived_at) == archiving:
        raise HTTPException(status_code=409, detail="Trạng thái lưu trữ đã thay đổi / Already in that state")
    before = {"version": h.version, "livelihood": livelihood_state(h)}
    claim(db, h, None, lambda: household_dict(h))
    snapshot(db, user, "household", h, "archive" if archiving else "restore", household_id=h.id, extra=before)
    h.archived_at = datetime.utcnow() if archiving else None
    h.archived_by = user.id if archiving else None
    h.archive_reason = reason
    h.last_updated_at = datetime.utcnow()
    audit(db, user, "ARCHIVE" if archiving else "UNARCHIVE", "households", h.id, f"{h.smart_id} {reason or ''}".strip())
    db.commit()
    return household_dict(h)


@app.post("/api/households/{hh_id}/archive")
def archive_household(hh_id: int, req: ArchiveRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "delete")
    return _set_archived(db, user, hh_id, req.reason)


@app.post("/api/households/{hh_id}/unarchive")
def unarchive_household(hh_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "delete")
    return _set_archived(db, user, hh_id, None)


@app.get("/api/households/{hh_id}/history")
def household_history(hh_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    h = accessible_household(db, user, hh_id)
    names = {u.id: u.full_name for u in db.query(User).all()}
    revs = db.query(RecordRevision).filter(RecordRevision.household_id == h.id, RecordRevision.entity != "form") \
        .order_by(RecordRevision.id.desc()).limit(200).all()
    return [{"id": r.id, "entity": r.entity, "entity_id": r.entity_id, "version": r.version, "action": r.action,
             "changed_by": names.get(r.changed_by, ""), "changed_at": fmt_local(r.changed_at),
             "data": json.loads(r.data_json)} for r in revs]


RESTORABLE = {"household": Household, "monitoring_round": MonitoringRound, "support_package": SupportPackage}
_NOT_RESTORED = {"id", "version", "household_id", "smart_id", "import_ref", "created_at", "village_id", "model_type",
                 "archived_at", "archived_by", "archive_reason", "last_updated_at"}


@app.post("/api/households/{hh_id}/history/{revision_id}/restore")
def restore_revision(hh_id: int, revision_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Puts the values of an earlier state back; the state being replaced is itself kept."""
    require(user, "delete")
    h = accessible_household(db, user, hh_id, write=True)
    rev = db.get(RecordRevision, revision_id)
    model = RESTORABLE.get(rev.entity) if rev else None
    if not rev or rev.household_id != h.id or not model:
        raise HTTPException(status_code=404, detail="Revision not found")
    obj = db.get(model, rev.entity_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Record not found")
    data = json.loads(rev.data_json)
    before = {"version": obj.version}
    if rev.entity == "household":
        before["livelihood"] = livelihood_state(h)
    claim(db, obj, None, lambda: {"version": obj.version})
    snapshot(db, user, rev.entity, obj, "restore", household_id=h.id, extra=before)
    if rev.entity == "household":
        move_home_point(h, data.get("lat"), data.get("lng"))
        if h.livelihood_models:
            for k, v in (data.get("livelihood") or {}).items():
                setattr(h.livelihood_models[0], k, v)
    apply_snapshot(obj, data, _NOT_RESTORED)
    h.last_updated_at = datetime.utcnow()
    audit(db, user, "RESTORE", rev.entity, obj.id, f"{h.smart_id}: revision {rev.id}")
    db.commit()
    db.refresh(h)
    return household_dict(h)


@app.get("/api/households/{hh_id}/deleted")
def deleted_items(hh_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "delete")
    h = accessible_household(db, user, hh_id)
    rounds_by_id = {r.id: r.round_number for r in h.monitoring_rounds}
    return {"media": [media_dict(m, rounds_by_id) for m in _media_query(db, h.id, deleted=True)],
            "gis_features": [gis_dict(g) for g in h.gis_features if g.deleted_at]}


# --- Data quality: lists what a person should check; the app never "fixes" records by itself ---
def _plain(name: str) -> str:
    return " ".join(unicodedata.normalize("NFC", name or "").casefold().split())


@app.get("/api/data-quality")
def data_quality(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    items = [household_dict(h) for h in scoped_households(user, db)]
    seen = {}
    for h in items:
        key = (h["village_code"], _plain(h["head_name"]))
        seen[key] = seen.get(key, 0) + 1
    out, counts = [], {}
    for h in items:
        woman, head = _plain(h["beneficiary_woman_name"]), _plain(h["head_name"])
        budget, delivered = h["support_amount_vnd"], h["delivered_vnd"]
        checks = {
            "woman_name_suspect": "văn" in woman.split()[1:-1],  # a male middle name; "Thị Văn" is a woman
            "woman_headed_suspect": not h["is_woman_headed"] and woman == head and "thị" in head.split(),
            "duplicate_name": seen[(h["village_code"], head)] > 1,
            "over_budget": budget > 0 and delivered > budget,
            "no_budget": budget == 0,
            "overdue_visit": h["overdue"],
            "no_gps": h["lat"] is None or h["lng"] is None,
            "unverified": not h["verified"],
        }
        codes = [c for c, hit in checks.items() if hit]
        if not codes:
            continue
        for c in codes:
            counts[c] = counts.get(c, 0) + 1
        out.append({"id": h["id"], "smart_id": h["smart_id"], "commune_code": h["commune_code"], "head_name": h["head_name"],
                    "village_vi": h["village_vi"], "village_en": h["village_en"], "codes": codes})
    return {"items": out, "counts": counts}


# --- Export API (personal data: requires the 'export' permission) ---
def _csv_safe(v):
    s = "" if v is None else str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@") else s


def export_selection(
    search: Optional[str] = None,
    commune: Optional[str] = None,
    model_type: Optional[str] = None,
    current_stage: Optional[str] = None,
    household_status: Optional[str] = None,
    funding_source: Optional[str] = None,
    target_group_code: Optional[str] = None,
    ids: Optional[str] = None,  # comma-separated: exactly the rows the user has filtered on screen
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> list:
    require(user, "export")
    rows = scoped_households(user, db, search, commune, model_type, current_stage, household_status, funding_source)
    if ids is not None:  # still limited to the caller's commune scope by scoped_households
        wanted = {int(x) for x in ids.split(",") if x.strip().isdigit()}
        rows = [h for h in rows if h.id in wanted]
    elif target_group_code and target_group_code.upper() != "ALL":
        rows = [h for h in rows if (h.target_group_code or "HO").upper() == target_group_code.upper()]
    else:
        # Match dashboard_summary default: exclude MN kindergartens from household list export
        rows = [h for h in rows if (h.target_group_code or "HO").upper() != "MN"]
    return rows


@app.get("/api/export/households.csv")
def export_households_csv(
    lang: str = Query("vi"),
    hh_objs: list = Depends(export_selection),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    rows = [household_dict(h) for h in hh_objs]
    is_en = lang.strip().lower() == "en"
    cols = [
        ("smart_id", "Smart_ID"),
        ("model_type", "Model" if is_en else "Mo_Hinh"),
        ("commune_en" if is_en else "commune_vi", "Commune" if is_en else "Xa"),
        ("village_en" if is_en else "village_vi", "Village" if is_en else "Thon"),
        ("head_name", "Head_Name" if is_en else "Chu_Ho"),
        ("beneficiary_woman_name", "Beneficiary_Woman" if is_en else "Phu_Nu_Huong_Loi"),
        ("is_woman_headed", "Woman_Headed" if is_en else "Chu_Ho_Nu"),
        ("ethnicity", "Ethnicity" if is_en else "Dan_Toc"),
        ("poverty_status", "Poverty_Status" if is_en else "Hoan_Canh"),
        ("member_count", "Members" if is_en else "Nhan_Khau"),
        ("phone", "Phone" if is_en else "Dien_Thoai"),
        ("lat", "Lat"), ("lng", "Lng"),
        ("activity_en" if is_en else "activity_vi", "Activity" if is_en else "Hoat_Dong"),
        ("support_amount_vnd", "Support_VND" if is_en else "Ho_Tro_VND"),
        ("status", "Status" if is_en else "Trang_Thai"),
        ("verified", "Verified" if is_en else "Da_Xac_Minh"),
        ("rounds_done", "Monitoring_Rounds" if is_en else "So_Dot_Giam_Sat"),
        ("progress", "Latest_Progress_Pct" if is_en else "Tien_Do_Pct"),
        ("risk_flag", "Risk_Flag" if is_en else "Canh_Bao_Rui_Ro"),
    ]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([c[1] for c in cols])
    for r in rows:
        w.writerow([_csv_safe(r[k]) for k, _ in cols])
    audit(db, user, "EXPORT", "households", "csv", f"{len(rows)} rows")
    db.commit()
    return Response(
        content="﻿" + buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="MCNV_PROPOOR_households.csv"'},
    )


@app.get("/api/export/households.xlsx")
def export_households_xlsx(
    lang: str = Query("vi"),
    hh_objs: list = Depends(export_selection),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    rows, rounds, packages = [], [], []
    for h in hh_objs:
        row = household_dict(h)
        row["funding_source"] = "; ".join(sorted({p.funding_source for p in h.support_packages}))
        rows.append(row)
        packages += [{"smart_id": h.smart_id, **support_package_dict(p)} for p in h.support_packages]
        for r in _latest_round(h)[0]:
            rounds.append({"smart_id": h.smart_id, **{k: getattr(r, k) for k in (
                "round_number", "monitoring_date", "field_officer_name", "progress_percent", "health_status",
                "risk_flag", "notes", "difficulties", "needs_support", "next_due_date", "update_frequency")}})
    wb = build_households_workbook(rows, rounds, packages, lang="en" if lang.strip().lower() == "en" else "vi")
    buf = io.BytesIO()
    wb.save(buf)
    audit(db, user, "EXPORT", "households", "xlsx", f"{len(rows)} rows")
    db.commit()
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="MCNV_PROPOOR_households.xlsx"'},
    )


# --- Offline work (ToR §4.3): what a field device keeps, encrypted, while out of coverage ---
@app.get("/api/sync/bundle")
def sync_bundle(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    households = scoped_households(user, db)
    rounds_of = {h.id: {r.id: r.round_number for r in h.monitoring_rounds} for h in households}
    media = {str(h.id): [] for h in households}
    for m in db.query(MediaAttachment).filter(MediaAttachment.deleted_at.is_(None)).order_by(MediaAttachment.captured_at.desc()):
        if str(m.household_id) in media:
            media[str(m.household_id)].append(media_dict(m, rounds_of[m.household_id]))
    names = {u.id: u.full_name for u in db.query(User).all()}
    from routes_propoor import list_blocks as _pp_blocks
    mn_teachers = []
    try:
        from routes_mn import list_teachers as _mn_list_teachers
        mn_res = _mn_list_teachers(db=db, user=user)
        mn_teachers = (mn_res.get("items") or []) if isinstance(mn_res, dict) else []
    except Exception:
        mn_teachers = []
    bundle = {
        "generated_at": fmt_local(datetime.utcnow()),
        "user": user_payload(user),
        "meta": meta(user, db),
        "summary": dashboard_summary(target_group_code=None, user=user, db=db),
        "blocks": _pp_blocks(user=user, db=db),
        "households": [detail_dict(db, h) for h in households],
        "gis": list_gis_features(user=user, db=db),
        "mn_teachers": mn_teachers,
        "media": media,
        "templates": list_templates(user),
        "forms": [form_dict(db, f, True, names) for f in _visible_forms(db, user)],
    }
    audit(db, user, "OFFLINE_DOWNLOAD", "households", "bundle",
          f"{len(bundle['households'])} households, {len(bundle['forms'])} forms")
    db.commit()
    return bundle


# --- Users, Roles & Audit ---
@app.get("/api/users")
def list_users(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "manage_users", "view_audit")
    return [
        {
            "id": u.id, "username": u.username, "full_name": u.full_name, "email": u.email,
            "phone": u.phone, "address": getattr(u, "address", None) or "",
            "avatar_url": getattr(u, "avatar_url", None) or "",
            "role_code": u.role.code, "role_name_vi": u.role.name_vi,
            "role_name_en": u.role.name_en, "assigned_commune": u.assigned_commune,
            "allowed_blocks": getattr(u, "allowed_blocks", None) or "ALL",
            "custom_permissions": user_custom_perms(u),
            "is_active": u.is_active,
        }
        for u in db.query(User).order_by(User.id).all()
    ]


@app.post("/api/users")
def create_user(
    req: UserCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "manage_users")
    username = req.username.strip()
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status_code=400, detail="Username already exists")
    role = db.query(Role).filter(Role.code == req.role_code).first()
    if not role:
        raise HTTPException(status_code=400, detail="Invalid role code")
    problem = password_problem(req.password, username)
    if problem:
        raise HTTPException(status_code=400, detail=problem)
    new_u = User(
        username=username, password_hash=hash_password(req.password), full_name=req.full_name,
        email=req.email, phone=req.phone, address=req.address.strip(), role_id=role.id, assigned_commune=req.assigned_commune,
        allowed_blocks=(req.allowed_blocks or "ALL").strip() or "ALL",
        custom_permissions_json=(req.custom_permissions_json or "").strip(),
        must_change_password=True,  # the administrator knows it, so it is temporary
    )
    db.add(new_u)
    db.flush()
    audit(db, user, "CREATE", "users", new_u.id, f"Created user {username} ({role.code})")
    db.commit()
    return {"status": "created", "username": new_u.username}


@app.put("/api/users/{user_id}")
def update_user(
    user_id: int,
    req: UserUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    is_admin = _is_super_admin(user)
    is_owner = (target.id == user.id)
    if not (is_admin or is_owner):
        raise HTTPException(status_code=403, detail="Chỉ Admin (locvutrung, nguyenthanhtung) hoặc chính chủ tài khoản mới có quyền chỉnh sửa")
    data = {k: v for k, v in req.model_dump(exclude_unset=True).items() if v is not None}
    if not is_admin:
        # Non-admin account owner can only update their own personal profile fields here
        data = {k: v for k, v in data.items() if k in ("full_name", "email", "phone", "address")}
    role = None
    if "role_code" in data:
        role = db.query(Role).filter(Role.code == data["role_code"]).first()
        if not role:
            raise HTTPException(status_code=400, detail="Invalid role code")
    if target.id == user.id and (data.get("is_active") is False
                                 or (role and "manage_users" not in role.permissions.split(","))):
        raise HTTPException(status_code=400, detail="Không thể tự khóa hoặc tự hạ quyền tài khoản đang dùng / "
                                                    "You cannot disable or demote your own account")
    was_inactive = not bool(target.is_active)
    changes = []
    new_password = data.pop("new_password", None)
    new_role_code = data.pop("role_code", None)
    if role and role.id != target.role_id:
        changes.append(("role", target.role.code if target.role else "", new_role_code))
    for k, v in data.items():
        old_v = getattr(target, k, None)
        if old_v != v:
            changes.append((k, old_v, v))
        setattr(target, k, v)
    if role:
        target.role = role
    if new_password:
        problem = password_problem(new_password, target.username)
        if problem:
            db.rollback()
            raise HTTPException(status_code=400, detail=problem)
        target.password_hash = hash_password(new_password)
        target.must_change_password = target.id != user.id
        changes.append(("password", "••••", "đã đặt mật khẩu mới"))
    # Sync profile fields to MnTeacherProfile if matching username
    from models import MnTeacherProfile
    tp = db.query(MnTeacherProfile).filter(MnTeacherProfile.username == target.username).first()
    if tp and any(k in data for k in ("full_name", "email", "phone")):
        tp.full_name = target.full_name
        tp.email = target.email
        tp.phone = target.phone
        tp.updated_by = user.full_name
        tp.updated_at = datetime.utcnow()
    diff = _diff_audit(changes)
    audit(db, user, "UPDATE", "users", target.id, f"Cập nhật {target.username}: {diff or 'không thay đổi'}")
    db.commit()
    if was_inactive and target.is_active and target.email:
        try:
            _send_email_smtp(
                target.email,
                "[PRO-POOR MCNV] Tài khoản của bạn đã được phê duyệt",
                f"""<div style="font-family:Arial,sans-serif;max-width:520px;line-height:1.6;">
                <h3 style="color:#1B5E20;">Tài khoản PRO-POOR MCNV đã được kích hoạt</h3>
                <p>Xin chào <b>{target.full_name}</b>,</p>
                <p>Tài khoản <code>{target.username}</code> của bạn đã được Quản trị viên phê duyệt.</p>
                <p>Bạn có thể đăng nhập ngay tại: <a href="https://propoorqt.vn/login">https://propoorqt.vn/login</a></p>
                </div>""",
            )
        except Exception:
            pass
    if target.id != user.id and (new_password or not target.is_active):
        revoke_sessions(target.id)
    return {"id": target.id, "username": target.username, "role_code": target.role.code,
            "assigned_commune": target.assigned_commune, "is_active": target.is_active}


class AdminResetPasswordIn(BaseModel):
    new_password: Optional[str] = ""
    send_email: bool = True
    require_change: bool = True


@app.post("/api/users/{user_id}/admin-reset-password")
def admin_reset_user_password(
    user_id: int,
    req: AdminResetPasswordIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not _is_super_admin(user):
        raise HTTPException(status_code=403, detail="Chỉ Quản trị viên (Admin) mới có quyền reset mật khẩu thành viên")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản")
    pwd = (req.new_password or "").strip()
    if not pwd:
        _alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#%&*"
        pwd = "Mc@" + "".join(secrets.choice(_alphabet) for _ in range(9))
    else:
        prob = password_problem(pwd, target.username)
        if prob:
            raise HTTPException(status_code=400, detail=prob)

    target.password_hash = hash_password(pwd)
    target.must_change_password = bool(req.require_change) if target.id != user.id else False
    if target.id != user.id:
        revoke_sessions(target.id)

    email_sent = False
    email_error = ""
    if req.send_email and (target.email or "").strip():
        try:
            _send_email_smtp(
                target.email.strip(),
                "[PRO-POOR MCNV] Thông báo đặt lại mật khẩu tài khoản",
                f"""<div style="font-family:Arial,sans-serif;max-width:540px;line-height:1.65;color:#0F172A;">
                <h3 style="color:#1B5E20;margin-top:0;">PRO-POOR MCNV — Đặt lại mật khẩu tài khoản</h3>
                <p>Xin chào <b>{target.full_name}</b>,</p>
                <p>Quản trị viên (<b>{user.full_name}</b>) vừa đặt lại mật khẩu truy cập hệ thống PRO-POOR MCNV cho tài khoản của bạn:</p>
                <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:12px 14px;margin:10px 0;">
                  <div><b>Tài khoản đăng nhập:</b> <code>{target.username}</code></div>
                  <div><b>Mật khẩu mới:</b> <code style="font-size:16px;color:#1B5E20;font-weight:700;">{pwd}</code></div>
                  <div><b>Đường dẫn đăng nhập:</b> <a href="https://propoorqt.vn/login">https://propoorqt.vn/login</a></div>
                </div>
                <p style="font-size:12.5px;color:#475569;">Vui lòng đăng nhập và đổi lại mật khẩu cá nhân để đảm bảo an toàn thông tin.</p>
                </div>""",
            )
            email_sent = True
        except Exception as exc:
            email_error = str(exc)

    phone_digits = re.sub(r"\D+", "", target.phone or "")
    zalo_url = f"https://zalo.me/{phone_digits}" if len(phone_digits) >= 9 else ""
    zalo_message = (
        f"[PRO-POOR MCNV] Thông báo đặt lại mật khẩu tài khoản\n"
        f"- Họ tên: {target.full_name}\n"
        f"- Tài khoản đăng nhập: {target.username}\n"
        f"- Mật khẩu mới: {pwd}\n"
        f"- Đường dẫn đăng nhập: https://propoorqt.vn/login\n"
        f"(Vui lòng đăng nhập và đổi lại mật khẩu cá nhân để bảo mật.)"
    )

    audit(
        db, user, "RESET_PASSWORD", "users", target.id,
        f"Admin {user.username} đặt lại mật khẩu cho {target.username} (email_sent={email_sent})",
    )
    db.commit()
    return {
        "ok": True,
        "user_id": target.id,
        "username": target.username,
        "full_name": target.full_name,
        "email": target.email or "",
        "phone": target.phone or "",
        "new_password": pwd,
        "email_sent": email_sent,
        "email_error": email_error,
        "zalo_url": zalo_url,
        "zalo_message": zalo_message,
    }


@app.post("/api/users/{user_id}/avatar")
async def upload_user_avatar_admin(
    user_id: int,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(404, "User not found")
    if not (_is_super_admin(user) or target.id == user.id):
        raise HTTPException(403, "Chỉ Admin (locvutrung, nguyenthanhtung) hoặc chính chủ tài khoản mới có quyền cập nhật ảnh")
    from PIL import Image, ImageOps
    raw = await file.read()
    if not raw or len(raw) > 15 * 1024 * 1024:
        raise HTTPException(400, "Ảnh không hợp lệ hoặc vượt quá 15MB")
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
        im.thumbnail((400, 400))
    except Exception:
        raise HTTPException(400, "Không thể đọc tệp ảnh")
    av_dir = os.path.join(media_store.UPLOAD_DIR, "avatars")
    os.makedirs(av_dir, exist_ok=True)
    fname = f"u_{target.id}_{int(time.time())}.jpg"
    im.save(os.path.join(av_dir, fname), format="JPEG", quality=86)
    old_av = getattr(target, "avatar_url", None) or ""
    target.avatar_url = f"/media/avatars/{fname}"
    from models import MnTeacherProfile
    tp = db.query(MnTeacherProfile).filter(MnTeacherProfile.username == target.username).first()
    if tp:
        tp.photo_url = target.avatar_url
        tp.updated_by = user.full_name
        tp.updated_at = datetime.utcnow()
    audit(db, user, "UPDATE", "users", target.id, f"Cập nhật ảnh đại diện {target.username}: '{old_av or 'trống'}' → '{target.avatar_url}'")
    db.commit()
    return {"avatar_url": target.avatar_url}


@app.delete("/api/users/{user_id}")
def delete_user(
    user_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "manage_users")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == user.id:
        raise HTTPException(status_code=400, detail="Không thể tự xóa tài khoản đang đăng nhập / Cannot delete your own account")
    uname = target.username
    revoke_sessions(target.id)
    from sqlalchemy import text
    for tbl in Base.metadata.sorted_tables:
        if tbl.name == "users":
            continue
        for col in tbl.columns:
            if any(fk.column.table.name == "users" for fk in col.foreign_keys):
                if col.nullable:
                    db.execute(text(f"UPDATE {tbl.name} SET {col.name} = NULL WHERE {col.name} = :uid"), {"uid": target.id})
                else:
                    db.execute(text(f"DELETE FROM {tbl.name} WHERE {col.name} = :uid"), {"uid": target.id})
    db.execute(text("UPDATE mn_teacher_profiles SET username = '' WHERE username = :un"), {"un": uname})
    db.delete(target)
    audit(db, user, "DELETE", "users", user_id, f"Deleted user {uname}")
    db.commit()
    return {"ok": True, "username": uname}


@app.get("/api/admin/trash")
def list_deleted_vault(
    table_name: Optional[str] = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require(user, "manage_users")
    from models import DeletedRecordVault
    q = db.query(DeletedRecordVault)
    if table_name:
        q = q.filter(DeletedRecordVault.table_name == table_name)
    rows = q.order_by(DeletedRecordVault.id.desc()).limit(200).all()
    return {
        "items": [
            {
                "id": r.id,
                "table_name": r.table_name,
                "record_id": r.record_id,
                "summary_label": r.summary_label,
                "deleted_by_name": r.deleted_by_name,
                "deleted_at": r.deleted_at.strftime("%Y-%m-%d %H:%M") if r.deleted_at else "",
                "restored_at": r.restored_at.strftime("%Y-%m-%d %H:%M") if r.restored_at else "",
                "restored_by": r.restored_by,
            }
            for r in rows
        ]
    }


@app.post("/api/admin/trash/{vault_id}/restore")
def restore_deleted_vault(vault_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "manage_users")
    from models import DeletedRecordVault
    from sqlalchemy import Date, DateTime
    v = db.query(DeletedRecordVault).filter(DeletedRecordVault.id == vault_id).first()
    if not v:
        raise HTTPException(404, "Không tìm thấy bản ghi trong kho khôi phục")
    tbl = Base.metadata.tables.get(v.table_name)
    if tbl is None:
        raise HTTPException(400, f"Bảng {v.table_name} không hợp lệ")
    data = json.loads(v.snapshot_json or "{}")
    clean = {}
    for col in tbl.columns:
        if col.name not in data:
            continue
        val = data[col.name]
        if val is not None and isinstance(col.type, DateTime) and isinstance(val, str):
            try:
                val = datetime.fromisoformat(val)
            except Exception:
                val = datetime.utcnow()
        elif val is not None and isinstance(col.type, Date) and isinstance(val, str):
            try:
                val = date.fromisoformat(val[:10])
            except Exception:
                val = None
        clean[col.name] = val
    try:
        db.execute(tbl.insert().values(**clean))
        v.restored_at = datetime.utcnow()
        v.restored_by = user.full_name
        audit(db, user, "RESTORE", v.table_name, v.record_id or 0, f"Restored from vault #{vault_id}: {v.summary_label}")
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(400, f"Không thể khôi phục (có thể bản ghi đã tồn tại hoặc thiếu liên kết): {exc}")
    return {"ok": True, "table_name": v.table_name, "record_id": v.record_id}


# --- Backup (ToR §4.3): one zip holding a consistent database snapshot plus the evidence files ---
@app.get("/api/admin/backup")
def download_backup(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "backup")
    if engine.url.get_backend_name() != "sqlite":
        raise HTTPException(status_code=400, detail="Backup from the app supports SQLite only")
    audit(db, user, "BACKUP", "database", "all", "Downloaded full backup")
    db.commit()
    work = tempfile.mkdtemp(prefix="mcnv_backup_")
    snapshot_path = os.path.join(work, "mcnv_propoor.db")
    safety.snapshot(engine.url.database, snapshot_path)  # consistent and integrity-checked
    archive = os.path.join(work, "backup.zip")
    with zipfile.ZipFile(archive, "w") as z:
        z.write(snapshot_path, "mcnv_propoor.db", compress_type=zipfile.ZIP_DEFLATED)
        for dirpath, dirnames, filenames in os.walk(media_store.UPLOAD_DIR):
            dirnames[:] = sorted(d for d in dirnames if d not in ("apk",) and not d.startswith("."))
            for name in sorted(filenames):
                if name.endswith(".part"):
                    continue
                full = os.path.join(dirpath, name)
                rel = os.path.relpath(full, media_store.UPLOAD_DIR).replace(os.sep, "/")
                if os.path.isfile(full):
                    z.write(full, f"media_uploads/{rel}")  # photos/audio/docs recursive backup
    return FileResponse(archive, media_type="application/zip",
                        filename=f"MCNV_PROPOOR_backup_{local_today()}.zip",
                        background=BackgroundTask(shutil.rmtree, work, ignore_errors=True))


@app.get("/api/admin/safety")
def safety_status(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """What an administrator needs to know to keep the data safe."""
    require(user, "backup")
    db_path = safety.sqlite_path(engine)
    folder = safety.default_backup_dir(db_path)
    backups = safety.list_backups(folder)
    default_users = [u.username for u in db.query(User).filter(User.is_active == True).order_by(User.id)  # noqa: E712
                     if verify_password(DEFAULT_PASSWORD, u.password_hash)[0]]
    warnings = []
    if any(s in db_path.lower() for s in ("onedrive", "dropbox", "google drive")):
        warnings.append("synced_folder")
    if os.path.splitdrive(os.path.abspath(folder))[0] == os.path.splitdrive(db_path)[0]:
        warnings.append("backup_same_drive")
    if not backups or datetime.utcnow() - backups[0]["created"] > timedelta(hours=48):
        warnings.append("backup_stale")
    if default_users:
        warnings.append("default_passwords")
    if os.getenv("MCNV_DEMO") == "1" or not strict_passwords():
        warnings.append("demo_mode")
    if request.url.scheme != "https" and request.url.hostname not in ("localhost", "127.0.0.1", "testserver"):
        warnings.append("no_https")
    return {
        "database": db_path, "backup_dir": folder, "database_ok": safety.verify_database(db_path),
        "backups": [{**b, "created": fmt_local(b["created"])} for b in backups[:20]],
        "default_password_users": default_users, "warnings": warnings,
    }


@app.post("/api/admin/backups")
def create_backup_now(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "backup")
    try:
        made = safety.create_backup(engine, "manual", media_store.UPLOAD_DIR)
    except safety.BackupError as e:
        raise HTTPException(status_code=500, detail=str(e))
    audit(db, user, "BACKUP", "database", made["name"], "Manual backup")
    db.commit()
    return made


@app.get("/api/roles")
def list_roles(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "manage_users")
    return [
        {
            "code": r.code, "name_vi": r.name_vi, "name_en": r.name_en,
            "description_vi": r.description_vi, "description_en": r.description_en,
            "permissions": [p for p in r.permissions.split(",") if p],
        }
        for r in db.query(Role).order_by(Role.id).all()
    ]


@app.get("/api/audit-logs")
def list_audit_logs(
    limit: int = Query(200, ge=1, le=1000),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "manage_users", "view_audit")
    names = {u.id: u.username for u in db.query(User).all()}
    logs = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(limit).all()
    return [{
        "id": a.id, "username": names.get(a.user_id, ""), "action": a.action,
        "target_table": a.target_table, "target_id": a.target_id, "detail": a.detail,
        "created_at": fmt_local(a.created_at, "%Y-%m-%d %H:%M:%S") or "",
    } for a in logs]


# --- Fix Center: User Error & Feedback Reporting (Webapp & APK -> VPS -> Mac mini Bot) ---
FIX_CENTER_RELAY_URL = os.getenv("FIX_CENTER_RELAY_URL", "https://lvtfield.lvtcenter.it.com/api/fix-center/report")
FIX_CENTER_INGEST_KEY = os.getenv("FIX_CENTER_INGEST_KEY", "lvt4u-fixcenter-submit-2026")
FIX_CENTER_OWNER_USERNAME = os.getenv("FIX_CENTER_OWNER_USERNAME", "locvutrung").strip().lower()
FIX_CENTER_THROTTLE = LoginThrottle(max_attempts=15, window_seconds=300, lockout_seconds=300)


class FixCenterReportIn(BaseModel):
    source: str = "webapp"          # webapp | apk
    report_type: str = "manual"     # crash | manual
    action_mode: str = "feedback"   # auto_fix (owner only) | feedback (analyze & wait approval)
    module_name: str = "general"
    error_message: str = ""
    stack_trace: str = ""
    user_note: str = ""
    user_contact: str = ""
    app_version: str = ""
    device_info: str = ""
    language: str = "vi"
    screenshot_png_b64: str = ""


def _forward_to_lvt_fix_center(relay_payload: dict):
    """Best-effort async forward to central VPS Fix Center -> Mac mini @LVT_MACMINI_BOT."""
    if os.getenv("MCNV_DISABLE_FIX_RELAY") == "1" or not FIX_CENTER_RELAY_URL:
        return
    try:
        body = json.dumps(relay_payload, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            FIX_CENTER_RELAY_URL,
            data=body,
            method="POST",
            headers={
                "Content-Type": "application/json; charset=utf-8",
                "Accept": "application/json",
                "User-Agent": "ProPoor-FixCenter/1.0",
                "X-LVT-Ingest-Key": FIX_CENTER_INGEST_KEY,
            },
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            resp.read()
    except Exception:
        pass


@app.post("/api/fix-center/report")
def submit_fix_center_report(
    req: FixCenterReportIn,
    request: Request,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    ip = get_client_ip(request)
    t_key = f"fc:{ip}"
    wait = FIX_CENTER_THROTTLE.blocked_seconds(t_key)
    if wait:
        raise HTTPException(429, f"Too many reports. Try again in {wait}s")
    FIX_CENTER_THROTTLE.register_failure(t_key)

    # Identify authenticated user if present; allow unauthenticated APK startup crash reports only
    actor = None
    tok = token_from(authorization) or request.cookies.get("mcnv_session", "").strip()
    sess = lookup_session(db, tok) if tok else None
    if sess:
        actor = db.query(User).filter(User.id == sess[0], User.is_active == True).first()  # noqa: E712
    is_apk_crash = req.source == "apk" and req.report_type == "crash"
    if actor is None and not is_apk_crash:
        raise HTTPException(401, "Authentication required")

    if not (req.error_message.strip() or req.user_note.strip() or req.stack_trace.strip()):
        raise HTTPException(400, "Vui lòng nhập mô tả sự cố / Please describe the issue")

    shot_rel = ""
    shot_b64 = (req.screenshot_png_b64 or "").strip()
    if shot_b64:
        import base64 as _b64
        try:
            raw_img = _b64.b64decode(shot_b64.split(",", 1)[-1])
            if 0 < len(raw_img) <= 1_600_000 and media_store.is_readable_image(raw_img):
                fc_dir = os.path.join(media_store.UPLOAD_DIR, "fix_center")
                os.makedirs(fc_dir, exist_ok=True)
                fname = f"fc_{int(time.time())}_{secrets.token_hex(4)}.png"
                with open(os.path.join(fc_dir, fname), "wb") as f:
                    f.write(raw_img)
                shot_rel = f"fix_center/{fname}"
            else:
                shot_b64 = ""
        except Exception:
            shot_b64 = ""

    rec = FeedbackReport(
        source="apk" if req.source == "apk" else "webapp",
        report_type="crash" if req.report_type == "crash" else "manual",
        user_id=actor.id if actor else None,
        username=actor.username if actor else "apk_crash",
        module_name=(req.module_name or "general")[:80],
        error_message=(req.error_message or "")[:1500],
        stack_trace=(req.stack_trace or "")[:12000],
        user_note=(req.user_note or "")[:2000],
        app_version=(req.app_version or f"web-v{_current_web_version(171)}")[:40],
        device_info=(req.device_info or request.headers.get("user-agent", ""))[:240],
        screenshot_path=shot_rel,
        status="open",
    )
    db.add(rec)
    db.flush()
    rec.ticket_id = f"PP-{rec.id:04d}"
    if actor:
        audit(db, actor, "CREATE", "feedback_reports", rec.id, f"Fix Center {rec.ticket_id} ({rec.module_name})")
    db.commit()

    is_owner = bool(actor and (actor.username or "").strip().lower() == FIX_CENTER_OWNER_USERNAME)
    requested_auto_fix = (req.action_mode or "").strip().lower() == "auto_fix"
    fix_policy = "auto_fix" if (is_owner and requested_auto_fix) else "analyze_wait_approval"
    policy_tag = "[AUTO_FIX_APPROVED]" if fix_policy == "auto_fix" else "[WAIT_APPROVAL]"

    err_hash = hashlib.sha256(
        f"PROPOOR|{rec.module_name}|{rec.report_type}|{rec.error_message[:120]}".encode("utf-8", errors="ignore")
    ).hexdigest()[:16]
    relay_payload = {
        "source": "PROPOOR_MCNV",
        "report_type": rec.report_type,
        "error_hash": err_hash,
        "environment": {
            "plugin_version": rec.app_version,
            "qgis_version": f"PROPOOR-{rec.source}",
            "os": rec.device_info[:80],
            "language": (req.language or "vi")[:10],
        },
        "error": {
            "module": f"propoor/{rec.module_name}",
            "function": rec.source,
            "exception_type": "CrashReport" if rec.report_type == "crash" else "UserFeedback",
            "message": rec.error_message or rec.user_note[:200],
            "traceback": rec.stack_trace,
        },
        "layer_meta": {
            "project": "PROPOOR",
            "pp_ticket_id": rec.ticket_id,
            "submitted_by": rec.username,
            "is_owner": is_owner,
            "fix_policy": fix_policy,
        },
        "user": {
            "note": f"[{rec.ticket_id}] ({rec.username}) {policy_tag} {rec.user_note}".strip(),
            "contact": (req.user_contact or (actor.phone if actor else "") or (actor.email if actor else ""))[:200],
        },
    }
    if shot_b64:
        relay_payload["screenshot_png_b64"] = shot_b64.split(",", 1)[-1]
    threading.Thread(target=_forward_to_lvt_fix_center, args=(relay_payload,), daemon=True).start()
    return {
        "ok": True,
        "ticket_id": rec.ticket_id,
        "id": rec.id,
        "fix_policy": fix_policy,
        "is_owner": is_owner,
    }


@app.get("/api/fix-center/reports")
def list_fix_center_reports(
    limit: int = Query(100, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require(user, "manage_users", "view_audit")
    rows = db.query(FeedbackReport).order_by(FeedbackReport.id.desc()).limit(limit).all()
    return [
        {
            "id": r.id, "ticket_id": r.ticket_id, "source": r.source, "report_type": r.report_type,
            "username": r.username, "module_name": r.module_name, "error_message": r.error_message,
            "user_note": r.user_note, "app_version": r.app_version, "status": r.status,
            "created_at": fmt_local(r.created_at, "%Y-%m-%d %H:%M:%S") or "",
        }
        for r in rows
    ]
