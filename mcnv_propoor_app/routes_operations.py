# -*- coding: utf-8 -*-
"""Operations Suite Router:
1. Market & Field Info (Huong Hoa Weather, VCB Exchange Rate, EVN Electricity, Petrolimex Fuel)
2. 5 Specialized Cooperative Teams (THT) + Profile Photo / GPS
3. Household Members + Half-day (0.5d) Attendance Logbook
4. Financial Logbook (Project / Family / THT Cash In-Out + Investment Chart)
5. Production Logs, Fixed Assets, Nursery/HO Supplies & Kindergarten Materials/Tech
6. Document Vault (Training, Production Plan, Charter, Contracts, Scanned Plans)
7. Village Leader / Checkpoint Inspections (Household + Livestock / Chăn nuôi)
8. Simple Field Officer Quick Profile Update (Name, Address, Progress)
"""
import json
import os
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from auth import (
    allowed_blocks_of, audit, check_scope, get_current_user, is_admin,
    perms_of, require, require_block, require_commune, scope_commune,
)
from database import get_db
from media import UPLOAD_DIR as MEDIA_DIR, is_readable_image
from models import (
    AttendanceLog, CooperativeTeam, FinancialLogEntry, Household,
    HouseholdMember, LeaderCheckLog, ProductionLog, ProjectDocument, Village,
)

router = APIRouter(prefix="/api/ops", tags=["operations"])

ALLOWED_DOC_EXTS = {".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".jpg", ".jpeg", ".png", ".webp"}
_IMAGE_DOC_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _validate_iso_date(v: str, label: str = "date") -> str:
    s = (v or "").strip()
    if not _ISO_DATE_RE.match(s):
        raise ValueError(f"{label} phải đúng định dạng YYYY-MM-DD / must be YYYY-MM-DD")
    try:
        datetime.strptime(s, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"{label} không hợp lệ / invalid date") from exc
    return s


def _allowed_tht_team_ids(db: Session, user):
    """Return None for unrestricted (admin/PM), or set of CooperativeTeam IDs the user may view privately.
    NEVER matches user.full_name (self-editable via /api/auth/profile)."""
    role_code = getattr(getattr(user, "role", None), "code", "") or ""
    if is_admin(user) or role_code == "project_manager" or "manage_users" in perms_of(user):
        return None
    if role_code in ("viewer", "guest"):
        return set()
    blks = allowed_blocks_of(user)
    if blks is not None and "THT" not in blks:
        return set()
    sc = scope_commune(user)
    teams = db.query(CooperativeTeam).all()
    if sc:
        return {t.id for t in teams if (t.commune_code or "").strip().upper() == sc}
    return {t.id for t in teams}


def _check_ops_target_scope(
    db: Session,
    user,
    scope_type: Optional[str] = None,
    team_id: Optional[int] = None,
    household_id: Optional[int] = None,
    commune_code: Optional[str] = None,
    village_id: Optional[int] = None,
):
    st = (scope_type or "").strip().upper()
    if st and st != "ALL":
        require_block(user, st)
    if commune_code:
        require_commune(user, commune_code)
    if team_id:
        t = db.query(CooperativeTeam).filter(CooperativeTeam.id == team_id).first()
        if not t:
            raise HTTPException(404, "Không tìm thấy Tổ hợp tác / Cooperative team not found")
        require_block(user, "THT")
        require_commune(user, t.commune_code)
    if household_id:
        h = db.query(Household).filter(
            Household.id == household_id,
            Household.archived_at.is_(None),
        ).first()
        if not h:
            raise HTTPException(404, "Không tìm thấy hộ / Household not found")
        check_scope(user, h)
    if village_id:
        v = db.query(Village).filter(Village.id == village_id).first()
        if not v:
            raise HTTPException(404, "Không tìm thấy thôn / Village not found")
        require_commune(user, v.commune.code if v.commune else None)


def _visible_hh_ids(db: Session, user) -> Optional[set[int]]:
    sc = scope_commune(user)
    blks = allowed_blocks_of(user)
    if not sc and not blks:
        return None
    hhs = db.query(Household).filter(Household.archived_at.is_(None)).all()
    out = set()
    for h in hhs:
        com = h.village.commune.code if h.village and h.village.commune else ""
        if sc and com != sc:
            continue
        if blks and (h.target_group_code or "HO") not in blks:
            continue
        out.add(h.id)
    return out


def _visible_team_ids(db: Session, user) -> Optional[set[int]]:
    sc = scope_commune(user)
    blks = allowed_blocks_of(user)
    if blks is not None and "THT" not in blks:
        return set()
    if not sc:
        return None
    return {
        t.id
        for t in db.query(CooperativeTeam).all()
        if (t.commune_code or "").strip().upper() == sc
    }

DEFAULT_THT_TEAMS = [
    ("THT-01", "Tổ vườn ươm keo giống", "Tổ vườn ươm keo giống", "HP", "HP04", "Hồ - thôn Hồ Mới", 16.6982, 106.5912, "Hợp đồng hợp tác THT Vườn ươm keo giống Hồ (25/09/2026 – 31/12/2028) • Quy mô: 1.000 m², 08 thành viên thuộc 04 hộ gia đình • Ngành 02104: Ươm giống cây lâm nghiệp • Ban điều hành: Hồ Văn Chương (Tổ trưởng), Hồ Văn Chiến (Tổ phó), Hồ Thị Chàn (Thư ký - Thủ quỹ) • Tổng vốn góp: 309.000.000 đ (300M quyền sử dụng đất + 9M tiền mặt) + Dự kiến tài trợ: 150.000.000 đ."),
    ("THT-02", "Tổ hợp tác sản xuất nông nghiệp Ka Tiêng", "Trồng trọt (Lạc, Ngô, Đậu)", "HL", "HL01", "Ka Tiêng, Thôn Tà Rùng, xã Hướng Lập", 16.8615, 106.5642, "Thành lập 07/12/2026 (07/12/2026 – 31/12/2028) • Tổ trưởng: Hồ Thị Viên (SĐT: 0363650879) • 27 thành viên (27 hộ gia đình, 1 người/hộ) • Mô hình trồng lạc, ngô, đậu"),
    ("THT-03", "Tổ sản xuất măng", "Tổ sản xuất măng", "HL", "HL01", "Thôn Ka Tiêng - Tà Rùng", 16.8421, 106.5610, "Khai thác, sơ chế & tiêu thụ măng rừng bền vững"),
    ("THT-04", "Tổ sản xuất phân bón từ cà phê phụ phẩm nông nghiệp", "Tổ sản xuất phân bón từ cà phê phụ phẩm nông nghiệp", "HP", "HP08", "Thôn Chênh Vênh", 16.6845, 106.6120, "Ủ phân hữu cơ vi sinh từ vỏ cà phê và phụ phẩm nông nghiệp"),
    ("THT-05", "Tổ du lịch cộng đồng", "Tổ du lịch cộng đồng", "HP", "HP08", "Thôn Chênh Vênh", 16.6860, 106.6145, "Du lịch sinh thái cộng đồng bản địa Vân Kiều (homestay, ẩm thực, dẫn tuyến)"),
]

THT01_CONTRACT_MEMBERS = [
    ("Hồ Văn Chương", "Tổ trưởng (Hộ 1)", 1985, "Nam", "CCCD: 045085007780 • 20/12/1985 • Tiền mặt: 0 đ • Góp quyền SD đất/địa điểm 1.000 m² (10/2026-12/2028) + Lao động", "0986419986"),
    ("Hồ Thị Xa Le", "Thành viên (Hộ 1)", 1983, "Nữ", "CCCD: 045183007846 • 10/10/1983 • Tiền mặt: 1.500.000 đ + Lao động", ""),
    ("Hồ Văn Chiến", "Tổ phó (Hộ 2)", 1980, "Nam", "CCCD: 045080005326 • 01/01/1980 • Tiền mặt: 1.500.000 đ + Lao động", ""),
    ("Hồ Thị Văn", "Thành viên (Hộ 2)", 1984, "Nữ", "CCCD: 045184008507 • 01/01/1984 • Tiền mặt: 1.000.000 đ + Lao động", ""),
    ("Hồ Văn Phể", "Thành viên (Hộ 3)", 1989, "Nam", "CCCD: 045089006403 • 20/04/1989 • Tiền mặt: 1.500.000 đ + Lao động", ""),
    ("Hồ Thị Chàn", "Thư ký kiêm Thủ quỹ (Hộ 3)", 1992, "Nữ", "CCCD: 045192006293 • 23/03/1992 • Tiền mặt: 1.000.000 đ + Lao động", ""),
    ("Hồ Mạnh Ý", "Thành viên (Hộ 4)", 2000, "Nam", "CCCD: 045200002102 • 13/12/2000 • Tiền mặt: 1.500.000 đ + Lao động", ""),
    ("Hồ Thị Rừng", "Thành viên (Hộ 4)", 2004, "Nữ", "CCCD: 045304005717 • 04/01/2004 • Tiền mặt: 1.000.000 đ + Lao động", ""),
]

_MARKET_CACHE = {"ts": 0.0, "data": None}


def ensure_tht_teams(db: Session):
    if db.query(CooperativeTeam).count() == 0:
        for code, name, ttype, com, vcode, vname, lat, lng, note in DEFAULT_THT_TEAMS:
            db.add(CooperativeTeam(
                code=code, name_vi=name, team_type=ttype, commune_code=com,
                village_code=vcode, village_name=vname, lat=lat, lng=lng, notes=note,
            ))
        db.commit()

    # Sync digitized THT-01 Cooperation Contract (8 members + PDF vault + team intro)
    t1 = db.query(CooperativeTeam).filter(CooperativeTeam.code == "THT-01").first()
    if t1:
        changed = False
        if not t1.leader_name:
            t1.leader_name = "Hồ Văn Chương (SĐT: 0986419986)"
            changed = True
        if "1.000 m²" not in (t1.notes or ""):
            t1.notes = DEFAULT_THT_TEAMS[0][8]
            t1.village_name = "Hồ - thôn Hồ Mới"
            changed = True
        hh_tht = db.query(Household).filter(Household.target_group_code == "THT", Household.archived_at.is_(None)).first()
        if hh_tht:
            cur_ids = json.loads(t1.member_households_json or "[]")
            if hh_tht.id not in cur_ids:
                cur_ids.append(hh_tht.id)
                t1.member_households_json = json.dumps(cur_ids)
                changed = True
            existing_by_name = {m.full_name: m for m in db.query(HouseholdMember).filter(HouseholdMember.household_id == hh_tht.id).all()}
            for fname, rel, byear, gen, role_m, ph in THT01_CONTRACT_MEMBERS:
                if fname not in existing_by_name:
                    db.add(HouseholdMember(
                        household_id=hh_tht.id, full_name=fname, relation=rel,
                        birth_year=byear, gender=gen, role_in_model=role_m, phone=ph,
                    ))
                    changed = True
                else:
                    ex = existing_by_name[fname]
                    if ex.relation != rel or ex.role_in_model != role_m:
                        ex.relation = rel
                        ex.role_in_model = role_m
                        changed = True
        pdf_url = "/media/docs/hop_dong_hop_tac_vuon_uom.pdf"
        has_pdf = db.query(ProjectDocument).filter(
            ProjectDocument.team_id == t1.id, ProjectDocument.file_url == pdf_url
        ).first()
        if not has_pdf:
            db.add(ProjectDocument(
                scope_type="THT", team_id=t1.id, doc_category="Hợp đồng hợp tác",
                title="Hợp đồng hợp tác THT Vườn ươm keo giống Hồ (10 trang - Bản scan PDF)",
                file_url=pdf_url, uploaded_by="Hồ Văn Chương",
            ))
            changed = True
        fin_cnt = db.query(FinancialLogEntry).filter(
            FinancialLogEntry.scope_type == "THT", FinancialLogEntry.team_id == t1.id
        ).count()
        if fin_cnt == 0:
            seed_fin = [
                ("2026-09-25", "in", "tht", "Vốn góp tiền mặt — Hồ Thị Xa Le", 1500000, "CCCD 045183007846 • Thành viên (Hộ 1)"),
                ("2026-09-25", "in", "tht", "Vốn góp tiền mặt — Hồ Văn Chiến", 1500000, "CCCD 045080005326 • Tổ phó (Hộ 2)"),
                ("2026-09-25", "in", "tht", "Vốn góp tiền mặt — Hồ Thị Văn", 1000000, "CCCD 045184008507 • Thành viên (Hộ 2)"),
                ("2026-09-25", "in", "tht", "Vốn góp tiền mặt — Hồ Văn Phể", 1500000, "CCCD 045089006403 • Thành viên (Hộ 3)"),
                ("2026-09-25", "in", "tht", "Vốn góp tiền mặt — Hồ Thị Chàn", 1000000, "CCCD 045192006293 • Thư ký kiêm Thủ quỹ (Hộ 3)"),
                ("2026-09-25", "in", "tht", "Vốn góp tiền mặt — Hồ Mạnh Ý", 1500000, "CCCD 045200002102 • Thành viên (Hộ 4)"),
                ("2026-09-25", "in", "tht", "Vốn góp tiền mặt — Hồ Thị Rừng", 1000000, "CCCD 045304005717 • Thành viên (Hộ 4)"),
                ("2026-09-25", "in", "project", "Hỗ trợ Dự án MCNV (HPHM-015 — Vườn ươm keo giống)", 125000000, "Ngân sách dự án MCNV phân bổ cho THT Vườn ươm"),
            ]
            for edate, ddir, src, cat, amt, note in seed_fin:
                db.add(FinancialLogEntry(
                    scope_type="THT", team_id=t1.id, entry_date=edate,
                    direction=ddir, source_type=src, category=cat,
                    amount_vnd=amt, note=note,
                ))
            changed = True
        if changed:
            db.commit()


# ------------------------------------------------------------------------------
# 1. MARKET & WEATHER INFO (Huong Hoa Weather, VCB Rate, EVN, Petrolimex)
# ------------------------------------------------------------------------------
@router.get("/market-info")
def get_market_info(force: bool = False, user=Depends(get_current_user)):
    now = time.time()
    if not force and _MARKET_CACHE["data"] and (now - _MARKET_CACHE["ts"] < 1800):
        return _MARKET_CACHE["data"]

    weather = {"temp_c": None, "wind_kmh": None, "desc": "Hướng Hóa, Quảng Trị", "ok": False}
    try:
        url = "https://api.open-meteo.com/v1/forecast?latitude=16.65&longitude=106.60&current_weather=true&timezone=Asia%2FBangkok"
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "PRO-POOR/1.0"}), timeout=4) as resp:
            wdata = json.loads(resp.read().decode("utf-8"))
            cw = wdata.get("current_weather") or {}
            code = cw.get("weathercode", 0)
            wmap = {0: "Trời quang", 1: "Ít mây", 2: "Có mây", 3: "Nhiều mây", 45: "Sương mù", 61: "Mưa nhẹ", 63: "Mưa vừa", 80: "Mưa rào", 95: "Dông"}
            weather = {
                "temp_c": cw.get("temperature"),
                "wind_kmh": cw.get("windspeed"),
                "desc": wmap.get(code, "Ổn định"),
                "ok": True,
            }
    except Exception:
        pass

    vcb = {"usd_buy": "25.150", "usd_sell": "25.480", "eur_sell": "26.920", "source": "Vietcombank (Tham khảo)", "ok": False}
    try:
        vcb_url = "https://portal.vietcombank.com.vn/Usercontrols/TVPortal.Ts/pXML.aspx"
        with urllib.request.urlopen(urllib.request.Request(vcb_url, headers={"User-Agent": "Mozilla/5.0"}), timeout=4) as resp:
            xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
            for ex in root.findall(".//Exrate"):
                cur = ex.attrib.get("CurrencyCode")
                if cur == "USD":
                    vcb["usd_buy"] = ex.attrib.get("Buy", vcb["usd_buy"])
                    vcb["usd_sell"] = ex.attrib.get("Sell", vcb["usd_sell"])
                    vcb["source"] = "Vietcombank Live"
                    vcb["ok"] = True
                elif cur == "EUR":
                    vcb["eur_sell"] = ex.attrib.get("Sell", vcb["eur_sell"])
    except Exception:
        pass

    data = {
        "updated_at": datetime.now().strftime("%H:%M %d/%m/%Y"),
        "weather": weather,
        "vcb": vcb,
        "electricity": {
            "provider": "EVN (Bậc thang sinh hoạt)",
            "tier1": "1.893 đ/kWh (0-50)",
            "tier3": "2.271 đ/kWh (101-200)",
            "tier6": "3.302 đ/kWh (>400)",
        },
        "fuel": {
            "provider": "Petrolimex (Vùng 2 - Quảng Trị)",
            "ron95": "20.890 đ/L",
            "e5": "19.960 đ/L",
            "do": "18.850 đ/L",
        },
    }
    _MARKET_CACHE["ts"] = now
    _MARKET_CACHE["data"] = data
    return data


# ------------------------------------------------------------------------------
# 2. COOPERATIVE TEAMS (5 THT TEAMS)
# ------------------------------------------------------------------------------
class TeamIn(BaseModel):
    code: str = ""
    name_vi: str = Field(..., min_length=1, max_length=180)
    team_type: str = Field(..., min_length=1, max_length=80)
    commune_code: str = "HP"
    village_code: str = ""
    village_name: str = ""
    lat: Optional[float] = Field(None, ge=8, le=24)
    lng: Optional[float] = Field(None, ge=102, le=110)
    leader_name: str = ""
    member_households_json: str = "[]"
    status: str = "Đang hoạt động"
    notes: str = ""

    @field_validator("commune_code")
    @classmethod
    def _chk_com(cls, v):
        c = (v or "HP").strip().upper()
        if c not in ("HP", "HL"):
            raise ValueError("commune_code phải là HP hoặc HL")
        return c

    @field_validator("member_households_json")
    @classmethod
    def _chk_members_json(cls, v):
        raw = (v or "[]").strip() or "[]"
        try:
            parsed = json.loads(raw)
        except Exception as exc:
            raise ValueError("member_households_json phải là mảng JSON hợp lệ") from exc
        if not isinstance(parsed, list) or not all(isinstance(x, int) for x in parsed):
            raise ValueError("member_households_json phải là danh sách ID số nguyên")
        return json.dumps(parsed)


@router.get("/tht-teams")
def list_tht_teams(db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "view", "view_summary")
    ensure_tht_teams(db)
    allowed = _allowed_tht_team_ids(db, user)
    vis_teams = _visible_team_ids(db, user)
    q = db.query(CooperativeTeam)
    if vis_teams is not None:
        if vis_teams:
            q = q.filter(CooperativeTeam.id.in_(list(vis_teams)))
        else:
            return {"teams": []}
    teams = q.order_by(CooperativeTeam.id.asc()).all()
    out = []
    for t in teams:
        can_priv = (allowed is None) or (t.id in allowed)
        mids = json.loads(t.member_households_json or "[]")
        hh_count = len(mids)
        if mids:
            mems = db.query(HouseholdMember.id, HouseholdMember.relation).filter(HouseholdMember.household_id.in_(mids)).all()
            if mems:
                groups = set()
                for m_id, rel in mems:
                    mt = re.search(r"(Hộ\s*\d+)", str(rel or ""), re.IGNORECASE)
                    groups.add(mt.group(1).lower() if mt else f"m_{m_id}")
                hh_count = len(groups)
        notes = t.notes or ""
        if not can_priv:
            notes = re.sub(r"Tổng vốn góp:[^•]+•?", "", notes)
            notes = re.sub(r"Dự kiến tài trợ:[^•.]+[•.]?", "", notes).strip(" •")
        out.append({
            "id": t.id, "code": t.code, "name_vi": t.name_vi, "team_type": t.team_type,
            "commune_code": t.commune_code, "village_code": t.village_code, "village_name": t.village_name,
            "lat": t.lat, "lng": t.lng, "photo_url": t.photo_url, "leader_name": t.leader_name,
            "member_households": mids,
            "household_count": hh_count,
            "status": t.status, "notes": notes, "can_view_private": can_priv,
        })
    return {"teams": out}


@router.post("/tht-teams")
def create_tht_team(payload: TeamIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    _check_ops_target_scope(db, user, scope_type="THT", commune_code=payload.commune_code)
    code = payload.code.strip().upper() or f"THT-{int(time.time()) % 10000}"
    t = CooperativeTeam(
        code=code, name_vi=payload.name_vi.strip(), team_type=payload.team_type,
        commune_code=payload.commune_code, village_code=payload.village_code,
        village_name=payload.village_name, lat=payload.lat, lng=payload.lng,
        leader_name=payload.leader_name, member_households_json=payload.member_households_json,
        status=payload.status, notes=payload.notes,
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return {"id": t.id, "code": t.code}


@router.put("/tht-teams/{team_id}")
def update_tht_team(team_id: int, payload: TeamIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit", "create")
    t = db.query(CooperativeTeam).filter(CooperativeTeam.id == team_id).first()
    if not t:
        raise HTTPException(404, "Team not found")
    _check_ops_target_scope(db, user, scope_type="THT", commune_code=t.commune_code)
    _check_ops_target_scope(db, user, scope_type="THT", commune_code=payload.commune_code)
    for k in ("name_vi", "team_type", "commune_code", "village_code", "village_name", "lat", "lng", "leader_name", "member_households_json", "status", "notes"):
        setattr(t, k, getattr(payload, k))
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 3. HOUSEHOLD MEMBERS
# ------------------------------------------------------------------------------
class MemberIn(BaseModel):
    household_id: int
    full_name: str = Field(..., min_length=1, max_length=120)
    relation: str = "Thành viên"
    birth_year: Optional[int] = Field(None, ge=1920, le=2026)
    gender: str = "Nữ"
    role_in_model: str = ""
    phone: str = ""


@router.get("/members")
def list_members(
    household_id: Optional[int] = None,
    team_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "view")
    allowed = _allowed_tht_team_ids(db, user)
    vis_hhs = _visible_hh_ids(db, user)
    hh_allowed = None
    if allowed is not None:
        hh_allowed = set()
        for t in db.query(CooperativeTeam).all():
            if t.id in allowed:
                try:
                    hh_allowed.update(json.loads(t.member_households_json or "[]"))
                except Exception:
                    pass
    q = db.query(HouseholdMember)
    if household_id:
        _check_ops_target_scope(db, user, household_id=household_id)
        q = q.filter(HouseholdMember.household_id == household_id)
    elif team_id:
        _check_ops_target_scope(db, user, team_id=team_id)
        t = db.query(CooperativeTeam).filter(CooperativeTeam.id == team_id).first()
        team_hhs = []
        if t:
            try:
                team_hhs = json.loads(t.member_households_json or "[]")
            except Exception:
                team_hhs = []
        if team_hhs:
            q = q.filter(HouseholdMember.household_id.in_(team_hhs))
        else:
            return {"members": []}
    elif vis_hhs is not None:
        if vis_hhs:
            q = q.filter(HouseholdMember.household_id.in_(list(vis_hhs)))
        else:
            return {"members": []}
    rows = q.order_by(HouseholdMember.id.asc()).all()
    out = []
    for m in rows:
        can_priv = (hh_allowed is None) or (m.household_id in hh_allowed)
        role_txt = m.role_in_model or ""
        if not can_priv:
            role_txt = re.sub(r"CCCD:\s*\d+\s*•?", "CCCD: *** •", role_txt)
            role_txt = re.sub(r"Tiền mặt:\s*[\d\.]+\s*đ", "Tiền mặt: Nội bộ", role_txt)
        out.append({
            "id": m.id, "household_id": m.household_id, "full_name": m.full_name,
            "relation": m.relation, "birth_year": m.birth_year if can_priv else None, "gender": m.gender,
            "role_in_model": role_txt, "phone": m.phone if can_priv else "", "photo_url": m.photo_url,
            "private_masked": not can_priv,
        })
    return {"members": out}


@router.post("/members")
def create_member(payload: MemberIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    _check_ops_target_scope(db, user, household_id=payload.household_id)
    m = HouseholdMember(**payload.model_dump())
    db.add(m)
    db.commit()
    db.refresh(m)
    return {"id": m.id}


@router.delete("/members/{member_id}")
def delete_member(member_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    m = db.query(HouseholdMember).filter(HouseholdMember.id == member_id).first()
    if not m:
        raise HTTPException(404, "Not found")
    _check_ops_target_scope(db, user, household_id=m.household_id)
    db.delete(m)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 4. FINANCIAL LOGBOOK (IN/OUT + PROJECT/FAMILY/THT CHART)
# ------------------------------------------------------------------------------
class FinLogIn(BaseModel):
    scope_type: str = "HO"
    household_id: Optional[int] = None
    team_id: Optional[int] = None
    entry_date: str
    direction: str = "out"
    source_type: str = "project"
    category: str = Field(..., min_length=1, max_length=140)
    amount_vnd: int = Field(..., ge=0, le=50_000_000_000)
    note: str = ""

    @field_validator("entry_date")
    @classmethod
    def _chk_date(cls, v):
        return _validate_iso_date(v, "entry_date")

    @field_validator("scope_type")
    @classmethod
    def _chk_scope(cls, v):
        s = (v or "HO").strip().upper()
        if s not in ("HO", "THT", "NT", "MN", "ALL"):
            raise ValueError("scope_type phải thuộc HO, THT, NT, MN hoặc ALL")
        return s

    @field_validator("direction")
    @classmethod
    def _chk_dir(cls, v):
        d = (v or "out").strip().lower()
        if d not in ("in", "out"):
            raise ValueError("direction phải là 'in' hoặc 'out'")
        return d

    @field_validator("source_type")
    @classmethod
    def _chk_src(cls, v):
        s = (v or "project").strip().lower()
        if s not in ("project", "family", "tht"):
            raise ValueError("source_type phải là 'project', 'family' hoặc 'tht'")
        return s


@router.get("/finances")
def list_finances(
    scope_type: Optional[str] = None,
    household_id: Optional[int] = None,
    team_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "view")
    allowed = _allowed_tht_team_ids(db, user)
    zero_src = {"project": 0, "family": 0, "tht": 0}
    zero_detail = {k: {"in": 0, "out": 0, "net": 0} for k in ("project", "family", "tht")}
    if allowed is not None and team_id and team_id not in allowed:
        return {
            "restricted": True,
            "summary": {
                "total_in": 0, "total_out": 0, "balance": 0,
                "by_source": dict(zero_src), "by_source_in": dict(zero_src),
                "by_source_out": dict(zero_src), "by_source_detail": zero_detail,
            },
            "items": [],
        }
    if household_id:
        _check_ops_target_scope(db, user, household_id=household_id)
    if team_id:
        _check_ops_target_scope(db, user, team_id=team_id)
    q = db.query(FinancialLogEntry)
    if scope_type:
        if scope_type.upper() != "ALL":
            require_block(user, scope_type)
        q = q.filter(FinancialLogEntry.scope_type == scope_type)
    if household_id:
        q = q.filter(FinancialLogEntry.household_id == household_id)
    if team_id:
        q = q.filter(FinancialLogEntry.team_id == team_id)
    rows = q.order_by(FinancialLogEntry.entry_date.desc(), FinancialLogEntry.id.desc()).all()
    vis_hhs = _visible_hh_ids(db, user)
    vis_teams = _visible_team_ids(db, user)
    blks = allowed_blocks_of(user)
    filtered = []
    for r in rows:
        if blks and r.scope_type and r.scope_type != "ALL" and r.scope_type not in blks:
            continue
        if allowed is not None and r.team_id and r.team_id not in allowed:
            continue
        if vis_teams is not None and r.team_id and r.team_id not in vis_teams:
            continue
        if vis_hhs is not None and r.household_id and r.household_id not in vis_hhs:
            continue
        filtered.append(r)
    rows = filtered
    by_src_in = {"project": 0, "family": 0, "tht": 0}
    by_src_out = {"project": 0, "family": 0, "tht": 0}
    tot_in, tot_out = 0, 0
    for r in rows:
        amt = r.amount_vnd or 0
        if r.direction == "in":
            tot_in += amt
            if r.source_type in by_src_in:
                by_src_in[r.source_type] += amt
        else:
            tot_out += amt
            if r.source_type in by_src_out:
                by_src_out[r.source_type] += amt
    by_src_net = {k: by_src_in[k] - by_src_out[k] for k in ("project", "family", "tht")}
    by_src_detail = {k: {"in": by_src_in[k], "out": by_src_out[k], "net": by_src_net[k]} for k in ("project", "family", "tht")}
    return {
        "summary": {
            "total_in": tot_in,
            "total_out": tot_out,
            "balance": tot_in - tot_out,
            "by_source": by_src_net,
            "by_source_in": by_src_in,
            "by_source_out": by_src_out,
            "by_source_detail": by_src_detail,
        },
        "items": [
            {
                "id": r.id, "scope_type": r.scope_type, "household_id": r.household_id, "team_id": r.team_id,
                "entry_date": r.entry_date, "direction": r.direction, "source_type": r.source_type,
                "category": r.category, "amount_vnd": r.amount_vnd, "note": r.note,
            }
            for r in rows
        ],
    }


@router.post("/finances")
def create_finance(payload: FinLogIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    _check_ops_target_scope(db, user, scope_type=payload.scope_type, team_id=payload.team_id, household_id=payload.household_id)
    row = FinancialLogEntry(**payload.model_dump(), created_by=user.id)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.put("/finances/{entry_id}")
def update_finance(entry_id: int, payload: FinLogIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit", "create")
    row = db.query(FinancialLogEntry).filter(FinancialLogEntry.id == entry_id).first()
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu")
    _check_ops_target_scope(db, user, scope_type=row.scope_type, team_id=row.team_id, household_id=row.household_id)
    _check_ops_target_scope(db, user, scope_type=payload.scope_type, team_id=payload.team_id, household_id=payload.household_id)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/finances/{entry_id}")
def delete_finance(entry_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    row = db.query(FinancialLogEntry).filter(FinancialLogEntry.id == entry_id).first()
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu")
    _check_ops_target_scope(db, user, scope_type=row.scope_type, team_id=row.team_id, household_id=row.household_id)
    db.delete(row)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 5. FLEXIBLE ATTENDANCE (CHẤM CÔNG LINH HOẠT THEO BUỔI / GIỜ & TRỪ MUỘN)
# ------------------------------------------------------------------------------
class AttendanceIn(BaseModel):
    team_id: Optional[int] = None
    household_id: Optional[int] = None
    work_date: str
    session: str = "Sáng"  # Sáng (4h) | Chiều (4h) | Cả ngày (8h)
    member_name: str = Field(..., min_length=1, max_length=120)
    task_note: str = ""
    wage_vnd: int = Field(0, ge=0, le=50_000_000)
    base_hours: Optional[float] = Field(None, ge=0, le=24)
    deducted_hours: float = Field(0.0, ge=0, le=24)
    attendance_status: str = "Có mặt"  # Có mặt | Đến muộn | Vắng mặt

    @field_validator("work_date")
    @classmethod
    def _chk_work_date(cls, v):
        return _validate_iso_date(v, "work_date")

    @field_validator("session")
    @classmethod
    def _chk_session(cls, v):
        s = (v or "Sáng").strip()
        if s not in ("Sáng", "Chiều", "Cả ngày"):
            raise ValueError("session phải là 'Sáng', 'Chiều' hoặc 'Cả ngày'")
        return s

    @field_validator("attendance_status")
    @classmethod
    def _chk_status(cls, v):
        s = (v or "Có mặt").strip()
        if s not in ("Có mặt", "Đến muộn", "Vắng mặt"):
            raise ValueError("attendance_status phải là 'Có mặt', 'Đến muộn' hoặc 'Vắng mặt'")
        return s


class AttendanceBatchIn(BaseModel):
    items: list[AttendanceIn]


def _calc_att_hours(session: str, base_hours: Optional[float], deducted_hours: float, attendance_status: str):
    base = float(base_hours) if base_hours is not None else (8.0 if session == "Cả ngày" else 4.0)
    if attendance_status == "Vắng mặt":
        return base, base, 0.0
    ded = min(base, max(0.0, float(deducted_hours or 0.0)))
    actual = max(0.0, round(base - ded, 2))
    return base, ded, actual


@router.get("/attendance")
def list_attendance(team_id: Optional[int] = None, household_id: Optional[int] = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "view")
    allowed = _allowed_tht_team_ids(db, user)
    if allowed is not None and team_id and team_id not in allowed:
        return {"restricted": True, "summary": {"total_half_days": 0, "total_sessions": 0, "total_hours": 0, "total_deducted_hours": 0, "total_days": 0, "total_wage_vnd": 0, "present_count": 0, "late_count": 0, "absent_count": 0}, "by_member": [], "items": []}
    if team_id:
        _check_ops_target_scope(db, user, team_id=team_id)
    if household_id:
        _check_ops_target_scope(db, user, household_id=household_id)
    q = db.query(AttendanceLog)
    if team_id:
        q = q.filter(AttendanceLog.team_id == team_id)
    if household_id:
        q = q.filter(AttendanceLog.household_id == household_id)
    rows = q.order_by(AttendanceLog.work_date.desc(), AttendanceLog.id.desc()).all()
    vis_hhs = _visible_hh_ids(db, user)
    vis_teams = _visible_team_ids(db, user)
    filtered = []
    for r in rows:
        if allowed is not None and r.team_id and r.team_id not in allowed:
            continue
        if vis_teams is not None and r.team_id and r.team_id not in vis_teams:
            continue
        if vis_hhs is not None and r.household_id and r.household_id not in vis_hhs:
            continue
        filtered.append(r)
    rows = filtered

    items_out = []
    by_member = {}
    tot_hours = 0.0
    tot_ded = 0.0
    tot_wage = 0
    tot_half_days = 0
    present_cnt = late_cnt = absent_cnt = 0

    for r in rows:
        base = float(r.base_hours if r.base_hours is not None else (8.0 if r.session == "Cả ngày" else 4.0))
        ded = float(r.deducted_hours or 0.0)
        st = r.attendance_status or ("Đến muộn" if ded > 0 else "Có mặt")
        act = float(r.actual_hours if r.actual_hours is not None else (0.0 if st == "Vắng mặt" else max(0.0, round(base - ded, 2))))
        wd = round(act / 8.0, 2)
        tot_hours += act
        tot_ded += ded
        tot_wage += r.wage_vnd or 0
        if st == "Vắng mặt":
            absent_cnt += 1
        elif st == "Đến muộn" or ded > 0:
            late_cnt += 1
            tot_half_days += 2 if r.session == "Cả ngày" else 1
        else:
            present_cnt += 1
            tot_half_days += 2 if r.session == "Cả ngày" else 1

        items_out.append({
            "id": r.id, "team_id": r.team_id, "household_id": r.household_id,
            "work_date": r.work_date, "session": r.session, "member_name": r.member_name,
            "task_note": r.task_note, "wage_vnd": r.wage_vnd,
            "base_hours": base, "deducted_hours": ded, "actual_hours": act,
            "work_days": wd, "attendance_status": st,
        })

        mkey = r.member_name.strip()
        if mkey not in by_member:
            by_member[mkey] = {
                "member_name": mkey, "sessions_count": 0,
                "present_count": 0, "late_count": 0, "absent_count": 0,
                "total_hours": 0.0, "total_deducted_hours": 0.0,
                "total_days": 0.0, "total_wage_vnd": 0,
            }
        bm = by_member[mkey]
        bm["sessions_count"] += 1
        if st == "Vắng mặt":
            bm["absent_count"] += 1
        elif st == "Đến muộn" or ded > 0:
            bm["late_count"] += 1
        else:
            bm["present_count"] += 1
        bm["total_hours"] = round(bm["total_hours"] + act, 2)
        bm["total_deducted_hours"] = round(bm["total_deducted_hours"] + ded, 2)
        bm["total_days"] = round(bm["total_hours"] / 8.0, 2)
        bm["total_wage_vnd"] += r.wage_vnd or 0

    member_summary = []
    for bm in sorted(by_member.values(), key=lambda x: (-x["total_hours"], x["member_name"])):
        attended = bm["present_count"] + bm["late_count"]
        bm["participation_rate"] = round(attended * 100.0 / bm["sessions_count"], 1) if bm["sessions_count"] else 0.0
        member_summary.append(bm)

    return {
        "summary": {
            "total_half_days": tot_half_days,
            "total_sessions": len(rows),
            "total_hours": round(tot_hours, 2),
            "total_deducted_hours": round(tot_ded, 2),
            "total_days": round(tot_hours / 8.0, 2),
            "total_wage_vnd": tot_wage,
            "present_count": present_cnt,
            "late_count": late_cnt,
            "absent_count": absent_cnt,
        },
        "by_member": member_summary,
        "items": items_out,
    }


@router.post("/attendance")
def create_attendance(payload: AttendanceIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    _check_ops_target_scope(db, user, team_id=payload.team_id, household_id=payload.household_id)
    base, ded, act = _calc_att_hours(payload.session, payload.base_hours, payload.deducted_hours, payload.attendance_status)
    data = payload.model_dump()
    data["base_hours"] = base
    data["deducted_hours"] = ded
    data["actual_hours"] = act
    row = AttendanceLog(**data, created_by=user.id)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.post("/attendance/batch")
def create_attendance_batch(payload: AttendanceBatchIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    created_ids = []
    for item in payload.items:
        _check_ops_target_scope(db, user, team_id=item.team_id, household_id=item.household_id)
        base, ded, act = _calc_att_hours(item.session, item.base_hours, item.deducted_hours, item.attendance_status)
        data = item.model_dump()
        data["base_hours"] = base
        data["deducted_hours"] = ded
        data["actual_hours"] = act
        row = AttendanceLog(**data, created_by=user.id)
        db.add(row)
        db.flush()
        created_ids.append(row.id)
    db.commit()
    return {"created": len(created_ids), "ids": created_ids}


@router.put("/attendance/{att_id}")
def update_attendance(att_id: int, payload: AttendanceIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit", "create")
    row = db.query(AttendanceLog).filter(AttendanceLog.id == att_id).first()
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu")
    _check_ops_target_scope(db, user, team_id=row.team_id, household_id=row.household_id)
    _check_ops_target_scope(db, user, team_id=payload.team_id, household_id=payload.household_id)
    base, ded, act = _calc_att_hours(payload.session, payload.base_hours, payload.deducted_hours, payload.attendance_status)
    data = payload.model_dump()
    data["base_hours"] = base
    data["deducted_hours"] = ded
    data["actual_hours"] = act
    for k, v in data.items():
        setattr(row, k, v)
    db.commit()
    return {"ok": True}


@router.delete("/attendance/{att_id}")
def delete_attendance(att_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    row = db.query(AttendanceLog).filter(AttendanceLog.id == att_id).first()
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu")
    _check_ops_target_scope(db, user, team_id=row.team_id, household_id=row.household_id)
    db.delete(row)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 6. PRODUCTION LOGS, FIXED ASSETS & MATERIALS (THT / HO / MN)
# ------------------------------------------------------------------------------
class ProdLogIn(BaseModel):
    scope_type: str = "THT"
    team_id: Optional[int] = None
    household_id: Optional[int] = None
    log_date: str
    log_kind: str = "production"
    item_name: str = Field(..., min_length=1, max_length=180)
    quantity: float = Field(0, ge=0, le=1_000_000)
    unit: str = ""
    value_vnd: int = Field(0, ge=0, le=50_000_000_000)
    status: str = "Tốt"
    notes: str = ""

    @field_validator("log_date")
    @classmethod
    def _chk_log_date(cls, v):
        return _validate_iso_date(v, "log_date")

    @field_validator("scope_type")
    @classmethod
    def _chk_scope(cls, v):
        s = (v or "THT").strip().upper()
        if s not in ("THT", "HO", "MN", "NT", "ALL"):
            raise ValueError("scope_type phải thuộc THT, HO, MN, NT hoặc ALL")
        return s

    @field_validator("log_kind")
    @classmethod
    def _chk_kind(cls, v):
        k = (v or "production").strip().lower()
        if k not in ("production", "fixed_asset", "nursery_supply", "supply", "mn_raw", "mn_tech", "training"):
            raise ValueError("log_kind không hợp lệ")
        return k


@router.get("/production")
def list_production(
    scope_type: Optional[str] = None,
    log_kind: Optional[str] = None,
    team_id: Optional[int] = None,
    household_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "view")
    allowed = _allowed_tht_team_ids(db, user)
    if allowed is not None and team_id and team_id not in allowed:
        return {"restricted": True, "items": []}
    if team_id:
        _check_ops_target_scope(db, user, team_id=team_id)
    if household_id:
        _check_ops_target_scope(db, user, household_id=household_id)
    q = db.query(ProductionLog)
    if scope_type:
        if scope_type.upper() != "ALL":
            require_block(user, scope_type)
        q = q.filter(ProductionLog.scope_type == scope_type)
    if log_kind:
        q = q.filter(ProductionLog.log_kind == log_kind)
    if team_id:
        q = q.filter(ProductionLog.team_id == team_id)
    if household_id:
        q = q.filter(ProductionLog.household_id == household_id)
    rows = q.order_by(ProductionLog.log_date.desc(), ProductionLog.id.desc()).all()
    vis_hhs = _visible_hh_ids(db, user)
    vis_teams = _visible_team_ids(db, user)
    blks = allowed_blocks_of(user)
    filtered = []
    for r in rows:
        if blks and r.scope_type and r.scope_type != "ALL" and r.scope_type not in blks:
            continue
        if allowed is not None and r.team_id and r.team_id not in allowed:
            continue
        if vis_teams is not None and r.team_id and r.team_id not in vis_teams:
            continue
        if vis_hhs is not None and r.household_id and r.household_id not in vis_hhs:
            continue
        filtered.append(r)
    rows = filtered
    return {
        "items": [
            {
                "id": r.id, "scope_type": r.scope_type, "team_id": r.team_id, "household_id": r.household_id,
                "log_date": r.log_date, "log_kind": r.log_kind, "item_name": r.item_name,
                "quantity": r.quantity, "unit": r.unit, "value_vnd": r.value_vnd,
                "status": r.status, "notes": r.notes,
            }
            for r in rows
        ]
    }


@router.post("/production")
def create_production(payload: ProdLogIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    _check_ops_target_scope(db, user, scope_type=payload.scope_type, team_id=payload.team_id, household_id=payload.household_id)
    row = ProductionLog(**payload.model_dump(), created_by=user.id)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.put("/production/{pid}")
def update_production(pid: int, payload: ProdLogIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit", "create")
    row = db.query(ProductionLog).filter(ProductionLog.id == pid).first()
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu")
    _check_ops_target_scope(db, user, scope_type=row.scope_type, team_id=row.team_id, household_id=row.household_id)
    _check_ops_target_scope(db, user, scope_type=payload.scope_type, team_id=payload.team_id, household_id=payload.household_id)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    db.commit()
    return {"ok": True}


@router.get("/household-relations/{hh_id}")
def get_household_relations(hh_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "view")
    from models import ProjectActivity
    hh = db.query(Household).filter(
        Household.id == hh_id,
        Household.archived_at.is_(None),
    ).first()
    if not hh:
        raise HTTPException(404, "Không tìm thấy thành viên")
    check_scope(user, hh)
    tg = hh.target_group_code or "HO"
    acts = db.query(ProjectActivity).filter(ProjectActivity.target_group_code == tg).order_by(ProjectActivity.start_date.desc(), ProjectActivity.id.desc()).all()
    prod_rows = db.query(ProductionLog).filter(ProductionLog.household_id == hh_id).order_by(ProductionLog.log_date.desc(), ProductionLog.id.desc()).all()
    fin_rows = db.query(FinancialLogEntry).filter(FinancialLogEntry.household_id == hh_id).order_by(FinancialLogEntry.entry_date.desc(), FinancialLogEntry.id.desc()).all()

    def _pdict(r):
        return {
            "id": r.id, "scope_type": r.scope_type, "team_id": r.team_id, "household_id": r.household_id,
            "log_date": r.log_date, "log_kind": r.log_kind, "item_name": r.item_name,
            "quantity": r.quantity, "unit": r.unit, "value_vnd": r.value_vnd,
            "status": r.status, "notes": r.notes,
        }

    trainings = [_pdict(r) for r in prod_rows if r.log_kind == "training"]
    assets = [_pdict(r) for r in prod_rows if r.log_kind == "fixed_asset"]
    diaries = [_pdict(r) for r in prod_rows if r.log_kind not in ("training", "fixed_asset")]
    finances = [
        {
            "id": r.id, "scope_type": r.scope_type, "household_id": r.household_id, "team_id": r.team_id,
            "entry_date": r.entry_date, "direction": r.direction, "source_type": r.source_type,
            "category": r.category, "amount_vnd": r.amount_vnd, "note": r.note,
        }
        for r in fin_rows
    ]
    fin_in = sum(f["amount_vnd"] or 0 for f in finances if f["direction"] == "in")
    fin_out = sum(f["amount_vnd"] or 0 for f in finances if f["direction"] != "in")
    return {
        "activities": [
            {
                "id": a.id, "activity_code": a.code, "code": a.code,
                "title": a.title_vi, "title_vi": a.title_vi,
                "target_group_code": a.target_group_code, "start_date": a.start_date,
                "end_date": a.end_date, "status": a.status,
                "budget_mcnv_vnd": a.budget_planned, "budget_planned": a.budget_planned,
                "location": a.location_detail, "location_detail": a.location_detail,
            }
            for a in acts
        ],
        "trainings": trainings,
        "assets": assets,
        "diaries": diaries,
        "finances": finances,
        "kpi": {
            "activity_count": len(acts),
            "training_count": len(trainings),
            "asset_count": len(assets),
            "asset_value_vnd": sum(a["value_vnd"] or 0 for a in assets),
            "diary_count": len(diaries),
            "fin_in": fin_in,
            "fin_out": fin_out,
            "fin_balance": fin_in - fin_out,
        },
    }


@router.delete("/production/{pid}")
def delete_production(pid: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    row = db.query(ProductionLog).filter(ProductionLog.id == pid).first()
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu")
    _check_ops_target_scope(db, user, scope_type=row.scope_type, team_id=row.team_id, household_id=row.household_id)
    db.delete(row)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 7. PROJECT DOCUMENTS VAULT
# ------------------------------------------------------------------------------
@router.get("/documents")
def list_documents(scope_type: Optional[str] = None, team_id: Optional[int] = None, household_id: Optional[int] = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "view")
    if team_id:
        _check_ops_target_scope(db, user, team_id=team_id)
    if household_id:
        _check_ops_target_scope(db, user, household_id=household_id)
    q = db.query(ProjectDocument)
    if scope_type and scope_type != "ALL":
        require_block(user, scope_type)
        q = q.filter(ProjectDocument.scope_type == scope_type)
    if team_id:
        q = q.filter(ProjectDocument.team_id == team_id)
    if household_id:
        q = q.filter(ProjectDocument.household_id == household_id)
    rows = q.order_by(ProjectDocument.id.desc()).all()
    vis_hhs = _visible_hh_ids(db, user)
    vis_teams = _visible_team_ids(db, user)
    blks = allowed_blocks_of(user)
    filtered = []
    for d in rows:
        if blks and d.scope_type and d.scope_type != "ALL" and d.scope_type not in blks:
            continue
        if vis_teams is not None and d.team_id and d.team_id not in vis_teams:
            continue
        if vis_hhs is not None and d.household_id and d.household_id not in vis_hhs:
            continue
        filtered.append(d)
    rows = filtered
    return {
        "documents": [
            {
                "id": d.id, "scope_type": d.scope_type, "team_id": d.team_id, "household_id": d.household_id,
                "doc_category": d.doc_category, "title": d.title, "file_url": d.file_url,
                "file_name": d.file_name, "notes": d.notes, "uploaded_by": d.uploaded_by,
                "created_at": d.created_at.strftime("%Y-%m-%d") if d.created_at else "",
            }
            for d in rows
        ]
    }


@router.post("/documents")
async def upload_document(
    file: UploadFile = File(...),
    scope_type: str = Form("THT"),
    team_id: Optional[int] = Form(None),
    household_id: Optional[int] = Form(None),
    doc_category: str = Form("Tập huấn"),
    title: str = Form(""),
    notes: str = Form(""),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "create", "edit")
    _check_ops_target_scope(db, user, scope_type=scope_type, team_id=team_id, household_id=household_id)
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_DOC_EXTS:
        raise HTTPException(
            400,
            "Định dạng tệp không được phép. Chỉ chấp nhận PDF, Word, Excel, CSV và ảnh (JPG/PNG/WEBP).",
        )
    content = await file.read()
    if not content or len(content) > 25 * 1024 * 1024:
        raise HTTPException(400, "Tệp không hợp lệ hoặc vượt quá 25MB")
    if ext in _IMAGE_DOC_EXTS and not is_readable_image(content):
        raise HTTPException(400, "Tệp ảnh không hợp lệ")
    docs_dir = os.path.join(MEDIA_DIR, "docs")
    os.makedirs(docs_dir, exist_ok=True)
    safe_scope = re.sub(r"[^A-Za-z0-9_-]", "", scope_type or "THT")[:16] or "THT"
    fname = f"doc_{safe_scope}_{int(time.time())}_{user.id}{ext}"
    with open(os.path.join(docs_dir, fname), "wb") as f:
        f.write(content)
    row = ProjectDocument(
        scope_type=scope_type, team_id=team_id, household_id=household_id,
        doc_category=doc_category, title=title.strip() or (file.filename or fname),
        file_url=f"/media/docs/{fname}", file_name=file.filename or fname,
        notes=notes, uploaded_by=getattr(user, "full_name", "") or user.username, created_by=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "file_url": row.file_url}


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    row = db.query(ProjectDocument).filter(ProjectDocument.id == doc_id).first()
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu")
    _check_ops_target_scope(db, user, scope_type=row.scope_type, team_id=row.team_id, household_id=row.household_id)
    db.delete(row)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 8. VILLAGE LEADER INSPECTIONS (HOUSEHOLD + LIVESTOCK / CHĂN NUÔI)
# ------------------------------------------------------------------------------
class LeaderCheckIn(BaseModel):
    village_id: Optional[int] = None
    household_id: int = Field(..., ge=1)
    check_type: str = "ho"  # ho | chan_nuoi
    check_date: str
    inspector_name: str = ""
    breed_support_ok: bool = False
    material_support_ok: bool = False
    counterpart_ok: bool = False
    training_round: str = ""
    plan_support_ok: bool = False
    progress_pct: int = Field(0, ge=0, le=100)
    notes: str = ""

    @field_validator("check_date")
    @classmethod
    def _chk_date(cls, v):
        return _validate_iso_date(v, "check_date")

    @field_validator("check_type")
    @classmethod
    def _chk_type(cls, v):
        t = (v or "ho").strip().lower()
        if t not in ("ho", "chan_nuoi"):
            raise ValueError("check_type phải là 'ho' hoặc 'chan_nuoi'")
        return t


@router.get("/leader-checks")
def list_leader_checks(check_type: Optional[str] = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "view")
    q = db.query(LeaderCheckLog)
    if check_type:
        q = q.filter(LeaderCheckLog.check_type == check_type)
    rows = q.order_by(LeaderCheckLog.check_date.desc(), LeaderCheckLog.id.desc()).all()
    vis_hhs = _visible_hh_ids(db, user)
    if vis_hhs is not None:
        rows = [r for r in rows if r.household_id in vis_hhs]
    hhs = {h.id: h for h in db.query(Household).all()}
    return {
        "items": [
            {
                "id": r.id, "village_id": r.village_id, "household_id": r.household_id,
                "smart_id": hhs[r.household_id].smart_id if r.household_id in hhs else "",
                "head_name": hhs[r.household_id].head_name if r.household_id in hhs else "",
                "check_type": r.check_type, "check_date": r.check_date, "inspector_name": r.inspector_name,
                "breed_support_ok": r.breed_support_ok, "material_support_ok": r.material_support_ok,
                "counterpart_ok": r.counterpart_ok, "training_round": r.training_round,
                "plan_support_ok": r.plan_support_ok, "progress_pct": r.progress_pct, "notes": r.notes,
            }
            for r in rows
        ]
    }


@router.post("/leader-checks")
def create_leader_check(payload: LeaderCheckIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    _check_ops_target_scope(db, user, household_id=payload.household_id, village_id=payload.village_id)
    row = LeaderCheckLog(**payload.model_dump(), created_by=user.id)
    if not row.inspector_name:
        row.inspector_name = getattr(user, "full_name", "") or user.username
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


@router.delete("/leader-checks/{cid}")
def delete_leader_check(cid: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    row = db.query(LeaderCheckLog).filter(LeaderCheckLog.id == cid).first()
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu")
    _check_ops_target_scope(db, user, household_id=row.household_id, village_id=row.village_id)
    db.delete(row)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 9. SIMPLE FIELD OFFICER QUICK PROFILE UPDATE (NAME, ADDRESS, PROGRESS)
# ------------------------------------------------------------------------------
class QuickHhUpdate(BaseModel):
    head_name: Optional[str] = None
    address: Optional[str] = None
    status: Optional[str] = None


@router.put("/quick-hh/{hh_id}")
def quick_update_hh(hh_id: int, payload: QuickHhUpdate, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit")
    h = db.query(Household).filter(
        Household.id == hh_id,
        Household.archived_at.is_(None),
    ).first()
    if not h:
        raise HTTPException(404, "Household not found")
    check_scope(user, h)
    if payload.head_name and payload.head_name.strip():
        h.head_name = payload.head_name.strip()
    if payload.status and payload.status.strip():
        h.status = payload.status.strip()
    h.last_updated_at = datetime.utcnow()
    audit(db, user, "update", "households", hh_id, f"Quick update: {h.head_name}")
    db.commit()
    return {"ok": True}
