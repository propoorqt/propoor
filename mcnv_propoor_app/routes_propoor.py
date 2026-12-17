# -*- coding: utf-8 -*-
"""API routes for the 5-block Pro Poor architecture: target groups, normalized M&E
indicators, periodic tracking, coordination board, activities/workplan, budget,
village leaders (with photo upload), and consolidated 5-block Excel export."""
import io
import json
import os
import re
from datetime import datetime
from typing import Optional

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from auth import (
    allowed_blocks_of, audit, check_scope, get_current_user, is_admin,
    is_read_only_role, perms_of, require, require_block, require_commune,
    scope_commune,
)
from database import get_db
from models import (
    ActivityEvaluation, BudgetItem, Commune, CooperativeTeam, CoordinationMember,
    FieldPhotoLog, FormSubmission, GisFeature, Household, HouseholdMember,
    LeaderCheckLog, LivelihoodModel, MeIndicator, MePeriodicRecord,
    ProjectActivity, SupportPackage, TargetGroup, Village,
)
from media import UPLOAD_DIR as MEDIA_DIR, is_readable_image

router = APIRouter(prefix="/api/propoor", tags=["propoor"])

_FORMULA_PREFIXES = ("=", "+", "-", "@")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_COMMUNE_CENTROIDS = {
    "HP": (16.6850, 106.6050),
    "HL": (16.8450, 106.5650),
}


def _safe_excel(val):
    if isinstance(val, str) and val and val.lstrip().startswith(_FORMULA_PREFIXES):
        return "'" + val
    return val


def _validate_opt_iso_date(v: str, label: str = "date") -> str:
    s = (v or "").strip()
    if not s:
        return ""
    if not _ISO_DATE_RE.match(s):
        raise ValueError(f"{label} phải đúng định dạng YYYY-MM-DD / must be YYYY-MM-DD")
    try:
        datetime.strptime(s, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"{label} không hợp lệ / invalid date") from exc
    return s


def _normalize_eval_phase(v: str) -> str:
    raw = (v or "").strip()
    low = raw.lower()
    if not low or "kế hoạch" in low or "ke hoach" in low or "planned" in low or "scheduled" in low or "activity" in low or "theo hoạt động" in low:
        return "Theo hoạt động kế hoạch"
    if "baseline" in low or "đầu kỳ" in low or "dau ky" in low or low == "bl":
        return "Đầu kỳ (Baseline)"
    if "midline" in low or "giữa kỳ" in low or "giua ky" in low or low == "ml":
        return "Giữa kỳ (Midline)"
    if "endline" in low or "cuối kỳ" in low or "cuoi ky" in low or low == "el":
        return "Cuối kỳ (Endline)"
    return raw


def _is_privileged(user) -> bool:
    return is_admin(user) or (user.role and user.role.code == "project_manager") or "manage_users" in perms_of(user)


def _is_viewer(user) -> bool:
    return bool(user and user.role and user.role.code in ("viewer", "guest"))


def _hh_commune_code(h: Household) -> str:
    return h.village.commune.code if h.village and h.village.commune else ""


def _parse_first_number(text: str) -> Optional[float]:
    if not text:
        return None
    m = re.search(r"-?\d+(?:[.,]\d+)?", str(text))
    if not m:
        return None
    try:
        return float(m.group(0).replace(",", "."))
    except ValueError:
        return None


def _build_indicator_progress(db: Session, user, scoped_hh_ids: Optional[set[int]] = None) -> list[dict]:
    blks = allowed_blocks_of(user)
    sc = scope_commune(user)
    inds = db.query(MeIndicator).order_by(MeIndicator.id.asc()).all()
    if blks:
        inds = [
            i for i in inds
            if i.applicable_groups == "ALL"
            or any(b in (i.applicable_groups or "").split(",") for b in blks)
        ]
    per_rows = db.query(MePeriodicRecord).order_by(MePeriodicRecord.collected_date.desc(), MePeriodicRecord.id.desc()).all()
    if sc and scoped_hh_ids is not None:
        per_rows = [r for r in per_rows if not r.household_id or r.household_id in scoped_hh_ids]

    by_code: dict[str, list[MePeriodicRecord]] = {}
    for r in per_rows:
        by_code.setdefault(r.indicator_code, []).append(r)

    progress = []
    for ind in inds:
        recs = by_code.get(ind.code, [])
        nums = [r.value_num for r in recs if r.value_num is not None]
        latest_rec = recs[0] if recs else None
        latest_num = next((r.value_num for r in recs if r.value_num is not None), None)
        latest_txt = next((r.value_text for r in recs if (r.value_text or "").strip()), "")
        sum_val = round(sum(nums), 2) if nums else None
        unit_low = (ind.unit or "").lower()
        is_rate_or_score = any(tok in unit_low for tok in ("%", "điểm", "score", "tỷ lệ", "rate"))
        if is_rate_or_score:
            actual_val = latest_num
        else:
            actual_val = sum_val if (len(nums) > 1 and sum_val is not None) else latest_num
        target_num = _parse_first_number(ind.target_value or "")
        pct = None
        if actual_val is not None and target_num is not None and target_num > 0:
            pct = round((actual_val * 100.0) / target_num, 1)
        progress.append({
            "code": ind.code,
            "scope": ind.scope,
            "applicable_groups": ind.applicable_groups,
            "frequency": ind.frequency,
            "name_vi": ind.name_vi,
            "name_en": ind.name_en or ind.name_vi,
            "unit": ind.unit,
            "baseline_value": ind.baseline_value,
            "target_value": ind.target_value,
            "target_num": target_num,
            "record_count": len(recs),
            "latest_value": latest_num,
            "sum_value": sum_val,
            "actual_value": actual_val,
            "pct_achieved": pct,
            "latest_text": latest_txt,
            "latest_period": latest_rec.period_code if latest_rec else "",
            "latest_date": latest_rec.collected_date if latest_rec else "",
            "latest_note": latest_rec.note if latest_rec else "",
        })
    return progress


def _compute_scoped_blocks(db: Session, user):
    """Single reconciled source of truth for blocks, entities, budgets and indicator progress."""
    sc = scope_commune(user)
    blks = allowed_blocks_of(user)

    groups = db.query(TargetGroup).order_by(TargetGroup.sort_order).all()
    if blks:
        groups = [g for g in groups if g.code in blks]

    households = db.query(Household).filter(Household.archived_at.is_(None)).order_by(Household.id).all()
    if sc:
        households = [h for h in households if _hh_commune_code(h) == sc]
    if blks:
        households = [h for h in households if (h.target_group_code or "HO") in blks]
    hh_ids = {h.id for h in households}

    models_all = db.query(LivelihoodModel).all()
    budget_by_hh = {}
    for m in models_all:
        budget_by_hh[m.household_id] = budget_by_hh.get(m.household_id, 0) + (m.support_amount_vnd or 0)

    acts_q = db.query(ProjectActivity)
    if sc:
        acts_q = acts_q.filter(ProjectActivity.commune_code.in_([sc, "ALL", ""]))
    if blks:
        acts_q = acts_q.filter(ProjectActivity.target_group_code.in_(list(blks) + ["ALL"]))
    activities = acts_q.all()
    act_commune_by_id = {a.id: (a.commune_code or "ALL") for a in db.query(ProjectActivity).all()}

    budget_items = db.query(BudgetItem).all()
    if blks:
        budget_items = [b for b in budget_items if (b.target_group_code or "HO") in blks or b.target_group_code == "ALL"]
    if sc:
        budget_items = [
            b for b in budget_items
            if not b.activity_id or act_commune_by_id.get(b.activity_id, "ALL") in (sc, "ALL", "")
        ]

    bi_mcnv_by_grp = {}
    bi_cp_by_grp = {}
    bi_disb_by_grp = {}
    for b in budget_items:
        gc = b.target_group_code or "HO"
        if b.source == "MCNV":
            bi_mcnv_by_grp[gc] = bi_mcnv_by_grp.get(gc, 0) + (b.planned_vnd or 0)
        else:
            bi_cp_by_grp[gc] = bi_cp_by_grp.get(gc, 0) + (b.planned_vnd or 0)
        bi_disb_by_grp[gc] = bi_disb_by_grp.get(gc, 0) + (b.disbursed_vnd or 0)

    tht_teams = db.query(CooperativeTeam).all()
    if sc:
        tht_teams = [tm for tm in tht_teams if (tm.commune_code or "").upper() == sc]
    if blks and "THT" not in blks:
        tht_teams = []

    blocks_summary = []
    for g in groups:
        ghh = [h for h in households if (h.target_group_code or "HO") == g.code]
        hp_cnt = sum(1 for h in ghh if _hh_commune_code(h) == "HP")
        hl_cnt = sum(1 for h in ghh if _hh_commune_code(h) == "HL")
        hh_mcnv = 0
        hh_cp = 0
        hh_disb = 0
        for h in ghh:
            pkg_support = int(round(sum((p.support_cash_vnd or 0) + (p.support_inkind_value_vnd or 0) for p in h.support_packages)))
            lm_support = budget_by_hh.get(h.id, 0)
            hh_mcnv += lm_support if lm_support > 0 else pkg_support
            hh_cp += int(round(sum(p.counterpart_vnd or 0 for p in h.support_packages)))
            hh_disb += pkg_support

        if g.code == "HO":
            mcnv_vnd = hh_mcnv if hh_mcnv > 0 else bi_mcnv_by_grp.get(g.code, 0)
            cp_vnd = hh_cp if hh_cp > 0 else bi_cp_by_grp.get(g.code, 0)
            disb_vnd = hh_disb if hh_disb > 0 else bi_disb_by_grp.get(g.code, 0)
        else:
            mcnv_vnd = bi_mcnv_by_grp.get(g.code, 0) or hh_mcnv
            cp_vnd = bi_cp_by_grp.get(g.code, 0) or hh_cp
            disb_vnd = bi_disb_by_grp.get(g.code, 0) or hh_disb

        ent_cnt = len(ghh)
        unit_lbl = "hộ"
        if g.code == "THT":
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
            ent_cnt = max(len(ghh), len(tht_teams))
            hp_cnt = max(hp_cnt, sum(1 for tm in tht_teams if (tm.commune_code or "").upper() == "HP"))
            hl_cnt = max(hl_cnt, sum(1 for tm in tht_teams if (tm.commune_code or "").upper() == "HL"))
            unit_lbl = f"tổ ({tht_hh_total} hộ)"
        elif g.code == "MN":
            unit_lbl = "trường"
        elif g.code == "NT":
            unit_lbl = "nông trại"

        blocks_summary.append({
            "code": g.code,
            "name_vi": g.name_vi,
            "name_en": g.name_en,
            "total_entities": ent_cnt,
            "unit_label": unit_lbl,
            "hp_count": hp_cnt,
            "hl_count": hl_cnt,
            "mcnv_vnd": mcnv_vnd,
            "counterpart_vnd": cp_vnd,
            "total_invest_vnd": mcnv_vnd + cp_vnd,
            "disbursed_vnd": disb_vnd,
        })

    return {
        "groups": groups,
        "households": households,
        "hh_ids": hh_ids,
        "budget_by_hh": budget_by_hh,
        "budget_items": budget_items,
        "activities": activities,
        "tht_teams": tht_teams,
        "blocks": blocks_summary,
    }


# ------------------------------------------------------------------------------
# 1. 05 TARGET GROUPS (BLOCKS) & CONSOLIDATED REPORT
# ------------------------------------------------------------------------------

@router.get("/blocks")
def list_blocks(db: Session = Depends(get_db), user=Depends(get_current_user)):
    data = _compute_scoped_blocks(db, user)
    g_by_code = {g.code: g for g in data["groups"]}
    out = []
    for b in data["blocks"]:
        g = g_by_code[b["code"]]
        out.append({
            "code": g.code,
            "sort_order": g.sort_order,
            "name_vi": g.name_vi,
            "name_en": g.name_en,
            "description_vi": g.description_vi,
            "description_en": g.description_en,
            "unit_vi": g.unit_vi,
            "unit_en": g.unit_en,
            "image_url": g.image_url,
            "entity_count": b["total_entities"],
            "budget_vnd": b["mcnv_vnd"],
            "counterpart_vnd": b["counterpart_vnd"],
            "total_invest_vnd": b["total_invest_vnd"],
        })
    return {"blocks": out}


@router.get("/consolidated-report")
def consolidated_report(db: Session = Depends(get_db), user=Depends(get_current_user)):
    sc = scope_commune(user)
    data = _compute_scoped_blocks(db, user)
    blocks_summary = data["blocks"]
    activities = data["activities"]
    hh_ids = data["hh_ids"]

    v_q = db.query(Village)
    if sc:
        v_q = v_q.join(Commune).filter(Commune.code == sc)
    villages = v_q.all()

    indicator_progress = _build_indicator_progress(db, user, hh_ids)

    per_rows = db.query(MePeriodicRecord).order_by(MePeriodicRecord.id.desc()).all()
    if sc:
        per_rows = [r for r in per_rows if not r.household_id or r.household_id in hh_ids]

    total_entities = sum(b["total_entities"] for b in blocks_summary)
    total_mcnv = sum(b["mcnv_vnd"] for b in blocks_summary)
    total_counterpart = sum(b["counterpart_vnd"] for b in blocks_summary)
    total_disbursed = sum(b["disbursed_vnd"] for b in blocks_summary)

    return {
        "totals": {
            "entities": total_entities,
            "villages": len(villages),
            "indicators": len(indicator_progress),
            "activities": len(activities),
            "activities_completed": sum(1 for a in activities if a.status == "completed"),
            "budget_mcnv_vnd": total_mcnv,
            "budget_counterpart_vnd": total_counterpart,
            "budget_total_vnd": total_mcnv + total_counterpart,
            "budget_disbursed_vnd": total_disbursed,
            "periodic_records": len(per_rows),
        },
        "blocks": blocks_summary,
        "indicator_progress": indicator_progress,
        "recent_periodic": [
            {
                "chat_id": p.chat_id,
                "cha_id": p.cha_id,
                "indicator_code": p.indicator_code,
                "period_code": p.period_code,
                "collected_date": p.collected_date,
                "value_num": p.value_num,
                "value_text": p.value_text,
                "unit": p.unit,
                "note": p.note,
            }
            for p in per_rows[:15]
        ],
    }


@router.get("/export-consolidated")
def export_consolidated_excel(
    lang: str = Query("vi"),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    """Export unified 5-block Pro Poor report as formula-driven XLSX (scope-checked & formula-injection safe)."""
    require(user, "export")
    en = (lang or "vi").strip().lower().startswith("en")
    sc = scope_commune(user)
    data = _compute_scoped_blocks(db, user)
    blocks_summary = data["blocks"]
    households = data["households"]
    hh_ids = data["hh_ids"]
    budget_by_hh = data["budget_by_hh"]
    budget_items = data["budget_items"]
    activities = data["activities"]
    tht_teams = data["tht_teams"]
    indicator_progress = _build_indicator_progress(db, user, hh_ids)

    per_rows = db.query(MePeriodicRecord).order_by(MePeriodicRecord.collected_date.desc(), MePeriodicRecord.id.desc()).all()
    if sc:
        per_rows = [r for r in per_rows if not r.household_id or r.household_id in hh_ids]

    v_q = db.query(Village).order_by(Village.short_code, Village.id)
    if sc:
        v_q = v_q.join(Commune).filter(Commune.code == sc)
    vls = v_q.all()

    wb = openpyxl.Workbook()
    wb.properties.creator = "Lộc Vũ Trung"
    wb.properties.lastModifiedBy = "Lộc Vũ Trung"
    wb.properties.title = (
        "Consolidated 5-Block Report — MCNV Pro-Poor Project"
        if en
        else "Báo cáo Hợp nhất 05 Khối — Dự án Pro Poor"
    )

    navy = "002060"
    thin = Side(style="thin", color="D0D7DE")
    bdr = Border(left=thin, right=thin, top=thin, bottom=thin)
    hdr_fill = PatternFill("solid", fgColor=navy)
    hdr_font = Font(name="Arial", size=10, bold=True, color="FFFFFF")
    body_font = Font(name="Arial", size=10)
    bold_font = Font(name="Arial", size=10, bold=True)

    def _write_cell(ws, ri, ci, val, is_formula=False):
        v = val if is_formula else _safe_excel(val)
        c = ws.cell(ri, ci, v)
        if not is_formula and isinstance(v, str) and v.startswith("'"):
            c.data_type = "s"
        c.font = body_font
        c.border = bdr
        c.alignment = Alignment(vertical="center", wrap_text=True)
        return c

    def style_sheet(ws, headers, rows, formula_cols=None, num_cols=None):
        formula_cols = set(formula_cols or ())
        num_cols = set(num_cols or ())
        for ci, h in enumerate(headers, 1):
            c = ws.cell(1, ci, h)
            c.font = hdr_font
            c.fill = hdr_fill
            c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            c.border = bdr
            ws.column_dimensions[openpyxl.utils.get_column_letter(ci)].width = max(16, min(38, len(str(h)) + 6))
        for ri, row in enumerate(rows, 2):
            for ci, val in enumerate(row, 1):
                is_f = ci in formula_cols and isinstance(val, str) and val.startswith("=")
                c = _write_cell(ws, ri, ci, val, is_formula=is_f)
                if ci in num_cols:
                    c.number_format = "#,##0"
                    c.alignment = Alignment(horizontal="right", vertical="center")
        ws.freeze_panes = "A2"

    # Sheet 1: Tong Hop 05 Khoi (reconciled with consolidated_report via live formulas)
    ws_sum = wb.active
    ws_sum.title = "00_TongHop_05Khoi"
    hh_last = max(2, 1 + len(households))
    bi_last = max(2, 1 + len(budget_items))
    tht_cnt = len(tht_teams)

    sum_headers = (
        [
            "Block Code", "Target Group", "Entities (Formula)", "Unit",
            "MCNV Support (VND)", "Counterpart (VND)", "Total Investment (VND)",
        ]
        if en
        else [
            "Mã Khối", "Tên Khối Đối Tượng", "Số Đối Tượng (CT)", "Đơn vị",
            "Kinh phí MCNV (VNĐ - CT)", "Đối ứng (VNĐ - CT)", "Tổng đầu tư (VNĐ - CT)",
        ]
    )
    style_sheet(ws_sum, sum_headers, [])
    for idx, b in enumerate(blocks_summary, 2):
        _write_cell(ws_sum, idx, 1, b["code"]).font = bold_font
        _write_cell(ws_sum, idx, 2, b["name_en"] if en else b["name_vi"])
        hh_cnt_f = f"COUNTIF('01_DoiTuong_05Khoi'!$B$2:$B${hh_last}, A{idx})"
        ent_formula = f"=MAX({hh_cnt_f}, {tht_cnt})" if b["code"] == "THT" else f"={hh_cnt_f}"
        c_ent = _write_cell(ws_sum, idx, 3, ent_formula, is_formula=True)
        c_ent.number_format = "#,##0"
        c_ent.alignment = Alignment(horizontal="right", vertical="center")
        _write_cell(ws_sum, idx, 4, b["unit_label"])

        hh_mcnv_f = f"SUMIF('01_DoiTuong_05Khoi'!$B$2:$B${hh_last}, A{idx}, '01_DoiTuong_05Khoi'!$H$2:$H${hh_last})"
        hh_cp_f = f"SUMIF('01_DoiTuong_05Khoi'!$B$2:$B${hh_last}, A{idx}, '01_DoiTuong_05Khoi'!$I$2:$I${hh_last})"
        bi_mcnv_f = (
            f"SUMIFS('05_NganSach_ChiTiet'!$E$2:$E${bi_last}, "
            f"'05_NganSach_ChiTiet'!$A$2:$A${bi_last}, A{idx}, "
            f"'05_NganSach_ChiTiet'!$D$2:$D${bi_last}, \"MCNV\")"
        )
        bi_cp_f = (
            f"SUMIFS('05_NganSach_ChiTiet'!$E$2:$E${bi_last}, "
            f"'05_NganSach_ChiTiet'!$A$2:$A${bi_last}, A{idx}, "
            f"'05_NganSach_ChiTiet'!$D$2:$D${bi_last}, \"<>MCNV\")"
        )
        if b["code"] == "HO":
            mcnv_f = f"=IF({hh_mcnv_f}>0, {hh_mcnv_f}, {bi_mcnv_f})"
            cp_f = f"=IF({hh_cp_f}>0, {hh_cp_f}, {bi_cp_f})"
        else:
            mcnv_f = f"=IF({bi_mcnv_f}>0, {bi_mcnv_f}, {hh_mcnv_f})"
            cp_f = f"=IF({bi_cp_f}>0, {bi_cp_f}, {hh_cp_f})"

        for col_i, f_str in ((5, mcnv_f), (6, cp_f), (7, f"=E{idx}+F{idx}")):
            cell = _write_cell(ws_sum, idx, col_i, f_str, is_formula=True)
            cell.number_format = "#,##0"
            cell.alignment = Alignment(horizontal="right", vertical="center")

    tot_r = 2 + len(blocks_summary)
    _write_cell(ws_sum, tot_r, 1, "TOTAL" if en else "TỔNG CỘNG").font = bold_font
    _write_cell(ws_sum, tot_r, 2, "").font = bold_font
    _write_cell(ws_sum, tot_r, 4, "").font = bold_font
    for col_i, col_l in ((3, "C"), (5, "E"), (6, "F"), (7, "G")):
        cell = _write_cell(ws_sum, tot_r, col_i, f"=SUM({col_l}2:{col_l}{tot_r-1})" if blocks_summary else 0, is_formula=bool(blocks_summary))
        cell.font = bold_font
        cell.number_format = "#,##0"
        cell.alignment = Alignment(horizontal="right", vertical="center")

    # Sheet 2: Doi Tuong 05 Khoi (includes MCNV, SupportPackage in-kind, Counterpart, Total)
    ws_hh = wb.create_sheet("01_DoiTuong_05Khoi")
    hide_pii = _is_viewer(user)
    hh_rows = []
    for idx_h, h in enumerate(households, 2):
        vname = h.village.name_en if (en and h.village and h.village.name_en) else (h.village.name_vi if h.village else "")
        cname = h.village.commune.name_en if (en and h.village and h.village.commune and h.village.commune.name_en) else (h.village.commune.name_vi if h.village and h.village.commune else "")
        pkg_sup = int(round(sum((p.support_cash_vnd or 0) + (p.support_inkind_value_vnd or 0) for p in h.support_packages)))
        lm_sup = budget_by_hh.get(h.id, 0)
        mcnv_val = lm_sup if lm_sup > 0 else pkg_sup
        cp_val = int(round(sum(p.counterpart_vnd or 0 for p in h.support_packages)))
        hh_rows.append([
            h.cha_id or h.smart_id,
            h.target_group_code or "HO",
            cname,
            vname,
            "***" if hide_pii else h.head_name,
            "***" if hide_pii else h.beneficiary_woman_name,
            h.model_type,
            mcnv_val,
            cp_val,
            f"=H{idx_h}+I{idx_h}",
            h.status,
        ])
    style_sheet(
        ws_hh,
        [
            "Cha_ID", "Block", "Commune", "Village", "Head / Representative", "Beneficiary Woman",
            "Model", "MCNV Support (VND)", "Counterpart (VND)", "Total (VND)", "Status",
        ] if en else [
            "Mã Cha_ID", "Khối", "Xã", "Thôn", "Chủ hộ / Đại diện", "Phụ nữ hưởng lợi",
            "Mô hình", "Kinh phí MCNV (VNĐ)", "Đối ứng (VNĐ)", "Tổng đầu tư (VNĐ)", "Trạng thái",
        ],
        hh_rows,
        formula_cols={10},
        num_cols={8, 9, 10},
    )

    # Sheet 3: Chi so M&E (catalog)
    ws_ind = wb.create_sheet("02_ChiSo_ME")
    style_sheet(
        ws_ind,
        ["Code", "Scope", "Groups", "Frequency", "Indicator Name", "Unit", "Baseline", "Target"]
        if en
        else ["Mã Chỉ Số", "Phạm Vi", "Nhóm", "Chu Kỳ", "Tên Chỉ Số", "ĐVT", "Baseline", "Mục Tiêu"],
        [
            [
                i["code"], i["scope"], i["applicable_groups"], i["frequency"],
                i["name_en"] if en else i["name_vi"], i["unit"], i["baseline_value"], i["target_value"],
            ]
            for i in indicator_progress
        ],
    )

    # Sheet 4: Hoat dong & Ke hoach
    ws_act = wb.create_sheet("03_HoatDong_KeHoach")
    style_sheet(
        ws_act,
        [
            "Activity Code", "Activity Title", "Block", "Start Date", "End Date",
            "Location", "Indicators", "Budget Source", "Planned (VND)", "Actual (VND)", "Status",
        ] if en else [
            "Mã HĐ", "Tên Hoạt Động", "Khối", "Từ Ngày", "Đến Ngày",
            "Địa Điểm", "Chỉ Số Áp Dụng", "Nguồn Vốn", "Dự Toán (VNĐ)", "Thực Chi (VNĐ)", "Trạng Thái",
        ],
        [
            [
                a.code, (a.title_en or a.title_vi) if en else a.title_vi, a.target_group_code,
                a.start_date, a.end_date, a.location_detail, a.indicator_codes,
                a.budget_source, a.budget_planned, a.budget_actual, a.status,
            ]
            for a in activities
        ],
        num_cols={9, 10},
    )

    # Sheet 5: Truong Thon
    ws_vl = wb.create_sheet("04_TruongThon")
    style_sheet(
        ws_vl,
        ["Village Code", "Village Name", "Merged Old Villages", "Total HH", "Poor HH", "Village Leader", "Phone", "Address"]
        if en
        else ["Mã Thôn", "Tên Thôn", "Thôn Cũ Gộp", "Tổng Hộ", "Hộ Nghèo", "Trưởng Thôn", "SĐT", "Địa Chỉ"],
        [
            [
                v.short_code or v.code, (v.name_en or v.name_vi) if en else v.name_vi, v.old_villages,
                v.total_households, v.poor_households, v.leader_name,
                "***" if hide_pii else v.leader_phone,
                "***" if hide_pii else v.leader_address,
            ]
            for v in vls
        ],
        num_cols={4, 5},
    )

    # Sheet 6: Ngan sach chi tiet (referenced by Sheet 1 formulas)
    ws_bi = wb.create_sheet("05_NganSach_ChiTiet")
    style_sheet(
        ws_bi,
        ["Block", "Batch / Activity", "Category", "Source", "Planned (VND)", "Disbursed (VND)", "Notes"]
        if en
        else ["Khối", "Đợt / Hoạt động", "Hạng mục", "Nguồn vốn", "Dự toán (VNĐ)", "Đã giải ngân (VNĐ)", "Ghi chú"],
        [
            [b.target_group_code or "HO", b.dot_ho_tro, b.category, b.source, b.planned_vnd or 0, b.disbursed_vnd or 0, b.notes]
            for b in budget_items
        ],
        num_cols={5, 6},
    )

    # Sheet 7: 06_ChiSo_ME_ThucDat — all 30 CS-* indicators vs MePeriodicRecord actual values
    ws_me = wb.create_sheet("06_ChiSo_ME_ThucDat")
    per_last = max(2, 1 + len(per_rows))
    me_rows = []
    for idx_m, ip in enumerate(indicator_progress, 2):
        cnt_f = f"=COUNTIF('07_DuLieu_DinhKy'!$C$2:$C${per_last}, A{idx_m})"
        sum_f = f"=SUMIF('07_DuLieu_DinhKy'!$C$2:$C${per_last}, A{idx_m}, '07_DuLieu_DinhKy'!$F$2:$F${per_last})"
        me_rows.append([
            ip["code"],
            ip["scope"],
            ip["applicable_groups"],
            ip["name_en"] if en else ip["name_vi"],
            ip["unit"],
            ip["baseline_value"],
            ip["target_value"],
            cnt_f,
            ip["latest_value"] if ip["latest_value"] is not None else "",
            sum_f,
            ip["actual_value"] if ip["actual_value"] is not None else (ip["latest_text"] or ""),
            ip["pct_achieved"] if ip["pct_achieved"] is not None else "",
            ip["latest_period"],
            ip["latest_date"],
            ip["latest_note"],
        ])
    style_sheet(
        ws_me,
        [
            "Code", "Scope", "Groups", "Indicator Name", "Unit", "Baseline", "Target",
            "Records (CT)", "Latest Value", "Sum Value (CT)", "Actual Value", "% Achieved",
            "Latest Period", "Latest Date", "Notes",
        ] if en else [
            "Mã Chỉ Số", "Phạm Vi", "Nhóm", "Tên Chỉ Số", "ĐVT", "Baseline", "Mục Tiêu",
            "Số bản ghi (CT)", "Giá trị mới nhất", "Tổng cộng (CT)", "Giá trị thực đạt", "% Đạt mục tiêu",
            "Kỳ mới nhất", "Ngày thu thập", "Ghi chú",
        ],
        me_rows,
        formula_cols={8, 10},
        num_cols={8, 9, 10},
    )

    # Sheet 8: Raw Periodic Records (backing formulas in 06_ChiSo_ME_ThucDat)
    ws_per = wb.create_sheet("07_DuLieu_DinhKy")
    style_sheet(
        ws_per,
        ["Chat_ID", "Cha_ID", "Indicator Code", "Period", "Collected Date", "Numeric Value", "Text Value", "Unit", "Notes"]
        if en
        else ["Mã Chắt", "Mã Cha", "Mã Chỉ Số", "Kỳ thu thập", "Ngày thu thập", "Giá trị số", "Giá trị chữ", "ĐVT", "Ghi chú"],
        [
            [p.chat_id, p.cha_id, p.indicator_code, p.period_code, p.collected_date, p.value_num, p.value_text, p.unit, p.note]
            for p in per_rows
        ],
        num_cols={6},
    )

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=PROPOOR_BaoCao_HopNhat_05Khoi.xlsx"},
    )


# ------------------------------------------------------------------------------
# 2. M&E INDICATORS & PERIODIC TRACKING (BANG CHAT)
# ------------------------------------------------------------------------------

@router.get("/indicators")
def list_indicators(
    group_code: Optional[str] = Query(None),
    scope: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    q = db.query(MeIndicator)
    if scope:
        q = q.filter(MeIndicator.scope == scope)
    rows = q.order_by(MeIndicator.id).all()
    blks = allowed_blocks_of(user)
    if blks:
        rows = [
            r for r in rows
            if r.applicable_groups == "ALL"
            or any(b in (r.applicable_groups or "").split(",") for b in blks)
        ]
    if group_code and group_code != "ALL":
        rows = [r for r in rows if group_code in (r.applicable_groups or "") or r.applicable_groups == "ALL"]
    return {
        "indicators": [
            {
                "id": r.id, "code": r.code, "scope": r.scope,
                "applicable_groups": r.applicable_groups, "frequency": r.frequency,
                "name_vi": r.name_vi, "name_en": r.name_en, "unit": r.unit,
                "baseline_value": r.baseline_value, "target_value": r.target_value,
                "storage_level": r.storage_level, "source_ref": r.source_ref,
            }
            for r in rows
        ]
    }


class IndicatorIn(BaseModel):
    code: Optional[str] = ""
    scope: str = "Chung"
    applicable_groups: str = "ALL"
    frequency: str = "Theo giai đoạn"
    name_vi: str
    name_en: str = ""
    unit: str = ""
    baseline_value: str = ""
    target_value: str = ""


@router.put("/indicators/{ind_id}")
def update_indicator(ind_id: int, payload: IndicatorIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if not _is_privileged(user):
        raise HTTPException(403, "Only Admins can edit M&E indicators")
    ind = db.query(MeIndicator).filter(MeIndicator.id == ind_id).first()
    if not ind:
        raise HTTPException(404, "Indicator not found")
    for k, v in payload.model_dump(exclude={"code"}).items():
        setattr(ind, k, v)
    audit(db, user, "update", "me_indicators", ind_id, ind.code)
    db.commit()
    return {"ok": True}


@router.post("/indicators")
def create_indicator(payload: IndicatorIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if not _is_privileged(user):
        raise HTTPException(403, "Only Admins can create M&E indicators")
    code = (payload.code or "").strip().upper()
    if not code:
        raise HTTPException(400, "Indicator code is required")
    if db.query(MeIndicator).filter(MeIndicator.code == code).first():
        raise HTTPException(400, f"Indicator code '{code}' already exists")
    ind = MeIndicator(
        code=code,
        scope=payload.scope,
        applicable_groups=payload.applicable_groups,
        frequency=payload.frequency,
        name_vi=payload.name_vi,
        name_en=payload.name_en,
        unit=payload.unit,
        baseline_value=payload.baseline_value,
        target_value=payload.target_value,
        storage_level="Bảng Chắt",
        source_ref="Quản trị viên PRO-POOR",
    )
    db.add(ind)
    db.flush()
    audit(db, user, "create", "me_indicators", ind.id, ind.code)
    db.commit()
    return {"id": ind.id, "code": ind.code}


@router.delete("/indicators/{ind_id}")
def delete_indicator(ind_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if not _is_privileged(user):
        raise HTTPException(403, "Only Admins can delete M&E indicators")
    ind = db.query(MeIndicator).filter(MeIndicator.id == ind_id).first()
    if not ind:
        raise HTTPException(404, "Indicator not found")
    code = ind.code
    db.delete(ind)
    audit(db, user, "delete", "me_indicators", ind_id, code)
    db.commit()
    return {"ok": True}


class PeriodicIn(BaseModel):
    household_id: Optional[int] = None
    cha_id: str = ""
    con_id: str = ""
    indicator_code: str
    period_code: str
    collected_date: str = ""
    value_num: Optional[float] = None
    value_text: str = ""
    unit: str = ""
    note: str = ""
    lat: Optional[float] = None
    lng: Optional[float] = None


@router.get("/periodic-records")
def list_periodic(indicator_code: Optional[str] = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(MePeriodicRecord)
    if indicator_code:
        q = q.filter(MePeriodicRecord.indicator_code == indicator_code)
    rows = q.order_by(MePeriodicRecord.id.desc()).all()
    return {
        "records": [
            {
                "id": r.id, "chat_id": r.chat_id, "household_id": r.household_id,
                "cha_id": r.cha_id, "con_id": r.con_id, "indicator_code": r.indicator_code,
                "period_code": r.period_code, "collected_date": r.collected_date,
                "value_num": r.value_num, "value_text": r.value_text,
                "unit": r.unit, "note": r.note, "lat": r.lat, "lng": r.lng,
            }
            for r in rows
        ]
    }


@router.post("/periodic-records")
def create_periodic(payload: PeriodicIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    ind = db.query(MeIndicator).filter(MeIndicator.code == payload.indicator_code).first()
    if not ind:
        raise HTTPException(404, "Indicator not found")
    cnt = db.query(MePeriodicRecord).count() + 1
    chat_id = f"DK-{cnt:04d}"
    while db.query(MePeriodicRecord).filter(MePeriodicRecord.chat_id == chat_id).first():
        cnt += 1
        chat_id = f"DK-{cnt:04d}"
    rec = MePeriodicRecord(
        chat_id=chat_id,
        household_id=payload.household_id,
        cha_id=payload.cha_id,
        con_id=payload.con_id,
        indicator_code=payload.indicator_code,
        period_code=payload.period_code,
        collected_date=payload.collected_date or datetime.utcnow().strftime("%Y-%m-%d"),
        value_num=payload.value_num,
        value_text=payload.value_text,
        unit=payload.unit or ind.unit,
        note=payload.note,
        lat=payload.lat,
        lng=payload.lng,
        created_by=user.id,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "chat_id": rec.chat_id}


@router.put("/periodic-records/{rec_id}")
def update_periodic(rec_id: int, payload: PeriodicIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit")
    rec = db.query(MePeriodicRecord).filter(MePeriodicRecord.id == rec_id).first()
    if not rec:
        raise HTTPException(404, "Record not found")
    for k, v in payload.model_dump().items():
        if k == "unit" and not v:
            continue
        setattr(rec, k, v)
    audit(db, user, "update", "me_periodic_records", rec_id, rec.chat_id)
    db.commit()
    return {"ok": True}


@router.delete("/periodic-records/{rec_id}")
def delete_periodic(rec_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    rec = db.query(MePeriodicRecord).filter(MePeriodicRecord.id == rec_id).first()
    if not rec:
        raise HTTPException(404, "Record not found")
    db.delete(rec)
    audit(db, user, "delete", "me_periodic_records", rec_id, rec.chat_id)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 3. COORDINATION BOARD (TỔ ĐIỀU PHỐI DỰ ÁN) & PERMISSIONS
# ------------------------------------------------------------------------------

class CoordIn(BaseModel):
    full_name: str
    organization: str
    role_title: str = ""
    phone: str = ""
    email: str = ""
    cccd: str = ""
    bank_account: str = ""
    bank_name: str = ""
    can_assign_permissions: bool = False
    notes: str = ""


@router.get("/coordination")
def list_coordination(db: Session = Depends(get_db), user=Depends(get_current_user)):
    rows = db.query(CoordinationMember).filter(CoordinationMember.is_active == True).order_by(CoordinationMember.id).all()  # noqa: E712
    priv = _is_privileged(user)
    return {
        "can_manage": priv,
        "members": [
            {
                "id": m.id,
                "full_name": m.full_name,
                "organization": m.organization,
                "role_title": m.role_title,
                "phone": m.phone,
                "email": m.email if priv else "",
                "cccd": m.cccd if priv else "",
                "bank_account": m.bank_account if priv else "",
                "bank_name": m.bank_name if priv else "",
                "can_assign_permissions": bool(m.can_assign_permissions),
                "notes": m.notes,
            }
            for m in rows
        ],
    }


@router.post("/coordination")
def add_coordination(payload: CoordIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "manage_users", "create")
    if not _is_privileged(user):
        raise HTTPException(403, "Only Mr Tung / Loc Vu Trung (Admins) can manage Coordination Board")
    m = CoordinationMember(**payload.model_dump())
    db.add(m)
    audit(db, user, "create", "coordination_board", payload.full_name, payload.organization)
    db.commit()
    db.refresh(m)
    return {"id": m.id}


@router.put("/coordination/{member_id}")
def update_coordination(member_id: int, payload: CoordIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if not _is_privileged(user):
        raise HTTPException(403, "Only Admins can update Coordination Board")
    m = db.query(CoordinationMember).filter(CoordinationMember.id == member_id).first()
    if not m:
        raise HTTPException(404, "Not found")
    for k, v in payload.model_dump().items():
        setattr(m, k, v)
    audit(db, user, "update", "coordination_board", member_id, payload.full_name)
    db.commit()
    return {"ok": True}


@router.delete("/coordination/{member_id}")
def delete_coordination(member_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if not _is_privileged(user):
        raise HTTPException(403, "Only Admins can remove Coordination Board member")
    m = db.query(CoordinationMember).filter(CoordinationMember.id == member_id).first()
    if not m:
        raise HTTPException(404, "Not found")
    m.is_active = False
    audit(db, user, "delete", "coordination_board", member_id, m.full_name)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 4. ACTIVITIES / WORKPLAN BUILDER & BUDGET LEDGER
# ------------------------------------------------------------------------------

class ActivityIn(BaseModel):
    code: str = ""
    title_vi: str = Field(..., min_length=1, max_length=300)
    title_en: str = ""
    target_group_code: str = "ALL"
    commune_code: str = "ALL"
    village_code: str = ""
    location_detail: str = ""
    start_date: str = ""
    end_date: str = ""
    participants: str = ""
    indicator_codes: str = ""
    budget_source: str = "MCNV"
    budget_planned: int = Field(0, ge=0, le=50_000_000_000)
    budget_actual: int = Field(0, ge=0, le=50_000_000_000)
    status: str = "planned"
    notes: str = ""

    @field_validator("title_vi")
    @classmethod
    def _non_empty_title(cls, v):
        if not (v or "").strip():
            raise ValueError("Tên hoạt động không được để trống")
        return v.strip()

    @field_validator("end_date")
    @classmethod
    def _check_dates(cls, v, info):
        sd = (info.data or {}).get("start_date") or ""
        if v and sd and v < sd:
            raise ValueError("Ngày kết thúc không thể trước ngày bắt đầu")
        return v


@router.get("/activities")
def list_activities(target_group_code: Optional[str] = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(ProjectActivity)
    blks = allowed_blocks_of(user)
    if blks:
        q = q.filter(ProjectActivity.target_group_code.in_(list(blks) + ["ALL"]))
    if target_group_code and target_group_code != "ALL":
        q = q.filter((ProjectActivity.target_group_code == target_group_code) | (ProjectActivity.target_group_code == "ALL"))
    rows = q.order_by(ProjectActivity.start_date.desc(), ProjectActivity.id.desc()).all()
    return {
        "activities": [
            {
                "id": a.id, "code": a.code, "title_vi": a.title_vi, "title_en": a.title_en,
                "target_group_code": a.target_group_code, "commune_code": a.commune_code,
                "village_code": a.village_code, "location_detail": a.location_detail,
                "start_date": a.start_date, "end_date": a.end_date,
                "participants": a.participants, "indicator_codes": a.indicator_codes,
                "budget_source": a.budget_source, "budget_planned": a.budget_planned,
                "budget_actual": a.budget_actual, "status": a.status, "notes": a.notes,
            }
            for a in rows
        ]
    }


@router.post("/activities")
def create_activity(payload: ActivityIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    code = payload.code.strip() or f"ACT-{datetime.utcnow().strftime('%Y%m%d-%H%M%S')}"
    act = ProjectActivity(
        code=code, title_vi=payload.title_vi, title_en=payload.title_en or payload.title_vi,
        target_group_code=payload.target_group_code, commune_code=payload.commune_code,
        village_code=payload.village_code, location_detail=payload.location_detail,
        start_date=payload.start_date, end_date=payload.end_date,
        participants=payload.participants, indicator_codes=payload.indicator_codes,
        budget_source=payload.budget_source, budget_planned=payload.budget_planned,
        budget_actual=payload.budget_actual, status=payload.status, notes=payload.notes,
        created_by=user.id,
    )
    db.add(act)
    db.flush()
    if payload.budget_planned > 0:
        db.add(BudgetItem(
            activity_id=act.id, target_group_code=payload.target_group_code,
            dot_ho_tro=code, category=payload.title_vi,
            source=payload.budget_source, planned_vnd=payload.budget_planned,
            disbursed_vnd=payload.budget_actual, notes=payload.notes,
        ))
    audit(db, user, "create", "project_activities", code, payload.title_vi)
    db.commit()
    db.refresh(act)
    return {"id": act.id, "code": act.code}


@router.put("/activities/{act_id}")
def update_activity(act_id: int, payload: ActivityIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit")
    act = db.query(ProjectActivity).filter(ProjectActivity.id == act_id).first()
    if not act:
        raise HTTPException(404, "Activity not found")
    for k, v in payload.model_dump().items():
        if k == "code" and not v:
            continue
        setattr(act, k, v)
    act.updated_at = datetime.utcnow()
    audit(db, user, "update", "project_activities", act_id, act.title_vi)
    db.commit()
    return {"ok": True}


@router.delete("/activities/{act_id}")
def delete_activity(act_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    act = db.query(ProjectActivity).filter(ProjectActivity.id == act_id).first()
    if not act:
        raise HTTPException(404, "Activity not found")
    db.query(BudgetItem).filter(BudgetItem.activity_id == act_id).delete()
    db.delete(act)
    audit(db, user, "delete", "project_activities", act_id, act.title_vi)
    db.commit()
    return {"ok": True}


class BudgetIn(BaseModel):
    activity_id: Optional[int] = None
    target_group_code: str = "ALL"
    dot_ho_tro: str = ""
    category: str = Field(..., min_length=1, max_length=250)
    source: str = "MCNV"
    planned_vnd: int = Field(0, ge=0, le=50_000_000_000)
    disbursed_vnd: int = Field(0, ge=0, le=50_000_000_000)
    notes: str = ""

    @field_validator("category")
    @classmethod
    def _non_empty_cat(cls, v):
        if not (v or "").strip():
            raise ValueError("Hạng mục chi không được để trống")
        return v.strip()


@router.get("/budget")
def list_budget(db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(BudgetItem)
    blks = allowed_blocks_of(user)
    if blks:
        q = q.filter(BudgetItem.target_group_code.in_(list(blks) + ["ALL"]))
    rows = q.order_by(BudgetItem.id.desc()).all()
    total_planned = sum(r.planned_vnd or 0 for r in rows)
    total_disbursed = sum(r.disbursed_vnd or 0 for r in rows)
    total_mcnv_planned = sum(r.planned_vnd or 0 for r in rows if r.source == "MCNV")
    total_mcnv_disbursed = sum(r.disbursed_vnd or 0 for r in rows if r.source == "MCNV")
    total_cp_planned = sum(r.planned_vnd or 0 for r in rows if r.source != "MCNV")
    total_cp_disbursed = sum(r.disbursed_vnd or 0 for r in rows if r.source != "MCNV")
    return {
        "summary": {
            "total_planned": total_planned,
            "total_disbursed": total_disbursed,
            "remaining": total_planned - total_disbursed,
            "total_mcnv_planned": total_mcnv_planned,
            "total_mcnv_disbursed": total_mcnv_disbursed,
            "total_counterpart_planned": total_cp_planned,
            "total_counterpart_disbursed": total_cp_disbursed,
        },
        "items": [
            {
                "id": r.id, "activity_id": r.activity_id, "target_group_code": r.target_group_code,
                "dot_ho_tro": r.dot_ho_tro, "category": r.category, "source": r.source,
                "planned_vnd": r.planned_vnd, "disbursed_vnd": r.disbursed_vnd, "notes": r.notes,
            }
            for r in rows
        ],
    }


@router.post("/budget")
def create_budget(payload: BudgetIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    item = BudgetItem(**payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.put("/budget/{item_id}")
def update_budget(item_id: int, payload: BudgetIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit")
    item = db.query(BudgetItem).filter(BudgetItem.id == item_id).first()
    if not item:
        raise HTTPException(404, "Not found")
    for k, v in payload.model_dump().items():
        setattr(item, k, v)
    audit(db, user, "update", "budget_items", item_id, item.category)
    db.commit()
    return {"ok": True}


@router.delete("/budget/{item_id}")
def delete_budget(item_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    item = db.query(BudgetItem).filter(BudgetItem.id == item_id).first()
    if not item:
        raise HTTPException(404, "Not found")
    db.delete(item)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 5. VILLAGE LEADERS (TRƯỞNG THÔN) + PHOTO UPLOAD
# ------------------------------------------------------------------------------

class LeaderIn(BaseModel):
    code: str = ""
    commune_code: str = "HP"
    name_vi: str = ""
    old_villages: str = ""
    total_households: int = Field(0, ge=0, le=5000)
    poor_households: int = Field(0, ge=0, le=5000)
    leader_name: str = Field(..., min_length=1, max_length=120)
    leader_phone: str = ""
    leader_address: str = ""

    @field_validator("leader_name")
    @classmethod
    def _non_empty_leader(cls, v):
        if not (v or "").strip():
            raise ValueError("Tên Trưởng thôn không được để trống")
        return v.strip()

    @field_validator("poor_households")
    @classmethod
    def _check_poor_vs_total(cls, v, info):
        tot = (info.data or {}).get("total_households") or 0
        if tot > 0 and v > tot:
            raise ValueError("Số hộ nghèo không thể lớn hơn tổng số hộ")
        return v


@router.post("/village-leaders")
def create_village_leader(payload: LeaderIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if not is_admin(user) and "manage_users" not in perms_of(user):
        require(user, "create")
    name_vi = (payload.name_vi or "").strip()
    if not name_vi:
        raise HTTPException(400, "Tên thôn không được để trống")
    com = db.query(Commune).filter(Commune.code == payload.commune_code).first()
    if not com:
        com = db.query(Commune).first()
    short_code = (payload.code or "").strip().upper() or f"TH-{datetime.utcnow().strftime('%H%M%S')}"
    full_code = f"{com.code}-{short_code}" if com else short_code
    if db.query(Village).filter(Village.code == full_code).first():
        full_code = f"{full_code}-{datetime.utcnow().strftime('%S')}"
    v = Village(
        commune_id=com.id if com else 1,
        code=full_code,
        short_code=short_code,
        name_vi=name_vi,
        name_en=name_vi,
        old_villages=payload.old_villages,
        total_households=payload.total_households,
        poor_households=payload.poor_households,
        leader_name=payload.leader_name,
        leader_phone=payload.leader_phone,
        leader_address=payload.leader_address,
    )
    db.add(v)
    db.commit()
    db.refresh(v)
    audit(db, user, "create", "villages", v.id, f"Leader: {v.leader_name} ({v.name_vi})")
    db.commit()
    return {"id": v.id, "ok": True}


@router.get("/village-leaders")
def list_village_leaders(db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "view")
    villages = db.query(Village).order_by(Village.short_code, Village.id).all()
    return {
        "leaders": [
            {
                "id": v.id,
                "code": v.short_code or v.code,
                "commune_code": v.commune.code if v.commune else "",
                "commune_name": v.commune.name_vi if v.commune else "",
                "name_vi": v.name_vi,
                "old_villages": v.old_villages or "",
                "total_households": v.total_households or 0,
                "poor_households": v.poor_households or 0,
                "leader_name": v.leader_name or "",
                "leader_phone": v.leader_phone or "",
                "leader_address": v.leader_address or "",
                "leader_photo_url": v.leader_photo_url or "",
            }
            for v in villages
        ]
    }


@router.get("/map-points")
def list_map_points(
    target_group_code: Optional[str] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    """Privacy-safe map points and GIS features for all 5 blocks (accessible to viewers/guests)."""
    require(user, "view", "view_summary")
    q = db.query(Household).filter(Household.archived_at.is_(None))
    if target_group_code and target_group_code != "ALL":
        q = q.filter(Household.target_group_code == target_group_code)
    rows = q.all()
    hide_pii = _is_viewer(user)
    points = []
    for h in rows:
        lm = h.livelihood_models[0] if h.livelihood_models else None
        points.append({
            "id": h.id,
            "smart_id": h.smart_id,
            "cha_id": h.cha_id or h.smart_id,
            "target_group_code": h.target_group_code or "HO",
            "model_type": h.model_type,
            "commune_code": h.village.commune.code if h.village and h.village.commune else "",
            "village_code": h.village.code if h.village else "",
            "village_vi": h.village.name_vi if h.village else "",
            "village_en": h.village.name_en if h.village else "",
            "head_name": "***" if hide_pii else h.head_name,
            "beneficiary_woman_name": "***" if hide_pii else h.beneficiary_woman_name,
            "activity_vi": lm.activity_name_vi if lm else "",
            "activity_en": lm.activity_name_en if lm else "",
            "support_amount_vnd": lm.support_amount_vnd if lm else 0,
            "status": h.status,
            "verified": bool(h.verified),
            "progress": 0,
            "lat": h.lat,
            "lng": h.lng,
        })
    from sqlalchemy import or_
    gis_rows = (
        db.query(GisFeature)
        .outerjoin(Household, GisFeature.household_id == Household.id)
        .filter(
            GisFeature.deleted_at.is_(None),
            or_(GisFeature.household_id.is_(None), Household.archived_at.is_(None)),
        )
        .all()
    )
    gis = [
        {
            "id": g.id,
            "household_id": g.household_id,
            "is_draft": g.household_id is None,
            "smart_id": g.household.smart_id if g.household else "DRAFT",
            "head_name": g.household.head_name if g.household else "",
            "feature_type": g.feature_type,
            "geometry": json.loads(g.geojson) if g.geojson else None,
            "geojson": g.geojson,
            "area_ha": g.area_ha or 0.0,
            "length_m": g.length_m or 0.0,
            "label": g.label or "",
            "category": getattr(g, "category", None) or ("interview_gps" if g.feature_type == "Point" else "other"),
            "round_number": getattr(g, "round_number", None),
            "survey_date": getattr(g, "survey_date", None) or "",
            "notes": getattr(g, "notes", None) or "",
            "photo_url": getattr(g, "photo_url", None) or "",
        }
        for g in gis_rows
    ]
    return {"households": points, "gis": gis}


@router.put("/village-leaders/{village_id}")
def update_village_leader(village_id: int, payload: LeaderIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if not is_admin(user) and "manage_users" not in perms_of(user):
        require(user, "edit")
    v = db.query(Village).filter(Village.id == village_id).first()
    if not v:
        raise HTTPException(404, "Village not found")
    if (payload.name_vi or "").strip():
        v.name_vi = payload.name_vi.strip()
        if not v.name_en:
            v.name_en = v.name_vi
    if (payload.code or "").strip():
        v.short_code = payload.code.strip().upper()
    if payload.commune_code:
        com = db.query(Commune).filter(Commune.code == payload.commune_code).first()
        if com:
            v.commune_id = com.id
    v.old_villages = payload.old_villages
    v.total_households = payload.total_households
    v.poor_households = payload.poor_households
    v.leader_name = payload.leader_name
    v.leader_phone = payload.leader_phone
    v.leader_address = payload.leader_address
    audit(db, user, "update", "villages", village_id, f"Leader: {payload.leader_name}")
    db.commit()
    return {"ok": True}


@router.delete("/village-leaders/{village_id}")
def delete_village_leader(village_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if not is_admin(user) and "manage_users" not in perms_of(user):
        require(user, "delete")
    v = db.query(Village).filter(Village.id == village_id).first()
    if not v:
        raise HTTPException(404, "Village not found")
    linked = db.query(Household).filter(Household.village_id == village_id).count()
    if linked > 0:
        raise HTTPException(400, f"Không thể xóa thôn đang có {linked} hộ/đối tượng liên kết")
    audit(db, user, "delete", "villages", village_id, f"Deleted leader/village: {v.name_vi}")
    db.delete(v)
    db.commit()
    return {"ok": True}


@router.post("/village-leaders/{village_id}/photo")
async def upload_leader_photo(
    village_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "edit", "create")
    v = db.query(Village).filter(Village.id == village_id).first()
    if not v:
        raise HTTPException(404, "Village not found")
    ext = os.path.splitext(file.filename or "photo.jpg")[1].lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(400, "Only JPG, PNG, WEBP images allowed")
    leaders_dir = os.path.join(MEDIA_DIR, "leaders")
    os.makedirs(leaders_dir, exist_ok=True)
    safe_code = re.sub(r"[^A-Za-z0-9_-]", "", v.short_code or v.code or str(v.id))
    fname = f"leader_{safe_code}_{int(datetime.utcnow().timestamp())}{ext}"
    dest = os.path.join(leaders_dir, fname)
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(400, "File exceeds 10MB limit")
    with open(dest, "wb") as f:
        f.write(content)
    url = f"/media/leaders/{fname}"
    v.leader_photo_url = url
    db.commit()
    return {"leader_photo_url": url}


class ActivityEvaluationIn(BaseModel):
    activity_id: int
    target_group_code: str = "ALL"
    eval_phase: str = "Theo hoạt động kế hoạch"
    eval_date: str = ""
    evaluator_name: str = ""
    progress_pct: int = 0
    indicator_values: Optional[list] = None
    result_summary: str = ""
    issues: str = ""
    status: str = "Đang triển khai"
    lat: Optional[float] = None
    lng: Optional[float] = None


def _parse_ind_values(raw: Optional[str]) -> list:
    if not raw:
        return []
    try:
        v = json.loads(raw)
        return v if isinstance(v, list) else []
    except Exception:
        return []


@router.get("/activity-evaluations")
def list_activity_evaluations(
    target_group_code: Optional[str] = None,
    activity_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    q = db.query(ActivityEvaluation)
    blks = allowed_blocks_of(user)
    if blks:
        q = q.filter(ActivityEvaluation.target_group_code.in_(list(blks) + ["ALL"]))
    if target_group_code and target_group_code != "ALL":
        q = q.filter(ActivityEvaluation.target_group_code == target_group_code)
    if activity_id:
        q = q.filter(ActivityEvaluation.activity_id == activity_id)
    rows = q.order_by(ActivityEvaluation.eval_date.desc(), ActivityEvaluation.id.desc()).all()
    acts = {a.id: a for a in db.query(ProjectActivity).all()}
    return {
        "items": [
            {
                "id": r.id,
                "activity_id": r.activity_id,
                "activity_code": acts[r.activity_id].code if r.activity_id in acts else "",
                "activity_title": acts[r.activity_id].title_vi if r.activity_id in acts else "",
                "target_group_code": r.target_group_code,
                "eval_phase": getattr(r, "eval_phase", None) or "Theo hoạt động kế hoạch",
                "eval_date": r.eval_date,
                "evaluator_name": r.evaluator_name,
                "progress_pct": r.progress_pct,
                "indicator_values": _parse_ind_values(getattr(r, "indicator_values_json", "")),
                "result_summary": r.result_summary,
                "issues": r.issues,
                "status": r.status,
                "lat": r.lat,
                "lng": r.lng,
                "created_by": r.created_by,
            }
            for r in rows
        ]
    }


@router.post("/activity-evaluations")
def create_activity_evaluation(payload: ActivityEvaluationIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "create", "edit")
    act = db.query(ProjectActivity).filter(ProjectActivity.id == payload.activity_id).first()
    if not act:
        raise HTTPException(404, "Activity not found")
    tg_code = payload.target_group_code if payload.target_group_code != "ALL" else (act.target_group_code or "ALL")
    ev = ActivityEvaluation(
        activity_id=payload.activity_id,
        target_group_code=tg_code,
        eval_phase=payload.eval_phase or "Theo hoạt động kế hoạch",
        eval_date=payload.eval_date,
        evaluator_name=payload.evaluator_name or user.full_name,
        progress_pct=max(0, min(100, payload.progress_pct)),
        indicator_values_json=json.dumps(payload.indicator_values or [], ensure_ascii=False),
        result_summary=payload.result_summary,
        issues=payload.issues,
        status=payload.status,
        lat=payload.lat,
        lng=payload.lng,
        created_by=user.id,
    )
    db.add(ev)
    db.flush()
    audit(db, user, "create", "activity_evaluations", ev.id, f"Eval {act.code} [{ev.eval_phase}] ({ev.progress_pct}%)")
    db.commit()
    return {"id": ev.id}


@router.put("/activity-evaluations/{eval_id}")
def update_activity_evaluation(eval_id: int, payload: ActivityEvaluationIn, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "edit")
    ev = db.query(ActivityEvaluation).filter(ActivityEvaluation.id == eval_id).first()
    if not ev:
        raise HTTPException(404, "Evaluation not found")
    ev.activity_id = payload.activity_id
    ev.target_group_code = payload.target_group_code
    ev.eval_phase = payload.eval_phase or "Theo hoạt động kế hoạch"
    ev.eval_date = payload.eval_date
    ev.evaluator_name = payload.evaluator_name or ev.evaluator_name
    ev.progress_pct = max(0, min(100, payload.progress_pct))
    ev.indicator_values_json = json.dumps(payload.indicator_values or [], ensure_ascii=False)
    ev.result_summary = payload.result_summary
    ev.issues = payload.issues
    ev.status = payload.status
    ev.lat = payload.lat
    ev.lng = payload.lng
    audit(db, user, "update", "activity_evaluations", eval_id, f"Eval {eval_id} [{ev.eval_phase}] ({ev.progress_pct}%)")
    db.commit()
    return {"ok": True}


@router.delete("/activity-evaluations/{eval_id}")
def delete_activity_evaluation(eval_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    require(user, "delete")
    ev = db.query(ActivityEvaluation).filter(ActivityEvaluation.id == eval_id).first()
    if not ev:
        raise HTTPException(404, "Evaluation not found")
    db.delete(ev)
    audit(db, user, "delete", "activity_evaluations", eval_id, f"Deleted eval {eval_id}")
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------------------
# 6. FIELD PHOTO LOGS & GALLERY (MAX 500PX + AUTOMATIC WATERMARK)
# ------------------------------------------------------------------------------

def _load_watermark_font(size: int):
    from PIL import ImageFont
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
        "C:\\Windows\\Fonts\\calibrib.ttf",
        "C:\\Windows\\Fonts\\arialbd.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def _process_and_watermark_photo(
    raw_bytes: bytes,
    group_code: str,
    location_text: str,
    photographer: str,
    lat: Optional[float],
    lng: Optional[float],
    taken_at: str,
    capture_source: str,
):
    from PIL import Image, ImageDraw, ImageOps

    img = Image.open(io.BytesIO(raw_bytes))
    img = ImageOps.exif_transpose(img)
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGB")
    elif img.mode == "RGBA":
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.split()[3])
        img = bg

    # Max dimension = 500px
    img.thumbnail((500, 500), Image.Resampling.LANCZOS)
    w, h = img.size

    # Watermark bar at bottom
    base = img.convert("RGBA")
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    font_sz = max(10, min(13, int(w / 38)))
    font = _load_watermark_font(font_sz)
    src_tag = "TAI LEN" if capture_source == "upload" else "CHUP ANH"
    gps_txt = f"GPS: {lat:.5f}, {lng:.5f}" if (lat is not None and lng is not None) else "GPS: N/A"
    loc_clean = (location_text or "Huong Phung / Huong Lap").strip()
    line1 = f"[{group_code}] {loc_clean} ({src_tag})"
    line2 = f"{gps_txt} | {photographer} | {taken_at[:16]}"

    bar_h = max(34, font_sz * 3 + 10)
    y0 = max(0, h - bar_h)
    draw.rectangle([(0, y0), (w, h)], fill=(15, 23, 42, 195))
    draw.text((8, y0 + 4), line1[:68], fill=(255, 255, 255, 255), font=font)
    draw.text((8, y0 + 6 + font_sz + 3), line2[:74], fill=(187, 247, 208, 255), font=font)

    out = Image.alpha_composite(base, overlay).convert("RGB")
    buf = io.BytesIO()
    out.save(buf, format="JPEG", quality=86, optimize=True)
    return buf.getvalue(), w, h


@router.get("/photo-logs")
def list_photo_logs(
    target_group_code: Optional[str] = None,
    village_name: Optional[str] = None,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    require(user, "view", "view_summary")
    q = db.query(FieldPhotoLog)
    blks = allowed_blocks_of(user)
    if blks:
        q = q.filter(FieldPhotoLog.target_group_code.in_(list(blks) + ["ALL"]))
    if target_group_code and target_group_code != "ALL":
        q = q.filter(FieldPhotoLog.target_group_code == target_group_code)
    if village_name and village_name != "ALL":
        q = q.filter(FieldPhotoLog.village_name == village_name)
    rows = q.order_by(FieldPhotoLog.village_name.asc(), FieldPhotoLog.id.desc()).all()
    if not _is_privileged(user):
        role_code = getattr(getattr(user, "role", None), "code", "") or ""
        if role_code in ("viewer", "guest"):
            rows = []
        else:
            from routes_operations import _allowed_tht_team_ids
            from models import CooperativeTeam, HouseholdMember
            allowed_tht = _allowed_tht_team_ids(db, user) or set()
            tht_member_names = set()
            if allowed_tht:
                teams = db.query(CooperativeTeam).filter(CooperativeTeam.id.in_(list(allowed_tht))).all()
                hh_ids = set()
                for tm in teams:
                    if tm.leader_name:
                        tht_member_names.add(tm.leader_name.strip().lower())
                    try:
                        hh_ids.update(json.loads(tm.member_households_json or "[]"))
                    except Exception:
                        pass
                if hh_ids:
                    for m in db.query(HouseholdMember).filter(HouseholdMember.household_id.in_(list(hh_ids))).all():
                        if m.full_name:
                            tht_member_names.add(m.full_name.strip().lower())
            uname = (getattr(user, "username", "") or "").strip().lower()
            fname = (getattr(user, "full_name", "") or "").strip().lower()
            filtered_rows = []
            for p in rows:
                is_owner = (p.created_by == user.id) or (uname and (p.photographer_username or "").strip().lower() == uname)
                is_same_tht = (
                    p.target_group_code == "THT"
                    and bool(allowed_tht)
                    and ((p.photographer_name or "").strip().lower() in tht_member_names or fname in tht_member_names)
                )
                if is_owner or is_same_tht:
                    filtered_rows.append(p)
            rows = filtered_rows
    return {
        "photos": [
            {
                "id": p.id,
                "target_group_code": p.target_group_code,
                "commune_code": p.commune_code,
                "village_code": p.village_code,
                "village_name": p.village_name or "Khác",
                "location_label": p.location_label,
                "caption": p.caption,
                "capture_source": p.capture_source,
                "photographer_name": p.photographer_name,
                "photographer_username": p.photographer_username,
                "lat": p.lat,
                "lng": p.lng,
                "taken_at": p.taken_at,
                "image_url": p.image_url,
                "width": p.width,
                "height": p.height,
                "created_by": p.created_by,
                "age_seconds": int((datetime.utcnow() - p.created_at).total_seconds()) if p.created_at else 999999,
            }
            for p in rows
        ]
    }


@router.post("/photo-logs")
async def create_photo_log(
    file: UploadFile = File(...),
    target_group_code: str = Form("ALL"),
    commune_code: str = Form(""),
    village_code: str = Form(""),
    village_name: str = Form(""),
    location_label: str = Form(""),
    caption: str = Form(""),
    capture_source: str = Form("camera"),
    lat: Optional[float] = Form(None),
    lng: Optional[float] = Form(None),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    role_code = getattr(getattr(user, "role", None), "code", "") or ""
    if is_read_only_role(user):
        raise HTTPException(403, "Tài khoản chỉ có quyền xem, không có quyền thêm/chụp ảnh")
    cp = None
    try:
        from auth import user_custom_perms
        cp = user_custom_perms(user)
    except Exception:
        cp = None
    photo_acts = (cp or {}).get("actions", {}).get("propoor_photos") if cp else None
    if isinstance(photo_acts, list):
        if "create" not in photo_acts and "edit" not in photo_acts and not is_admin(user):
            raise HTTPException(403, "Bạn chưa được phân quyền thêm/chụp ảnh")
    elif not is_admin(user) and "create" not in perms_of(user) and "edit" not in perms_of(user):
        raise HTTPException(403, "Tài khoản này chỉ có quyền xem, không có quyền thêm/chụp ảnh")
    if commune_code:
        require_commune(user, commune_code)
    blks = allowed_blocks_of(user)
    if blks and target_group_code not in blks:
        raise HTTPException(403, f"Bạn không có quyền thêm ảnh cho trụ cột {target_group_code}")
    content = await file.read()
    if not content:
        raise HTTPException(400, "Tệp ảnh trống")
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(400, "Ảnh vượt quá giới hạn 20MB")

    src = "upload" if (capture_source or "").lower() == "upload" else "camera"
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    photographer = (getattr(user, "full_name", "") or getattr(user, "username", "") or "User").strip()
    loc_parts = [x for x in [location_label.strip(), village_name.strip(), commune_code.strip()] if x]
    loc_text = " - ".join(loc_parts) if loc_parts else "Huong Phung / Huong Lap"

    try:
        jpg_bytes, w, h = _process_and_watermark_photo(
            content, target_group_code, loc_text, photographer, lat, lng, now_str, src
        )
    except Exception as exc:
        raise HTTPException(400, f"Không đọc được định dạng ảnh: {exc}")

    logs_dir = os.path.join(MEDIA_DIR, "field_logs")
    os.makedirs(logs_dir, exist_ok=True)
    fname = f"log_{target_group_code}_{int(datetime.utcnow().timestamp())}_{user.id}.jpg"
    dest = os.path.join(logs_dir, fname)
    with open(dest, "wb") as f:
        f.write(jpg_bytes)

    final_caption = (caption or "").strip()
    if src == "upload":
        prefix = "[Tải lên]"
        if not final_caption.startswith(prefix):
            final_caption = f"{prefix} {final_caption}".strip()

    row = FieldPhotoLog(
        target_group_code=target_group_code or "ALL",
        commune_code=commune_code or "",
        village_code=village_code or "",
        village_name=village_name or "Khác",
        location_label=location_label or loc_text,
        caption=final_caption,
        capture_source=src,
        photographer_name=photographer,
        photographer_username=getattr(user, "username", ""),
        lat=lat,
        lng=lng,
        taken_at=now_str,
        image_url=f"/media/field_logs/{fname}",
        width=w,
        height=h,
        created_by=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user, "create", "field_photo_logs", row.id, f"Photo [{target_group_code}] {village_name} ({src})")
    db.commit()
    return {"id": row.id, "image_url": row.image_url, "width": w, "height": h, "capture_source": src}


@router.delete("/photo-logs/{photo_id}")
def delete_photo_log(photo_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if is_read_only_role(user):
        raise HTTPException(403, "Tài khoản chỉ có quyền xem, không có quyền xóa ảnh")
    row = db.query(FieldPhotoLog).filter(FieldPhotoLog.id == photo_id).first()
    if not row:
        raise HTTPException(404, "Photo not found")
    if not is_admin(user):
        if row.created_by != user.id:
            raise HTTPException(403, "Không có quyền xóa ảnh của người khác")
        age_sec = (datetime.utcnow() - row.created_at).total_seconds() if row.created_at else 999999
        if age_sec > 3600:
            raise HTTPException(403, "Đã quá 01 giờ tự xóa. Vui lòng liên hệ Admin để quản lý/xóa ảnh này.")
    db.delete(row)
    audit(db, user, "delete", "field_photo_logs", photo_id, f"Deleted photo {photo_id}")
    db.commit()
    return {"ok": True}
