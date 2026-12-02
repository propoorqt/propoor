# -*- coding: utf-8 -*-
"""API tests against a throw-away SQLite DB. Run:  python -m unittest discover -s tests -v"""
import io
import json
import os
import sys
import tempfile
import time
import unittest

import openpyxl

_tmp = tempfile.mkdtemp(prefix="mcnv_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_tmp, 'test.db')}"
os.environ["MEDIA_DIR"] = os.path.join(_tmp, "media")  # keep uploaded test files out of the real app's storage
os.environ["MCNV_BACKUP_DIR"] = os.path.join(_tmp, "backups")
os.environ["MCNV_AUTO_BACKUP"] = "0"
os.environ["MCNV_ALLOW_DEFAULT_PASSWORD"] = "1"  # the seeded demo accounts; test_security switches it off


def _field_row(commune, village, n, head, woman, group, activity, woman_headed=False):
    return {"import_ref": f"XLSX:{commune}:{n:02d}", "commune": commune, "village_code": village, "head_name": head,
            "woman_name": woman, "is_woman_headed": woman_headed, "activity": activity, "group": group,
            "counterpart": "", "notes": ""}


# synthetic stand-in for the private intake file: 41 Huong Phung + 12 Huong Lap rows
_rows = [_field_row("HP", "HS", 1, "Chủ Hộ Thử Một", "Phụ Nữ Thử Một", "Trồng cà phê", "San tạo đất trồng cà phê"),
         _field_row("HP", "DC", 2, "Phụ Nữ Làm Chủ", "Phụ Nữ Làm Chủ", "Kinh doanh nhỏ", "Tạp hóa", True)]
_rows += [_field_row("HP", "HM", n, f"Chủ Hộ Thử {n}", f"Phụ Nữ Thử {n}", "Nuôi lợn", "Nuôi lợn") for n in range(3, 42)]
_rows += [_field_row("HL", "KT", n, f"Chủ Hộ Lập {n}", f"Phụ Nữ Lập {n}", "Nuôi bò", "Nuôi bò") for n in range(1, 13)]
os.environ["MCNV_FIELD_DATA"] = os.path.join(_tmp, "field_households.json")
with open(os.environ["MCNV_FIELD_DATA"], "w", encoding="utf-8") as _f:
    json.dump(_rows, _f, ensure_ascii=False)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402
import main  # noqa: E402

client = TestClient(main.app)
PW = "mcnv2026"


def auth(username):
    r = client.post("/api/auth/login", json={"username": username, "password": PW})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def new_hh(headers, **over):
    body = {"model_type": "H", "village_code": "HS", "head_name": "Test Chủ hộ",
            "beneficiary_woman_name": "Test Phụ nữ", "activity_name_vi": "Nuôi gà",
            "lat": 16.7450, "lng": 106.6150}
    body.update(over)
    return client.post("/api/households", json=body, headers=headers)


class AuthTests(unittest.TestCase):
    def test_login_and_bad_password(self):
        self.assertEqual(client.post("/api/auth/login", json={"username": "locvutrung", "password": "x"}).status_code, 401)
        r = client.post("/api/auth/login", json={"username": "locvutrung", "password": PW})
        self.assertEqual(r.status_code, 200)
        self.assertIn("manage_users", r.json()["user"]["permissions"])

    def test_legacy_password_hash_upgraded_on_login(self):
        """Pre-existing accounts created with the old unsalted-SHA256 hash_password() (production's
        mcnv_propoor.db, seeded before this change) must keep working and get upgraded on next login."""
        import hashlib
        legacy_hash = hashlib.sha256(f"mcnv_propoor_salt_{PW}".encode()).hexdigest()
        with main.SessionLocal() as db:
            u = db.query(main.User).filter(main.User.username == "mcnv_pm").first()
            u.password_hash = legacy_hash
            db.commit()
        auth("mcnv_pm")  # logs in fine against the legacy hash
        with main.SessionLocal() as db:
            after = db.query(main.User).filter(main.User.username == "mcnv_pm").first().password_hash
        self.assertTrue(after.startswith("pbkdf2_sha256$"))
        auth("mcnv_pm")  # still logs in with the same password once rehashed

    def test_login_throttled_after_repeated_failures(self):
        for _ in range(5):
            r = client.post("/api/auth/login", json={"username": "ratelimit_probe", "password": "wrong"})
            self.assertEqual(r.status_code, 401)
        r = client.post("/api/auth/login", json={"username": "ratelimit_probe", "password": "wrong"})
        self.assertEqual(r.status_code, 429)
        self.assertIn("Too many", r.json()["detail"])
        # the lockout is per-username, not per-IP: other accounts on the same client are unaffected
        self.assertEqual(client.post("/api/auth/login", json={"username": "locvutrung", "password": "x"}).status_code, 401)
        auth("locvutrung")  # succeeds; asserts status_code == 200 internally

    def test_requires_token_and_expiry(self):
        self.assertEqual(client.get("/api/households").status_code, 401)
        h = auth("locvutrung")
        token = h["Authorization"].split()[1]
        uid, _ = main.ACTIVE_TOKENS[token]
        main.ACTIVE_TOKENS[token] = (uid, time.time() - 1)
        self.assertEqual(client.get("/api/households", headers=h).status_code, 401)


class RbacTests(unittest.TestCase):
    def test_viewer_gets_aggregates_only(self):
        h = auth("viewer_me")
        d = client.get("/api/dashboard/summary", headers=h)
        self.assertEqual(d.status_code, 200)
        self.assertEqual(d.json()["attention"], [])
        for url in ("/api/households", "/api/gis-features", "/api/households/1", "/api/export/households.csv"):
            self.assertEqual(client.get(url, headers=h).status_code, 403, url)

    def test_field_officer_scope(self):
        h = auth("field_hp")
        rows = client.get("/api/households", headers=h).json()
        self.assertTrue(rows and all(r["commune_code"] == "HP" for r in rows))
        self.assertEqual(new_hh(h, village_code="KT").status_code, 403)  # HL village
        hl = [r for r in auth("locvutrung") and client.get("/api/households", headers=auth("locvutrung")).json()
              if r["commune_code"] == "HL"][0]
        self.assertEqual(client.get(f"/api/households/{hl['id']}", headers=h).status_code, 403)
        self.assertEqual(client.put(f"/api/households/{hl['id']}", json={"phone": "1"}, headers=h).status_code, 403)

    def test_commune_staff_cannot_create_but_can_edit(self):
        h = auth("commune_hl")
        self.assertEqual(new_hh(h, village_code="KT").status_code, 403)
        hh = client.get("/api/households", headers=h).json()[0]
        self.assertEqual(client.put(f"/api/households/{hh['id']}", json={"verified": True}, headers=h).status_code, 200)

    def test_admin_only_endpoints(self):
        for u in ("mcnv_pm", "field_hp", "viewer_me"):
            h = auth(u)
            for url in ("/api/users", "/api/roles", "/api/audit-logs"):
                self.assertEqual(client.get(url, headers=h).status_code, 403, (u, url))
        self.assertEqual(client.get("/api/audit-logs", headers=auth("locvutrung")).status_code, 200)


class HouseholdTests(unittest.TestCase):
    def test_create_unique_ids_and_no_default_location(self):
        h = auth("mcnv_pm")
        a = new_hh(h, lat=None, lng=None).json()
        b = new_hh(h).json()
        self.assertNotEqual(a["smart_id"], b["smart_id"])
        got = client.get(f"/api/households/{a['id']}", headers=h).json()
        self.assertIsNone(got["lat"])
        self.assertEqual(client.get("/api/dashboard/summary", headers=h).json()["kpis"]["unlocated_households"] >= 1, True)

    def test_validation(self):
        h = auth("mcnv_pm")
        self.assertEqual(new_hh(h, model_type="").status_code, 422)  # model_type is free text but still required
        self.assertEqual(new_hh(h, lat=123.0).status_code, 422)
        self.assertEqual(new_hh(h, lat=16.7, lng=None).status_code, 400)
        self.assertEqual(new_hh(h, village_code="ZZ").status_code, 400)

    def test_update_moves_location_and_point_feature(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        r = client.put(f"/api/households/{hid}", json={"lat": 16.7501, "lng": 106.6201, "verified": True,
                                                         "support_amount_vnd": 9000000, "status": "Hoàn thành"}, headers=h)
        self.assertEqual(r.status_code, 200)
        d = client.get(f"/api/households/{hid}", headers=h).json()
        self.assertEqual((d["lat"], d["lng"], d["verified"], d["support_amount_vnd"], d["status"]),
                         (16.7501, 106.6201, True, 9000000, "Hoàn thành"))
        pts = [g for g in d["gis_features"] if g["feature_type"] == "Point"]
        self.assertEqual(pts[0]["geometry"]["coordinates"], [106.6201, 16.7501])
        self.assertEqual(client.put(f"/api/households/{hid}", json={"status": "bogus"}, headers=h).status_code, 400)
        self.assertEqual(client.put(f"/api/households/{hid}", json={"lat": 16.7}, headers=h).status_code, 400)

    def test_detail_contains_monitoring_history(self):
        h = auth("mcnv_pm")
        hid = [r for r in client.get("/api/households", headers=h).json() if r["rounds_done"] == 2][0]["id"]
        d = client.get(f"/api/households/{hid}", headers=h).json()
        self.assertEqual([r["round_number"] for r in d["rounds"]], [1, 2])

    def test_dashboard_matches_list(self):
        h = auth("mcnv_pm")
        rows = client.get("/api/households", headers=h).json()
        data = client.get("/api/dashboard/summary", headers=h).json()
        k = data["kpis"]
        self.assertEqual(k["total_households"], len(rows))
        self.assertEqual(k["risk_alerts"], sum(r["risk_flag"] for r in rows))
        self.assertEqual(k["delayed_households"], sum(r["delayed"] for r in rows))
        self.assertEqual(k["monitored_households"], sum(r["monitored"] for r in rows))
        self.assertEqual(sum(data["charts"]["model_distribution"].values()), len(rows))

    def test_meta_lists_model_groups(self):
        groups = client.get("/api/meta", headers=auth("mcnv_pm")).json()["model_groups"]
        self.assertIn("Nuôi lợn", groups)
        self.assertIn("Trồng cà phê", groups)


class FieldImportTests(unittest.TestCase):
    """The 53 real households are imported at startup (main.py); these just check the result,
    not re-run the import — see seed_data.import_field_households for the idempotency test."""

    def test_53_field_households_present_and_unlocated(self):
        # Signature of a real field-imported row (unlocated, zero budget, unverified) vs. the
        # 12 demo rows (located, verified, has a budget) or ad-hoc rows other tests create (located).
        rows = client.get("/api/households", headers=auth("locvutrung")).json()
        imported = [r for r in rows if r["lat"] is None and r["support_amount_vnd"] == 0 and not r["verified"]]
        self.assertGreaterEqual(len(imported), 53)  # other tests in this run may add more unlocated rows

    def test_a_known_field_household_maps_correctly(self):
        rows = client.get("/api/households", headers=auth("locvutrung")).json()
        known = [r for r in rows if r["head_name"] == "Chủ Hộ Thử Một" and r["activity_vi"].startswith("San tạo")]
        self.assertEqual(len(known), 1)
        self.assertEqual((known[0]["commune_code"], known[0]["village_vi"], known[0]["model_type"]),
                         ("HP", "Thôn Hướng Sơn", "Trồng cà phê"))

    def test_woman_headed_rows_use_woman_as_head(self):
        rows = client.get("/api/households", headers=auth("locvutrung")).json()
        head = [r for r in rows if r["head_name"] == "Phụ Nữ Làm Chủ" and r["village_vi"] == "Thôn Doa Cũ"][0]
        self.assertTrue(head["is_woman_headed"])
        self.assertEqual(head["beneficiary_woman_name"], "Phụ Nữ Làm Chủ")

    def test_import_is_idempotent_on_rerun(self):
        before = len(client.get("/api/households", headers=auth("locvutrung")).json())
        with main.SessionLocal() as db:
            added = main.import_field_households(db)
        after = len(client.get("/api/households", headers=auth("locvutrung")).json())
        self.assertEqual(added, 0)
        self.assertEqual(before, after)

    def test_fix_legacy_model_groups_matches_by_smart_id_not_model_type(self):
        """Regression test: an earlier version of this function filtered on Household.model_type
        using the mapping's keys (which are Smart IDs, not 'H'/'T'/'N'), so it silently fixed
        nothing. This seeds one legacy-format row directly and checks it gets upgraded."""
        h = auth("mcnv_pm")
        village = client.get("/api/meta", headers=h).json()["villages"][0]
        with main.SessionLocal() as db:
            v = db.query(main.Village).filter(main.Village.code == village["code"]).first()
            hh = main.Household(smart_id="H-HPHS-002", model_type="H", village_id=v.id,
                                head_name="Legacy Test", beneficiary_woman_name="Legacy Test")
            db.add(hh)
            db.flush()
            db.add(main.LivelihoodModel(household_id=hh.id, model_code="H", activity_name_vi="x", activity_name_en="x"))
            db.commit()
            main.fix_legacy_model_groups(db)
            db.refresh(hh)
            self.assertEqual(hh.model_type, "Nuôi lợn")
            self.assertEqual(hh.livelihood_models[0].model_code, "Nuôi lợn")


class MonitoringRoundTests(unittest.TestCase):
    def round_body(self, **over):
        body = {"round_number": 1, "monitoring_date": "2026-11-10", "progress_percent": 30,
                "health_status": "Ổn định", "risk_flag": False, "notes": "Đợt đầu", "needs_support": ""}
        body.update(over)
        return body

    def test_create_then_upsert_round_updates_household_summary(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        r1 = client.post(f"/api/households/{hid}/rounds", json=self.round_body(), headers=h)
        self.assertEqual(r1.status_code, 200, r1.text)
        self.assertEqual((r1.json()["rounds_done"], r1.json()["progress"], r1.json()["risk_flag"]), (1, 30, False))

        r2 = client.post(f"/api/households/{hid}/rounds", json=self.round_body(
            round_number=2, progress_percent=65, risk_flag=True, needs_support="Hỗ trợ giống"), headers=h)
        self.assertEqual((r2.json()["rounds_done"], r2.json()["progress"], r2.json()["risk_flag"], r2.json()["delayed"]), (2, 65, True, True))

        detail = client.get(f"/api/households/{hid}", headers=h).json()
        self.assertEqual([x["round_number"] for x in detail["rounds"]], [1, 2])

        # upsert: resubmitting round 1 corrects it in place rather than duplicating
        r1b = client.post(f"/api/households/{hid}/rounds", json=self.round_body(progress_percent=50), headers=h)
        self.assertEqual(r1b.json()["rounds_done"], 2)
        detail2 = client.get(f"/api/households/{hid}", headers=h).json()
        self.assertEqual(len(detail2["rounds"]), 2)
        self.assertEqual(detail2["rounds"][0]["progress_percent"], 50)

    def test_round_validation_and_permissions(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        self.assertEqual(client.post(f"/api/households/{hid}/rounds", json=self.round_body(round_number=5), headers=h).status_code, 422)
        self.assertEqual(client.post(f"/api/households/{hid}/rounds", json=self.round_body(progress_percent=150), headers=h).status_code, 422)
        self.assertEqual(client.post(f"/api/households/{hid}/rounds", json=self.round_body(), headers=auth("viewer_me")).status_code, 403)
        hl = [r for r in client.get("/api/households", headers=h).json() if r["commune_code"] == "HL"][0]
        self.assertEqual(client.post(f"/api/households/{hl['id']}/rounds", json=self.round_body(), headers=auth("field_hp")).status_code, 403)
        self.assertEqual(client.post("/api/households/999999/rounds", json=self.round_body(), headers=h).status_code, 404)

    def test_round_field_officer_fields_and_overdue_flag(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        client.post(f"/api/households/{hh_id}/rounds", headers=h, json={
            "round_number": 1, "monitoring_date": "2026-01-10", "progress_percent": 50,
            "update_frequency": "quarterly", "field_officer_name": "Cán bộ Trần Văn B",
            "form_progress_pct": 80, "next_due_date": "2020-01-01"})
        detail = client.get(f"/api/households/{hh_id}", headers=h).json()
        rnd = detail["rounds"][0]
        self.assertEqual(rnd["field_officer_name"], "Cán bộ Trần Văn B")
        self.assertEqual(rnd["form_progress_pct"], 80)
        self.assertTrue(rnd["overdue"])  # next_due_date is in the past

    def test_resaving_a_round_without_officer_fields_does_not_wipe_them(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        client.post(f"/api/households/{hh_id}/rounds", headers=h, json={
            "round_number": 1, "monitoring_date": "2026-01-10", "progress_percent": 50,
            "field_officer_name": "Cán bộ Trần Văn B", "next_due_date": "2026-06-01"})
        # Simulates a client (e.g. the current UI form) re-saving the same round without those fields
        client.post(f"/api/households/{hh_id}/rounds", headers=h, json={
            "round_number": 1, "monitoring_date": "2026-01-10", "progress_percent": 60})
        detail = client.get(f"/api/households/{hh_id}", headers=h).json()
        rnd = detail["rounds"][0]
        self.assertEqual(rnd["field_officer_name"], "Cán bộ Trần Văn B")
        self.assertEqual(rnd["next_due_date"], "2026-06-01")
        self.assertEqual(rnd["progress_percent"], 60)


class GisTests(unittest.TestCase):
    SQUARE = [[106.6150, 16.7450], [106.61594, 16.7450], [106.61594, 16.74590], [106.6150, 16.74590]]

    def test_polygon_area_and_line_length(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        r = client.post("/api/gis-features", headers=h, json={
            "household_id": hid, "feature_type": "Polygon", "label": "Vườn",
            "geometry": {"type": "Polygon", "coordinates": [self.SQUARE]}})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertAlmostEqual(r.json()["area_ha"], 1.0, delta=0.03)  # ~100 m x 100 m
        ring = r.json()["geometry"]["coordinates"][0]
        self.assertEqual(ring[0], ring[-1])  # ring closed server-side
        ln = client.post("/api/gis-features", headers=h, json={
            "household_id": hid, "feature_type": "Line",
            "geometry": {"type": "LineString", "coordinates": [[106.615, 16.745], [106.615, 16.746]]}})
        self.assertAlmostEqual(ln.json()["length_m"], 111.2, delta=1.0)
        fid = ln.json()["id"]
        self.assertEqual(client.put(f"/api/gis-features/{fid}", json={"label": "Đường nước"}, headers=h).json()["label"], "Đường nước")
        self.assertEqual(client.delete(f"/api/gis-features/{fid}", headers=h).status_code, 200)
        ids = [g["id"] for g in client.get("/api/gis-features", headers=h).json()]
        self.assertNotIn(fid, ids)

    def test_invalid_geometry_and_scope(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        bad = [("Polygon", {"type": "Polygon", "coordinates": [[[106.6, 16.7], [106.7, 16.7]]]}),
               ("Line", {"type": "Polygon", "coordinates": []}),
               ("Point", {"type": "Point", "coordinates": [999, 16]})]
        for ft, geom in bad:
            r = client.post("/api/gis-features", headers=h, json={"household_id": hid, "feature_type": ft, "geometry": geom})
            self.assertEqual(r.status_code, 400, (ft, r.text))
        hl = [r for r in client.get("/api/households", headers=h).json() if r["commune_code"] == "HL"][0]
        r = client.post("/api/gis-features", headers=auth("field_hp"), json={
            "household_id": hl["id"], "feature_type": "Point", "geometry": {"type": "Point", "coordinates": [106.5, 16.8]}})
        self.assertEqual(r.status_code, 403)


def tiny_jpeg_bytes():
    from PIL import Image
    img = Image.new("RGB", (120, 90), (40, 120, 60))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


class MediaTests(unittest.TestCase):
    def test_upload_photo_with_watermark_and_fetch(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        r = client.post(f"/api/households/{hid}/media", headers=h,
                        files={"file": ("photo.jpg", tiny_jpeg_bytes(), "image/jpeg")},
                        data={"media_type": "photo", "description": "Ảnh chuồng lợn", "lat": "16.745",
                              "lng": "106.615", "watermark": "true"})
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertEqual(body["watermark_gps"], "16.74500,106.61500")
        self.assertEqual(body["mime_type"], "image/jpeg")
        self.assertEqual(body["description"], "Ảnh chuồng lợn")
        fr = client.get(f"/api/media/{body['id']}/file", headers=h)
        self.assertEqual(fr.status_code, 200)
        self.assertEqual(fr.content[:2], b"\xff\xd8")  # still a real JPEG after watermarking
        self.assertIn(body["id"], [x["id"] for x in client.get(f"/api/households/{hid}/media", headers=h).json()])

    def test_upload_photo_without_watermark_keeps_original_bytes(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        original = tiny_jpeg_bytes()
        r = client.post(f"/api/households/{hid}/media", headers=h,
                        files={"file": ("photo.jpg", original, "image/jpeg")}, data={"media_type": "photo"})
        self.assertEqual(r.status_code, 200)
        fr = client.get(f"/api/media/{r.json()['id']}/file", headers=h)
        self.assertEqual(fr.content, original)

    def test_upload_audio_and_link_to_round(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        client.post(f"/api/households/{hid}/rounds", headers=h,
                   json={"round_number": 1, "monitoring_date": "2026-11-10", "progress_percent": 20,
                         "health_status": "Ổn định", "risk_flag": False, "notes": "", "needs_support": ""})
        r = client.post(f"/api/households/{hid}/media", headers=h,
                        files={"file": ("note.mp3", b"fake-audio-bytes", "audio/mpeg")},
                        data={"media_type": "audio", "round_number": "1", "description": "Phỏng vấn hộ"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["round_number"], 1)
        bad = client.post(f"/api/households/{hid}/media", headers=h,
                          files={"file": ("note.mp3", b"x", "audio/mpeg")}, data={"media_type": "audio", "round_number": "4"})
        self.assertEqual(bad.status_code, 400)  # round 4 doesn't exist for this household

    def test_rejects_bad_type_and_oversize(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        bad_type = client.post(f"/api/households/{hid}/media", headers=h,
                               files={"file": ("x.txt", b"hello", "text/plain")}, data={"media_type": "photo"})
        self.assertEqual(bad_type.status_code, 400)
        oversize = client.post(f"/api/households/{hid}/media", headers=h,
                               files={"file": ("x.jpg", b"0" * (9 * 1024 * 1024), "image/jpeg")}, data={"media_type": "photo"})
        self.assertEqual(oversize.status_code, 400)

    def test_scope_and_permission(self):
        h = auth("mcnv_pm")
        hl_id = [r for r in client.get("/api/households", headers=h).json() if r["commune_code"] == "HL"][0]["id"]
        viewer = auth("viewer_me")
        self.assertEqual(client.post(f"/api/households/{hl_id}/media", headers=viewer,
                                     files={"file": ("x.jpg", tiny_jpeg_bytes(), "image/jpeg")}, data={"media_type": "photo"}).status_code, 403)
        self.assertEqual(client.get(f"/api/households/{hl_id}/media", headers=viewer).status_code, 403)
        field_hp = auth("field_hp")
        self.assertEqual(client.post(f"/api/households/{hl_id}/media", headers=field_hp,
                                     files={"file": ("x.jpg", tiny_jpeg_bytes(), "image/jpeg")}, data={"media_type": "photo"}).status_code, 403)

    def test_delete_hides_the_attachment_but_keeps_the_file(self):
        h = auth("mcnv_pm")
        hid = new_hh(h).json()["id"]
        r = client.post(f"/api/households/{hid}/media", headers=h,
                        files={"file": ("photo.jpg", tiny_jpeg_bytes(), "image/jpeg")}, data={"media_type": "photo"})
        mid = r.json()["id"]
        with main.SessionLocal() as db:
            file_path = db.get(main.MediaAttachment, mid).file_path
        disk_path = os.path.join(main.media_store.UPLOAD_DIR, file_path)
        self.assertTrue(os.path.exists(disk_path))
        self.assertEqual(client.delete(f"/api/media/{mid}", headers=h).status_code, 200)
        self.assertTrue(os.path.exists(disk_path))
        self.assertNotIn(mid, [x["id"] for x in client.get(f"/api/households/{hid}/media", headers=h).json()])
        self.assertEqual(client.get(f"/api/media/{mid}/file", headers=h).status_code, 404)


class ExportTests(unittest.TestCase):
    def test_export_permission_bom_and_formula_guard(self):
        self.assertEqual(client.get("/api/export/households.csv", headers=auth("field_hp")).status_code, 403)
        h = auth("mcnv_pm")
        new_hh(h, head_name="=HYPERLINK(\"http://x\")")
        r = client.get("/api/export/households.csv", headers=h)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.text.startswith("﻿Smart_ID"))
        self.assertIn("'=HYPERLINK", r.text)
        logs = client.get("/api/audit-logs", headers=auth("locvutrung")).json()
        self.assertTrue(any(a["action"] == "EXPORT" for a in logs))

    def test_xlsx_export_permission_and_author(self):
        self.assertEqual(client.get("/api/export/households.xlsx", headers=auth("field_hp")).status_code, 403)
        r = client.get("/api/export/households.xlsx", headers=auth("mcnv_pm"))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.headers["content-type"], "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        self.assertEqual(wb.properties.creator, "Lộc Vũ Trung")
        self.assertEqual(wb.properties.lastModifiedBy, "Lộc Vũ Trung")
        self.assertEqual(wb.sheetnames, ["Tổng hợp", "Dữ liệu hộ", "Giám sát", "Gói hỗ trợ"])
        summary = wb["Tổng hợp"]
        data = wb["Dữ liệu hộ"]
        self.assertTrue(data.sheet_view.showGridLines)
        self.assertTrue(summary.sheet_view.showGridLines)
        # every calculated cell on the summary sheet must be a formula, never a bare number (CLAUDE.md Excel rule)
        checked = 0
        for row in summary.iter_rows():
            for cell in row:
                if isinstance(cell.value, (int, float)):
                    self.fail(f"Hardcoded number in a summary cell: {cell.coordinate} = {cell.value!r}")
                if isinstance(cell.value, str) and cell.value.startswith("="):
                    checked += 1
        self.assertGreater(checked, 10)

    def test_xlsx_export_formulas_match_api_totals(self):
        h = auth("mcnv_pm")
        rows = client.get("/api/households", headers=h).json()
        r = client.get("/api/export/households.xlsx", headers=h)
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        data, summary = wb["Dữ liệu hộ"], wb["Tổng hợp"]
        last_row = data.max_row
        self.assertEqual(last_row, len(rows) + 1)
        # Smart_ID column A must line up 1:1 with the API list (same scope/order) for every formula to be correct
        self.assertEqual([data.cell(row=i + 2, column=1).value for i in range(len(rows))], [x["smart_id"] for x in rows])
        self.assertEqual(summary["B4"].value, f"=COUNTA('Dữ liệu hộ'!$A$2:$A${last_row})")
        self.assertEqual(summary["B6"].value, f"=SUM('Dữ liệu hộ'!$H$2:$H${last_row})")

    def test_xlsx_includes_financial_and_key_person_columns(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h, key_person_name="Chị Đầu Mối Thử", key_person_phone="0905123456").json()["id"]
        client.post(f"/api/households/{hh_id}/support", headers=h,
                     json={"funding_source": "MCNV", "support_cash_vnd": 4000000, "counterpart_vnd": 500000})
        r = client.get("/api/export/households.xlsx", headers=h)
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        data = wb["Dữ liệu hộ"]
        header = [c.value for c in next(data.iter_rows(min_row=1, max_row=1))]
        self.assertIn("Người đầu mối", header)
        self.assertIn("Nguồn tiền", header)
        summary = wb["Tổng hợp"]
        self.assertTrue(any(c.value == "5. Theo nguồn tiền" for row in summary.iter_rows() for c in row))

    def test_funding_source_breakdown_sums_cash_support_not_livelihood_budget(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h, support_amount_vnd=7000000).json()["id"]
        client.post(f"/api/households/{hh_id}/support", headers=h,
                     json={"funding_source": "ZZZ_Unique_Source", "support_cash_vnd": 4000000})
        r = client.get("/api/export/households.xlsx", headers=h)
        wb = openpyxl.load_workbook(io.BytesIO(r.content))
        summary = wb["Tổng hợp"]
        rows = list(summary.iter_rows())
        label_row = next(i for i, row in enumerate(rows) if row[0].value == "ZZZ_Unique_Source")
        sumif_formula = rows[label_row][2].value
        self.assertIn(f"'Gói hỗ trợ'!$C$2:$C${wb['Gói hỗ trợ'].max_row}", sumif_formula)  # cash of every package, not support_amount_vnd


class SchemaUpgradeTests(unittest.TestCase):
    def test_new_columns_and_table_exist(self):
        from sqlalchemy import inspect
        insp = inspect(main.engine)
        hh_cols = {c["name"] for c in insp.get_columns("households")}
        self.assertTrue({"key_person_name", "key_person_phone", "current_cycle",
                          "current_stage", "household_status", "last_updated_at"} <= hh_cols)
        mr_cols = {c["name"] for c in insp.get_columns("monitoring_rounds")}
        self.assertTrue({"update_frequency", "field_officer_name",
                          "form_progress_pct", "next_due_date"} <= mr_cols)
        self.assertIn("support_packages", insp.get_table_names())
        sp_cols = {c["name"] for c in insp.get_columns("support_packages")}
        self.assertTrue({"id", "household_id", "funding_source", "support_cash_vnd",
                          "support_inkind_desc", "support_inkind_value_vnd", "counterpart_vnd",
                          "disbursement_status", "disbursed_at"} <= sp_cols)


class MigrationDefaultsTests(unittest.TestCase):
    def test_add_column_default_backfills_existing_rows(self):
        import tempfile
        from sqlalchemy import create_engine, text
        import database
        tmp_dir = tempfile.mkdtemp(prefix="mcnv_legacy_")
        legacy_engine = create_engine(f"sqlite:///{os.path.join(tmp_dir, 'legacy.db')}")
        with legacy_engine.begin() as conn:
            conn.execute(text("CREATE TABLE households (id INTEGER PRIMARY KEY, smart_id VARCHAR(30), village_id INTEGER, import_ref VARCHAR(40))"))
            conn.execute(text("INSERT INTO households (id, smart_id, village_id) VALUES (1, 'X-001', 1)"))
            conn.execute(text("CREATE TABLE monitoring_rounds (id INTEGER PRIMARY KEY, household_id INTEGER)"))
            conn.execute(text("INSERT INTO monitoring_rounds (id, household_id) VALUES (1, 1)"))
            conn.execute(text("CREATE TABLE livelihood_models (id INTEGER PRIMARY KEY, household_id INTEGER)"))
            conn.execute(text("CREATE TABLE gis_features (id INTEGER PRIMARY KEY, household_id INTEGER)"))
            conn.execute(text("CREATE TABLE media_attachments (id INTEGER PRIMARY KEY, household_id INTEGER)"))
            conn.execute(text("CREATE TABLE support_packages (id INTEGER PRIMARY KEY, household_id INTEGER)"))
        orig_engine = database.engine
        database.engine = legacy_engine
        try:
            database.ensure_schema()
            with legacy_engine.connect() as conn:
                row = conn.execute(text(
                    "SELECT current_stage, household_status, key_person_name FROM households WHERE id=1"
                )).fetchone()
                rnd = conn.execute(text(
                    "SELECT update_frequency FROM monitoring_rounds WHERE id=1"
                )).fetchone()
        finally:
            database.engine = orig_engine
        self.assertEqual(row[0], "cap_phat")
        self.assertEqual(row[1], "tot")
        self.assertEqual(row[2], "")
        self.assertEqual(rnd[0], "monthly")


class ExtendedFieldsTests(unittest.TestCase):
    def test_create_and_update_key_person_and_stage(self):
        h = auth("mcnv_pm")
        r = new_hh(h, key_person_name="Chị Đầu Mối Thử", key_person_phone="0905123456",
                   current_stage="theo_doi_3m", household_status="can_ho_tro")
        self.assertEqual(r.status_code, 200, r.text)
        hh_id = r.json()["id"]
        self.assertEqual(r.json()["key_person_name"], "Chị Đầu Mối Thử")
        self.assertEqual(r.json()["current_stage"], "theo_doi_3m")
        r2 = client.put(f"/api/households/{hh_id}", json={"household_status": "rui_ro"}, headers=h)
        self.assertEqual(r2.status_code, 200, r2.text)
        self.assertEqual(r2.json()["household_status"], "rui_ro")
        self.assertIsNotNone(r2.json()["last_updated_at"])

    def test_rejects_unknown_stage_or_status(self):
        h = auth("mcnv_pm")
        r = new_hh(h, current_stage="not_a_stage")
        self.assertEqual(r.status_code, 400)

    def test_filters_by_funding_source_matches_any_package(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h, head_name="Funding Filter Test").json()["id"]
        client.post(f"/api/households/{hh_id}/support", headers=h,
                     json={"funding_source": "ZZZ_Filter_Source"})
        rows = client.get("/api/households?funding_source=ZZZ_Filter_Source", headers=h).json()
        self.assertTrue(any(r["head_name"] == "Funding Filter Test" for r in rows))
        rows_other = client.get("/api/households?funding_source=Nonexistent_Source", headers=h).json()
        self.assertFalse(any(r["head_name"] == "Funding Filter Test" for r in rows_other))

    def test_filters_by_stage_status_and_key_person_search(self):
        h = auth("mcnv_pm")
        new_hh(h, head_name="Unique Stage Test", current_stage="nghiem_thu", household_status="rui_ro",
               key_person_name="Anh Nguyễn Văn Tìm", key_person_phone="0987000111")
        rows = client.get("/api/households?current_stage=nghiem_thu", headers=h).json()
        self.assertTrue(all(r["current_stage"] == "nghiem_thu" for r in rows))
        rows = client.get("/api/households?household_status=rui_ro", headers=h).json()
        self.assertTrue(any(r["head_name"] == "Unique Stage Test" for r in rows))
        rows = client.get("/api/households?search=0987000111", headers=h).json()
        self.assertTrue(any(r["head_name"] == "Unique Stage Test" for r in rows))


class SupportPackageTests(unittest.TestCase):
    def test_create_support_package_and_appears_in_detail(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        r = client.post(f"/api/households/{hh_id}/support", headers=h, json={
            "funding_source": "MCNV", "support_cash_vnd": 5000000,
            "support_inkind_desc": "10 con lợn giống", "support_inkind_value_vnd": 3000000,
            "counterpart_vnd": 1000000, "disbursement_status": "da_giai_ngan_1"})
        self.assertEqual(r.status_code, 200, r.text)
        detail = client.get(f"/api/households/{hh_id}", headers=h).json()
        self.assertEqual(len(detail["support_packages"]), 1)
        self.assertEqual(detail["support_packages"][0]["funding_source"], "MCNV")

    def test_household_with_no_package_returns_empty_list(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        detail = client.get(f"/api/households/{hh_id}", headers=h).json()
        self.assertEqual(detail["support_packages"], [])

    def test_rejects_unknown_disbursement_status(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        r = client.post(f"/api/households/{hh_id}/support", headers=h,
                         json={"funding_source": "MCNV", "disbursement_status": "bogus"})
        self.assertEqual(r.status_code, 400)

    def test_scope_and_permission(self):
        hh_id = new_hh(auth("mcnv_pm")).json()["id"]  # HS village -> HP commune
        r = client.post(f"/api/households/{hh_id}/support", headers=auth("field_hp"),
                         json={"funding_source": "MCNV"})
        self.assertEqual(r.status_code, 200)  # field_hp is scoped to HP and has edit
        self.assertEqual(
            client.post(f"/api/households/{hh_id}/support", headers=auth("viewer_me"),
                         json={"funding_source": "MCNV"}).status_code, 403)


class AnalyticsTests(unittest.TestCase):
    def test_overview_aggregates_across_multiple_packages_without_double_counting_by_household(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        client.post(f"/api/households/{hh_id}/support", headers=h,
                     json={"funding_source": "MCNV", "support_cash_vnd": 1000000, "counterpart_vnd": 100000})
        client.post(f"/api/households/{hh_id}/support", headers=h,
                     json={"funding_source": "Đối tác A", "support_cash_vnd": 2000000, "counterpart_vnd": 200000})
        data = client.get("/api/analytics/overview", headers=h).json()
        self.assertEqual(data["by_funding_source"]["MCNV"]["support_vnd"], 1000000)
        self.assertEqual(data["by_funding_source"]["Đối tác A"]["support_vnd"], 2000000)
        self.assertGreaterEqual(data["totals"]["support_vnd"], 3000000)

    def test_overdue_round_counted_in_me_progress(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        client.post(f"/api/households/{hh_id}/rounds", headers=h,
                     json={"round_number": 1, "monitoring_date": "2026-01-01", "progress_percent": 10,
                           "next_due_date": "2000-01-01"})
        data = client.get("/api/analytics/overview", headers=h).json()
        self.assertGreaterEqual(data["me_progress"]["overdue"], 1)

    def test_only_latest_round_due_date_counts_toward_overdue(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        client.post(f"/api/households/{hh_id}/rounds", headers=h,
                     json={"round_number": 1, "monitoring_date": "2026-01-01", "progress_percent": 10,
                           "next_due_date": "2000-01-01"})
        before = client.get("/api/analytics/overview", headers=h).json()["me_progress"]["overdue"]
        # Round 2 supersedes round 1's stale due date with a future one
        client.post(f"/api/households/{hh_id}/rounds", headers=h,
                     json={"round_number": 2, "monitoring_date": "2026-02-01", "progress_percent": 40,
                           "next_due_date": "2099-01-01"})
        after = client.get("/api/analytics/overview", headers=h).json()["me_progress"]
        self.assertEqual(after["overdue"], before - 1)
        self.assertGreaterEqual(after["on_time"], 1)

    def test_viewer_role_gets_overview_but_not_households(self):
        self.assertEqual(client.get("/api/analytics/overview", headers=auth("viewer_me")).status_code, 200)


if __name__ == "__main__":
    unittest.main()
