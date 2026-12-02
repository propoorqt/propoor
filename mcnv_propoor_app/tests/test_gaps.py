# -*- coding: utf-8 -*-
"""Regression tests for the data-integrity, security and operations gaps found in the app review.
Shares the throw-away DB set up by test_api (imported first so the env vars are in place)."""
import io
import os
import sqlite3
import sys
import tempfile
import unittest
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import openpyxl  # noqa: E402
from test_api import PW, auth, client, main, new_hh, tiny_jpeg_bytes  # noqa: E402

VN = timezone(timedelta(hours=7))


def pm():
    return auth("mcnv_pm")


def admin():
    return auth("locvutrung")


def detail(hid, headers=None):
    return client.get(f"/api/households/{hid}", headers=headers or pm()).json()


def count_households(head_name):
    return sum(1 for r in client.get("/api/households", headers=pm()).json() if r["head_name"] == head_name)


def make_user(username, role="field_officer", commune="HP"):
    r = client.post("/api/users", headers=admin(), json={
        "username": username, "password": PW, "full_name": username, "role_code": role, "assigned_commune": commune})
    assert r.status_code == 200, r.text
    return next(u for u in client.get("/api/users", headers=admin()).json() if u["username"] == username)


class CreateHouseholdTests(unittest.TestCase):
    def test_simultaneous_creates_all_succeed_with_unique_ids(self):
        h = pm()
        with ThreadPoolExecutor(8) as ex:
            res = list(ex.map(lambda i: new_hh(h, head_name=f"Concurrent {i}"), range(8)))
        self.assertEqual([r.status_code for r in res], [200] * 8)
        self.assertEqual(len({r.json()["smart_id"] for r in res}), 8)

    def test_initial_support_package_is_saved_with_the_household(self):
        r = new_hh(pm(), initial_support={"funding_source": "MCNV", "support_cash_vnd": 2500000})
        self.assertEqual(r.status_code, 200, r.text)
        pkgs = detail(r.json()["id"])["support_packages"]
        self.assertEqual([(p["funding_source"], p["support_cash_vnd"]) for p in pkgs], [("MCNV", 2500000)])

    def test_invalid_initial_support_creates_no_household(self):
        r = new_hh(pm(), head_name="Atomic Create", initial_support={"funding_source": "MCNV", "disbursement_status": "bogus"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(count_households("Atomic Create"), 0)

    def test_blank_names_are_rejected(self):
        self.assertEqual(new_hh(pm(), head_name="   ").status_code, 422)
        self.assertEqual(new_hh(pm(), beneficiary_woman_name=" ").status_code, 422)

    def test_new_household_is_not_marked_as_disbursed(self):
        hid = new_hh(pm()).json()["id"]
        self.assertEqual(detail(hid)["livelihood"]["disbursement_status"], "Chưa giải ngân")

    def test_counterpart_and_disbursement_can_be_edited(self):
        hid = new_hh(pm()).json()["id"]
        r = client.put(f"/api/households/{hid}", headers=pm(), json={
            "counterpart_description": "Công làm chuồng", "disbursement_status": "Đã giải ngân một phần"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual((r.json()["counterpart_description"], r.json()["disbursement_status"]),
                         ("Công làm chuồng", "Đã giải ngân một phần"))

    def test_unknown_livelihood_disbursement_status_is_rejected(self):
        hid = new_hh(pm()).json()["id"]
        self.assertEqual(client.put(f"/api/households/{hid}", headers=pm(), json={"disbursement_status": "zzz"}).status_code, 400)

    def test_blank_update_cannot_erase_ethnicity_or_poverty_status(self):
        hid = new_hh(pm()).json()["id"]
        for field in ("ethnicity", "poverty_status"):
            self.assertEqual(client.put(f"/api/households/{hid}", headers=pm(), json={field: ""}).status_code, 422, field)


class RoundTests(unittest.TestCase):
    def post_round(self, hid, **over):
        body = {"round_number": 1, "monitoring_date": "2026-11-10", "progress_percent": 20}
        body.update(over)
        return client.post(f"/api/households/{hid}/rounds", headers=pm(), json=body)

    def test_impossible_dates_are_rejected(self):
        hid = new_hh(pm()).json()["id"]
        self.assertEqual(self.post_round(hid, monitoring_date="abc").status_code, 422)
        self.assertEqual(self.post_round(hid, monitoring_date="2026-02-30").status_code, 422)
        self.assertEqual(self.post_round(hid, next_due_date="2026-99-99").status_code, 422)

    def test_difficulties_are_recorded(self):
        hid = new_hh(pm()).json()["id"]
        self.assertEqual(self.post_round(hid, difficulties="Thiếu nước").status_code, 200)
        self.assertEqual(detail(hid)["rounds"][0]["difficulties"], "Thiếu nước")

    def test_list_exposes_overdue_state_of_latest_round(self):
        hid = new_hh(pm()).json()["id"]
        r = self.post_round(hid, next_due_date="2020-01-01")
        self.assertEqual((r.json()["overdue"], r.json()["next_due_date"]), (True, "2020-01-01"))

    def test_recording_a_visit_refreshes_last_updated(self):
        hid = new_hh(pm()).json()["id"]
        with main.SessionLocal() as db:
            db.get(main.Household, hid).last_updated_at = datetime(2020, 1, 1)
            db.commit()
        self.post_round(hid)
        self.assertGreater(detail(hid)["last_updated_at"], "2025")

    def test_timestamps_are_shown_in_vietnam_time(self):
        hid = new_hh(pm()).json()["id"]
        shown = datetime.strptime(detail(hid)["last_updated_at"], "%Y-%m-%d %H:%M")
        now_vn = datetime.now(VN).replace(tzinfo=None)
        self.assertLess(abs((now_vn - shown).total_seconds()), 180)
        log = client.get("/api/audit-logs?limit=1", headers=admin()).json()[0]
        logged = datetime.strptime(log["created_at"], "%Y-%m-%d %H:%M:%S")
        self.assertLess(abs((datetime.now(VN).replace(tzinfo=None) - logged).total_seconds()), 180)


class SupportEditTests(unittest.TestCase):
    def setUp(self):
        self.hid = new_hh(pm()).json()["id"]
        client.post(f"/api/households/{self.hid}/support", headers=pm(), json={
            "funding_source": "MCNV", "support_cash_vnd": 100, "support_inkind_desc": "Cám"})
        self.pid = detail(self.hid)["support_packages"][0]["id"]
        self.url = f"/api/households/{self.hid}/support/{self.pid}"

    def test_package_can_be_corrected_without_wiping_omitted_fields(self):
        r = client.put(self.url, headers=pm(), json={
            "funding_source": "MCNV", "support_cash_vnd": 900, "disbursed_at": "2026-11-20", "disbursement_status": "hoan_thanh"})
        self.assertEqual(r.status_code, 200, r.text)
        p = detail(self.hid)["support_packages"][0]
        self.assertEqual((p["support_cash_vnd"], p["disbursed_at"], p["disbursement_status"], p["support_inkind_desc"]),
                         (900, "2026-11-20", "hoan_thanh", "Cám"))

    def test_package_edit_checks_permission_scope_and_ownership(self):
        body = {"funding_source": "MCNV"}
        self.assertEqual(client.put(self.url, headers=auth("viewer_me"), json=body).status_code, 403)
        self.assertEqual(client.put(self.url, headers=auth("commune_hl"), json=body).status_code, 403)
        other = new_hh(pm()).json()["id"]
        self.assertEqual(client.put(f"/api/households/{other}/support/{self.pid}", headers=pm(), json=body).status_code, 404)


class MediaTypeTests(unittest.TestCase):
    def upload(self, name, data, mime, kind):
        hid = new_hh(pm()).json()["id"]
        return client.post(f"/api/households/{hid}/media", headers=pm(),
                           files={"file": (name, data, mime)}, data={"media_type": kind})

    def test_phone_voice_memo_m4a_is_accepted(self):
        self.assertEqual(self.upload("a.m4a", b"audio", "audio/x-m4a", "audio").status_code, 200)

    def test_non_image_cannot_be_stored_as_photo(self):
        self.assertEqual(self.upload("a.jpg", b"not an image", "image/jpeg", "photo").status_code, 400)

    def test_real_photo_still_accepted(self):
        self.assertEqual(self.upload("a.jpg", tiny_jpeg_bytes(), "image/jpeg", "photo").status_code, 200)


class AccountTests(unittest.TestCase):
    def login(self, username, password):
        return client.post("/api/auth/login", json={"username": username, "password": password})

    def test_user_can_change_own_password(self):
        make_user("pw_self")
        h = auth("pw_self")
        bad = client.post("/api/auth/change-password", headers=h, json={"current_password": "nope", "new_password": "newpass123"})
        self.assertEqual(bad.status_code, 400)
        ok = client.post("/api/auth/change-password", headers=h, json={"current_password": PW, "new_password": "newpass123"})
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(client.get("/api/auth/me", headers=h).status_code, 200)  # current session stays signed in
        self.assertEqual(self.login("pw_self", PW).status_code, 401)
        self.assertEqual(self.login("pw_self", "newpass123").status_code, 200)

    def test_disabling_a_user_ends_their_session_and_blocks_login(self):
        u = make_user("to_disable")
        h = auth("to_disable")
        r = client.put(f"/api/users/{u['id']}", headers=admin(), json={"is_active": False})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(client.get("/api/auth/me", headers=h).status_code, 401)
        self.assertEqual(self.login("to_disable", PW).status_code, 403)

    def test_admin_password_reset_revokes_old_sessions(self):
        u = make_user("to_reset")
        h = auth("to_reset")
        self.assertEqual(client.put(f"/api/users/{u['id']}", headers=admin(), json={"new_password": "reset12345"}).status_code, 200)
        self.assertEqual(client.get("/api/auth/me", headers=h).status_code, 401)
        self.assertEqual(self.login("to_reset", "reset12345").status_code, 200)

    def test_admin_can_change_role_and_commune(self):
        u = make_user("to_move")
        r = client.put(f"/api/users/{u['id']}", headers=admin(), json={"role_code": "commune_staff", "assigned_commune": "HL"})
        self.assertEqual((r.json()["role_code"], r.json()["assigned_commune"]), ("commune_staff", "HL"))

    def test_only_admin_can_edit_users(self):
        u = make_user("untouchable")
        self.assertEqual(client.put(f"/api/users/{u['id']}", headers=pm(), json={"is_active": False}).status_code, 403)

    def test_admin_cannot_lock_themselves_out(self):
        me = client.get("/api/auth/me", headers=admin()).json()
        for body in ({"is_active": False}, {"role_code": "viewer"}):
            self.assertEqual(client.put(f"/api/users/{me['id']}", headers=admin(), json=body).status_code, 400, body)


class BackupTests(unittest.TestCase):
    def test_backup_contains_a_readable_database_and_the_media(self):
        hid = new_hh(pm()).json()["id"]
        client.post(f"/api/households/{hid}/media", headers=pm(),
                    files={"file": ("a.jpg", tiny_jpeg_bytes(), "image/jpeg")}, data={"media_type": "photo"})
        r = client.get("/api/admin/backup", headers=admin())
        self.assertEqual(r.status_code, 200)
        z = zipfile.ZipFile(io.BytesIO(r.content))
        self.assertTrue(any(n.startswith("media_uploads/") and n.endswith(".jpg") for n in z.namelist()))
        target = tempfile.mkdtemp(prefix="mcnv_restore_")
        z.extract("mcnv_propoor.db", target)
        con = sqlite3.connect(os.path.join(target, "mcnv_propoor.db"))
        try:
            n = con.execute("SELECT COUNT(*) FROM households").fetchone()[0]
        finally:
            con.close()
        self.assertEqual(n, len(client.get("/api/households", headers=admin()).json()))

    def test_backup_is_admin_only(self):
        for u in ("mcnv_pm", "field_hp", "viewer_me"):
            self.assertEqual(client.get("/api/admin/backup", headers=auth(u)).status_code, 403, u)


class ExportTests(unittest.TestCase):
    def workbook(self, query=""):
        r = client.get("/api/export/households.xlsx" + query, headers=pm())
        self.assertEqual(r.status_code, 200, r.text)
        return openpyxl.load_workbook(io.BytesIO(r.content))

    def test_export_honours_status_filter(self):
        new_hh(pm(), head_name="Export Risk", household_status="rui_ro")
        expected = len(client.get("/api/households?household_status=rui_ro", headers=pm()).json())
        lines = client.get("/api/export/households.csv?household_status=rui_ro", headers=pm()).text.strip().splitlines()
        self.assertEqual(len(lines) - 1, expected)
        self.assertEqual(self.workbook("?household_status=rui_ro")["Dữ liệu hộ"].max_row - 1, expected)

    def test_export_can_be_limited_to_selected_households(self):
        a = new_hh(pm()).json()
        data = self.workbook(f"?ids={a['id']}")["Dữ liệu hộ"]
        self.assertEqual([data.cell(row=r, column=1).value for r in range(2, data.max_row + 1)], [a["smart_id"]])

    def test_empty_selection_does_not_count_the_header_row(self):
        wb = self.workbook("?ids=")
        self.assertEqual(wb["Dữ liệu hộ"].max_row, 1)
        self.assertEqual(wb["Tổng hợp"]["B4"].value, "=COUNTA('Dữ liệu hộ'!$A$2:$A$2)")

    def test_free_text_never_becomes_a_live_formula(self):
        a = new_hh(pm(), head_name="=1+1", model_type="=2+2").json()
        wb = self.workbook(f"?ids={a['id']}")
        for ws in wb.worksheets:
            for row in ws.iter_rows():
                for c in row:
                    if c.value in ("=1+1", "=2+2"):
                        self.assertEqual(c.data_type, "s", f"{ws.title}!{c.coordinate}")

    def test_every_support_package_and_round_is_exported(self):
        a = new_hh(pm()).json()
        for src, cash in (("MCNV", 1000), ("Đối tác A", 2000)):
            client.post(f"/api/households/{a['id']}/support", headers=pm(), json={"funding_source": src, "support_cash_vnd": cash})
        client.post(f"/api/households/{a['id']}/rounds", headers=pm(), json={
            "round_number": 1, "monitoring_date": "2026-11-10", "progress_percent": 40, "difficulties": "Mưa"})
        wb = self.workbook(f"?ids={a['id']}")
        pkgs = [[c.value for c in row] for row in wb["Gói hỗ trợ"].iter_rows(min_row=2)]
        self.assertEqual(sorted((p[1], p[2]) for p in pkgs), [("MCNV", 1000), ("Đối tác A", 2000)])
        rounds = [[c.value for c in row] for row in wb["Giám sát"].iter_rows(min_row=2)]
        self.assertEqual(len(rounds), 1)
        self.assertIn("Mưa", rounds[0])
        data = wb["Dữ liệu hộ"]
        header = [c.value for c in data[1]]
        cash_cell = data.cell(row=2, column=header.index("Tiền mặt hỗ trợ (VND)") + 1).value
        self.assertTrue(cash_cell.startswith("=SUMIF('Gói hỗ trợ'!"), cash_cell)

    def test_average_progress_ignores_households_never_monitored(self):
        formulas = [c.value for row in self.workbook()["Tổng hợp"].iter_rows() for c in row if isinstance(c.value, str)]
        self.assertTrue(any(f.startswith("=IFERROR(AVERAGEIF(") for f in formulas))


if __name__ == "__main__":
    unittest.main()
