# -*- coding: utf-8 -*-
"""Digitized Individual Household (HO) Production Plans Router."""
import io
import json
import os
from typing import Optional

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from auth import get_current_user, require, scope_commune
from database import get_db
from models import Household, HouseholdProductionPlan

router = APIRouter(prefix="/api/ho-plans", tags=["ho-plans"])

DATA_JSON = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data_ho_plans.json")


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
    members_count: int = 4
    labor_count: int = 2
    current_income: str = ""
    model_title: str = ""
    reason: str = ""
    objective: str = ""
    advantages: str = ""
    difficulties: str = ""
    mcnv_support_vnd: int = 0
    counterpart_vnd: int = 0
    total_invest_vnd: int = 0
    year1_vnd: int = 0
    year2_vnd: int = 0
    year3_vnd: int = 0
    expected_income_text: str = ""
    payback_period: str = ""
    budget_rows: Optional[list[dict]] = None
    risk_rows: Optional[list[dict]] = None
    cycle_label: str = "Chu kỳ 1 (2026-2029)"
    status: str = "Đang triển khai"


@router.get("")
def list_ho_plans(
    category: Optional[str] = None,
    village: Optional[str] = None,
    cycle: Optional[str] = None,
    household_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "view", "view_summary")
    ensure_ho_plans(db)
    q = db.query(HouseholdProductionPlan)
    if household_id is not None:
        q = q.filter(HouseholdProductionPlan.household_id == household_id)
    sc = scope_commune(user)
    if sc == "HP":
        q = q.filter(HouseholdProductionPlan.commune_name.ilike("%Hướng Phùng%"))
    elif sc == "HL":
        q = q.filter(HouseholdProductionPlan.commune_name.ilike("%Hướng Lập%"))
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
            "villages": villages,
            "cycles": cycles,
        },
    }


@router.get("/templates")
def get_ho_plan_templates(db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "view", "view_summary")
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
    tot = payload.total_invest_vnd or (payload.mcnv_support_vnd + payload.counterpart_vnd)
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
        mcnv_support_vnd=payload.mcnv_support_vnd,
        counterpart_vnd=payload.counterpart_vnd,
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
    db.commit()
    db.refresh(p)
    return {"id": p.id}


@router.put("/{plan_id}")
def update_ho_plan(plan_id: int, payload: HoPlanIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit", "create")
    p = db.query(HouseholdProductionPlan).filter(HouseholdProductionPlan.id == plan_id).first()
    if not p:
        raise HTTPException(404, "Không tìm thấy kế hoạch")
    data = payload.dict()
    b_rows = data.pop("budget_rows", None)
    r_rows = data.pop("risk_rows", None)
    hh_id = data.pop("household_id", None)
    if hh_id is not None:
        p.household_id = hh_id
    for k, v in data.items():
        setattr(p, k, v)
    if b_rows is not None:
        p.budget_rows_json = json.dumps(b_rows, ensure_ascii=False)
    if r_rows is not None:
        p.risk_rows_json = json.dumps(r_rows, ensure_ascii=False)
    if not p.total_invest_vnd:
        p.total_invest_vnd = (p.mcnv_support_vnd or 0) + (p.counterpart_vnd or 0)
    db.commit()
    return {"ok": True}


@router.delete("/{plan_id}")
def delete_ho_plan(plan_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete", "edit")
    p = db.query(HouseholdProductionPlan).filter(HouseholdProductionPlan.id == plan_id).first()
    if not p:
        raise HTTPException(404, "Không tìm thấy kế hoạch")
    db.delete(p)
    db.commit()
    return {"ok": True}


@router.get("/export-excel")
def export_ho_plans_excel(
    category: Optional[str] = None,
    cycle: Optional[str] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "view", "view_summary")
    ensure_ho_plans(db)
    q = db.query(HouseholdProductionPlan)
    if category and category != "ALL":
        q = q.filter(HouseholdProductionPlan.category == category)
    if cycle and cycle != "ALL":
        q = q.filter(HouseholdProductionPlan.cycle_label == cycle)
    rows = q.order_by(HouseholdProductionPlan.category.asc(), HouseholdProductionPlan.id.asc()).all()

    wb = openpyxl.Workbook()
    wb.properties.creator = "Lộc Vũ Trung"
    ws = wb.active
    ws.title = "KeHoach_HoCaThe"

    hdr_fill = PatternFill("solid", fgColor="1B5E20")
    hdr_font = Font(name="Arial", size=10, bold=True, color="FFFFFF")
    thin = Side(border_style="thin", color="D0D7DE")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    wb.properties.creator = "Lộc Vũ Trung"
    ws.merge_cells("A1:M1")
    ws["A1"] = "TỔNG HỢP KẾ HOẠCH SẢN XUẤT HỘ CÁ THỂ — DỰ ÁN PRO-POOR MCNV"
    ws["A1"].font = Font(name="Arial", size=13, bold=True, color="1B5E20")
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")

    headers = [
        "STT", "Phụ nữ hưởng lợi", "Chủ hộ", "Thôn", "Xã", "Loại hình sinh kế",
        "Chu kỳ", "MCNV hỗ trợ (VNĐ)", "Đối ứng hộ (VNĐ)", "Tổng đầu tư (VNĐ)",
        "Tăng thu nhập kỳ vọng", "Trạng thái", "Thu nhập hiện tại",
    ]
    for ci, h in enumerate(headers, 1):
        cell = ws.cell(row=3, column=ci, value=h)
        cell.font = hdr_font
        cell.fill = hdr_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border

    for ri, p in enumerate(rows, start=4):
        vals = [
            ri - 3, p.woman_name, p.head_name, p.village_name, p.commune_name,
            p.category, p.cycle_label, p.mcnv_support_vnd or 0, p.counterpart_vnd or 0,
            f"=H{ri}+I{ri}", p.expected_income_text, p.status, p.current_income or "",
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
    ws.cell(row=tot_row, column=1, value="TỔNG CỘNG").font = Font(name="Arial", size=10, bold=True)
    for ci, col_ltr in [(8, "H"), (9, "I"), (10, "J")]:
        c = ws.cell(row=tot_row, column=ci, value=f"=SUM({col_ltr}4:{col_ltr}{tot_row - 1})" if rows else 0)
        c.font = Font(name="Arial", size=10, bold=True, color="1B5E20")
        c.number_format = "#,##0"
        c.border = border

    for col_idx, w in enumerate([6, 22, 20, 14, 14, 24, 20, 18, 18, 18, 32, 16, 26], 1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(col_idx)].width = w

    # Summary sheet using COUNTIF / SUMIF formulas
    ws2 = wb.create_sheet("ThongKe_LoaiHinh")
    ws2["A1"] = "THỐNG KÊ THEO LOẠI HÌNH CHĂN NUÔI (CÔNG THỨC TỰ ĐỘNG)"
    ws2["A1"].font = Font(name="Arial", size=12, bold=True, color="1B5E20")
    s_hdrs = ["Loại hình", "Số hộ", "MCNV hỗ trợ (VNĐ)", "Đối ứng hộ (VNĐ)", "Tổng đầu tư (VNĐ)"]
    for ci, h in enumerate(s_hdrs, 1):
        c = ws2.cell(row=3, column=ci, value=h)
        c.font = hdr_font
        c.fill = hdr_fill
        c.border = border
    cats = ["Chăn nuôi Bò", "Chăn nuôi Lợn", "Chăn nuôi Gia cầm (Ngan & Gà)", "Nuôi Cá"]
    last_r = max(4, tot_row - 1)
    for idx_c, cat in enumerate(cats, start=4):
        ws2.cell(row=idx_c, column=1, value=cat).border = border
        ws2.cell(row=idx_c, column=2, value=f"=COUNTIF(KeHoach_HoCaThe!$F$4:$F${last_r},A{idx_c})").border = border
        c3 = ws2.cell(row=idx_c, column=3, value=f"=SUMIF(KeHoach_HoCaThe!$F$4:$F${last_r},A{idx_c},KeHoach_HoCaThe!$H$4:$H${last_r})")
        c4 = ws2.cell(row=idx_c, column=4, value=f"=SUMIF(KeHoach_HoCaThe!$F$4:$F${last_r},A{idx_c},KeHoach_HoCaThe!$I$4:$I${last_r})")
        c5 = ws2.cell(row=idx_c, column=5, value=f"=C{idx_c}+D{idx_c}")
        for c in (c3, c4, c5):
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
