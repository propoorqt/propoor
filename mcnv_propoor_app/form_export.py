# -*- coding: utf-8 -*-
"""Word printout of one form (office standard of the project) and an Excel export of all forms."""
import io

from docx import Document
from docx.enum.section import WD_SECTION  # noqa: F401
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter

from excel_export import AUTHOR, BORDER, GREEN, _style_header, _text_cell
from form_templates import TEMPLATES

STATUS_VI = {"draft": "Bản nháp", "submitted": "Đã gửi duyệt", "returned": "Trả lại để bổ sung", "approved": "Đã phê duyệt"}
HEADING = RGBColor(0x1B, 0x5E, 0x20)
USABLE_CM = 17.0
_NUMERIC = ("int", "number", "money", "computed")


def format_value(spec: dict, v) -> str:
    if v is None or v == "":
        return ""
    kind = spec["type"]
    if kind == "checkbox":
        return "☒" if v else "☐"
    if kind == "multiselect":
        return "; ".join(v)
    if kind == "date":
        return "/".join(reversed(v.split("-")))
    if kind == "month":
        return "/".join(reversed(v.split("-")))
    if kind in _NUMERIC and isinstance(v, (int, float)):
        if spec.get("unit") == "percent":
            return f"{v:.1f}%".replace(".", ",")
        if kind == "int" and spec.get("min", 0) >= 1900:  # years carry no thousands separator
            return str(v)
        text = f"{v:,.2f}".rstrip("0").rstrip(".") if v != int(v) else f"{int(v):,}"
        return text.replace(",", "\x00").replace(".", ",").replace("\x00", ".")
    return str(v)


# ---------------------------------------------------------------- Word
def _shade(cell, colour: str):
    tc = cell._tc.get_or_add_tcPr()
    el = OxmlElement("w:shd")
    el.set(qn("w:val"), "clear")
    el.set(qn("w:color"), "auto")
    el.set(qn("w:fill"), colour)
    tc.append(el)


def _borders(table):
    pr = table._tbl.tblPr
    box = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "4")
        el.set(qn("w:color"), "D0D7DE")
        box.append(el)
    pr.append(box)


def _cell(cell, text, bold=False, align=None, size=11, white=False):
    p = cell.paragraphs[0]
    fmt = p.paragraph_format
    fmt.space_before = fmt.space_after = Pt(2)
    fmt.line_spacing = 1.0
    p.alignment = align if align is not None else WD_ALIGN_PARAGRAPH.LEFT
    run = p.add_run(text)
    run.bold, run.font.size = bold, Pt(size)
    if white:
        run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)


def _heading(doc, text, size=14, align=None):
    p = doc.add_paragraph()
    p.paragraph_format.keep_with_next = True
    if align is not None:
        p.alignment = align
    run = p.add_run(text)
    run.bold, run.font.size, run.font.color.rgb = True, Pt(size), HEADING


def _table(doc, spec, rows):
    columns = spec["columns"]
    table = doc.add_table(rows=1, cols=len(columns) + 1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    _borders(table)
    # wider columns for text, narrow for the row number and figures
    weights = [0.5] + [2.4 if c["type"] == "textarea" else 1.8 if c["type"] == "text" else 1.2 for c in columns]
    widths = [Cm(USABLE_CM * w / sum(weights)) for w in weights]
    for i, label in enumerate(["Stt"] + [c["label_vi"] for c in columns]):
        cell = table.rows[0].cells[i]
        _shade(cell, "1B5E20")
        _cell(cell, label, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, size=10, white=True)
    for n, row in enumerate(rows or [{}], start=1):
        cells = table.add_row().cells
        _cell(cells[0], str(n), align=WD_ALIGN_PARAGRAPH.CENTER, size=10)
        for i, col in enumerate(columns, start=1):
            right = WD_ALIGN_PARAGRAPH.RIGHT if col["type"] in _NUMERIC else None
            _cell(cells[i], format_value(col, row.get(col["id"])), align=right, size=10)
    for row in table.rows:
        for i, cell in enumerate(row.cells):
            cell.width = widths[i]


def build_docx(template: dict, form: dict) -> bytes:
    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = sec.top_margin = sec.bottom_margin = Cm(2)
    normal = doc.styles["Normal"]
    normal.font.name, normal.font.size = "Arial", Pt(13)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), "Arial")
    pf = normal.paragraph_format
    pf.line_spacing, pf.space_before, pf.space_after = 1.3, Pt(12), Pt(6)
    pf.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    core = doc.core_properties
    core.author = core.last_modified_by = AUTHOR
    core.title = template["name_vi"]

    status = STATUS_VI.get(form["status"], form["status"])
    header = sec.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = header.add_run(f"Dự án PRO-POOR • Phiếu số {form['id']} • {status}")
    run.font.size = Pt(9)

    title = template["name_vi"].upper()
    if template["code"] == "household_plan":
        title = "KẾ HOẠCH PHÁT TRIỂN SẢN XUẤT HỘ GIA ĐÌNH"
    _heading(doc, title, 16, WD_ALIGN_PARAGRAPH.CENTER)
    where = " • ".join(x for x in (form.get("smart_id"), form.get("village_vi")) if x)
    if where:
        p = doc.add_paragraph(where)
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    values = {**form["data"], **form["computed"]}
    for section in template["sections"]:
        _heading(doc, section["title_vi"])
        for spec in section["fields"]:
            if spec["type"] == "table":
                _heading(doc, spec["label_vi"], 12)
                _table(doc, spec, values.get(spec["id"], []))
                continue
            p = doc.add_paragraph()
            if spec["type"] == "checkbox":
                p.add_run(f"{format_value(spec, bool(values.get(spec['id'])))} {spec['label_vi']}")
                continue
            p.add_run(f"{spec['label_vi']}: ").bold = True
            text = format_value(spec, values.get(spec["id"]))
            p.add_run(text or "....................")
            if spec["type"] == "textarea":
                p.paragraph_format.keep_together = False

    signatures = template["signatures"]
    sign = doc.add_table(rows=2, cols=len(signatures))
    for i, name in enumerate(signatures):
        _cell(sign.rows[0].cells[i], name, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER)
        _cell(sign.rows[1].cells[i], "\n\n\n\n", align=WD_ALIGN_PARAGRAPH.CENTER)
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


# ---------------------------------------------------------------- Excel
LIST_SHEET, ITEM_SHEET, ANSWER_SHEET = "Danh sách phiếu", "Hạng mục", "Trả lời"
ITEM_HEADERS = ["Mã phiếu", "Loại phiếu", "Mã hộ", "Mã bảng", "Bảng", "Dòng", "Nội dung", "Số lượng", "Đơn giá",
                "Thành tiền", "MCNV", "Đối ứng", "Giá trị khác"]


def _sheet(wb, title, headers, widths):
    ws = wb.create_sheet(title)
    ws.sheet_view.showGridLines = True
    ws.freeze_panes = "B2"
    for c, (h, w) in enumerate(zip(headers, widths), start=1):
        ws.cell(row=1, column=c, value=h)
        ws.column_dimensions[get_column_letter(c)].width = w
    _style_header(ws, len(headers))
    return ws


def _put(ws, row, column, value, fmt=None):
    cell = _text_cell(ws, row, column, value) if isinstance(value, str) else ws.cell(row=row, column=column, value=value)
    cell.border = BORDER
    cell.alignment = Alignment(vertical="top", horizontal="right" if fmt else "left", wrap_text=isinstance(value, str) and len(value) > 40)
    if fmt:
        cell.number_format = fmt
    return cell


def _formula(ws, row, column, formula):
    cell = ws.cell(row=row, column=column, value=formula)
    cell.border, cell.number_format = BORDER, "#,##0"
    cell.alignment = Alignment(horizontal="right", vertical="top")


def build_forms_workbook(forms: list) -> Workbook:
    """forms: form dicts with data and computed. Totals are formulas over the item rows."""
    wb = Workbook()
    wb.properties.creator = wb.properties.lastModifiedBy = AUTHOR
    wb.properties.title = "MCNV PRO-POOR - Phiếu kế hoạch"
    summary = wb.active
    summary.title = "Tổng hợp"
    summary.sheet_view.showGridLines = True
    listing = _sheet(wb, LIST_SHEET, ["Mã phiếu", "Loại phiếu", "Tên phiếu", "Mã hộ", "Thôn", "Trạng thái", "Cập nhật",
                                      "Tổng kinh phí", "MCNV hỗ trợ", "Đối ứng"], [10, 34, 28, 14, 22, 18, 17, 16, 16, 16])
    items = _sheet(wb, ITEM_SHEET, ITEM_HEADERS, [10, 30, 14, 16, 30, 7, 34, 10, 14, 15, 15, 15, 15])
    answers = _sheet(wb, ANSWER_SHEET, ["Mã phiếu", "Loại phiếu", "Phần", "Câu hỏi", "Trả lời"], [10, 30, 34, 40, 70])

    item_row = answer_row = 2
    for form in forms:
        template = TEMPLATES[form["template_code"]]
        for section in template["sections"]:
            for spec in section["fields"]:
                if spec["type"] == "computed":
                    continue
                if spec["type"] != "table":
                    v = form["data"].get(spec["id"])
                    if v in (None, "", []):
                        continue
                    shown = v if isinstance(v, (str, int, float)) and not isinstance(v, bool) else format_value(spec, v)
                    for c, value in enumerate([form["id"], template["name_vi"], section["title_vi"], spec["label_vi"], shown], 1):
                        _put(answers, answer_row, c, value)
                    answer_row += 1
                    continue
                columns = {c["id"]: c for c in spec["columns"]}
                for n, row in enumerate(form["data"].get(spec["id"], []), start=1):
                    first_text = next((row[c["id"]] for c in spec["columns"] if c["type"] in ("text", "textarea", "select") and row.get(c["id"])), "")
                    for c, value in enumerate([form["id"], template["name_vi"], form.get("smart_id") or "", spec["id"],
                                               spec["label_vi"], n, first_text], 1):
                        _put(items, item_row, c, value)
                    qty, price = row.get("qty"), row.get("price")
                    _put(items, item_row, 8, qty, "#,##0.##")
                    _put(items, item_row, 9, price, "#,##0")
                    if "amount" in columns and qty is not None and price is not None:
                        _formula(items, item_row, 10, f"=H{item_row}*I{item_row}")
                    else:
                        _put(items, item_row, 10, None, "#,##0")
                    _put(items, item_row, 11, row.get("mcnv"), "#,##0")
                    _put(items, item_row, 12, row.get("household", row.get("group")), "#,##0")
                    _put(items, item_row, 13, row.get("value"), "#,##0")
                    item_row += 1

    last_item = max(item_row - 1, 2)
    column_of = {"amount": "J", "mcnv": "K", "household": "L", "group": "L", "value": "M"}
    rng = lambda col: f"'{ITEM_SHEET}'!${col}$2:${col}${last_item}"
    for r, form in enumerate(forms, start=2):
        template = TEMPLATES[form["template_code"]]
        for c, value in enumerate([form["id"], template["name_vi"], form["title"], form.get("smart_id") or "", form.get("village_vi") or "",
                                   STATUS_VI.get(form["status"], form["status"]), form.get("updated_at") or ""], 1):
            _put(listing, r, c, value)
        plan, mcnv, own = template["money_summary"]
        parts = [f'=SUMIFS({rng(column_of[col])},{rng("A")},$A{r},{rng("D")},"{table}")' for table, col in (plan, mcnv, own)]
        if template["code"] == "farm_plan":  # total value = requested support + own contribution
            parts[0] = f"=I{r}+J{r}"
        for c, formula in enumerate(parts, start=8):
            _formula(listing, r, c, formula)

    last = max(len(forms) + 1, 2)
    col = lambda c: f"'{LIST_SHEET}'!${c}$2:${c}${last}"
    summary.column_dimensions["A"].width = 46
    for letter in "BCDEFGH":
        summary.column_dimensions[letter].width = 18
    summary.cell(row=1, column=1, value="TỔNG HỢP PHIẾU KẾ HOẠCH - DỰ ÁN PRO-POOR").font = Font(bold=True, size=14, color=GREEN)
    headers = ["Loại phiếu", "Số phiếu", *STATUS_VI.values(), "MCNV hỗ trợ (phiếu đã duyệt)", "Đối ứng (phiếu đã duyệt)"]
    for c, h in enumerate(headers, start=1):
        summary.cell(row=3, column=c, value=h)
    _style_header(summary, len(headers), row=3)
    for r, template in enumerate(TEMPLATES.values(), start=4):
        _put(summary, r, 1, template["name_vi"])
        _formula(summary, r, 2, f"=COUNTIFS({col('B')},$A{r})")
        for c, label in enumerate(STATUS_VI.values(), start=3):
            _formula(summary, r, c, f'=COUNTIFS({col("B")},$A{r},{col("F")},"{label}")')
        for c, source in ((7, "I"), (8, "J")):
            _formula(summary, r, c, f'=SUMIFS({col(source)},{col("B")},$A{r},{col("F")},"{STATUS_VI["approved"]}")')
    end = 3 + len(TEMPLATES)
    summary.cell(row=end + 1, column=1, value="Tổng cộng").font = Font(bold=True)
    for c in range(2, len(headers) + 1):
        letter = get_column_letter(c)
        _formula(summary, end + 1, c, f"=SUM({letter}4:{letter}{end})")
    return wb
