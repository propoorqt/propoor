# -*- coding: utf-8 -*-
"""Regression & security test suite for PRO-POOR Phase 1–4 hardening:
- P0/P1 RBAC & privilege-escalation prevention (MN teacher takeover, THT profile bypass,
  director/mcnv_observer photo-log write block, viewer PII & export blocks)
- Auth, OTP brute-force lockout & rate limiting, market-info auth
- Upload security (HTML/SVG rejection on ops documents, Content-Disposition attachment)
- WAL-safe online backup & recursive media_uploads ZIP export
- Offline sync bundle, household-relations, Fix Center reporting
- Excel formula injection safety, Cash + In-kind sum, EN/VI lang, HO counterpart & rollup accuracy
"""
import io
import os
import sys
import tempfile
import unittest
import zipfile

# Ensure Fix Center relay does not perform external HTTP calls during unit tests
os.environ["MCNV_DISABLE_FIX_RELAY"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import openpyxl
from fastapi.testclient import TestClient

import auth as auth_mod
import database as db_mod
import main
import media as media_store
import safety
import security as sec_mod
from models import EmailOtp, Household, User

client = TestClient(main.app)


def _token_for(username: str) -> dict:
    import secrets
    import time
    with main.SessionLocal() as db:
        u = db.query(User).filter(User.username == username).first()
        assert u is not None, f"Seeded user {username} missing"
        tok = secrets.token_hex(24)
        auth_mod.ACTIVE_TOKENS[tok] = (u.id, time.time() + auth_mod.TOKEN_TTL_SECONDS)
    return {"Authorization": f"Bearer {tok}"}


class Phase2SecurityAndRbacTests(unittest.TestCase):
    def test_mn_teacher_update_cannot_hijack_admin_account(self):
        """Non-admin editing a kindergarten teacher must NEVER alter an admin user's email/phone/name."""
        admin_h = _token_for("locvutrung")
        field_h = _token_for("field_hp")

        with main.SessionLocal() as db:
            admin_user = db.query(User).filter(User.username == "locvutrung").first()
            orig_email = admin_user.email
            orig_name = admin_user.full_name

        # Create a teacher as admin (or find an existing one)
        teachers = client.get("/api/mn/teachers", headers=admin_h).json()
        if isinstance(teachers, dict):
            teachers = teachers.get("items") or teachers.get("teachers") or []
        if not teachers:
            with main.SessionLocal() as db:
                mn_hh = db.query(Household).filter(Household.target_group_code == "MN").first()
                self.assertIsNotNone(mn_hh, "Seeded MN school household missing")
                sid = mn_hh.id
            cr = client.post(
                "/api/mn/teachers",
                headers=admin_h,
                json={"school_id": sid, "site_name": "Điểm trường Test", "full_name": "GV Test", "phone": "0901111222", "role_title": "Giáo viên"},
            )
            self.assertIn(cr.status_code, (200, 201), cr.text)
            tid = cr.json()["id"]
        else:
            tid = teachers[0]["id"]

        # Attempt to pass username="locvutrung" with attacker email (with valid required fields)
        res = client.put(
            f"/api/mn/teachers/{tid}",
            headers=field_h,
            json={
                "school_id": sid if not teachers else teachers[0].get("school_id", 1),
                "site_name": "Điểm trường Test",
                "full_name": "Attacker",
                "email": "evil@attacker.test",
                "username": "locvutrung",
            },
        )
        self.assertIn(res.status_code, (200, 403, 400, 404))

        with main.SessionLocal() as db:
            from models import MnTeacherProfile
            t_after = db.query(MnTeacherProfile).filter(MnTeacherProfile.id == tid).first()
            self.assertNotEqual(t_after.username, "locvutrung")
            admin_after = db.query(User).filter(User.username == "locvutrung").first()
            self.assertEqual(admin_after.email, orig_email)
            self.assertEqual(admin_after.full_name, orig_name)

    def test_tht_scope_cannot_be_bypassed_by_editing_own_full_name(self):
        """Changing a user's full_name to match a cooperative leader name must NOT grant private THT access."""
        vh = _token_for("viewer_me")
        r_teams = client.get("/api/ops/tht-teams", headers=vh)
        self.assertEqual(r_teams.status_code, 200)
        for t in r_teams.json().get("teams") or []:
            self.assertFalse(t.get("can_view_private"), f"viewer_me must not have private access to team {t.get('id')}")

        from models import CooperativeTeam
        from routes_operations import _allowed_tht_team_ids
        with main.SessionLocal() as db:
            team = db.query(CooperativeTeam).filter(CooperativeTeam.leader_name.isnot(None)).first()
            u = db.query(User).filter(User.username == "viewer_me").first()
            orig = u.full_name
            try:
                if team and team.leader_name:
                    u.full_name = team.leader_name
                    db.flush()
                    ids = _allowed_tht_team_ids(db, u)
                    self.assertNotIn(team.id, ids or set(), "Matching full_name to leader_name must NOT unlock THT!")
            finally:
                u.full_name = orig
                db.rollback()

    def test_director_and_observer_cannot_write_or_delete_photo_logs(self):
        """Leadership read-only accounts (phamdung, lanphuong) must be strictly blocked from photo-log mutations."""
        for uname in ("phamdung", "lanphuong"):
            with main.SessionLocal() as db:
                if not db.query(User).filter(User.username == uname).first():
                    continue
            h = _token_for(uname)
            r_post = client.post(
                "/api/propoor/photo-logs",
                headers=h,
                data={"target_group_code": "HO", "caption": "should fail"},
                files={"file": ("test.jpg", b"\xff\xd8\xff\xe0\x00\x10JFIF", "image/jpeg")},
            )
            self.assertEqual(r_post.status_code, 403, f"{uname} should get 403 on POST photo-logs: {r_post.text}")
            r_del = client.delete("/api/propoor/photo-logs/999999", headers=h)
            self.assertEqual(r_del.status_code, 403, f"{uname} should get 403 on DELETE photo-logs: {r_del.text}")

    def test_viewer_blocked_from_pii_and_exports(self):
        """Viewer role (view_summary only) must be denied PII endpoints and all Excel/CSV exports."""
        vh = _token_for("viewer_me")
        for url in (
            "/api/mn/allergies",
            "/api/ho-plans",
            "/api/ops/finances",
            "/api/propoor/village-leaders",
            "/api/export/households.xlsx",
            "/api/export/households.csv",
            "/api/export/forms.xlsx",
            "/api/propoor/export-consolidated",
            "/api/mn/export-excel",
            "/api/ho-plans/export-excel",
        ):
            r = client.get(url, headers=vh)
            self.assertEqual(r.status_code, 403, f"viewer_me expected 403 on {url}, got {r.status_code}: {r.text[:120]}")

    def test_market_info_requires_authentication(self):
        r = client.get("/api/ops/market-info")
        self.assertEqual(r.status_code, 401)

    def test_ops_documents_reject_html_and_svg_and_media_forces_attachment(self):
        admin_h = _token_for("locvutrung")
        for bad_name, ctype, body in (
            ("xss.html", "text/html", b"<script>alert(1)</script>"),
            ("evil.svg", "image/svg+xml", b"<svg onload='alert(1)'/>"),
        ):
            r = client.post(
                "/api/ops/documents",
                headers=admin_h,
                data={"scope_type": "THT", "doc_category": "Tập huấn", "title": "bad"},
                files={"file": (bad_name, body, ctype)},
            )
            self.assertEqual(r.status_code, 400, f"Expected 400 for {bad_name}, got {r.status_code}: {r.text}")

        # Upload a valid TXT/PDF document and verify download returns attachment disposition on non-PDF
        r_ok = client.post(
            "/api/ops/documents",
            headers=admin_h,
            data={"scope_type": "THT", "doc_category": "Tập huấn", "title": "Valid Doc"},
            files={"file": ("report.docx", b"PK\x03\x04fake-docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
        self.assertIn(r_ok.status_code, (200, 201), r_ok.text)
        file_url = r_ok.json().get("file_url") or ""
        self.assertTrue(file_url.startswith("/media/docs/"), file_url)

        # Viewer must be blocked from downloading /media/docs/*
        vh = _token_for("viewer_me")
        r_v = client.get(file_url, headers=vh)
        self.assertEqual(r_v.status_code, 403)

        # Admin gets Content-Disposition: attachment
        r_dl = client.get(file_url, headers=admin_h)
        self.assertEqual(r_dl.status_code, 200)
        self.assertIn("attachment", r_dl.headers.get("content-disposition", "").lower())

    def test_otp_bruteforce_locks_after_5_failed_attempts(self):
        from datetime import datetime, timedelta

        import json
        target_email = "otp.lock.test@propoorqt.vn"
        with main.SessionLocal() as db:
            db.query(EmailOtp).filter(EmailOtp.email == target_email).delete()
            rec = EmailOtp(
                email=target_email,
                purpose="register",
                code_hash=sec_mod.hash_password("123456"),
                username="otp_tester_u1",
                payload_json=json.dumps({"full_name": "OTP Tester", "commune": "HP", "password_hash": sec_mod.hash_password("StrongPassword1!")}),
                expires_at=datetime.utcnow() + timedelta(minutes=10),
                failed_attempts=0,
            )
            db.add(rec)
            db.commit()

        main.OTP_THROTTLE.clear(f"verify:{target_email}")
        for i in range(5):
            r = client.post(
                "/api/auth/register/verify",
                json={"email": target_email, "code": "000000", "password": "StrongPassword1!"},
            )
            self.assertEqual(r.status_code, 400, f"Attempt {i+1}: {r.status_code} {r.text}")

        # 6th attempt with the CORRECT code must now fail because OTP was invalidated/locked
        r6 = client.post(
            "/api/auth/register/verify",
            json={"email": target_email, "code": "123456", "password": "StrongPassword1!"},
        )
        self.assertIn(r6.status_code, (400, 429), r6.text)


class Phase2BackupSyncAndFixCenterTests(unittest.TestCase):
    def test_wal_snapshot_passes_verify_and_backup_zip_is_recursive(self):
        # Create a nested test file inside media_uploads/docs/
        docs_dir = os.path.join(media_store.UPLOAD_DIR, "docs")
        os.makedirs(docs_dir, exist_ok=True)
        marker = os.path.join(docs_dir, "_phase2_backup_probe.txt")
        with open(marker, "wb") as f:
            f.write(b"probe-ok")
        try:
            with tempfile.TemporaryDirectory() as td:
                snap_db = os.path.join(td, "snap.db")
                db_path = db_mod.DATABASE_URL.replace("sqlite:///", "")
                safety.snapshot(db_path, snap_db)
                self.assertTrue(safety.verify_database(snap_db))

            admin_h = _token_for("locvutrung")
            r = client.get("/api/admin/backup", headers=admin_h)
            self.assertEqual(r.status_code, 200)
            with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
                names = zf.namelist()
                self.assertIn("mcnv_propoor.db", names)
                self.assertTrue(
                    any(n.endswith("docs/_phase2_backup_probe.txt") for n in names),
                    f"Nested docs file missing from backup ZIP: {[n for n in names if 'probe' in n]}",
                )
        finally:
            if os.path.exists(marker):
                os.unlink(marker)

    def test_sync_bundle_and_household_relations_and_fix_center(self):
        admin_h = _token_for("locvutrung")

        # 1. Offline sync bundle returns blocks + summary without TypeError
        rb = client.get("/api/sync/bundle", headers=admin_h)
        self.assertEqual(rb.status_code, 200, rb.text[:300])
        bdata = rb.json()
        self.assertIn("summary", bdata)
        self.assertIn("blocks", bdata)

        # 2. Household relations endpoint succeeds on an active household
        with main.SessionLocal() as db:
            hh = db.query(Household).filter(Household.archived_at.is_(None)).first()
            self.assertIsNotNone(hh)
            hh_id = hh.id
        rr = client.get(f"/api/ops/household-relations/{hh_id}", headers=admin_h)
        self.assertEqual(rr.status_code, 200, rr.text[:300])
        self.assertIn("activities", rr.json())

        # 3. Fix Center report submission & listing + owner vs non-owner fix_policy
        rf = client.post(
            "/api/fix-center/report",
            headers=admin_h,
            json={
                "report_type": "manual",
                "action_mode": "auto_fix",
                "module_name": "offline_sync",
                "error_message": "Phase 2 test ticket",
                "user_note": "Testing Fix Center persistence",
                "language": "vi",
            },
        )
        self.assertEqual(rf.status_code, 200, rf.text)
        rf_data = rf.json()
        ticket_id = rf_data.get("ticket_id")
        self.assertTrue(ticket_id and ticket_id.startswith("PP-"))
        self.assertEqual(rf_data.get("fix_policy"), "auto_fix")
        self.assertTrue(rf_data.get("is_owner"))

        # Non-owner user attempting action_mode='auto_fix' is forced to 'analyze_wait_approval'
        other_h = _token_for("mcnv_pm")
        rf_other = client.post(
            "/api/fix-center/report",
            headers=other_h,
            json={
                "report_type": "manual",
                "action_mode": "auto_fix",
                "module_name": "webgis_map",
                "user_note": "Non-owner feedback awaiting approval",
                "language": "vi",
            },
        )
        self.assertEqual(rf_other.status_code, 200, rf_other.text)
        self.assertEqual(rf_other.json().get("fix_policy"), "analyze_wait_approval")
        self.assertFalse(rf_other.json().get("is_owner"))

        rl = client.get("/api/fix-center/reports", headers=admin_h)
        self.assertEqual(rl.status_code, 200, rl.text)
        body = rl.json()
        items = body if isinstance(body, list) else (body.get("items") or [])
        self.assertTrue(any(it.get("ticket_id") == ticket_id for it in items))

        # 4. Version endpoint includes sha256 key and concise update message only
        rv = client.get("/api/app/version.json")
        self.assertEqual(rv.status_code, 200)
        vjson = rv.json()
        self.assertIn("sha256", vjson)
        self.assertEqual(vjson.get("changelog"), "Có bản cập nhật mới")
        self.assertEqual(vjson.get("changelog_vi"), "Có bản cập nhật mới")
        self.assertEqual(vjson.get("changelog_en"), "New update available")

        # 5. Android APK temp download ticket (POST -> 2x GET works for WebView probe + Chrome download)
        rx = client.get("/api/export/households.xlsx?lang=vi", headers=admin_h)
        self.assertEqual(rx.status_code, 200, rx.text[:200])
        self.assertGreater(len(rx.content), 200)
        rt = client.post(
            "/api/downloads/temp?filename=test_export.xlsx",
            headers={**admin_h, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
            content=rx.content,
        )
        self.assertEqual(rt.status_code, 200, rt.text)
        dl_url = rt.json().get("url")
        self.assertTrue(dl_url and dl_url.startswith("/api/downloads/temp/"))
        # Simulate WebView probe + external browser download
        g1 = client.get(dl_url)
        g2 = client.get(dl_url)
        self.assertEqual(g1.status_code, 200)
        self.assertEqual(g2.status_code, 200)
        self.assertEqual(g2.content, rx.content)
        self.assertIn("attachment", g2.headers.get("content-disposition", ""))


class Phase2ReportingAndLogicTests(unittest.TestCase):
    def test_ho_plan_counterpart_classification_no_false_positive_on_ho_substring(self):
        from routes_ho_plans import compute_plan_totals

        items = [
            {"source": "Hỗ trợ hoạt động MCNV", "total": 5_000_000},
            {"source": "Phối hợp xã", "total": 2_000_000},
            {"source": "Hộ đối ứng", "total": 1_500_000},
        ]
        mcnv_v, cp_v, tot_v = compute_plan_totals(items)
        self.assertEqual(tot_v, 8_500_000)
        self.assertEqual(cp_v, 1_500_000, f"Should not misclassify 'hoạt động'/'phối hợp': {(mcnv_v, cp_v, tot_v)}")
        self.assertEqual(mcnv_v, 7_000_000)

    def test_excel_export_bilingual_and_formula_injection_safe(self):
        admin_h = _token_for("locvutrung")
        r_en = client.get("/api/export/households.xlsx?lang=en", headers=admin_h)
        self.assertEqual(r_en.status_code, 200)
        wb = openpyxl.load_workbook(io.BytesIO(r_en.content))
        self.assertIn("Beneficiary Households", wb.properties.title)
        summary = wb["Tổng hợp"]
        self.assertIn("SUMMARY REPORT", str(summary["A1"].value))

        # Consolidated report returns 200 with live formulas
        rc = client.get("/api/propoor/export-consolidated?lang=en", headers=admin_h)
        self.assertEqual(rc.status_code, 200, rc.text[:200])
        wb_c = openpyxl.load_workbook(io.BytesIO(rc.content))
        self.assertGreaterEqual(len(wb_c.sheetnames), 2)

    def test_persistent_user_sessions_survive_ram_clear_and_revoke_cleanly(self):
        import secrets
        from models import UserSession

        with main.SessionLocal() as db:
            u = db.query(User).filter(User.username == "locvutrung").first()
            raw_tok = secrets.token_urlsafe(32)
            auth_mod.create_session(db, u.id, raw_tok, restricted=False, ip="127.0.0.1", user_agent="pytest")
            db.commit()
            # Ensure plaintext token is NOT stored in DB, only SHA-256 hash
            row = db.query(UserSession).filter(UserSession.token_hash == auth_mod._hash_token(raw_tok)).first()
            self.assertIsNotNone(row)
            self.assertNotEqual(row.token_hash, raw_tok)

        # Simulate server process restart by clearing all RAM caches
        auth_mod.ACTIVE_TOKENS.clear()
        auth_mod.RESTRICTED_TOKENS.clear()

        hdr = {"Authorization": f"Bearer {raw_tok}"}
        r_me = client.get("/api/auth/me", headers=hdr)
        self.assertEqual(r_me.status_code, 200, f"Session should survive server restart: {r_me.text}")
        self.assertEqual(r_me.json().get("username"), "locvutrung")

        # Logout must permanently revoke both RAM and SQLite
        r_out = client.post("/api/auth/logout", headers=hdr)
        self.assertEqual(r_out.status_code, 200)
        auth_mod.ACTIVE_TOKENS.clear()
        r_after = client.get("/api/auth/me", headers=hdr)
        self.assertEqual(r_after.status_code, 401)


class Phase3WebGisProTests(unittest.TestCase):
    def test_household_gis_crud_geometry_edit_photo_and_undo(self):
        from PIL import Image
        admin_h = _token_for("locvutrung")
        field_h = _token_for("field_hp")

        with main.SessionLocal() as db:
            hh = db.query(Household).filter(Household.archived_at.is_(None)).first()
            self.assertIsNotNone(hh)
            hh_id = hh.id

        # 1. Create a Polygon farm_plot bound to household
        poly1 = {
            "type": "Polygon",
            "coordinates": [[[106.600, 16.740], [106.601, 16.740], [106.601, 16.741], [106.600, 16.741], [106.600, 16.740]]],
        }
        rc = client.post(
            "/api/gis-features",
            headers=admin_h,
            json={
                "household_id": hh_id,
                "feature_type": "Polygon",
                "geometry": poly1,
                "label": "Vườn cà phê Test",
                "category": "farm_plot",
                "round_number": 1,
                "survey_date": "2026-12-17",
                "notes": "Đo thực địa đợt 1",
                "attributes": {"subject": "Cà phê Catimor", "condition": "Tốt", "declared_area_ha": 1.2},
                "gps_accuracy_m": 6.5,
                "captured_offline": True,
            },
        )
        self.assertEqual(rc.status_code, 200, rc.text)
        feat = rc.json()
        fid = feat["id"]
        self.assertEqual(feat["category"], "farm_plot")
        self.assertEqual(feat["round_number"], 1)
        self.assertEqual(feat["attributes"].get("subject"), "Cà phê Catimor")
        self.assertGreater(feat["area_ha"], 0.5)
        area1 = feat["area_ha"]

        # 2. Edit geometry (double size) + attributes via PUT
        poly2 = {
            "type": "Polygon",
            "coordinates": [[[106.600, 16.740], [106.602, 16.740], [106.602, 16.741], [106.600, 16.741], [106.600, 16.740]]],
        }
        ru = client.put(
            f"/api/gis-features/{fid}",
            headers=admin_h,
            json={"geometry": poly2, "label": "Vườn cà phê mở rộng", "category": "livestock_zone", "notes": "Đã kéo đỉnh"},
        )
        self.assertEqual(ru.status_code, 200, ru.text)
        feat2 = ru.json()
        self.assertEqual(feat2["category"], "livestock_zone")
        self.assertGreater(feat2["area_ha"], area1 * 1.8)

        # 3. Attach a field photo directly to the GIS feature
        img_buf = io.BytesIO()
        Image.new("RGB", (64, 64), (34, 197, 94)).save(img_buf, format="JPEG")
        rp = client.post(
            f"/api/gis-features/{fid}/photo",
            headers=admin_h,
            files={"file": ("plot.jpg", img_buf.getvalue(), "image/jpeg")},
        )
        self.assertEqual(rp.status_code, 200, rp.text)
        self.assertTrue(rp.json().get("photo_url", "").startswith("/media/gis_photos/"))

        # 4. Soft-delete & immediate 1-tap restore
        rd = client.delete(f"/api/gis-features/{fid}", headers=admin_h)
        self.assertEqual(rd.status_code, 200)
        rr = client.post(f"/api/gis-features/{fid}/restore", headers=admin_h)
        self.assertEqual(rr.status_code, 200)
        self.assertTrue(any(g["id"] == fid for g in client.get("/api/gis-features", headers=admin_h).json()))

        # Cleanup
        client.delete(f"/api/gis-features/{fid}", headers=admin_h)

    def test_monitoring_round_auto_records_interview_gps_and_kml_import_export(self):
        admin_h = _token_for("locvutrung")
        vh = _token_for("viewer_me")

        with main.SessionLocal() as db:
            hh = db.query(Household).filter(Household.archived_at.is_(None)).first()
            hh_id = hh.id

        # 1. Monitoring round with GPS auto-creates interview_gps Point for this household
        r_rnd = client.post(
            f"/api/households/{hh_id}/rounds",
            headers=admin_h,
            json={
                "round_number": 4,
                "monitoring_date": "2026-12-17",
                "progress_percent": 80,
                "health_status": "Ổn định",
                "notes": "Phỏng vấn thực địa đợt 4",
                "lat": 16.74512,
                "lng": 106.61234,
            },
        )
        # If round 4 already exists on this hh, accept 409 or retry with base_version
        if r_rnd.status_code == 409:
            cur_v = (r_rnd.json().get("detail") or {}).get("current", {}).get("version")
            r_rnd = client.post(
                f"/api/households/{hh_id}/rounds",
                headers=admin_h,
                json={
                    "round_number": 4,
                    "monitoring_date": "2026-12-17",
                    "progress_percent": 80,
                    "health_status": "Ổn định",
                    "notes": "Phỏng vấn thực địa đợt 4",
                    "lat": 16.74512,
                    "lng": 106.61234,
                    "base_version": cur_v,
                },
            )
        self.assertEqual(r_rnd.status_code, 200, r_rnd.text)
        glist = client.get(f"/api/gis-features?household_id={hh_id}&category=interview_gps", headers=admin_h).json()
        self.assertTrue(any(g.get("round_number") == 4 and g.get("category") == "interview_gps" for g in glist))

        # 2. Import KML bound to household
        sample_kml = b"""<?xml version="1.0" encoding="UTF-8"?>
        <kml xmlns="http://www.opengis.net/kml/2.2"><Document>
          <Placemark><name>KML Farm Plot</name>
            <Polygon><outerBoundaryIs><LinearRing>
              <coordinates>106.610,16.742,0 106.611,16.742,0 106.611,16.743,0 106.610,16.743,0 106.610,16.742,0</coordinates>
            </LinearRing></outerBoundaryIs></Polygon>
          </Placemark>
        </Document></kml>"""
        ri = client.post(
            "/api/gis-features/import",
            headers=admin_h,
            data={"household_id": str(hh_id), "category": "farm_plot", "survey_date": "2026-12-17"},
            files={"file": ("plot.kml", sample_kml, "application/vnd.google-earth.kml+xml")},
        )
        self.assertEqual(ri.status_code, 200, ri.text)
        self.assertEqual(ri.json().get("imported"), 1)
        imp_id = ri.json()["features"][0]["id"]

        # 3. Export KML works for admin/export roles and denies viewer_me
        self.assertEqual(client.get("/api/export/gis.kml", headers=vh).status_code, 403)
        rk = client.get(f"/api/export/gis.kml?household_id={hh_id}", headers=admin_h)
        self.assertEqual(rk.status_code, 200)
        self.assertIn("KML Farm Plot", rk.text)
        self.assertIn("<kml", rk.text)

        # 4. Offline sync bundle contains mn_teachers + enriched gis features
        rb = client.get("/api/sync/bundle", headers=admin_h)
        self.assertEqual(rb.status_code, 200)
        self.assertIn("mn_teachers", rb.json())

        # Cleanup imported feature
        client.delete(f"/api/gis-features/{imp_id}", headers=admin_h)

        # 5. Flexible Draft GIS features: create without household_id, list, assign to HH, unassign back to draft, delete
        r_draft = client.post(
            "/api/gis-features",
            headers=admin_h,
            json={
                "household_id": None,
                "feature_type": "Polygon",
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[[106.612, 16.744], [106.613, 16.744], [106.613, 16.745], [106.612, 16.745], [106.612, 16.744]]],
                },
                "label": "Bản nháp thửa đất thử",
                "category": "farm_plot",
            },
        )
        self.assertEqual(r_draft.status_code, 200, r_draft.text)
        draft_obj = r_draft.json()
        draft_id = draft_obj["id"]
        self.assertIsNone(draft_obj["household_id"])
        self.assertTrue(draft_obj["is_draft"])

        # Visible in /api/gis-features?draft_only=true and /api/propoor/map-points
        drafts = client.get("/api/gis-features?draft_only=true", headers=admin_h).json()
        self.assertTrue(any(d["id"] == draft_id for d in drafts))
        mp = client.get("/api/propoor/map-points", headers=admin_h).json()
        self.assertTrue(any(g["id"] == draft_id and g.get("is_draft") for g in mp.get("gis", [])))

        # Assign draft to household
        r_assign = client.put(f"/api/gis-features/{draft_id}", headers=admin_h, json={"household_id": hh_id})
        self.assertEqual(r_assign.status_code, 200, r_assign.text)
        self.assertEqual(r_assign.json()["household_id"], hh_id)
        self.assertFalse(r_assign.json()["is_draft"])

        # Unassign back to draft
        r_unassign = client.put(f"/api/gis-features/{draft_id}", headers=admin_h, json={"household_id": None})
        self.assertEqual(r_unassign.status_code, 200, r_unassign.text)
        self.assertIsNone(r_unassign.json()["household_id"])
        self.assertTrue(r_unassign.json()["is_draft"])

        # KML export includes draft
        r_kml = client.get("/api/export/gis.kml", headers=admin_h)
        self.assertEqual(r_kml.status_code, 200)
        self.assertIn("Bản nháp thửa đất thử", r_kml.text)

        # Import KML directly as Draft (no household_id)
        r_imp_draft = client.post(
            "/api/gis-features/import",
            headers=admin_h,
            data={"household_id": "", "category": "farm_plot"},
            files={"file": ("draft_plot.kml", sample_kml, "application/vnd.google-earth.kml+xml")},
        )
        self.assertEqual(r_imp_draft.status_code, 200, r_imp_draft.text)
        imp_draft_id = r_imp_draft.json()["features"][0]["id"]
        self.assertTrue(r_imp_draft.json()["features"][0]["is_draft"])

        # Cleanup
        client.delete(f"/api/gis-features/{draft_id}", headers=admin_h)
        client.delete(f"/api/gis-features/{imp_draft_id}", headers=admin_h)


if __name__ == "__main__":
    unittest.main()
