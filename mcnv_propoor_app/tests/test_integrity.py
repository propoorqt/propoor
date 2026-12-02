# -*- coding: utf-8 -*-
"""Record integrity: versions and conflicts, history, reversible deletion, safe retries, money, data checks."""
import os
import sys
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_api import auth, client, main, new_hh, tiny_jpeg_bytes  # noqa: E402


def pm():
    return auth("mcnv_pm")


def admin():
    return auth("locvutrung")


def detail(hid, h=None):
    return client.get(f"/api/households/{hid}", headers=h or admin()).json()


def op(headers, op_id=None):
    return {**headers, "X-Operation-Id": op_id or uuid.uuid4().hex}


ROUND = {"round_number": 1, "monitoring_date": "2026-11-10", "progress_percent": 20}


class ConflictTests(unittest.TestCase):
    def test_stale_household_edit_is_refused_and_returns_the_current_record(self):
        h = pm()
        hh = new_hh(h).json()
        self.assertEqual(hh["version"], 1)
        first = client.put(f"/api/households/{hh['id']}", headers=h, json={"phone": "0900000001", "base_version": 1})
        self.assertEqual(first.json()["version"], 2)
        second = client.put(f"/api/households/{hh['id']}", headers=h, json={"phone": "0900000002", "base_version": 1})
        self.assertEqual(second.status_code, 409, second.text)
        self.assertEqual(second.json()["detail"]["current"]["phone"], "0900000001")
        self.assertEqual(detail(hh["id"])["phone"], "0900000001")

    def test_simultaneous_edits_of_one_version_let_exactly_one_through(self):
        h = pm()
        hid = new_hh(h).json()["id"]
        with ThreadPoolExecutor(6) as ex:
            codes = list(ex.map(lambda i: client.put(f"/api/households/{hid}", headers=h,
                                                     json={"phone": f"09{i}", "base_version": 1}).status_code, range(6)))
        self.assertEqual(sorted(codes), [200] + [409] * 5)

    def test_visit_changes_do_not_create_false_household_conflicts(self):
        h = pm()
        hid = new_hh(h).json()["id"]
        client.post(f"/api/households/{hid}/rounds", headers=h, json=ROUND)
        r = client.put(f"/api/households/{hid}", headers=h, json={"phone": "1", "base_version": 1})
        self.assertEqual(r.status_code, 200, r.text)

    def test_visit_conflicts_are_detected(self):
        h = pm()
        hid = new_hh(h).json()["id"]
        self.assertEqual(client.post(f"/api/households/{hid}/rounds", headers=h, json={**ROUND, "base_version": 0}).status_code, 200)
        taken = client.post(f"/api/households/{hid}/rounds", headers=h, json={**ROUND, "base_version": 0, "progress_percent": 90})
        self.assertEqual(taken.status_code, 409)
        self.assertEqual(taken.json()["detail"]["current"]["progress_percent"], 20)
        v = detail(hid)["rounds"][0]["version"]
        ok = client.post(f"/api/households/{hid}/rounds", headers=h, json={**ROUND, "base_version": v, "progress_percent": 30})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(detail(hid)["rounds"][0]["version"], v + 1)

    def test_support_package_conflicts_are_detected(self):
        h = pm()
        hid = new_hh(h).json()["id"]
        client.post(f"/api/households/{hid}/support", headers=h, json={"funding_source": "MCNV"})
        pid = detail(hid)["support_packages"][0]["id"]
        url = f"/api/households/{hid}/support/{pid}"
        self.assertEqual(client.put(url, headers=h, json={"funding_source": "A", "base_version": 1}).status_code, 200)
        self.assertEqual(client.put(url, headers=h, json={"funding_source": "B", "base_version": 1}).status_code, 409)


class HistoryTests(unittest.TestCase):
    def test_previous_values_are_kept_and_an_admin_can_restore_them(self):
        h = pm()
        hid = new_hh(h, head_name="Tên Gốc", activity_name_vi="Hoạt động gốc").json()["id"]
        client.put(f"/api/households/{hid}", headers=h, json={"head_name": "Tên Sai", "activity_name_vi": "Sai"})
        revs = client.get(f"/api/households/{hid}/history", headers=h).json()
        rev = next(r for r in revs if r["entity"] == "household")
        self.assertEqual((rev["data"]["head_name"], rev["changed_by"]), ("Tên Gốc", "Nguyễn Văn Quản Lý"))
        url = f"/api/households/{hid}/history/{rev['id']}/restore"
        self.assertEqual(client.post(url, headers=h).status_code, 403)
        self.assertEqual(client.post(url, headers=admin()).status_code, 200)
        d = detail(hid)
        self.assertEqual((d["head_name"], d["activity_vi"]), ("Tên Gốc", "Hoạt động gốc"))
        names = [r["data"].get("head_name") for r in client.get(f"/api/households/{hid}/history", headers=h).json()]
        self.assertIn("Tên Sai", names)  # restoring is itself reversible

    def test_overwritten_visit_is_kept(self):
        h = pm()
        hid = new_hh(h).json()["id"]
        client.post(f"/api/households/{hid}/rounds", headers=h, json={**ROUND, "notes": "bản đầu"})
        client.post(f"/api/households/{hid}/rounds", headers=h, json={**ROUND, "notes": "bản sau"})
        revs = client.get(f"/api/households/{hid}/history", headers=h).json()
        self.assertIn("bản đầu", [r["data"].get("notes") for r in revs if r["entity"] == "monitoring_round"])

    def test_history_hidden_from_viewer_and_other_communes(self):
        hid = new_hh(pm()).json()["id"]  # Huong Phung
        for u in ("viewer_me", "commune_hl"):
            self.assertEqual(client.get(f"/api/households/{hid}/history", headers=auth(u)).status_code, 403, u)


class ArchiveTests(unittest.TestCase):
    def test_archive_hides_everywhere_and_can_be_undone(self):
        h, a = pm(), admin()
        hh = new_hh(h, head_name="Hộ Nhập Nhầm").json()
        url = f"/api/households/{hh['id']}/archive"
        self.assertEqual(client.post(url, headers=h, json={"reason": "trùng"}).status_code, 403)
        self.assertEqual(client.post(url, headers=a, json={"reason": "  "}).status_code, 422)
        total = client.get("/api/dashboard/summary", headers=a).json()["kpis"]["total_households"]
        self.assertEqual(client.post(url, headers=a, json={"reason": "Nhập trùng"}).status_code, 200)
        self.assertNotIn(hh["id"], [r["id"] for r in client.get("/api/households", headers=a).json()])
        self.assertEqual(client.get("/api/dashboard/summary", headers=a).json()["kpis"]["total_households"], total - 1)
        self.assertNotIn(hh["smart_id"], client.get("/api/export/households.csv", headers=a).text)
        self.assertNotIn(hh["id"], [g["household_id"] for g in client.get("/api/gis-features", headers=a).json()])
        self.assertEqual(client.get(f"/api/households/{hh['id']}", headers=h).status_code, 404)
        self.assertEqual(client.put(f"/api/households/{hh['id']}", headers=a, json={"phone": "1"}).status_code, 409)
        self.assertEqual(client.post(f"/api/households/{hh['id']}/rounds", headers=a, json=ROUND).status_code, 409)
        listed = client.get("/api/households?archived=true", headers=a).json()
        self.assertEqual([x["archive_reason"] for x in listed if x["id"] == hh["id"]], ["Nhập trùng"])
        self.assertEqual(client.get("/api/households?archived=true", headers=h).status_code, 403)
        self.assertEqual(client.post(f"/api/households/{hh['id']}/unarchive", headers=a).status_code, 200)
        self.assertIn(hh["id"], [r["id"] for r in client.get("/api/households", headers=a).json()])

    def test_archived_ids_are_never_reused(self):
        a = admin()
        first = new_hh(a).json()
        client.post(f"/api/households/{first['id']}/archive", headers=a, json={"reason": "x"})
        self.assertNotEqual(new_hh(a).json()["smart_id"], first["smart_id"])

    def test_deleted_media_and_map_features_can_be_restored(self):
        h, a = pm(), admin()
        hid = new_hh(h).json()["id"]
        mid = client.post(f"/api/households/{hid}/media", headers=h,
                          files={"file": ("a.jpg", tiny_jpeg_bytes(), "image/jpeg")}, data={"media_type": "photo"}).json()["id"]
        gid = client.post("/api/gis-features", headers=h, json={
            "household_id": hid, "feature_type": "Point", "geometry": {"type": "Point", "coordinates": [106.6, 16.7]}}).json()["id"]
        client.delete(f"/api/media/{mid}", headers=h)
        client.delete(f"/api/gis-features/{gid}", headers=h)
        self.assertNotIn(gid, [g["id"] for g in detail(hid)["gis_features"]])
        deleted = client.get(f"/api/households/{hid}/deleted", headers=a).json()
        self.assertEqual(([m["id"] for m in deleted["media"]], [g["id"] for g in deleted["gis_features"]]), ([mid], [gid]))
        self.assertEqual(client.post(f"/api/media/{mid}/restore", headers=h).status_code, 403)
        self.assertEqual(client.post(f"/api/media/{mid}/restore", headers=a).status_code, 200)
        self.assertEqual(client.post(f"/api/gis-features/{gid}/restore", headers=a).status_code, 200)
        self.assertEqual(client.get(f"/api/media/{mid}/file", headers=h).status_code, 200)
        self.assertIn(gid, [g["id"] for g in detail(hid)["gis_features"]])


class RetryTests(unittest.TestCase):
    def test_replaying_a_create_returns_the_same_household(self):
        h = op(pm())
        a = new_hh(h, head_name="Gửi Lại").json()
        b = new_hh(h, head_name="Gửi Lại").json()
        self.assertEqual(a["id"], b["id"])
        self.assertEqual(sum(r["head_name"] == "Gửi Lại" for r in client.get("/api/households", headers=pm()).json()), 1)

    def test_replays_of_updates_visits_support_media_and_map_do_not_repeat(self):
        base = pm()
        hid = new_hh(base).json()["id"]
        h = op(base)
        for _ in range(2):  # a stale base_version on the retry must not be reported as a conflict
            self.assertEqual(client.put(f"/api/households/{hid}", headers=h, json={"phone": "5", "base_version": 1}).status_code, 200)
        h = op(base)
        for _ in range(2):
            self.assertEqual(client.post(f"/api/households/{hid}/rounds", headers=h, json={**ROUND, "base_version": 0}).status_code, 200)
        h = op(base)
        for _ in range(2):
            self.assertEqual(client.post(f"/api/households/{hid}/support", headers=h, json={"funding_source": "MCNV"}).status_code, 200)
        h = op(base)
        ids = {client.post(f"/api/households/{hid}/media", headers=h, files={"file": ("a.jpg", tiny_jpeg_bytes(), "image/jpeg")},
                           data={"media_type": "photo"}).json()["id"] for _ in range(2)}
        h = op(base)
        gids = {client.post("/api/gis-features", headers=h, json={"household_id": hid, "feature_type": "Point",
                "geometry": {"type": "Point", "coordinates": [106.6, 16.7]}}).json()["id"] for _ in range(2)}
        d = detail(hid)
        self.assertEqual((len(d["support_packages"]), len(d["rounds"]), len(ids), len(gids)), (1, 1, 1, 1))

    def test_an_operation_id_belongs_to_one_user(self):
        op_id = uuid.uuid4().hex
        new_hh(op(pm(), op_id))
        self.assertEqual(new_hh(op(admin(), op_id)).status_code, 409)


class MoneyTests(unittest.TestCase):
    def test_budget_is_not_invented_and_delivered_comes_from_packages(self):
        h = pm()
        before = client.get("/api/dashboard/summary", headers=h).json()["kpis"]["total_delivered_m"]
        hh = new_hh(h).json()
        self.assertEqual((hh["support_amount_vnd"], hh["delivered_vnd"]), (0, 0))
        r = client.post(f"/api/households/{hh['id']}/support", headers=h, json={
            "funding_source": "MCNV", "support_cash_vnd": 2000000, "support_inkind_value_vnd": 1000000, "counterpart_vnd": 400000})
        self.assertEqual((r.json()["delivered_vnd"], r.json()["counterpart_total_vnd"]), (3000000, 400000))
        data = client.get("/api/dashboard/summary", headers=h).json()
        self.assertAlmostEqual(data["kpis"]["total_delivered_m"], before + 3.0, places=1)
        self.assertTrue(all("delivered_m" in v for v in data["charts"]["village_stats"]))


class DataQualityTests(unittest.TestCase):
    def codes(self, hid, user="mcnv_pm"):
        data = client.get("/api/data-quality", headers=auth(user)).json()
        return set(next((i["codes"] for i in data["items"] if i["id"] == hid), []))

    def test_suspect_records_are_listed(self):
        h = pm()
        male = new_hh(h, beneficiary_woman_name="Nguyễn Văn Nam", lat=None, lng=None).json()["id"]
        self.assertTrue({"woman_name_suspect", "no_gps", "unverified", "no_budget"} <= self.codes(male))
        woman = new_hh(h, head_name="Lê Thị Thử", beneficiary_woman_name="Lê Thị Thử").json()["id"]
        self.assertIn("woman_headed_suspect", self.codes(woman))
        twin = new_hh(h, head_name="Trùng Tên Thử").json()["id"]
        new_hh(h, head_name="Trùng Tên Thử")
        self.assertIn("duplicate_name", self.codes(twin))
        client.put(f"/api/households/{twin}", headers=h, json={"support_amount_vnd": 100})
        client.post(f"/api/households/{twin}/support", headers=h, json={"funding_source": "MCNV", "support_cash_vnd": 200})
        self.assertIn("over_budget", self.codes(twin))

    def test_a_woman_whose_given_name_is_van_is_not_flagged(self):
        hid = new_hh(pm(), beneficiary_woman_name="Lê Thị Văn").json()["id"]
        self.assertNotIn("woman_name_suspect", self.codes(hid))

    def test_data_check_respects_roles_and_scope(self):
        self.assertEqual(client.get("/api/data-quality", headers=auth("viewer_me")).status_code, 403)
        data = client.get("/api/data-quality", headers=auth("field_hp")).json()
        self.assertTrue(all(i["commune_code"] == "HP" for i in data["items"]))


if __name__ == "__main__":
    unittest.main()
