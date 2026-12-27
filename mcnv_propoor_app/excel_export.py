# -*- coding: utf-8 -*-
"""MCNV-standard Excel export: 100% live formulas for every calculated/summary cell
(CLAUDE.md Excel rule), author metadata set to Lộc Vũ Trung, gridlines on.
Sheet 1 is raw data (not a calculation, so values are written directly);
every number on Sheet 2 is a formula referencing Sheet 1, never a precomputed value."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

AUTHOR = "Lộc Vũ Trung"
GREEN = "1B5E20"
GREEN_SOFT = "F0FDF4"
HEADER_FONT = Font(color="FFFFFF", bold=True)
HEADER_FILL = PatternFill("solid", fgColor=GREEN)
THIN = Side(style="thin", color="D0D7DE")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

DATA_COLUMNS = [
    ("Mã Smart ID", "smart_id", 14, "text"),
    ("Xã", "commune_vi", 18, "text"),
    ("Thôn", "village_vi", 20, "text"),
    ("Mô hình sinh kế", "model_type", 22, "text"),
    ("Chủ hộ", "head_name", 20, "text"),
    ("Phụ nữ hưởng lợi", "beneficiary_woman_name", 20, "text"),
    ("Phụ nữ là chủ hộ", "is_woman_headed", 14, "bool"),
    ("Hỗ trợ (VND)", "support_amount_vnd", 15, "int"),
    ("Tình trạng triển khai", "status", 18, "text"),
    ("Đã xác minh", "verified", 12, "bool"),
    ("Tiến độ mới nhất (%)", "progress", 14, "int"),
    ("Cảnh báo rủi ro", "risk_flag", 12, "bool"),
    ("Đã giám sát", "monitored", 12, "bool"),
    ("Người đầu mối", "key_person_name", 18, "text"),
    ("SĐT đầu mối", "key_person_phone", 14, "text"),
    ("Nguồn tiền", "funding_source", 16, "text"),
    ("Tiền mặt hỗ trợ (VND)", "support_cash_vnd", 16, "int"),
    ("Đối ứng (VND)", "counterpart_vnd", 16, "int"),
    # appended after the original columns so existing cell references stay where they were
    ("Hoạt động sinh kế", "activity_vi", 34, "text"),
    ("Dân tộc", "ethnicity", 12, "text"),
    ("Phân loại hộ", "poverty_status", 14, "text"),
    ("Số thành viên", "member_count", 10, "int"),
    ("Điện thoại", "phone", 14, "text"),
    ("Vĩ độ", "lat", 11, "coord"),
    ("Kinh độ", "lng", 11, "coord"),
    ("Đối ứng của hộ", "counterpart_description", 30, "text"),
    ("Giải ngân", "disbursement_status", 18, "text"),
    ("Giai đoạn", "current_stage", 18, "code"),
    ("Tình trạng hộ", "household_status", 14, "code"),
]
CODE_LABELS = {
    "cap_phat": "Cấp phát", "theo_doi_3m": "Theo dõi 3 tháng", "theo_doi_6m": "Theo dõi 6 tháng",
    "nghiem_thu": "Nghiệm thu", "tot": "Tốt", "can_ho_tro": "Cần hỗ trợ", "rui_ro": "Rủi ro",
    "chua_giai_ngan": "Chưa giải ngân", "da_giai_ngan_1": "Đã giải ngân đợt 1", "hoan_thanh": "Hoàn thành",
    "monthly": "Hằng tháng", "quarterly": "Hằng quý",
}
PACKAGE_SHEET = "Gói hỗ trợ"
PACKAGE_COLUMNS = [
    ("Mã Smart ID", "smart_id", 14, "text"), ("Nguồn tiền", "funding_source", 20, "text"),
    ("Tiền mặt (VND)", "support_cash_vnd", 16, "int"), ("Hiện vật", "support_inkind_desc", 30, "text"),
    ("Giá trị hiện vật (VND)", "support_inkind_value_vnd", 18, "int"), ("Đối ứng (VND)", "counterpart_vnd", 16, "int"),
    ("Trạng thái giải ngân", "disbursement_status", 20, "code"), ("Ngày hỗ trợ", "disbursed_at", 14, "text"),
]
ROUND_COLUMNS = [
    ("Mã Smart ID", "smart_id", 14, "text"), ("Đợt", "round_number", 6, "int"),
    ("Ngày giám sát", "monitoring_date", 14, "text"), ("Cán bộ hiện trường", "field_officer_name", 22, "text"),
    ("Tiến độ (%)", "progress_percent", 11, "int"), ("Tình hình", "health_status", 22, "text"),
    ("Cảnh báo rủi ro", "risk_flag", 12, "bool"), ("Kết quả / ghi chú", "notes", 34, "text"),
    ("Khó khăn", "difficulties", 30, "text"), ("Nhu cầu hỗ trợ", "needs_support", 30, "text"),
    ("Hạn cập nhật", "next_due_date", 14, "text"), ("Tần suất", "update_frequency", 12, "code"),
]
COL = {key: i + 1 for i, (_, key, _, _) in enumerate(DATA_COLUMNS)}  # 1-based column index by field name


def _col_letter(key):
    return get_column_letter(COL[key])


def _style_header(ws, ncols, row=1):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER


def _text_cell(ws, row, column, value):
    """Writes user-entered text safely. Forces data_type='s' on strings starting with
    =, +, -, @ so openpyxl/Excel stores them as literal text (never a live formula)."""
    cell = ws.cell(row=row, column=column, value=value)
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@"):
        cell.data_type = "s"
    return cell


def _table(ws, columns, rows):
    """Raw-data table with a header row; returns the last row usable in a formula range."""
    ws.sheet_view.showGridLines = True
    ws.freeze_panes = "B2"
    for c, (label, _key, width, _kind) in enumerate(columns, start=1):
        ws.column_dimensions[get_column_letter(c)].width = width
        ws.cell(row=1, column=c, value=label)
    _style_header(ws, len(columns))

    for r, item in enumerate(rows, start=2):
        for c, (_label, key, _width, kind) in enumerate(columns, start=1):
            v = item.get(key)  # package totals are overwritten with formulas by the caller
            if kind == "bool":
                v = 1 if v else 0  # numeric 1/0 so SUM()/COUNTIF() on the summary can total them directly
            elif kind == "code":
                v = CODE_LABELS.get(v, v)
            if isinstance(v, str) and v[:1] in ("=", "+", "-", "@"):
                cell = _text_cell(ws, r, c, v)
            else:
                cell = ws.cell(row=r, column=c, value=v)
            cell.border = BORDER
            if kind == "int":
                cell.number_format = "#,##0"
            elif kind == "coord":
                cell.number_format = "0.000000"
            align = "right" if kind in ("int", "coord") else "center" if kind == "bool" else "left"
            cell.alignment = Alignment(horizontal=align, vertical="top")
    return max(len(rows) + 1, 2)  # never let a range collapse onto the header row


def _kpi_block(ws, start_row, last_row, title):
    ws.cell(row=start_row, column=1, value=title).font = Font(bold=True, color=GREEN, size=13)
    r = start_row + 1
    rng = lambda key: f"'Dữ liệu hộ'!${_col_letter(key)}$2:${_col_letter(key)}${last_row}"
    total_ref = f"'Dữ liệu hộ'!$A$2:$A${last_row}"
    kpis = [
        ("Tổng số hộ", f"=COUNTA({total_ref})", "#,##0"),
        ("Hộ đã xác minh", f"=SUM({rng('verified')})", "#,##0"),
        ("Tổng hỗ trợ (VND)", f"=SUM({rng('support_amount_vnd')})", "#,##0"),
        ("Tỷ lệ phụ nữ làm chủ hộ", f"=IFERROR(SUM({rng('is_woman_headed')})/COUNTA({total_ref}),0)", "0.0%"),
        ("Hộ đã giám sát", f"=SUM({rng('monitored')})", "#,##0"),
        ("Cảnh báo rủi ro", f"=SUM({rng('risk_flag')})", "#,##0"),
        ("Tiến độ trung bình (%, hộ đã giám sát)",
         f"=IFERROR(AVERAGEIF({rng('monitored')},1,{rng('progress')}),0)", "0.0"),
    ]
    for label, formula, fmt in kpis:
        ws.cell(row=r, column=1, value=label).border = BORDER
        c = ws.cell(row=r, column=2, value=formula)
        c.number_format = fmt
        c.border = BORDER
        c.alignment = Alignment(horizontal="right")
        c.font = Font(bold=True, color=GREEN)
        r += 1
    return r + 1


def _breakdown_table(ws, start_row, title, key_rng, money_rng, labels, count_label="Số hộ", money_label="Hỗ trợ (VND)"):
    """One COUNTIF/SUMIF row per label (e.g. commune, village or model group) plus a formula TOTAL row."""
    ws.cell(row=start_row, column=1, value=title).font = Font(bold=True, color=GREEN, size=13)
    r = start_row + 1
    headers = ["Nhóm", count_label, money_label]
    for c, h in enumerate(headers, start=1):
        ws.cell(row=r, column=c, value=h)
    _style_header(ws, len(headers), row=r)
    r += 1
    first_data_row = r
    for label in labels:
        _text_cell(ws, r, 1, label).border = BORDER
        cnt = ws.cell(row=r, column=2, value=f'=COUNTIF({key_rng},$A{r})')
        cnt.border = BORDER
        cnt.number_format = "#,##0"
        cnt.alignment = Alignment(horizontal="right")
        bud = ws.cell(row=r, column=3, value=f'=SUMIF({key_rng},$A{r},{money_rng})')
        bud.border = BORDER
        bud.number_format = "#,##0"
        bud.alignment = Alignment(horizontal="right")
        r += 1
    if labels:
        last_data_row = r - 1
        ws.cell(row=r, column=1, value="Tổng cộng").font = Font(bold=True)
        for col in (2, 3):
            letter = get_column_letter(col)
            cell = ws.cell(row=r, column=col, value=f"=SUM({letter}{first_data_row}:{letter}{last_data_row})")
            cell.font = Font(bold=True)
            cell.number_format = "#,##0"
            cell.alignment = Alignment(horizontal="right")
            cell.border = BORDER
        ws.cell(row=r, column=1).border = BORDER
        r += 1
    return r + 1


def build_households_workbook(rows: list, rounds: list = None, packages: list = None, lang: str = "vi") -> Workbook:
    rounds, packages = rounds or [], packages or []
    is_en = (lang or "vi").strip().lower() == "en"
    default_needs = (
        "Breeding stock; Partial barn/pen supplies; Technical guidance"
        if is_en
        else "Con giống; Một phần vật tư chuồng trại; Hướng dẫn kỹ thuật"
    )
    norm_rounds = []
    for r in rounds:
        item = dict(r)
        ns = str(item.get("needs_support") or "").strip()
        if not ns or ns.lower() in ("không", "không cần hỗ trợ thêm", "none"):
            item["needs_support"] = default_needs
        norm_rounds.append(item)
    rounds = norm_rounds
    wb = Workbook()
    wb.properties.creator = AUTHOR
    wb.properties.lastModifiedBy = AUTHOR
    wb.properties.title = "MCNV PRO-POOR - Beneficiary Households Report" if is_en else "MCNV PRO-POOR - Danh sách hộ hưởng lợi"

    data_ws = wb.active
    data_ws.title = "Dữ liệu hộ"
    last_row = _table(data_ws, DATA_COLUMNS, rows)
    rounds_ws = wb.create_sheet("Giám sát")
    _table(rounds_ws, ROUND_COLUMNS, rounds)
    package_ws = wb.create_sheet(PACKAGE_SHEET)
    pkg_last = _table(package_ws, PACKAGE_COLUMNS, packages)
    pkg = lambda col: f"'{PACKAGE_SHEET}'!${col}$2:${col}${pkg_last}"  # B source, C cash, E in-kind, F counterpart
    # a household can hold several packages: total cash + in-kind and counterpart via formulas
    for r in range(2, len(rows) + 2):
        cell_deliv = data_ws.cell(
            row=r, column=COL["support_cash_vnd"],
            value=f"=SUMIF({pkg('A')},$A{r},{pkg('C')})+SUMIF({pkg('A')},$A{r},{pkg('E')})"
        )
        cell_deliv.number_format = "#,##0"
        cell_deliv.border = BORDER
        cell_deliv.alignment = Alignment(horizontal="right", vertical="top")
        cell_cp = data_ws.cell(
            row=r, column=COL["counterpart_vnd"],
            value=f"=SUMIF({pkg('A')},$A{r},{pkg('F')})"
        )
        cell_cp.number_format = "#,##0"
        cell_cp.border = BORDER
        cell_cp.alignment = Alignment(horizontal="right", vertical="top")

    summary = wb.create_sheet("Tổng hợp")
    summary.sheet_view.showGridLines = True
    summary.column_dimensions["A"].width = 30
    summary.column_dimensions["B"].width = 18
    summary.column_dimensions["C"].width = 22
    summary.cell(
        row=1, column=1,
        value="PRO-POOR LIVELIHOOD SUPPORT SUMMARY REPORT" if is_en else "BÁO CÁO TỔNG HỢP HỖ TRỢ SINH KẾ - DỰ ÁN PRO-POOR"
    )
    summary.cell(row=1, column=1).font = Font(bold=True, size=14, color=GREEN)

    row = _kpi_block(summary, 3, last_row, "1. Key Indicators" if is_en else "1. Chỉ số chung")
    communes = sorted({h["commune_vi"] for h in rows})
    villages = sorted({h["village_vi"] for h in rows})
    groups = sorted({h["model_type"] for h in rows})
    data_rng = lambda key: f"'Dữ liệu hộ'!${_col_letter(key)}$2:${_col_letter(key)}${last_row}"
    for title, key, labels in (
        ("2. By Commune" if is_en else "2. Theo xã", "commune_vi", communes),
        ("3. By Village" if is_en else "3. Theo thôn", "village_vi", villages),
        ("4. By Livelihood Model" if is_en else "4. Theo mô hình sinh kế", "model_type", groups),
    ):
        row = _breakdown_table(summary, row, title, data_rng(key), data_rng("support_amount_vnd"), labels)
    funding_sources = sorted({p["funding_source"] for p in packages})
    row = _breakdown_table(
        summary, row,
        "5. By Funding Source" if is_en else "5. Theo nguồn tiền",
        pkg("B"), pkg("C"), funding_sources,
        count_label="Packages" if is_en else "Số gói",
        money_label="Delivered (VND)" if is_en else "Hỗ trợ đã giao (VND)",
    )
    if funding_sources:
        first_src_row = row - len(funding_sources) - 2
        for i in range(len(funding_sources)):
            r_idx = first_src_row + i
            c_val = summary.cell(
                row=r_idx, column=3,
                value=f"=SUMIF({pkg('B')},A{r_idx},{pkg('C')})+SUMIF({pkg('B')},A{r_idx},{pkg('E')})"
            )
            c_val.number_format = "#,##0"
            c_val.border = BORDER

    summary.cell(
        row=row, column=1,
        value=(
            f"All figures use live formulas referencing {len(rows)} rows in 'Dữ liệu hộ' and {len(packages)} rows in '{PACKAGE_SHEET}'."
            if is_en else
            f"Dữ liệu tham chiếu trực tiếp từ {len(rows)} dòng trong sheet 'Dữ liệu hộ'. "
            "Mọi số liệu trên sheet này là công thức, tự cập nhật khi sửa dữ liệu nguồn."
        ),
    )
    summary.cell(row=row, column=1).font = Font(italic=True, color="64748B", size=10)
    wb.move_sheet("Tổng hợp", offset=-(len(wb.sheetnames) - 1))  # summary sheet shown first when the file opens
    wb.active = 0

    return wb
