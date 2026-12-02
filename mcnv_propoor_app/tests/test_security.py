# -*- coding: utf-8 -*-
"""Account, browser and privacy protections."""
import os
import re
import sys
import unittest
from contextlib import contextmanager

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_api import PW, auth, client  # noqa: E402

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STRONG = "Rung-keo-2026!"


@contextmanager
def env(**values):
    old = {k: os.environ.get(k) for k in values}
    try:
        for k, v in values.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        yield
    finally:
        for k, v in old.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)


def create_user(username, password):
    return client.post("/api/users", headers=auth("locvutrung"), json={
        "username": username, "password": password, "full_name": username, "role_code": "field_officer", "assigned_commune": "HP"})


class PasswordTests(unittest.TestCase):
    def test_default_password_must_be_changed_before_anything_else(self):
        create_user("still_default", PW)
        with env(MCNV_ALLOW_DEFAULT_PASSWORD=None):
            r = client.post("/api/auth/login", json={"username": "still_default", "password": PW})
            self.assertTrue(r.json()["user"]["must_change_password"])
            h = {"Authorization": "Bearer " + r.json()["token"]}
            blocked = client.get("/api/households", headers=h)
            self.assertEqual((blocked.status_code, blocked.json()["detail"]), (403, "password_change_required"))
            self.assertEqual(client.get("/api/auth/me", headers=h).status_code, 200)
            for bad in (PW, "ngan", "still_default"):
                code = client.post("/api/auth/change-password", headers=h,
                                   json={"current_password": PW, "new_password": bad}).status_code
                self.assertIn(code, (400, 422), bad)
            ok = client.post("/api/auth/change-password", headers=h, json={"current_password": PW, "new_password": STRONG})
            self.assertEqual(ok.status_code, 200, ok.text)
            self.assertEqual(client.get("/api/households", headers=h).status_code, 200)

    def test_password_set_by_an_admin_is_temporary(self):
        self.assertEqual(create_user("temp_user", "Tam-thoi-123").status_code, 200)
        with env(MCNV_ALLOW_DEFAULT_PASSWORD=None):
            r = client.post("/api/auth/login", json={"username": "temp_user", "password": "Tam-thoi-123"})
            self.assertTrue(r.json()["user"]["must_change_password"])

    def test_weak_passwords_cannot_be_assigned(self):
        h = auth("locvutrung")
        self.assertEqual(client.post("/api/users", headers=h, json={
            "username": "weakling", "password": "1234567", "full_name": "x", "role_code": "viewer"}).status_code, 422)
        with env(MCNV_ALLOW_DEFAULT_PASSWORD=None):
            for pw in (PW, "weakling2"):
                r = client.post("/api/users", headers=h, json={
                    "username": "weakling2", "password": pw, "full_name": "x", "role_code": "viewer"})
                self.assertEqual(r.status_code, 400, pw)

    def test_verify_password_confirms_without_signing_in(self):
        h = auth("mcnv_pm")
        self.assertEqual(client.post("/api/auth/verify-password", headers=h, json={"password": PW}).status_code, 200)
        self.assertEqual(client.post("/api/auth/verify-password", headers=h, json={"password": "x"}).status_code, 400)


class BrowserProtectionTests(unittest.TestCase):
    def test_demo_accounts_are_advertised_only_in_demo_mode(self):
        with env(MCNV_DEMO=None):
            self.assertFalse(client.get("/api/public-config").json()["demo"])
        with env(MCNV_DEMO="1"):
            self.assertTrue(client.get("/api/public-config").json()["demo"])
        with open(os.path.join(APP, "static", "login.html"), encoding="utf-8") as f:
            self.assertRegex(f.read(), r'class="demo-box"[^>]*hidden')

    def test_pages_only_run_local_code_and_personal_data_is_not_cached(self):
        csp = client.get("/").headers["Content-Security-Policy"]
        self.assertIn("connect-src 'self';", csp)
        self.assertIn("object-src 'none'", csp)
        self.assertNotIn("unpkg", csp)
        self.assertEqual(client.get("/api/households", headers=auth("mcnv_pm")).headers["Cache-Control"], "no-store")
        self.assertEqual(client.get("/docs").status_code, 404)
        self.assertEqual(client.get("/openapi.json").status_code, 404)

    def test_libraries_are_served_by_the_app_itself(self):
        with open(os.path.join(APP, "static", "index.html"), encoding="utf-8") as f:
            page = f.read()
        self.assertEqual(re.findall(r'(?:src|href)="https?://[^"]+"', page), [])
        for ref in re.findall(r'(?:src|href)="(/static/[^"]+)"', page):
            self.assertEqual(client.get(ref).status_code, 200, ref)


class PrivacyTests(unittest.TestCase):
    def test_source_code_contains_no_beneficiary_names(self):
        for name in ("field_data.py", "seed_data.py"):
            with open(os.path.join(APP, name), encoding="utf-8") as f:
                self.assertNotRegex(f.read(), r"Hồ (Văn|Thị|thị|Ka|Vi) ", name)

    def test_private_data_and_backups_are_not_committed(self):
        with open(os.path.join(APP, ".gitignore"), encoding="utf-8") as f:
            ignored = f.read()
        for entry in ("private_data/", "backups/", "media_uploads/", "data_location.txt", "*.db"):
            self.assertIn(entry, ignored)


if __name__ == "__main__":
    unittest.main()
