# -*- coding: utf-8 -*-
"""Restore the database (and evidence files) from a backup. Stop the app first.

    python tools/restore.py <backups/mcnv_...db  or  downloaded backup .zip> [--yes]

The database being replaced is renamed, never deleted, and existing evidence files are kept.
"""
import argparse
import os
import shutil
import sqlite3
import sys
import tempfile
import zipfile
from contextlib import closing
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import paths  # noqa: E402
import safety  # noqa: E402


def target_database() -> str:
    url = os.getenv("DATABASE_URL", "")
    return os.path.abspath(url[len("sqlite:///"):]) if url.startswith("sqlite:///") else os.path.join(paths.DATA_DIR, "mcnv_propoor.db")


def counts(path: str) -> dict:
    with closing(sqlite3.connect(f"file:{path}?mode=ro", uri=True)) as con:
        names = [n for (n,) in con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        return {n: con.execute(f'SELECT COUNT(*) FROM "{n}"').fetchone()[0] for n in names}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("source")
    ap.add_argument("--yes", action="store_true", help="do not ask for confirmation")
    args = ap.parse_args()
    live = target_database()
    media = os.getenv("MEDIA_DIR", os.path.join(paths.DATA_DIR, "media_uploads"))

    with tempfile.TemporaryDirectory() as work:
        source, source_media = os.path.abspath(args.source), None
        if zipfile.is_zipfile(source):
            with zipfile.ZipFile(source) as z:
                work_real = os.path.realpath(work)
                members = []
                for n in z.namelist():
                    if n.endswith("/"):
                        continue
                    if n == "mcnv_propoor.db" or n.startswith("media_uploads/"):
                        target_p = os.path.realpath(os.path.join(work_real, n))
                        if target_p.startswith(work_real + os.sep):
                            members.append(n)
                z.extractall(work, members)
            source, source_media = os.path.join(work, "mcnv_propoor.db"), os.path.join(work, "media_uploads")
        else:
            source_media = os.path.join(os.path.dirname(source), "media")
        if not os.path.exists(source) or not safety.verify_database(source):
            print("The backup is missing or damaged. Nothing was changed.", file=sys.stderr)
            return 1
        print("Restore from :", args.source, counts(source))
        print("Replace      :", live, counts(live) if os.path.exists(live) else "(none)")
        if not args.yes and input("Is the app stopped, and do you want to continue? Type YES: ").strip() != "YES":
            print("Cancelled. Nothing was changed.")
            return 1
        staged = live + ".restoring"
        safety.snapshot(source, staged)
        kept = None
        if os.path.exists(live):
            kept = f"{live}.before-restore-{datetime.now():%Y%m%d-%H%M%S}"
            try:
                os.rename(live, kept)
            except PermissionError:
                os.remove(staged)
                print("The database is in use. Stop the app and run this again. Nothing was changed.", file=sys.stderr)
                return 1
        os.replace(staged, live)
        added = safety.copy_new_files(source_media, media)
    print(f"Restored. Previous database kept as: {kept or '-'}; evidence files added: {added}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
