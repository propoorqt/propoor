# -*- coding: utf-8 -*-
import os
import secrets
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException, Header, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import engine, Base, get_db, SessionLocal
from models import (
    Role, User, Commune, Village, Household,
    LivelihoodModel, MonitoringRound, GisFeature, AuditLog
)
from seed_data import seed_database, hash_password

# Create tables and seed initial data
Base.metadata.create_all(bind=engine)
with SessionLocal() as db:
    seed_database(db)

app = FastAPI(
    title="MCNV PRO-POOR M&E System",
    description="Bilingual (VI/EN) Livelihood M&E & GIS Web Application for MCNV PRO-POOR Project",
    version="1.0.0"
)

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
os.makedirs(STATIC_DIR, exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Simple in-memory session token store (production uses Redis / JWT)
ACTIVE_TOKENS = {}


def get_current_user(
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = authorization.replace("Bearer ", "").strip()
    user_id = ACTIVE_TOKENS.get(token)
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    return user


# --- Pydantic Schemas ---
class LoginRequest(BaseModel):
    username: str
    password: str


class HouseholdCreate(BaseModel):
    model_type: str  # H, T, N
    village_code: str
    head_name: str
    beneficiary_woman_name: str
    is_woman_headed: bool = False
    ethnicity: str = "Vân Kiều"
    poverty_status: str = "Hộ nghèo"
    member_count: int = 4
    phone: str = ""
    lat: Optional[float] = 16.745
    lng: Optional[float] = 106.615
    activity_name_vi: str
    activity_name_en: str = ""
    support_amount_vnd: int = 7000000


class UserCreate(BaseModel):
    username: str
    password: str
    full_name: str
    email: str = ""
    phone: str = ""
    role_code: str
    assigned_commune: str = "ALL"


# --- HTML Routes ---
@app.get("/", response_class=HTMLResponse)
def serve_dashboard():
    index_path = os.path.join(STATIC_DIR, "index.html")
    if not os.path.exists(index_path):
        return HTMLResponse("<h1>MCNV PRO-POOR M&E</h1><p>UI initializing...</p>")
    with open(index_path, "r", encoding="utf-8") as f:
        return HTMLResponse(f.read())


@app.get("/login", response_class=HTMLResponse)
def serve_login():
    login_path = os.path.join(STATIC_DIR, "login.html")
    if not os.path.exists(login_path):
        return HTMLResponse("<h1>Login</h1>")
    with open(login_path, "r", encoding="utf-8") as f:
        return HTMLResponse(f.read())


# --- Auth API ---
@app.post("/api/auth/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == req.username.strip()).first()
    if not user or user.password_hash != hash_password(req.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")

    token = secrets.token_urlsafe(32)
    ACTIVE_TOKENS[token] = user.id

    db.add(AuditLog(
        user_id=user.id,
        action="LOGIN",
        target_table="users",
        target_id=str(user.id),
        detail=f"User {user.username} logged in"
    ))
    db.commit()

    return {
        "token": token,
        "user": {
            "id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "role_code": user.role.code,
            "role_name_vi": user.role.name_vi,
            "role_name_en": user.role.name_en,
            "assigned_commune": user.assigned_commune,
            "permissions": user.role.permissions.split(",")
        }
    }


@app.post("/api/auth/logout")
def logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        token = authorization.replace("Bearer ", "").strip()
        ACTIVE_TOKENS.pop(token, None)
    return {"status": "logged_out"}


@app.get("/api/auth/me")
def get_me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "role_code": user.role.code,
        "role_name_vi": user.role.name_vi,
        "role_name_en": user.role.name_en,
        "assigned_commune": user.assigned_commune,
        "permissions": user.role.permissions.split(",")
    }


# --- Dashboard KPI & Charts API ---
@app.get("/api/dashboard/summary")
def dashboard_summary(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    hh_query = db.query(Household).join(Village).join(Commune)
    if user.assigned_commune in ("HP", "HL"):
        hh_query = hh_query.filter(Commune.code == user.assigned_commune)

    households = hh_query.all()
    total_hh = len(households)
    woman_headed = sum(1 for h in households if h.is_woman_headed)
    woman_pct = round((woman_headed / total_hh * 100), 1) if total_hh else 0

    models = db.query(LivelihoodModel).filter(
        LivelihoodModel.household_id.in_([h.id for h in households])
    ).all() if households else []
    total_budget_vnd = sum(m.support_amount_vnd for m in models)

    model_counts = {"H": 0, "T": 0, "N": 0}
    for h in households:
        model_counts[h.model_type] = model_counts.get(h.model_type, 0) + 1

    # Village breakdown
    villages = db.query(Village).all()
    village_stats = []
    for v in villages:
        if user.assigned_commune in ("HP", "HL") and v.commune.code != user.assigned_commune:
            continue
        v_hhs = [h for h in households if h.village_id == v.id]
        v_budget = sum(
            m.support_amount_vnd for m in models
            if m.household_id in {h.id for h in v_hhs}
        )
        village_stats.append({
            "code": v.code,
            "name_vi": v.name_vi,
            "name_en": v.name_en,
            "count": len(v_hhs),
            "budget_m": round(v_budget / 1_000_000, 2)
        })

    rounds = db.query(MonitoringRound).filter(
        MonitoringRound.household_id.in_([h.id for h in households])
    ).all() if households else []
    risk_count = len({r.household_id for r in rounds if r.risk_flag})
    monitored_count = len({r.household_id for r in rounds})

    return {
        "kpis": {
            "total_households": total_hh,
            "target_households": 300,
            "total_budget_m": round(total_budget_vnd / 1_000_000, 1),
            "woman_headed_pct": woman_pct,
            "monitored_households": monitored_count,
            "risk_alerts": risk_count,
            "model_h": model_counts["H"],
            "model_t": model_counts["T"],
            "model_n": model_counts["N"],
        },
        "charts": {
            "model_distribution": model_counts,
            "village_stats": village_stats
        }
    }


# --- Households API ---
@app.get("/api/households")
def list_households(
    search: Optional[str] = None,
    commune: Optional[str] = None,
    model_type: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    is_viewer = (user.role.code == "viewer")
    q = db.query(Household).join(Village).join(Commune)

    if user.assigned_commune in ("HP", "HL"):
        q = q.filter(Commune.code == user.assigned_commune)
    elif commune and commune != "ALL":
        q = q.filter(Commune.code == commune)

    if model_type and model_type != "ALL":
        q = q.filter(Household.model_type == model_type)

    rows = q.all()
    if search:
        s = search.lower().strip()
        rows = [
            h for h in rows
            if s in h.smart_id.lower()
            or s in h.head_name.lower()
            or s in h.beneficiary_woman_name.lower()
            or s in h.village.name_vi.lower()
        ]

    result = []
    for h in rows:
        lm = h.livelihood_models[0] if h.livelihood_models else None
        result.append({
            "id": h.id,
            "smart_id": h.smart_id,
            "model_type": h.model_type,
            "commune_code": h.village.commune.code,
            "commune_vi": h.village.commune.name_vi,
            "commune_en": h.village.commune.name_en,
            "village_vi": h.village.name_vi,
            "village_en": h.village.name_en,
            "head_name": "*** (Masked)" if is_viewer else h.head_name,
            "beneficiary_woman_name": "*** (Masked)" if is_viewer else h.beneficiary_woman_name,
            "is_woman_headed": h.is_woman_headed,
            "ethnicity": h.ethnicity,
            "poverty_status": h.poverty_status,
            "member_count": h.member_count,
            "phone": "***" if is_viewer else h.phone,
            "lat": h.lat,
            "lng": h.lng,
            "activity_vi": lm.activity_name_vi if lm else "",
            "activity_en": lm.activity_name_en if lm else "",
            "support_amount_vnd": lm.support_amount_vnd if lm else 0,
            "status": h.status
        })
    return result


@app.post("/api/households")
def create_household(
    req: HouseholdCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if "create" not in user.role.permissions:
        raise HTTPException(status_code=403, detail="Permission denied")

    village = db.query(Village).filter(Village.code == req.village_code).first()
    if not village:
        raise HTTPException(status_code=400, detail="Invalid village code")

    # Auto-generate Smart ID: [H/T/N]-[HP/HL][VillageCode]-[001]
    count = db.query(Household).count() + 1
    smart_id = f"{req.model_type}-{village.commune.code}{village.code}-{count:03d}"

    hh = Household(
        smart_id=smart_id,
        model_type=req.model_type,
        village_id=village.id,
        head_name=req.head_name,
        beneficiary_woman_name=req.beneficiary_woman_name,
        is_woman_headed=req.is_woman_headed,
        ethnicity=req.ethnicity,
        poverty_status=req.poverty_status,
        member_count=req.member_count,
        phone=req.phone,
        lat=req.lat,
        lng=req.lng,
        status="Đang triển khai"
    )
    db.add(hh)
    db.flush()

    lm = LivelihoodModel(
        household_id=hh.id,
        model_code=req.model_type,
        activity_name_vi=req.activity_name_vi,
        activity_name_en=req.activity_name_en or req.activity_name_vi,
        support_amount_vnd=req.support_amount_vnd,
        disbursement_status="Đã giải ngân"
    )
    db.add(lm)
    db.commit()

    return {"status": "created", "smart_id": smart_id, "id": hh.id}


# --- Users & RBAC Management API ---
@app.get("/api/users")
def list_users(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if "manage_users" not in user.role.permissions:
        raise HTTPException(status_code=403, detail="Admin permission required")
    users = db.query(User).all()
    return [
        {
            "id": u.id,
            "username": u.username,
            "full_name": u.full_name,
            "email": u.email,
            "phone": u.phone,
            "role_code": u.role.code,
            "role_name_vi": u.role.name_vi,
            "role_name_en": u.role.name_en,
            "assigned_commune": u.assigned_commune,
            "is_active": u.is_active
        }
        for u in users
    ]


@app.post("/api/users")
def create_user(
    req: UserCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if "manage_users" not in user.role.permissions:
        raise HTTPException(status_code=403, detail="Admin permission required")
    if db.query(User).filter(User.username == req.username).first():
        raise HTTPException(status_code=400, detail="Username already exists")
    role = db.query(Role).filter(Role.code == req.role_code).first()
    if not role:
        raise HTTPException(status_code=400, detail="Invalid role code")

    new_u = User(
        username=req.username.strip(),
        password_hash=hash_password(req.password),
        full_name=req.full_name,
        email=req.email,
        phone=req.phone,
        role_id=role.id,
        assigned_commune=req.assigned_commune
    )
    db.add(new_u)
    db.commit()
    return {"status": "created", "username": new_u.username}


@app.get("/api/roles")
def list_roles(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    roles = db.query(Role).all()
    return [
        {
            "code": r.code,
            "name_vi": r.name_vi,
            "name_en": r.name_en,
            "description_vi": r.description_vi,
            "description_en": r.description_en,
            "permissions": r.permissions.split(",")
        }
        for r in roles
    ]

