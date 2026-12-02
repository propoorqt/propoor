# -*- coding: utf-8 -*-
"""Storage safety: durability settings, verified backups, pre-migration snapshot, restore and move tools."""
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_api import auth, client, main, new_hh, tiny_jpeg_bytes  # noqa: E402

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def make_db(path, rows=2):
    with closing(sqlite3.connect(path)) as con:
        con.execute("CREATE TABLE households (id INTEGER PRIMARY KEY, smart_id TEXT)")
        con.executemany("INSERT INTO households (smart_id) VALUES (?)", [(f"X-{i}",) for i in range(rows)])
        con.commit()


def count(path):
    with closing(sqlite3.connect(path)) as con:
        return con.execute("SELECT COUNT(*) FROM households").fetchone()[0]


def run_tool(script, *args, **env):
    return subprocess.run([sys.executable, os.path.join(APP, "tools", script), *args], capture_output=True, text=True,
                          encoding="utf-8", env={**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONDONTWRITEBYTECODE": "1", **env})


class DurabilityTests(unittest.TestCase):
    def test_database_enforces_foreign_keys_and_full_sync(self):
        from sqlalchemy import text
        with main.engine.connect() as c:
            self.assertEqual(c.execute(text("PRAGMA foreign_keys")).scalar(), 1)
            self.assertEqual(c.execute(text("PRAGMA synchronous")).scalar(), 2)


class BackupTests(unittest.TestCase):
    def test_manual_backup_is_verified_listed_and_copies_media(self):
        h = auth("locvutrung")
        hid = new_hh(h).json()["id"]
        client.post(f"/api/households/{hid}/media", headers=h,
                    files={"file": ("a.jpg", tiny_jpeg_bytes(), "image/jpeg")}, data={"media_type": "photo"})
        r = client.post("/api/admin/backups", headers=h)
        self.assertEqual(r.status_code, 200, r.text)
        status = client.get("/api/admin/safety", headers=h).json()
        self.assertIn(r.json()["name"], [b["name"] for b in status["backups"]])
        folder = status["backup_dir"]
        self.assertTrue(main.safety.verify_database(os.path.join(folder, r.json()["name"])))
        self.assertEqual(sorted(os.listdir(os.path.join(folder, "media"))), sorted(os.listdir(main.media_store.UPLOAD_DIR)))

    def test_safety_screen_and_backups_are_admin_only(self):
        for u in ("mcnv_pm", "field_hp", "viewer_me"):
            self.assertEqual(client.get("/api/admin/safety", headers=auth(u)).status_code, 403, u)
            self.assertEqual(client.post("/api/admin/backups", headers=auth(u)).status_code, 403, u)

    def test_damaged_file_does_not_pass_verification(self):
        path = os.path.join(tempfile.mkdtemp(), "broken.db")
        with open(path, "wb") as f:
            f.write(b"SQLite format 3\x00" + os.urandom(4096))
        self.assertFalse(main.safety.verify_database(path))

    def test_old_database_is_backed_up_before_any_schema_change(self):
        from sqlalchemy import create_engine
        folder = tempfile.mkdtemp()
        path = os.path.join(folder, "old.db")
        make_db(path)
        engine = create_engine(f"sqlite:///{path}")
        try:
            made = main.safety.backup_before_migration(engine, ["households.version"], os.path.join(folder, "media"),
                                                       os.path.join(folder, "backups"))
            self.assertIsNotNone(made)
            self.assertEqual(count(os.path.join(folder, "backups", made["name"])), 2)
            self.assertIsNone(main.safety.backup_before_migration(engine, [], None, os.path.join(folder, "backups")))
        finally:
            engine.dispose()

    def test_retention_keeps_recent_days_and_one_per_month(self):
        folder = tempfile.mkdtemp()
        now = datetime(2026, 11, 27, 12, 0)
        ages = {1: True, 13: True, 40: True, 41: False, 800: False}  # age in days -> kept
        names = {}
        for age in ages:
            when = now - timedelta(days=age)
            names[age] = f"mcnv_{when:%Y%m%d-%H%M%S}_auto.db"
            open(os.path.join(folder, names[age]), "w").close()
        main.safety.prune(folder, now)
        # day 40 and 41 are both in October: only the earliest of the month (41 days old) survives
        expected = {1: True, 13: True, 40: False, 41: True, 800: False}
        self.assertEqual({a: os.path.exists(os.path.join(folder, n)) for a, n in names.items()}, expected)


class ToolTests(unittest.TestCase):
    def test_restore_keeps_the_replaced_database(self):
        folder = tempfile.mkdtemp()
        live, snap = os.path.join(folder, "mcnv_propoor.db"), os.path.join(folder, "snap.db")
        make_db(live, rows=1)
        make_db(snap, rows=5)
        r = run_tool("restore.py", snap, "--yes", DATABASE_URL=f"sqlite:///{live}", MEDIA_DIR=os.path.join(folder, "media"))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(count(live), 5)
        kept = [n for n in os.listdir(folder) if n.startswith("mcnv_propoor.db.before-restore-")]
        self.assertEqual(count(os.path.join(folder, kept[0])), 1)

    def test_restore_refuses_a_damaged_source(self):
        folder = tempfile.mkdtemp()
        live, bad = os.path.join(folder, "mcnv_propoor.db"), os.path.join(folder, "bad.db")
        make_db(live, rows=1)
        with open(bad, "wb") as f:
            f.write(b"not a database")
        r = run_tool("restore.py", bad, "--yes", DATABASE_URL=f"sqlite:///{live}", MEDIA_DIR=os.path.join(folder, "media"))
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(count(live), 1)

    def test_move_data_copies_verifies_and_leaves_the_original(self):
        source, target = tempfile.mkdtemp(), os.path.join(tempfile.mkdtemp(), "data")
        make_db(os.path.join(source, "mcnv_propoor.db"), rows=3)
        pointer = os.path.join(source, "data_location.txt")
        r = run_tool("move_data.py", target, "--source", source, "--yes", MCNV_POINTER_FILE=pointer)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(count(os.path.join(target, "mcnv_propoor.db")), 3)
        self.assertEqual(count(os.path.join(source, "mcnv_propoor.db")), 3)
        with open(pointer, encoding="utf-8") as f:
            self.assertEqual(os.path.normcase(f.read().strip()), os.path.normcase(os.path.abspath(target)))

    def test_app_refuses_to_start_on_a_missing_data_folder(self):
        import paths
        pointer = os.path.join(tempfile.mkdtemp(), "data_location.txt")
        with open(pointer, "w", encoding="utf-8") as f:
            f.write(os.path.join(tempfile.gettempdir(), "mcnv_does_not_exist_123"))
        with self.assertRaises(RuntimeError):
            paths.resolve_data_dir(pointer)


if __name__ == "__main__":
    unittest.main()
