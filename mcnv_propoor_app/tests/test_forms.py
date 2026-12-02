# -*- coding: utf-8 -*-
"""Digitised paper forms: validation, server-side totals, workflow, scope, history and exports."""
import io
import os
import sys
import unittest
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import docx  # noqa: E402
import openpyxl  # noqa: E402
from test_api import auth, client, new_hh  # noqa: E402


def pm():
    return auth("mcnv_pm")


def field():
    return auth("field_hp")


PLAN = {
    "woman_name": "Phụ Nữ Thử", "head_name": "Chủ Hộ Thử", "members_total": 5, "poverty_status": "Hộ nghèo",
    "model_idea": "Nuôi lợn bản", "objective": "Tăng thu nhập",
    "activities": [{"item": "Con giống", "qty": 4, "price": 1500000, "mcnv": 6000000, "household": 0},
                   {"item": "Chuồng", "qty": 1, "price": 3000000, "mcnv": 0, "household": 3000000}],
    "income": [{"item": "Bán lợn", "qty": 10, "price": 2000000}],
    "operating_costs": [{"item": "Thức ăn", "qty": 12, "price": 500000}],
    "startup_costs": [{"item": "Con giống", "qty": 4, "price": 1500000}],
    "commitment": True,
}


def create(headers=None, data=None, **over):
    h = headers or field()
    if "household_id" not in over and over.get("template_code", "household_plan") == "household_plan":
        over["household_id"] = new_hh(pm()).json()["id"]
    body = {"template_code": "household_plan", "data": PLAN if data is None else data}
    body.update(over)
    return client.post("/api/forms", headers=h, json=body)


def act(fid, action, headers, version, **body):
    return client.post(f"/api/forms/{fid}/{action}", headers=headers, json={"base_version": version, **body})


class TemplateTests(unittest.TestCase):
    def test_the_three_paper_forms_are_available_in_both_languages(self):
        t = client.get("/api/form-templates", headers=field()).json()
        self.assertEqual([x["code"] for x in t], ["household_plan", "farm_plan", "cooperative_plan"])
        for tpl in t:
            self.assertGreaterEqual(len(tpl["sections"]), 7, tpl["code"])
            for section in tpl["sections"]:
                for f in section["fields"]:
                    self.assertTrue(f["label_vi"] and f["label_en"], (tpl["code"], f["id"]))
        self.assertEqual(client.get("/api/form-templates", headers=auth("viewer_me")).status_code, 403)


class FillingTests(unittest.TestCase):
    def test_totals_are_computed_by_the_server(self):
        data = {**PLAN, "activities": [{**PLAN["activities"][0], "amount": 1}], "total_amount": 999}
        r = create(data=data)
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertEqual(body["data"]["activities"][0]["amount"], 6000000)
        self.assertEqual(body["computed"]["total_amount"], 6000000)
        full = create().json()["computed"]
        self.assertEqual((full["total_amount"], full["total_mcnv"], full["total_household"]), (9000000, 6000000, 3000000))
        self.assertEqual(full["profit"], 20000000 - 6000000 - 6000000)

    def test_drafts_may_be_incomplete_but_submission_may_not(self):
        r = create(data={"woman_name": "A"})
        self.assertEqual((r.status_code, r.json()["status"]), (200, "draft"))
        bad = act(r.json()["id"], "submit", field(), r.json()["version"])
        self.assertEqual(bad.status_code, 400)
        self.assertIn("model_idea", [e["field"] for e in bad.json()["detail"]["errors"]])

    def test_wrong_types_unknown_fields_and_oversized_input_are_rejected(self):
        for data in ({"members_total": "nhiều"}, {"members_total": -1}, {"not_a_field": 1}, {"poverty_status": "Giàu"},
                     {"woman_name": "x" * 5000}, {"activities": [{"item": "a", "qty": "two"}]},
                     {"activities": [{"hack": 1}]}, {"activities": [{"item": "a"}] * 101}, {"signed_date": "2026-13-01"}):
            r = create(data=data)
            self.assertEqual(r.status_code, 400, (str(data)[:60], r.text[:200]))

    def test_cooperative_form_belongs_to_a_village(self):
        self.assertEqual(client.post("/api/forms", headers=field(), json={"template_code": "cooperative_plan", "data": {}}).status_code, 400)
        r = client.post("/api/forms", headers=field(), json={"template_code": "cooperative_plan", "village_code": "HM",
                                                              "data": {"group_name": "THT thử"}})
        self.assertEqual((r.status_code, r.json()["title"], r.json()["commune_code"]), (200, "THT thử", "HP"))
        self.assertEqual(client.post("/api/forms", headers=field(), json={"template_code": "cooperative_plan",
                         "village_code": "KT", "data": {}}).status_code, 403)

    def test_household_form_needs_a_household_inside_the_users_commune(self):
        self.assertEqual(client.post("/api/forms", headers=field(), json={"template_code": "household_plan", "data": {}}).status_code, 400)
        hl = new_hh(pm(), village_code="KT").json()["id"]
        self.assertEqual(create(household_id=hl).status_code, 403)
        mine = create().json()
        self.assertEqual(client.get(f"/api/forms/{mine['id']}", headers=auth("commune_hl")).status_code, 403)
        self.assertNotIn(mine["id"], [f["id"] for f in client.get("/api/forms", headers=auth("commune_hl")).json()])
        self.assertEqual(client.get(f"/api/forms/{mine['id']}", headers=auth("viewer_me")).status_code, 403)

    def test_retrying_a_create_does_not_duplicate(self):
        h = {**field(), "X-Operation-Id": uuid.uuid4().hex}
        hid = new_hh(pm()).json()["id"]
        self.assertEqual(create(h, household_id=hid).json()["id"], create(h, household_id=hid).json()["id"])
        self.assertEqual(len(client.get(f"/api/forms?household_id={hid}", headers=pm()).json()), 1)


class WorkflowTests(unittest.TestCase):
    def test_submit_return_resubmit_approve_and_lock(self):
        f = create().json()
        fid = f["id"]
        s = act(fid, "submit", field(), f["version"])
        self.assertEqual(s.json()["status"], "submitted", s.text)
        edit = client.put(f"/api/forms/{fid}", headers=field(), json={"data": PLAN, "base_version": s.json()["version"]})
        self.assertEqual(edit.status_code, 409)
        self.assertEqual(act(fid, "approve", field(), s.json()["version"]).status_code, 403)
        self.assertEqual(act(fid, "return", pm(), s.json()["version"], note=" ").status_code, 400)
        back = act(fid, "return", pm(), s.json()["version"], note="Bổ sung rủi ro")
        self.assertEqual((back.json()["status"], back.json()["review_note"]), ("returned", "Bổ sung rủi ro"))
        fixed = client.put(f"/api/forms/{fid}", headers=field(), json={"data": PLAN, "base_version": back.json()["version"]})
        again = act(fid, "submit", field(), fixed.json()["version"])
        done = act(fid, "approve", pm(), again.json()["version"])
        self.assertEqual((done.json()["status"], done.json()["reviewed_by"]), ("approved", "Nguyễn Văn Quản Lý"))
        locked = client.put(f"/api/forms/{fid}", headers=pm(), json={"data": PLAN, "base_version": done.json()["version"]})
        self.assertEqual(locked.status_code, 409)

    def test_concurrent_editing_is_detected_and_history_kept(self):
        f = create().json()
        url = f"/api/forms/{f['id']}"
        first = client.put(url, headers=field(), json={"data": {**PLAN, "objective": "Bản A"}, "base_version": 1})
        self.assertEqual(first.status_code, 200, first.text)
        second = client.put(url, headers=pm(), json={"data": {**PLAN, "objective": "Bản B"}, "base_version": 1})
        self.assertEqual(second.status_code, 409)
        self.assertEqual(second.json()["detail"]["current"]["data"]["objective"], "Bản A")
        history = client.get(url + "/history", headers=pm()).json()
        self.assertEqual(history[0]["data"]["values"]["objective"], "Tăng thu nhập")

    def test_only_admin_can_archive_and_archived_forms_are_hidden(self):
        f = create().json()
        self.assertEqual(client.post(f"/api/forms/{f['id']}/archive", headers=pm(), json={"reason": "x"}).status_code, 403)
        admin = auth("locvutrung")
        self.assertEqual(client.post(f"/api/forms/{f['id']}/archive", headers=admin, json={"reason": "nhập thử"}).status_code, 200)
        self.assertNotIn(f["id"], [x["id"] for x in client.get("/api/forms", headers=admin).json()])
        self.assertEqual(client.get(f"/api/forms/{f['id']}", headers=pm()).status_code, 404)
        self.assertEqual(client.post(f"/api/forms/{f['id']}/unarchive", headers=admin).status_code, 200)


class FormExportTests(unittest.TestCase):
    def test_word_document_follows_the_office_standard(self):
        f = create(data={**PLAN, "model_reason": "=1+1 <b>x</b>"}).json()
        r = client.get(f"/api/forms/{f['id']}/docx", headers=field())
        self.assertEqual(r.status_code, 200, r.text[:200])
        d = docx.Document(io.BytesIO(r.content))
        self.assertEqual((d.core_properties.author, d.core_properties.last_modified_by), ("Lộc Vũ Trung", "Lộc Vũ Trung"))
        sec = d.sections[0]
        self.assertEqual([round(v.cm, 1) for v in (sec.page_width, sec.page_height, sec.left_margin, sec.top_margin)], [21.0, 29.7, 2.0, 2.0])
        self.assertEqual((d.styles["Normal"].font.name, d.styles["Normal"].font.size.pt), ("Arial", 13))
        text = "\n".join(p.text for p in d.paragraphs) + "\n".join(c.text for t in d.tables for row in t.rows for c in row.cells)
        for expected in ("KẾ HOẠCH PHÁT TRIỂN SẢN XUẤT HỘ GIA ĐÌNH", "I. THÔNG TIN CHUNG", "Con giống", "9.000.000", "=1+1 <b>x</b>"):
            self.assertIn(expected, text)

    def test_excel_export_is_formula_based_and_permission_checked(self):
        f = create(data={**PLAN, "model_idea": "=cmd"}).json()
        self.assertEqual(client.get("/api/export/forms.xlsx", headers=field()).status_code, 403)
        r = client.get("/api/export/forms.xlsx", headers=pm())
        self.assertEqual(r.status_code, 200, r.text[:200])
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        self.assertEqual(wb.sheetnames, ["Tổng hợp", "Danh sách phiếu", "Hạng mục", "Trả lời"])
        self.assertEqual(wb.properties.creator, "Lộc Vũ Trung")
        listing = wb["Danh sách phiếu"]
        row = next(r for r in listing.iter_rows(min_row=2) if r[0].value == f["id"])
        self.assertTrue(str(row[7].value).startswith("=SUMIFS('Hạng mục'!"))
        for r_ in wb["Tổng hợp"].iter_rows():
            for c in r_:
                self.assertNotIsInstance(c.value, (int, float), c.coordinate)
        answers = [c for r_ in wb["Trả lời"].iter_rows() for c in r_ if c.value == "=cmd"]
        self.assertTrue(answers and all(c.data_type == "s" for c in answers))


if __name__ == "__main__":
    unittest.main()
