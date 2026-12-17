# -*- coding: utf-8 -*-
"""Digitized Individual Household (HO) Production Plans Router."""
import io
import json
import os
import re
from typing import Optional

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import or_
from sqlalchemy.orm import Session

from auth import audit, check_scope, get_current_user, require, require_block, require_commune, scope_commune
from database import get_db
from models import (
    BudgetItem,
    Household,
    HouseholdProductionPlan,
    LivelihoodModel,
    MePeriodicRecord,
    ProjectActivity,
    SupportPackage,
)

router = APIRouter(prefix="/api/ho-plans", tags=["ho-plans"])

DATA_JSON = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data_ho_plans.json")
_FORMULA_PREFIXES = ("=", "+", "-", "@")
_VALID_PLAN_STATUSES = {
    "Bản nháp", "Chờ duyệt", "Đã phê duyệt", "Đang triển khai", "Hoàn thành", "Tạm dừng",
    "draft", "pending", "approved", "in_progress", "completed", "paused",
}


def _safe_excel(val):
    if isinstance(val, str) and val and val.lstrip().startswith(_FORMULA_PREFIXES):
        return "'" + val
    return val


def _apply_commune_filter(q, sc: Optional[str]):
    if sc == "HP":
        return q.filter(
            or_(
                HouseholdProductionPlan.commune_name.ilike("%Hướng Phùng%"),
                HouseholdProductionPlan.commune_name.ilike("%Huong Phung%"),
                HouseholdProductionPlan.commune_name == "HP",
            )
        )
    if sc == "HL":
        return q.filter(
            or_(
                HouseholdProductionPlan.commune_name.ilike("%Hướng Lập%"),
                HouseholdProductionPlan.commune_name.ilike("%Huong Lap%"),
                HouseholdProductionPlan.commune_name == "HL",
            )
        )
    return q


def _verify_plan_household(db: Session, user, household_id: Optional[int]):
    if household_id is None:
        return None
    hh = db.query(Household).filter(
        Household.id == household_id,
        Household.archived_at.is_(None),
    ).first()
    if not hh:
        raise HTTPException(404, "Không tìm thấy hộ gia đình liên kết / Linked household not found")
    check_scope(user, hh)
    return hh


def _parse_vnd_int(val) -> int:
    if val is None:
        return 0
    if isinstance(val, (int, float)):
        return int(round(val))
    digits = re.sub(r"[^0-9]", "", str(val))
    return int(digits) if digits else 0


def compute_plan_totals(budget_rows: Optional[list[dict]], fallback_mcnv: int = 0, fallback_cp: int = 0) -> tuple[int, int, int]:
    """Derive MCNV, counterpart, and total VND from itemized budget_rows when present."""
    if budget_rows:
        mcnv = 0
        cp = 0
        has_row_value = False
        for row in budget_rows:
            if not isinstance(row, dict):
                continue
            amt = _parse_vnd_int(row.get("total"))
            if amt <= 0:
                continue
            has_row_value = True
            src = (row.get("source") or "").strip().lower()
            if "mcnv" in src:
                mcnv += amt
            elif (
                "đối ứng" in src
                or "doi ung" in src
                or "tự có" in src
                or "tu co" in src
                or src.startswith("hộ")
                or src.startswith("ho ")
                or src in ("ho", "hộ")
                or "tht" in src
            ):
                cp += amt
            else:
                mcnv += amt
        if has_row_value:
            return mcnv, cp, mcnv + cp
    mcnv_v = max(0, int(fallback_mcnv or 0))
    cp_v = max(0, int(fallback_cp or 0))
    return mcnv_v, cp_v, mcnv_v + cp_v


def batch_code_for_cycle(cycle_label: Optional[str]) -> str:
    lbl = (cycle_label or "").strip().lower()
    if "đợt 1" in lbl or "dot 1" in lbl or "batch 1" in lbl:
        return "ACT-2026-02"
    return "ACT-2026-03"


def batch_display_label(cycle_label: Optional[str]) -> str:
    code = batch_code_for_cycle(cycle_label)
    lbl = (cycle_label or "").strip()
    if code == "ACT-2026-02":
        return lbl or "Đợt 1 - 2026"
    if lbl and "đợt 2" not in lbl.lower():
        return f"Đợt 2 — {lbl}"
    return lbl or "Đợt 2 (Chu kỳ 1)"


def _fmt_vnd_vi(n: int) -> str:
    return f"{int(round(n or 0)):,}".replace(",", ".")


def sync_ho_budget_rollups(db: Session, household_ids: Optional[set[int]] = None) -> dict:
    """Single source of truth rollup:
    HouseholdProductionPlan (per-batch household details)
      -> LivelihoodModel, SupportPackage, MePeriodicRecord (CS-C02)
      -> BudgetItem & ProjectActivity for ACT-2026-02 (Đợt 1) and ACT-2026-03 (Đợt 2).
    """
    all_plans = db.query(HouseholdProductionPlan).order_by(HouseholdProductionPlan.id.asc()).all()
    if not all_plans:
        return {"batches": {}, "total_mcnv": 0, "total_counterpart": 0, "total_invest": 0}

    by_hh: dict[int, list[HouseholdProductionPlan]] = {}
    batches: dict[str, dict] = {
        "ACT-2026-02": {"mcnv": 0, "counterpart": 0, "total": 0, "count": 0},
        "ACT-2026-03": {"mcnv": 0, "counterpart": 0, "total": 0, "count": 0},
    }

    for p in all_plans:
        mcnv = int(p.mcnv_support_vnd or 0)
        cp = int(p.counterpart_vnd or 0)
        tot = mcnv + cp
        if p.total_invest_vnd != tot:
            p.total_invest_vnd = tot
        if p.household_id:
            by_hh.setdefault(p.household_id, []).append(p)
        bcode = batch_code_for_cycle(p.cycle_label)
        batches[bcode]["mcnv"] += mcnv
        batches[bcode]["counterpart"] += cp
        batches[bcode]["total"] += tot
        batches[bcode]["count"] += 1

    target_hh_ids = set(household_ids) if household_ids is not None else set(by_hh.keys())
    for hh_id in target_hh_ids:
        plans = by_hh.get(hh_id, [])
        mcnv_sum = sum(int(p.mcnv_support_vnd or 0) for p in plans)
        cp_sum = sum(int(p.counterpart_vnd or 0) for p in plans)

        lm = db.query(LivelihoodModel).filter(LivelihoodModel.household_id == hh_id).first()
        if lm:
            lm.support_amount_vnd = mcnv_sum

        pkgs = db.query(SupportPackage).filter(SupportPackage.household_id == hh_id).order_by(SupportPackage.id.asc()).all()
        plan_pkg = next((pk for pk in pkgs if pk.funding_source == "MCNV (Kế hoạch hộ)"), None)
        if plan_pkg is None:
            plan_pkg = next((pk for pk in pkgs if (pk.funding_source or "").strip().upper() == "MCNV"), None)
        if plan_pkg is not None:
            plan_pkg.support_cash_vnd = float(mcnv_sum)
            plan_pkg.counterpart_vnd = float(cp_sum)
        elif mcnv_sum > 0 or cp_sum > 0:
            db.add(SupportPackage(
                household_id=hh_id,
                funding_source="MCNV (Kế hoạch hộ)",
                support_cash_vnd=float(mcnv_sum),
                counterpart_vnd=float(cp_sum),
            ))

        rec = db.query(MePeriodicRecord).filter(
            MePeriodicRecord.household_id == hh_id,
            MePeriodicRecord.indicator_code == "CS-C02",
        ).first()
        if rec:
            rec.value_num = float(mcnv_sum)

    for bcode, stats in batches.items():
        mcnv = stats["mcnv"]
        cp = stats["counterpart"]
        tot = stats["total"]
        bi_mcnv = (
            db.query(BudgetItem)
            .filter(BudgetItem.dot_ho_tro == bcode, BudgetItem.source == "MCNV")
            .order_by(BudgetItem.id.asc())
            .first()
        )
        if bi_mcnv:
            bi_mcnv.planned_vnd = mcnv
            bi_mcnv.disbursed_vnd = mcnv
        bi_cp = (
            db.query(BudgetItem)
            .filter(BudgetItem.dot_ho_tro == bcode, BudgetItem.source != "MCNV")
            .order_by(BudgetItem.id.asc())
            .first()
        )
        if bi_cp:
            bi_cp.planned_vnd = cp
            bi_cp.disbursed_vnd = cp
        act = db.query(ProjectActivity).filter(ProjectActivity.code == bcode).first()
        if act:
            act.budget_planned = tot
            act.budget_actual = mcnv
            if bcode == "ACT-2026-02":
                act.notes = f"MCNV: {_fmt_vnd_vi(mcnv)}đ | Đối ứng: {_fmt_vnd_vi(cp)}đ"
            else:
                act.notes = (
                    f"MCNV: {_fmt_vnd_vi(mcnv)}đ (tổng từ {stats['count']} kế hoạch hộ; "
                    f"đã gồm vắc-xin/thú y trong kế hoạch hộ, chưa gồm vận chuyển/chi chung) | Đối ứng: {_fmt_vnd_vi(cp)}đ"
                )

    total_mcnv = sum(v["mcnv"] for v in batches.values())
    total_cp = sum(v["counterpart"] for v in batches.values())
    return {
        "batches": batches,
        "total_mcnv": total_mcnv,
        "total_counterpart": total_cp,
        "total_invest": total_mcnv + total_cp,
    }


def ensure_ho_plans(db: Session):
    if db.query(HouseholdProductionPlan).count() > 0:
        return
    if not os.path.isfile(DATA_JSON):
        return
    with open(DATA_JSON, "r", encoding="utf-8") as f:
        rows = json.load(f)
    for r in rows:
        db.add(HouseholdProductionPlan(
            category=r.get("category", "Chăn nuôi Lợn"),
            woman_name=r.get("woman_name", ""),
            birth_year_woman=str(r.get("birth_year_woman", "")),
            head_name=r.get("head_name", ""),
            birth_year_head=str(r.get("birth_year_head", "")),
            phone=r.get("phone", ""),
            village_name=r.get("village_name", ""),
            commune_name=r.get("commune_name", ""),
            members_count=int(r.get("members_count") or 4),
            labor_count=int(r.get("labor_count") or 2),
            current_income=r.get("current_income", ""),
            model_title=r.get("model_title", ""),
            reason=r.get("reason", ""),
            objective=r.get("objective", ""),
            advantages=r.get("advantages", ""),
            difficulties=r.get("difficulties", ""),
            mcnv_support_vnd=int(r.get("mcnv_support_vnd") or 0),
            counterpart_vnd=int(r.get("counterpart_vnd") or 0),
            total_invest_vnd=int(r.get("total_invest_vnd") or 0),
            year1_vnd=int(r.get("year1_vnd") or 0),
            year2_vnd=int(r.get("year2_vnd") or 0),
            year3_vnd=int(r.get("year3_vnd") or 0),
            expected_income_text=r.get("expected_income_text", ""),
            payback_period=r.get("payback_period", ""),
            budget_rows_json=json.dumps(r.get("budget_rows") or [], ensure_ascii=False),
            risk_rows_json=json.dumps(r.get("risk_rows") or [], ensure_ascii=False),
            doc_url=r.get("doc_url", ""),
            pdf_url=r.get("pdf_url", ""),
            cycle_label=r.get("cycle_label", "Chu kỳ 1 (2026-2029)"),
            status="Đã phê duyệt",
        ))
    db.commit()


def _plan_dict(p: HouseholdProductionPlan, hh_map: dict = None) -> dict:
    hh = (hh_map or {}).get(p.household_id) if p.household_id else None
    vname = p.village_name or (hh.village.name_vi if hh and hh.village else "")
    cname = p.commune_name or (hh.village.commune.name_vi if hh and hh.village and hh.village.commune else "")
    return {
        "id": p.id,
        "household_id": p.household_id,
        "smart_id": hh.smart_id if hh else "",
        "category": p.category,
        "woman_name": p.woman_name,
        "birth_year_woman": p.birth_year_woman,
        "head_name": p.head_name,
        "birth_year_head": p.birth_year_head,
        "phone": p.phone,
        "village_name": vname,
        "commune_name": cname,
        "members_count": p.members_count,
        "labor_count": p.labor_count,
        "current_income": p.current_income,
        "model_title": p.model_title,
        "reason": p.reason,
        "objective": p.objective,
        "advantages": p.advantages,
        "difficulties": p.difficulties,
        "mcnv_support_vnd": p.mcnv_support_vnd,
        "counterpart_vnd": p.counterpart_vnd,
        "total_invest_vnd": p.total_invest_vnd,
        "year1_vnd": p.year1_vnd,
        "year2_vnd": p.year2_vnd,
        "year3_vnd": p.year3_vnd,
        "expected_income_text": p.expected_income_text,
        "payback_period": p.payback_period,
        "budget_rows": json.loads(p.budget_rows_json or "[]"),
        "risk_rows": json.loads(p.risk_rows_json or "[]"),
        "doc_url": p.doc_url,
        "pdf_url": p.pdf_url,
        "cycle_label": p.cycle_label,
        "batch_code": batch_code_for_cycle(p.cycle_label),
        "batch_label": batch_display_label(p.cycle_label),
        "status": p.status,
    }


class HoPlanIn(BaseModel):
    household_id: Optional[int] = None
    category: str = Field(..., min_length=1, max_length=80)
    woman_name: str = Field(..., min_length=1, max_length=120)
    birth_year_woman: str = ""
    head_name: str = ""
    birth_year_head: str = ""
    phone: str = ""
    village_name: str = ""
    commune_name: str = "Hướng Phùng"
    members_count: int = Field(4, ge=0, le=50)
    labor_count: int = Field(2, ge=0, le=50)
    current_income: str = ""
    model_title: str = ""
    reason: str = ""
    objective: str = ""
    advantages: str = ""
    difficulties: str = ""
    mcnv_support_vnd: int = Field(0, ge=0, le=50_000_000_000)
    counterpart_vnd: int = Field(0, ge=0, le=50_000_000_000)
    total_invest_vnd: int = Field(0, ge=0, le=50_000_000_000)
    year1_vnd: int = Field(0, ge=0, le=50_000_000_000)
    year2_vnd: int = Field(0, ge=0, le=50_000_000_000)
    year3_vnd: int = Field(0, ge=0, le=50_000_000_000)
    expected_income_text: str = ""
    payback_period: str = ""
    budget_rows: Optional[list[dict]] = None
    risk_rows: Optional[list[dict]] = None
    cycle_label: str = "Chu kỳ 1 (2026-2029)"
    status: str = "Đang triển khai"

    @field_validator("status")
    @classmethod
    def _chk_status(cls, v):
        s = (v or "Đang triển khai").strip()
        if s not in _VALID_PLAN_STATUSES:
            raise ValueError(f"Trạng thái kế hoạch không hợp lệ: {s}")
        return s

    @model_validator(mode="after")
    def _chk_labor_vs_members(self):
        if self.members_count > 0 and self.labor_count > self.members_count:
            raise ValueError("Số lao động không thể lớn hơn số nhân khẩu / labor_count <= members_count")
        return self


@router.get("")
def list_ho_plans(
    category: Optional[str] = None,
    village: Optional[str] = None,
    cycle: Optional[str] = None,
    household_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "view")
    require_block(user, "HO")
    ensure_ho_plans(db)
    q = db.query(HouseholdProductionPlan)
    if household_id is not None:
        _verify_plan_household(db, user, household_id)
        q = q.filter(HouseholdProductionPlan.household_id == household_id)
    q = _apply_commune_filter(q, scope_commune(user))
    all_rows = q.order_by(HouseholdProductionPlan.category.asc(), HouseholdProductionPlan.id.asc()).all()
    hh_ids = {p.household_id for p in all_rows if p.household_id}
    hh_map = {h.id: h for h in db.query(Household).filter(Household.id.in_(hh_ids)).all()} if hh_ids else {}

    by_cat = {}
    for p in all_rows:
        c = p.category or "Khác"
        if c not in by_cat:
            by_cat[c] = {"count": 0, "mcnv": 0, "counterpart": 0, "total": 0}
        by_cat[c]["count"] += 1
        by_cat[c]["mcnv"] += p.mcnv_support_vnd or 0
        by_cat[c]["counterpart"] += p.counterpart_vnd or 0
        by_cat[c]["total"] += p.total_invest_vnd or 0

    by_cycle = {}
    for p in all_rows:
        cy = p.cycle_label or "Khác"
        if cy not in by_cycle:
            by_cycle[cy] = {"batch_code": batch_code_for_cycle(cy), "batch_label": batch_display_label(cy), "count": 0, "mcnv": 0, "counterpart": 0, "total": 0}
        by_cycle[cy]["count"] += 1
        by_cycle[cy]["mcnv"] += p.mcnv_support_vnd or 0
        by_cycle[cy]["counterpart"] += p.counterpart_vnd or 0
        by_cycle[cy]["total"] += p.total_invest_vnd or 0

    filtered = all_rows
    if category and category != "ALL":
        filtered = [p for p in filtered if p.category == category]
    if village and village != "ALL":
        filtered = [p for p in filtered if p.village_name == village]
    if cycle and cycle != "ALL":
        filtered = [p for p in filtered if p.cycle_label == cycle]

    villages = sorted({p.village_name for p in all_rows if p.village_name})
    cycles = sorted({p.cycle_label for p in all_rows if p.cycle_label})

    return {
        "items": [_plan_dict(p, hh_map) for p in filtered],
        "summary": {
            "total_all": len(all_rows),
            "total_filtered": len(filtered),
            "mcnv_vnd": sum(p.mcnv_support_vnd or 0 for p in filtered),
            "counterpart_vnd": sum(p.counterpart_vnd or 0 for p in filtered),
            "total_invest_vnd": sum(p.total_invest_vnd or 0 for p in filtered),
            "total_labor": sum(p.labor_count or 0 for p in filtered),
            "with_pdf": sum(1 for p in filtered if p.pdf_url),
            "with_doc": sum(1 for p in filtered if p.doc_url),
            "by_category": by_cat,
            "by_cycle": by_cycle,
            "villages": villages,
            "cycles": cycles,
        },
    }


@router.get("/templates")
def get_ho_plan_templates(db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "view")
    require_block(user, "HO")
    ensure_ho_plans(db)
    templates = {}
    for p in db.query(HouseholdProductionPlan).order_by(HouseholdProductionPlan.id.asc()).all():
        cat = p.category or "Mô hình khác"
        if cat in templates:
            continue
        b = json.loads(p.budget_rows_json or "[]")
        r = json.loads(p.risk_rows_json or "[]")
        if b or r:
            templates[cat] = {
                "model_title": p.model_title,
                "reason": p.reason,
                "objective": p.objective,
                "advantages": p.advantages,
                "difficulties": p.difficulties,
                "expected_income_text": p.expected_income_text,
                "payback_period": p.payback_period,
                "budget_rows": b,
                "risk_rows": r,
            }
    return {"templates": templates}


@router.post("")
def create_ho_plan(payload: HoPlanIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    require_block(user, "HO")
    require_commune(user, payload.commune_name)
    _verify_plan_household(db, user, payload.household_id)
    mcnv_vnd, cp_vnd, tot = compute_plan_totals(payload.budget_rows, payload.mcnv_support_vnd, payload.counterpart_vnd)
    p = HouseholdProductionPlan(
        household_id=payload.household_id,
        category=payload.category,
        woman_name=payload.woman_name.strip(),
        birth_year_woman=payload.birth_year_woman,
        head_name=payload.head_name.strip(),
        birth_year_head=payload.birth_year_head,
        phone=payload.phone.strip(),
        village_name=payload.village_name.strip(),
        commune_name=payload.commune_name.strip(),
        members_count=payload.members_count,
        labor_count=payload.labor_count,
        current_income=payload.current_income,
        model_title=payload.model_title.strip() or payload.category,
        reason=payload.reason,
        objective=payload.objective,
        advantages=payload.advantages,
        difficulties=payload.difficulties,
        mcnv_support_vnd=mcnv_vnd,
        counterpart_vnd=cp_vnd,
        total_invest_vnd=tot,
        year1_vnd=payload.year1_vnd or tot,
        year2_vnd=payload.year2_vnd,
        year3_vnd=payload.year3_vnd,
        expected_income_text=payload.expected_income_text,
        payback_period=payload.payback_period,
        budget_rows_json=json.dumps(payload.budget_rows or [], ensure_ascii=False),
        risk_rows_json=json.dumps(payload.risk_rows or [], ensure_ascii=False),
        cycle_label=payload.cycle_label,
        status=payload.status,
        created_by=user.id,
    )
    db.add(p)
    db.flush()
    rollup = sync_ho_budget_rollups(db, {p.household_id} if p.household_id else set())
    audit(
        db, user, "CREATE", "household_production_plans", p.id,
        f"Thêm kế hoạch hộ {p.woman_name} ({p.cycle_label}): MCNV={_fmt_vnd_vi(mcnv_vnd)}đ, Đối ứng={_fmt_vnd_vi(cp_vnd)}đ, Tổng={_fmt_vnd_vi(tot)}đ",
    )
    db.commit()
    db.refresh(p)
    return {"id": p.id, "rollup": rollup}


@router.put("/{plan_id}")
def update_ho_plan(plan_id: int, payload: HoPlanIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit", "create")
    require_block(user, "HO")
    p = db.query(HouseholdProductionPlan).filter(HouseholdProductionPlan.id == plan_id).first()
    if not p:
        raise HTTPException(404, "Không tìm thấy kế hoạch")
    require_commune(user, p.commune_name)
    require_commune(user, payload.commune_name)
    if p.household_id:
        _verify_plan_household(db, user, p.household_id)
    if payload.household_id is not None:
        _verify_plan_household(db, user, payload.household_id)
    before_summary = (
        f"MCNV={_fmt_vnd_vi(p.mcnv_support_vnd)}đ, Đối ứng={_fmt_vnd_vi(p.counterpart_vnd)}đ, "
        f"Tổng={_fmt_vnd_vi(p.total_invest_vnd)}đ, Đợt={p.cycle_label}"
    )
    affected_hh = {p.household_id} if p.household_id else set()
    data = payload.model_dump()
    b_rows = data.pop("budget_rows", None)
    r_rows = data.pop("risk_rows", None)
    hh_id = data.pop("household_id", None)
    if hh_id is not None:
        p.household_id = hh_id
        affected_hh.add(hh_id)
    for k, v in data.items():
        setattr(p, k, v)
    if b_rows is not None:
        p.budget_rows_json = json.dumps(b_rows, ensure_ascii=False)
        effective_rows = b_rows
    else:
        effective_rows = json.loads(p.budget_rows_json or "[]")
    if r_rows is not None:
        p.risk_rows_json = json.dumps(r_rows, ensure_ascii=False)
    mcnv_vnd, cp_vnd, tot = compute_plan_totals(effective_rows, p.mcnv_support_vnd, p.counterpart_vnd)
    p.mcnv_support_vnd = mcnv_vnd
    p.counterpart_vnd = cp_vnd
    p.total_invest_vnd = tot
    rollup = sync_ho_budget_rollups(db, affected_hh)
    after_summary = (
        f"MCNV={_fmt_vnd_vi(p.mcnv_support_vnd)}đ, Đối ứng={_fmt_vnd_vi(p.counterpart_vnd)}đ, "
        f"Tổng={_fmt_vnd_vi(p.total_invest_vnd)}đ, Đợt={p.cycle_label}"
    )
    audit(
        db, user, "UPDATE", "household_production_plans", p.id,
        f"Cập nhật kế hoạch hộ {p.woman_name}: [{before_summary}] -> [{after_summary}]",
    )
    db.commit()
    return {"ok": True, "rollup": rollup}


@router.delete("/{plan_id}")
def delete_ho_plan(plan_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    require_block(user, "HO")
    p = db.query(HouseholdProductionPlan).filter(HouseholdProductionPlan.id == plan_id).first()
    if not p:
        raise HTTPException(404, "Không tìm thấy kế hoạch")
    require_commune(user, p.commune_name)
    if p.household_id:
        _verify_plan_household(db, user, p.household_id)
    hh_id = p.household_id
    summary = f"Xóa kế hoạch hộ {p.woman_name} ({p.cycle_label}): MCNV={_fmt_vnd_vi(p.mcnv_support_vnd)}đ, Đối ứng={_fmt_vnd_vi(p.counterpart_vnd)}đ"
    db.delete(p)
    db.flush()
    rollup = sync_ho_budget_rollups(db, {hh_id} if hh_id else set())
    audit(db, user, "DELETE", "household_production_plans", plan_id, summary)
    db.commit()
    return {"ok": True, "rollup": rollup}


@router.get("/export-excel")
def export_ho_plans_excel(
    category: Optional[str] = None,
    cycle: Optional[str] = None,
    lang: str = Query("vi"),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "export")
    require_block(user, "HO")
    ensure_ho_plans(db)
    en = (lang or "vi").strip().lower().startswith("en")
    q = _apply_commune_filter(db.query(HouseholdProductionPlan), scope_commune(user))
    if category and category != "ALL":
        q = q.filter(HouseholdProductionPlan.category == category)
    if cycle and cycle != "ALL":
        q = q.filter(HouseholdProductionPlan.cycle_label == cycle)
    rows = q.order_by(HouseholdProductionPlan.category.asc(), HouseholdProductionPlan.id.asc()).all()

    wb = openpyxl.Workbook()
    wb.properties.creator = "Lộc Vũ Trung"
    wb.properties.lastModifiedBy = "Lộc Vũ Trung"
    ws = wb.active
    ws.title = "KeHoach_HoCaThe"

    hdr_fill = PatternFill("solid", fgColor="1B5E20")
    hdr_font = Font(name="Arial", size=10, bold=True, color="FFFFFF")
    thin = Side(border_style="thin", color="D0D7DE")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.merge_cells("A1:M1")
    ws["A1"] = (
        "INDIVIDUAL HOUSEHOLD PRODUCTION PLANS — MCNV PRO-POOR PROJECT"
        if en
        else "TỔNG HỢP KẾ HOẠCH SẢN XUẤT HỘ CÁ THỂ — DỰ ÁN PRO-POOR MCNV"
    )
    ws["A1"].font = Font(name="Arial", size=13, bold=True, color="1B5E20")
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")

    headers = (
        [
            "No.", "Beneficiary Woman", "Household Head", "Village", "Commune", "Livelihood Category",
            "Cycle", "MCNV Support (VND)", "Counterpart (VND)", "Total Investment (VND)",
            "Expected Income Increase", "Status", "Current Income",
        ]
        if en
        else [
            "STT", "Phụ nữ hưởng lợi", "Chủ hộ", "Thôn", "Xã", "Loại hình sinh kế",
            "Chu kỳ", "MCNV hỗ trợ (VNĐ)", "Đối ứng hộ (VNĐ)", "Tổng đầu tư (VNĐ)",
            "Tăng thu nhập kỳ vọng", "Trạng thái", "Thu nhập hiện tại",
        ]
    )
    for ci, h in enumerate(headers, 1):
        cell = ws.cell(row=3, column=ci, value=h)
        cell.font = hdr_font
        cell.fill = hdr_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border

    for ri, p in enumerate(rows, start=4):
        vals = [
            ri - 3,
            _safe_excel(p.woman_name),
            _safe_excel(p.head_name),
            _safe_excel(p.village_name),
            _safe_excel(p.commune_name),
            _safe_excel(p.category),
            _safe_excel(p.cycle_label),
            p.mcnv_support_vnd or 0,
            p.counterpart_vnd or 0,
            f"=H{ri}+I{ri}",
            _safe_excel(p.expected_income_text),
            _safe_excel(p.status),
            _safe_excel(p.current_income or ""),
        ]
        for ci, v in enumerate(vals, 1):
            c = ws.cell(row=ri, column=ci, value=v)
            c.font = Font(name="Arial", size=10)
            c.border = border
            if ci in (8, 9, 10):
                c.number_format = "#,##0"
                c.alignment = Alignment(horizontal="right", vertical="center")
            else:
                c.alignment = Alignment(horizontal="left" if ci > 1 else "center", vertical="center")

    tot_row = len(rows) + 4
    ws.cell(row=tot_row, column=1, value="TOTAL" if en else "TỔNG CỘNG").font = Font(name="Arial", size=10, bold=True)
    for ci, col_ltr in [(8, "H"), (9, "I"), (10, "J")]:
        c = ws.cell(row=tot_row, column=ci, value=f"=SUM({col_ltr}4:{col_ltr}{tot_row - 1})" if rows else 0)
        c.font = Font(name="Arial", size=10, bold=True, color="1B5E20")
        c.number_format = "#,##0"
        c.border = border

    for col_idx, w in enumerate([6, 22, 20, 14, 14, 24, 20, 18, 18, 18, 32, 16, 26], 1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(col_idx)].width = w

    # Summary sheet using COUNTIF / SUMIF formulas across ALL categories dynamically
    ws2 = wb.create_sheet("ThongKe_LoaiHinh")
    ws2["A1"] = (
        "SUMMARY BY LIVELIHOOD CATEGORY (LIVE FORMULAS)"
        if en
        else "THỐNG KÊ THEO LOẠI HÌNH SINH KẾ (CÔNG THỨC TỰ ĐỘNG)"
    )
    ws2["A1"].font = Font(name="Arial", size=12, bold=True, color="1B5E20")
    s_hdrs = (
        ["Category", "Households", "MCNV Support (VND)", "Counterpart (VND)", "Total Investment (VND)"]
        if en
        else ["Loại hình", "Số hộ", "MCNV hỗ trợ (VNĐ)", "Đối ứng hộ (VNĐ)", "Tổng đầu tư (VNĐ)"]
    )
    for ci, h in enumerate(s_hdrs, 1):
        c = ws2.cell(row=3, column=ci, value=h)
        c.font = hdr_font
        c.fill = hdr_fill
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = border

    seen_cats = []
    for p in rows:
        cat_lbl = p.category or "Khác"
        if cat_lbl not in seen_cats:
            seen_cats.append(cat_lbl)
    if not seen_cats:
        seen_cats = ["Chăn nuôi Bò", "Chăn nuôi Lợn", "Chăn nuôi Gia cầm (Ngan & Gà)", "Nuôi Cá"]

    last_r = max(4, tot_row - 1)
    for idx_c, cat in enumerate(seen_cats, start=4):
        ws2.cell(row=idx_c, column=1, value=_safe_excel(cat)).border = border
        c2 = ws2.cell(row=idx_c, column=2, value=f"=COUNTIF(KeHoach_HoCaThe!$F$4:$F${last_r},A{idx_c})")
        c2.number_format = "#,##0"
        c2.border = border
        c3 = ws2.cell(row=idx_c, column=3, value=f"=SUMIF(KeHoach_HoCaThe!$F$4:$F${last_r},A{idx_c},KeHoach_HoCaThe!$H$4:$H${last_r})")
        c4 = ws2.cell(row=idx_c, column=4, value=f"=SUMIF(KeHoach_HoCaThe!$F$4:$F${last_r},A{idx_c},KeHoach_HoCaThe!$I$4:$I${last_r})")
        c5 = ws2.cell(row=idx_c, column=5, value=f"=C{idx_c}+D{idx_c}")
        for c in (c3, c4, c5):
            c.number_format = "#,##0"
            c.border = border

    sum_tot_row = 4 + len(seen_cats)
    ws2.cell(row=sum_tot_row, column=1, value="TOTAL" if en else "TỔNG CỘNG").font = Font(name="Arial", size=10, bold=True)
    ws2.cell(row=sum_tot_row, column=1).border = border
    for ci, col_ltr in [(2, "B"), (3, "C"), (4, "D"), (5, "E")]:
        c = ws2.cell(row=sum_tot_row, column=ci, value=f"=SUM({col_ltr}4:{col_ltr}{sum_tot_row - 1})")
        c.font = Font(name="Arial", size=10, bold=True, color="1B5E20")
        c.number_format = "#,##0"
        c.border = border

    for col_idx, w in enumerate([32, 12, 22, 22, 22], 1):
        ws2.column_dimensions[openpyxl.utils.get_column_letter(col_idx)].width = w

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="KeHoach_HoCaThe_ProPoor.xlsx"'},
    )
