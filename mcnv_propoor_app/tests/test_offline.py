# -*- coding: utf-8 -*-
"""Server side of offline work: the download bundle and the app shell files."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_api import auth, client, new_hh  # noqa: E402


class BundleTests(unittest.TestCase):
    def test_bundle_holds_only_the_users_commune_and_is_logged(self):
        hid = new_hh(auth("mcnv_pm")).json()["id"]
        client.post("/api/forms", headers=auth("field_hp"), json={"template_code": "household_plan", "household_id": hid, "data": {}})
        b = client.get("/api/sync/bundle", headers=auth("field_hp")).json()
        self.assertEqual({h["commune_code"] for h in b["households"]}, {"HP"})
        mine = next(h for h in b["households"] if h["id"] == hid)
        self.assertEqual((mine["rounds"], mine["support_packages"], mine["version"]), ([], [], 1))
        self.assertIn(hid, [f["household_id"] for f in b["forms"]])
        self.assertTrue(b["templates"] and b["meta"]["villages"] and b["summary"]["kpis"] and b["generated_at"])
        self.assertIn(str(hid), b["media"])
        logs = client.get("/api/audit-logs?limit=5", headers=auth("locvutrung")).json()
        self.assertTrue(any(a["action"] == "OFFLINE_DOWNLOAD" and a["username"] == "field_hp" for a in logs))

    def test_viewer_cannot_download_household_data(self):
        self.assertEqual(client.get("/api/sync/bundle", headers=auth("viewer_me")).status_code, 403)


class ShellTests(unittest.TestCase):
    def test_service_worker_and_manifest_are_served_for_the_whole_app(self):
        sw = client.get("/sw.js")
        self.assertEqual(sw.status_code, 200)
        self.assertIn("javascript", sw.headers["content-type"])
        self.assertEqual(sw.headers["Cache-Control"], "no-cache")
        self.assertIn("/api/", sw.text)  # the worker explicitly leaves API answers uncached
        m = client.get("/static/manifest.webmanifest").json()
        self.assertEqual(m["start_url"], "/")

    def test_every_file_the_worker_precaches_exists(self):
        import re
        listed = re.findall(r'"(/[^"]*)"', client.get("/sw.js").text.split("const SHELL = [")[1].split("]")[0])
        self.assertGreater(len(listed), 8)
        for url in listed:
            self.assertEqual(client.get(url).status_code, 200, url)


if __name__ == "__main__":
    unittest.main()
