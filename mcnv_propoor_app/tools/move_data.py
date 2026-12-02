# -*- coding: utf-8 -*-
"""Move the live data out of the code folder (recommended: outside OneDrive and git). Stop the app first.

    python tools/move_data.py "D:\\MCNV_Data" [--yes]

Copies the database (verified), evidence files and backups, then records the new folder in
data_location.txt. The originals are left untouched; delete them yourself once satisfied.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import paths  # noqa: E402
import safety  # noqa: E402
from tools.restore import counts  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("target")
    ap.add_argument("--source", default=paths.DATA_DIR)
    ap.add_argument("--yes", action="store_true")
    args = ap.parse_args()
    source, target = os.path.abspath(args.source), os.path.abspath(args.target)
    old_db, new_db = os.path.join(source, "mcnv_propoor.db"), os.path.join(target, "mcnv_propoor.db")
    if not os.path.exists(old_db):
        print("No database found in", source, file=sys.stderr)
        return 1
    if os.path.exists(new_db):
        print("The target already holds a database; refusing to overwrite it:", new_db, file=sys.stderr)
        return 1
    if any(s in target.lower() for s in ("onedrive", "dropbox", "google drive")):
        print("Warning: the target is inside a synchronised folder, which can corrupt a database in use.")
    print("From:", source, "\nTo  :", target, "\nRows:", counts(old_db))
    if not args.yes and input("Is the app stopped, and do you want to continue? Type YES: ").strip() != "YES":
        print("Cancelled.")
        return 1
    os.makedirs(target, exist_ok=True)
    safety.snapshot(old_db, new_db)
    if counts(new_db) != counts(old_db):
        os.remove(new_db)
        print("Row counts differ (was the app still running?). Nothing was changed.", file=sys.stderr)
        return 1
    media = safety.copy_new_files(os.path.join(source, "media_uploads"), os.path.join(target, "media_uploads"))
    backups = safety.copy_new_files(os.path.join(source, "backups"), os.path.join(target, "backups"))
    safety.copy_new_files(os.path.join(source, "backups", "media"), os.path.join(target, "backups", "media"))
    with open(paths.POINTER_FILE, "w", encoding="utf-8") as f:
        f.write(target)
    print(f"Done: database verified, {media} evidence files and {backups} backups copied. Recorded in {paths.POINTER_FILE}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
