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


def _data_sheet(wb, rows):
    ws = wb.active
    ws.title = "Dữ liệu hộ"
    ws.sheet_view.showGridLines = True
    ws.freeze_panes = "A2"

    for c, (label, _key, width, _kind) in enumerate(DATA_COLUMNS, start=1):
        ws.column_dimensions[get_column_letter(c)].width = width
        ws.cell(row=1, column=c, value=label)
    _style_header(ws, len(DATA_COLUMNS))

    for r, h in enumerate(rows, start=2):
        for c, (_label, key, _width, kind) in enumerate(DATA_COLUMNS, start=1):
            v = h[key]
            if kind == "bool":
                v = 1 if v else 0  # numeric 1/0 so SUM()/COUNTIF() on Sheet 2 can total them directly
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = BORDER
            if kind == "int":
                cell.number_format = "#,##0"
                cell.alignment = Alignment(horizontal="right")
            elif kind == "bool":
                cell.alignment = Alignment(horizontal="center")
            else:
                cell.alignment = Alignment(horizontal="left")
    return ws, len(rows) + 1  # last data row (1 if no rows)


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
        ("Tiến độ trung bình (%)", f"=IFERROR(AVERAGE({rng('progress')}),0)", "0.0"),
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


def _breakdown_table(ws, start_row, last_row, title, key, labels, money_key="support_amount_vnd", money_label="Hỗ trợ (VND)"):
    """One COUNTIF/SUMIF row per label (e.g. commune, village or model group) plus a formula TOTAL row."""
    ws.cell(row=start_row, column=1, value=title).font = Font(bold=True, color=GREEN, size=13)
    r = start_row + 1
    headers = ["Nhóm", "Số hộ", money_label]
    for c, h in enumerate(headers, start=1):
        ws.cell(row=r, column=c, value=h)
    _style_header(ws, len(headers), row=r)
    r += 1
    first_data_row = r
    key_rng = f"'Dữ liệu hộ'!${_col_letter(key)}$2:${_col_letter(key)}${last_row}"
    budget_rng = f"'Dữ liệu hộ'!${_col_letter(money_key)}$2:${_col_letter(money_key)}${last_row}"
    for label in labels:
        ws.cell(row=r, column=1, value=label).border = BORDER
        cnt = ws.cell(row=r, column=2, value=f'=COUNTIF({key_rng},$A{r})')
        cnt.border = BORDER
        cnt.number_format = "#,##0"
        cnt.alignment = Alignment(horizontal="right")
        bud = ws.cell(row=r, column=3, value=f'=SUMIF({key_rng},$A{r},{budget_rng})')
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


def build_households_workbook(rows: list) -> Workbook:
    wb = Workbook()
    wb.properties.creator = AUTHOR
    wb.properties.lastModifiedBy = AUTHOR
    wb.properties.title = "MCNV PRO-POOR - Danh sách hộ hưởng lợi"

    data_ws, last_row = _data_sheet(wb, rows)

    summary = wb.create_sheet("Tổng hợp")
    summary.sheet_view.showGridLines = True
    summary.column_dimensions["A"].width = 28
    summary.column_dimensions["B"].width = 18
    summary.column_dimensions["C"].width = 18
    summary.cell(row=1, column=1, value="BÁO CÁO TỔNG HỢP HỖ TRỢ SINH KẾ - DỰ ÁN PRO-POOR")
    summary.cell(row=1, column=1).font = Font(bold=True, size=14, color=GREEN)

    row = _kpi_block(summary, 3, last_row, "1. Chỉ số chung")
    communes = sorted({h["commune_vi"] for h in rows})
    villages = sorted({h["village_vi"] for h in rows})
    groups = sorted({h["model_type"] for h in rows})
    row = _breakdown_table(summary, row, last_row, "2. Theo xã", "commune_vi", communes)
    row = _breakdown_table(summary, row, last_row, "3. Theo thôn", "village_vi", villages)
    row = _breakdown_table(summary, row, last_row, "4. Theo mô hình sinh kế", "model_type", groups)
    funding_sources = sorted({h["funding_source"] for h in rows if h["funding_source"]})
    row = _breakdown_table(summary, row, last_row, "5. Theo nguồn tiền", "funding_source", funding_sources,
                            money_key="support_cash_vnd", money_label="Tiền mặt hỗ trợ (VND)")

    summary.cell(row=row, column=1,
                 value=f"Dữ liệu tham chiếu trực tiếp từ {last_row - 1} dòng trong sheet 'Dữ liệu hộ'. "
                       "Mọi số liệu trên sheet này là công thức, tự cập nhật khi sửa dữ liệu nguồn.")
    summary.cell(row=row, column=1).font = Font(italic=True, color="64748B", size=10)
    wb.move_sheet("Tổng hợp", offset=-1)  # summary sheet shown first when the file opens

    return wb
