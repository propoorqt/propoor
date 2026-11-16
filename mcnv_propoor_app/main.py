# -*- coding: utf-8 -*-
import csv
import io
import json
import os
import re
import secrets
import time
from datetime import datetime
from typing import Optional, Literal

from fastapi import FastAPI, Depends, HTTPException, Header, Query, Request, UploadFile, File, Form
from fastapi.responses import HTMLResponse, Response, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, selectinload

from database import engine, Base, get_db, SessionLocal, ensure_schema
from models import (
    Role, User, Commune, Village, Household,
    LivelihoodModel, MonitoringRound, GisFeature, MediaAttachment, AuditLog, SupportPackage
)
from seed_data import seed_database, fix_legacy_model_groups, import_field_households
from field_data import MODEL_GROUPS
from excel_export import build_households_workbook
from security import hash_password, verify_password, LoginThrottle
from geo import validate_geometry, line_length_m, ring_area_m2
import media as media_store

# Create tables, add late columns, seed initial + real field data
Base.metadata.create_all(bind=engine)
ensure_schema()
with SessionLocal() as _db:
    seed_database(_db)
    fix_legacy_model_groups(_db)
    import_field_households(_db)

app = FastAPI(
    title="MCNV PRO-POOR M&E System",
    description="Bilingual (VI/EN) Livelihood M&E & GIS Web Application for MCNV PRO-POOR Project",
    version="1.1.0"
)

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
os.makedirs(STATIC_DIR, exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Simple in-memory session store: token -> (user_id, expires_at). Production: Redis / JWT.
ACTIVE_TOKENS = {}
TOKEN_TTL_SECONDS = 12 * 3600
LOGIN_THROTTLE = LoginThrottle(max_attempts=5, window_seconds=600, lockout_seconds=600)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), payment=(), geolocation=(self)"
    if request.url.scheme == "https":
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
    return response

DELAY_THRESHOLD = 70  # latest progress below this % counts as "delayed"
STATUSES = ("Đang triển khai", "Hoàn thành", "Tạm dừng")
TARGET_HOUSEHOLDS = 300
STAGES = ("cap_phat", "theo_doi_3m", "theo_doi_6m", "nghiem_thu")
HH_STATUSES = ("tot", "can_ho_tro", "rui_ro")
DISBURSEMENT_STATUSES = ("chua_giai_ngan", "da_giai_ngan_1", "hoan_thanh")


# --- Auth / RBAC helpers ---
def perms_of(user: User) -> set:
    return {p.strip() for p in (user.role.permissions or "").split(",") if p.strip()}


def require(user: User, *needed: str):
    if not perms_of(user) & set(needed):
        raise HTTPException(status_code=403, detail="Permission denied")


def scope_commune(user: User) -> Optional[str]:
    return user.assigned_commune if user.assigned_commune in ("HP", "HL") else None


def check_scope(user: User, hh: Household):
    sc = scope_commune(user)
    if sc and hh.village.commune.code != sc:
        raise HTTPException(status_code=403, detail="Household is outside your assigned commune")


def get_current_user(
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = authorization.replace("Bearer ", "").strip()
    entry = ACTIVE_TOKENS.get(token)
    if not entry:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    user_id, expires = entry
    if expires < time.time():
        ACTIVE_TOKENS.pop(token, None)
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()  # noqa: E712
    if not user:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    return user


def audit(db: Session, user: User, action: str, table: str, target_id, detail: str = ""):
    db.add(AuditLog(user_id=user.id, action=action, target_table=table,
                    target_id=str(target_id), detail=detail))


def user_payload(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "role_code": user.role.code,
        "role_name_vi": user.role.name_vi,
        "role_name_en": user.role.name_en,
        "assigned_commune": user.assigned_commune,
        "permissions": sorted(perms_of(user)),
    }


# --- Pydantic Schemas ---
class LoginRequest(BaseModel):
    username: str
    password: str


class HouseholdCreate(BaseModel):
    model_type: str = Field(min_length=1, max_length=80)  # livelihood model group, e.g. "Nuôi lợn" (see field_data.MODEL_GROUPS)
    village_code: str
    head_name: str = Field(min_length=1, max_length=120)
    beneficiary_woman_name: str = Field(min_length=1, max_length=120)
    is_woman_headed: bool = False
    ethnicity: str = "Vân Kiều"
    poverty_status: str = "Hộ nghèo"
    member_count: int = Field(4, ge=1, le=30)
    phone: str = ""
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lng: Optional[float] = Field(None, ge=-180, le=180)
    activity_name_vi: str = Field(min_length=1, max_length=200)
    activity_name_en: str = ""
    support_amount_vnd: int = Field(7000000, ge=0)
    verified: bool = False
    key_person_name: str = ""
    key_person_phone: str = ""
    current_stage: str = "cap_phat"
    household_status: str = "tot"


class HouseholdUpdate(BaseModel):
    """smart_id, model_type and village are immutable (the Smart ID encodes them)."""
    head_name: Optional[str] = Field(None, min_length=1, max_length=120)
    beneficiary_woman_name: Optional[str] = Field(None, min_length=1, max_length=120)
    is_woman_headed: Optional[bool] = None
    ethnicity: Optional[str] = None
    poverty_status: Optional[str] = None
    member_count: Optional[int] = Field(None, ge=1, le=30)
    phone: Optional[str] = None
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lng: Optional[float] = Field(None, ge=-180, le=180)
    status: Optional[str] = None
    verified: Optional[bool] = None
    activity_name_vi: Optional[str] = Field(None, min_length=1, max_length=200)
    activity_name_en: Optional[str] = None
    support_amount_vnd: Optional[int] = Field(None, ge=0)
    counterpart_description: Optional[str] = None
    disbursement_status: Optional[str] = None
    key_person_name: Optional[str] = None
    key_person_phone: Optional[str] = None
    current_cycle: Optional[int] = Field(None, ge=1)
    current_stage: Optional[str] = None
    household_status: Optional[str] = None


class GisFeatureCreate(BaseModel):
    household_id: int
    feature_type: Literal["Point", "Line", "Polygon"]
    geometry: dict
    label: str = Field("", max_length=150)


class GisFeatureUpdate(BaseModel):
    label: str = Field(max_length=150)


class MonitoringRoundCreate(BaseModel):
    round_number: int = Field(ge=1, le=4)
    monitoring_date: str = Field(min_length=1, max_length=20)
    progress_percent: int = Field(ge=0, le=100)
    health_status: str = Field("Bình thường", max_length=80)
    risk_flag: bool = False
    notes: str = ""
    needs_support: str = ""
    update_frequency: Literal["monthly", "quarterly"] = "monthly"
    field_officer_name: str = ""
    form_progress_pct: int = Field(0, ge=0, le=100)
    next_due_date: Optional[str] = None


class SupportPackageCreate(BaseModel):
    funding_source: str = Field(min_length=1, max_length=120)
    support_cash_vnd: float = Field(0, ge=0)
    support_inkind_desc: str = ""
    support_inkind_value_vnd: float = Field(0, ge=0)
    counterpart_vnd: float = Field(0, ge=0)
    disbursement_status: str = "chua_giai_ngan"


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=6)
    full_name: str
    email: str = ""
    phone: str = ""
    role_code: str
    assigned_commune: Literal["ALL", "HP", "HL"] = "ALL"


# --- HTML Routes ---
def _serve(name: str, fallback: str) -> HTMLResponse:
    path = os.path.join(STATIC_DIR, name)
    if not os.path.exists(path):
        return HTMLResponse(fallback)
    with open(path, "r", encoding="utf-8") as f:
        return HTMLResponse(f.read(), headers={"Cache-Control": "no-cache"})


@app.get("/", response_class=HTMLResponse)
def serve_dashboard():
    return _serve("index.html", "<h1>MCNV PRO-POOR M&E</h1><p>UI initializing...</p>")


@app.get("/login", response_class=HTMLResponse)
def serve_login():
    return _serve("login.html", "<h1>Login</h1>")


# --- Auth API ---
@app.post("/api/auth/login")
def login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    username = req.username.strip()
    throttle_key = f"{username}:{request.client.host if request.client else 'unknown'}"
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
    ACTIVE_TOKENS[token] = (user.id, time.time() + TOKEN_TTL_SECONDS)
    audit(db, user, "LOGIN", "users", user.id, f"User {user.username} logged in")
    db.commit()
    return {"token": token, "user": user_payload(user)}


@app.post("/api/auth/logout")
def logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        ACTIVE_TOKENS.pop(authorization.replace("Bearer ", "").strip(), None)
    return {"status": "logged_out"}


@app.get("/api/auth/me")
def get_me(user: User = Depends(get_current_user)):
    return user_payload(user)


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
        "smart_id": h.smart_id,
        "model_type": h.model_type,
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
        "lat": h.lat,
        "lng": h.lng,
        "activity_vi": lm.activity_name_vi if lm else "",
        "activity_en": lm.activity_name_en if lm else "",
        "support_amount_vnd": lm.support_amount_vnd if lm else 0,
        "status": h.status,
        "verified": bool(h.verified),
        "key_person_name": h.key_person_name or "",
        "key_person_phone": h.key_person_phone or "",
        "current_cycle": h.current_cycle,
        "current_stage": h.current_stage,
        "household_status": h.household_status,
        "last_updated_at": h.last_updated_at.strftime("%Y-%m-%d %H:%M") if h.last_updated_at else None,
        # M&E summary (from the latest monitoring round)
        "rounds_done": len(rounds),
        "monitored": bool(rounds),
        "last_round_date": last.monitoring_date if last else None,
        "progress": progress,
        "health_status": last.health_status if last else "",
        "needs_support": last.needs_support if last else "",
        "risk_flag": bool(last.risk_flag) if last else False,
        "delayed": bool(last) and progress < DELAY_THRESHOLD,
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
                       current_stage=None, household_status=None, funding_source=None):
    q = _household_query(db)
    sc = scope_commune(user)
    if sc:
        q = q.filter(Commune.code == sc)
    elif commune and commune != "ALL":
        q = q.filter(Commune.code == commune)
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
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "view", "view_summary")
    rows = scoped_households(user, db)
    items = [household_dict(h) for h in rows]
    total = len(items)
    woman_headed = sum(1 for h in items if h["is_woman_headed"])
    total_budget = sum(h["support_amount_vnd"] for h in items)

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
            "target_households": TARGET_HOUSEHOLDS,
            "verified_households": sum(1 for h in items if h["verified"]),
            "unlocated_households": sum(1 for h in items if h["lat"] is None or h["lng"] is None),
            "total_budget_m": round(total_budget / 1_000_000, 1),
            "woman_headed_pct": round(woman_headed / total * 100, 1) if total else 0,
            "monitored_households": monitored,
            "not_monitored_households": total - monitored,
            "risk_alerts": sum(1 for h in items if h["risk_flag"]),
            "delayed_households": sum(1 for h in items if h["delayed"]),
            "delay_threshold": DELAY_THRESHOLD,
        },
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
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "view")
    return [household_dict(h) for h in scoped_households(
        user, db, search, commune, model_type, current_stage, household_status, funding_source)]


@app.get("/api/households/{hh_id}")
def household_detail(hh_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    h = get_household_or_404(db, hh_id)
    check_scope(user, h)
    data = household_dict(h)
    lm = h.livelihood_models[0] if h.livelihood_models else None
    data["livelihood"] = {
        "scale_description": lm.scale_description if lm else "",
        "counterpart_description": lm.counterpart_description if lm else "",
        "disbursement_status": lm.disbursement_status if lm else "",
    }
    rounds, _ = _latest_round(h)
    monitor_ids = {r.monitor_user_id for r in rounds if r.monitor_user_id}
    users = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(monitor_ids)).all()} if monitor_ids else {}
    data["rounds"] = [{
        "round_number": r.round_number,
        "monitoring_date": r.monitoring_date,
        "monitor_name": users.get(r.monitor_user_id, ""),
        "progress_percent": r.progress_percent,
        "health_status": r.health_status,
        "risk_flag": bool(r.risk_flag),
        "notes": r.notes,
        "needs_support": r.needs_support,
        "update_frequency": r.update_frequency,
        "field_officer_name": r.field_officer_name,
        "form_progress_pct": r.form_progress_pct,
        "next_due_date": r.next_due_date,
        "overdue": bool(r.next_due_date) and r.next_due_date < datetime.utcnow().strftime("%Y-%m-%d"),
    } for r in rounds]
    data["gis_features"] = [gis_dict(g) for g in h.gis_features]
    data["support_packages"] = [support_package_dict(p) for p in h.support_packages]
    return data


def _next_smart_id(db: Session, village: Village) -> str:
    """{Commune}{Village}-{seq:03d}. Mirrored in seed_data.py for the field-household import,
    which runs before any API request, so both must stay in sync."""
    existing = {sid for (sid,) in db.query(Household.smart_id).all()}  # one query
    n = max((int(sid.rsplit("-", 1)[-1]) for sid in existing if sid.rsplit("-", 1)[-1].isdigit()), default=0)
    while True:
        n += 1
        sid = f"{village.commune.code}{village.code}-{n:03d}"
        if sid not in existing:
            return sid


@app.post("/api/households")
def create_household(
    req: HouseholdCreate,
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

    smart_id = _next_smart_id(db, village)
    hh = Household(
        smart_id=smart_id,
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
        disbursement_status="Đã giải ngân",
    ))
    if req.lat is not None:
        db.add(GisFeature(
            household_id=hh.id, feature_type="Point",
            geojson=json.dumps({"type": "Point", "coordinates": [req.lng, req.lat]}),
            label=smart_id,  # no personal names in feature labels
        ))
    audit(db, user, "CREATE", "households", hh.id, f"Created {smart_id}")
    db.commit()
    return household_dict(hh)  # lets the client append to its local state instead of refetching the whole list


@app.put("/api/households/{hh_id}")
def update_household(
    hh_id: int,
    req: HouseholdUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = get_household_or_404(db, hh_id)
    check_scope(user, h)
    data = req.model_dump(exclude_unset=True)

    if "status" in data and data["status"] not in STATUSES:
        raise HTTPException(status_code=400, detail="Invalid status")
    if "current_stage" in data and data["current_stage"] not in STAGES:
        raise HTTPException(status_code=400, detail="Invalid current_stage")
    if "household_status" in data and data["household_status"] not in HH_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid household_status")
    if ("lat" in data) != ("lng" in data):
        raise HTTPException(status_code=400, detail="lat and lng must be updated together")
    if "lat" in data and (data["lat"] is None) != (data["lng"] is None):
        raise HTTPException(status_code=400, detail="lat and lng must be provided together")

    # Keep the auto-created Point feature in sync when the household location moves
    if "lat" in data and (data["lat"], data["lng"]) != (h.lat, h.lng):
        for g in h.gis_features:
            if g.feature_type != "Point" or h.lat is None:
                continue
            c = json.loads(g.geojson).get("coordinates", [])
            if len(c) >= 2 and abs(c[0] - h.lng) < 1e-9 and abs(c[1] - h.lat) < 1e-9 and data["lat"] is not None:
                g.geojson = json.dumps({"type": "Point", "coordinates": [data["lng"], data["lat"]]})

    for k in ("head_name", "beneficiary_woman_name", "is_woman_headed", "ethnicity",
              "poverty_status", "member_count", "phone", "lat", "lng", "status", "verified",
              "key_person_name", "key_person_phone", "current_cycle", "current_stage", "household_status"):
        if k in data and (data[k] is not None or k in ("lat", "lng")):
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
            setattr(lm, k, v)

    audit(db, user, "UPDATE", "households", h.id, f"Updated {h.smart_id}: {', '.join(sorted(data))}")
    db.commit()
    return household_dict(h)  # lets the client patch its local state instead of refetching the whole list


# --- M&E monitoring rounds (ToR §4.2: date, officer, progress, findings, next support need) ---
@app.post("/api/households/{hh_id}/rounds")
def upsert_monitoring_round(
    hh_id: int,
    req: MonitoringRoundCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = get_household_or_404(db, hh_id)
    check_scope(user, h)
    if req.next_due_date and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", req.next_due_date):
        raise HTTPException(status_code=400, detail="next_due_date must be YYYY-MM-DD")

    existing = next((r for r in h.monitoring_rounds if r.round_number == req.round_number), None)
    if existing:
        for k, v in req.model_dump(exclude={"round_number"}, exclude_unset=True).items():
            setattr(existing, k, v)
        existing.monitor_user_id = user.id
        action, rnd = "UPDATE", existing
    else:
        rnd = MonitoringRound(household_id=h.id, monitor_user_id=user.id, **req.model_dump())
        db.add(rnd)
        action = "CREATE"

    audit(db, user, action, "monitoring_rounds", hh_id, f"Round {req.round_number} for {h.smart_id}")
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
            bucket["support_vnd"] += p.support_cash_vnd
            bucket["counterpart_vnd"] += p.counterpart_vnd
    totals = {
        "support_vnd": sum(b["support_vnd"] for b in by_funding_source.values()),
        "counterpart_vnd": sum(b["counterpart_vnd"] for b in by_funding_source.values()),
    }

    today = datetime.utcnow().strftime("%Y-%m-%d")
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
        "funding_source": p.funding_source,
        "support_cash_vnd": p.support_cash_vnd,
        "support_inkind_desc": p.support_inkind_desc,
        "support_inkind_value_vnd": p.support_inkind_value_vnd,
        "counterpart_vnd": p.counterpart_vnd,
        "disbursement_status": p.disbursement_status,
        "disbursed_at": p.disbursed_at.strftime("%Y-%m-%d") if p.disbursed_at else None,
        "created_at": p.created_at.strftime("%Y-%m-%d %H:%M") if p.created_at else None,
    }


# --- Financial support packages (ToR §4.2/4.3: funding source, cash/in-kind support, counterpart) ---
@app.post("/api/households/{hh_id}/support")
def create_support_package(
    hh_id: int,
    req: SupportPackageCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = get_household_or_404(db, hh_id)
    check_scope(user, h)
    if req.disbursement_status not in DISBURSEMENT_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid disbursement_status")

    db.add(SupportPackage(household_id=h.id, **req.model_dump()))
    audit(db, user, "CREATE", "support_packages", h.id, f"{req.funding_source} for {h.smart_id}")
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
        "captured_at": m.captured_at.strftime("%Y-%m-%d %H:%M") if m.captured_at else "",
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
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = get_household_or_404(db, hh_id)
    check_scope(user, h)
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

    watermark_gps = ""
    captured_at = datetime.utcnow()
    if media_type == "photo" and watermark:
        if lat is None or lng is None:
            raise HTTPException(status_code=400, detail="Cần tọa độ GPS để đóng dấu lên ảnh")
        try:
            data = media_store.watermark_jpeg(data, lat, lng, captured_at)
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
    audit(db, user, "CREATE", "media_attachments", m.id, f"{media_type} for {h.smart_id}")
    db.commit()
    return media_dict(m, {r.id: r.round_number for r in h.monitoring_rounds})


@app.get("/api/households/{hh_id}/media")
def list_media(hh_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    h = get_household_or_404(db, hh_id)
    check_scope(user, h)
    rounds_by_id = {r.id: r.round_number for r in h.monitoring_rounds}
    items = db.query(MediaAttachment).filter(MediaAttachment.household_id == h.id) \
        .order_by(MediaAttachment.captured_at.desc()).all()
    return [media_dict(m, rounds_by_id) for m in items]


def _get_media_or_404(db: Session, user: User, media_id: int) -> MediaAttachment:
    m = db.query(MediaAttachment).filter(MediaAttachment.id == media_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Media not found")
    check_scope(user, get_household_or_404(db, m.household_id))
    return m


@app.get("/api/media/{media_id}/file")
def get_media_file(media_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    m = _get_media_or_404(db, user, media_id)
    path = os.path.join(media_store.UPLOAD_DIR, m.file_path)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path, media_type=m.mime_type or "application/octet-stream")


@app.delete("/api/media/{media_id}")
def delete_media(media_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "edit")
    m = _get_media_or_404(db, user, media_id)
    media_store.delete_file(m.file_path)
    audit(db, user, "DELETE", "media_attachments", m.id, f"{m.media_type} id={m.id}")
    db.delete(m)
    db.commit()
    return {"status": "deleted"}


# --- GIS Features API (drawn points / lines / polygons, linked to a household) ---
def gis_dict(g: GisFeature) -> dict:
    return {
        "id": g.id,
        "household_id": g.household_id,
        "smart_id": g.household.smart_id if g.household else "",
        "feature_type": g.feature_type,
        "geometry": json.loads(g.geojson),
        "area_ha": g.area_ha,
        "length_m": g.length_m,
        "label": g.label,
    }


def _get_feature(db: Session, user: User, fid: int) -> GisFeature:
    g = db.query(GisFeature).filter(GisFeature.id == fid).first()
    if not g:
        raise HTTPException(status_code=404, detail="Feature not found")
    check_scope(user, g.household)
    return g


@app.get("/api/gis-features")
def list_gis_features(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    sc = scope_commune(user)
    q = db.query(GisFeature).join(Household).join(Village).join(Commune)
    if sc:
        q = q.filter(Commune.code == sc)
    return [gis_dict(g) for g in q.order_by(GisFeature.id).all()]


@app.post("/api/gis-features")
def create_gis_feature(
    req: GisFeatureCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "edit")
    h = get_household_or_404(db, req.household_id)
    check_scope(user, h)
    coords, err = validate_geometry(req.feature_type, req.geometry)
    if err:
        raise HTTPException(status_code=400, detail=err)
    length = area = 0.0
    if req.feature_type == "Line":
        length = line_length_m(coords)
    elif req.feature_type == "Polygon":
        area = ring_area_m2(coords) / 10_000
        ring = coords + [coords[0]] if coords[0] != coords[-1] else coords
        length = line_length_m(ring)
        req.geometry = {"type": "Polygon", "coordinates": [ring]}
    g = GisFeature(
        household_id=h.id, feature_type=req.feature_type,
        geojson=json.dumps(req.geometry), area_ha=round(area, 4), length_m=round(length, 1),
        label=req.label.strip() or h.smart_id,
    )
    db.add(g)
    db.flush()
    audit(db, user, "CREATE", "gis_features", g.id, f"{req.feature_type} for {h.smart_id}")
    db.commit()
    db.refresh(g)
    return gis_dict(g)


@app.put("/api/gis-features/{fid}")
def update_gis_feature(fid: int, req: GisFeatureUpdate,
                       user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "edit")
    g = _get_feature(db, user, fid)
    g.label = req.label.strip()
    audit(db, user, "UPDATE", "gis_features", g.id, "Renamed feature")
    db.commit()
    return gis_dict(g)


@app.delete("/api/gis-features/{fid}")
def delete_gis_feature(fid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "edit")
    g = _get_feature(db, user, fid)
    audit(db, user, "DELETE", "gis_features", g.id, f"{g.feature_type} of {g.household.smart_id}")
    db.delete(g)
    db.commit()
    return {"status": "deleted"}


# --- Export API (personal data: requires the 'export' permission) ---
def _csv_safe(v):
    s = "" if v is None else str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@") else s


@app.get("/api/export/households.csv")
def export_households_csv(
    search: Optional[str] = None,
    commune: Optional[str] = None,
    model_type: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "export")
    rows = [household_dict(h) for h in scoped_households(user, db, search, commune, model_type)]
    cols = [
        ("smart_id", "Smart_ID"), ("model_type", "Model"), ("commune_vi", "Commune"), ("village_vi", "Village"),
        ("head_name", "Head_Name"), ("beneficiary_woman_name", "Beneficiary_Woman"),
        ("is_woman_headed", "Woman_Headed"), ("ethnicity", "Ethnicity"), ("poverty_status", "Poverty_Status"),
        ("member_count", "Members"), ("phone", "Phone"), ("lat", "Lat"), ("lng", "Lng"),
        ("activity_vi", "Activity"), ("support_amount_vnd", "Support_VND"), ("status", "Status"),
        ("verified", "Verified"), ("rounds_done", "Monitoring_Rounds"), ("progress", "Latest_Progress_Pct"),
        ("risk_flag", "Risk_Flag"),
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
    search: Optional[str] = None,
    commune: Optional[str] = None,
    model_type: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "export")
    hh_objs = scoped_households(user, db, search, commune, model_type)
    rows = []
    for h in hh_objs:
        row = household_dict(h)
        pkg = h.support_packages[0] if h.support_packages else None
        row["funding_source"] = pkg.funding_source if pkg else ""
        row["support_cash_vnd"] = pkg.support_cash_vnd if pkg else 0
        row["counterpart_vnd"] = pkg.counterpart_vnd if pkg else 0
        rows.append(row)
    wb = build_households_workbook(rows)
    buf = io.BytesIO()
    wb.save(buf)
    audit(db, user, "EXPORT", "households", "xlsx", f"{len(rows)} rows")
    db.commit()
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="MCNV_PROPOOR_households.xlsx"'},
    )


# --- Users, Roles & Audit ---
@app.get("/api/users")
def list_users(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    require(user, "manage_users")
    return [
        {
            "id": u.id, "username": u.username, "full_name": u.full_name, "email": u.email,
            "phone": u.phone, "role_code": u.role.code, "role_name_vi": u.role.name_vi,
            "role_name_en": u.role.name_en, "assigned_commune": u.assigned_commune,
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
    new_u = User(
        username=username, password_hash=hash_password(req.password), full_name=req.full_name,
        email=req.email, phone=req.phone, role_id=role.id, assigned_commune=req.assigned_commune,
    )
    db.add(new_u)
    db.flush()
    audit(db, user, "CREATE", "users", new_u.id, f"Created user {username} ({role.code})")
    db.commit()
    return {"status": "created", "username": new_u.username}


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
    require(user, "manage_users")
    names = {u.id: u.username for u in db.query(User).all()}
    logs = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(limit).all()
    return [{
        "id": a.id, "username": names.get(a.user_id, ""), "action": a.action,
        "target_table": a.target_table, "target_id": a.target_id, "detail": a.detail,
        "created_at": a.created_at.strftime("%Y-%m-%d %H:%M:%S") if a.created_at else "",
    } for a in logs]
