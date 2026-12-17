# -*- coding: utf-8 -*-
"""Verified backups. A backup is an online SQLite snapshot that must pass integrity_check before it
gets its final name, plus a copy of every evidence file not yet saved (they never change once
written). Nothing in the media backup is ever deleted."""
import logging
import os
import re
import shutil
import sqlite3
import threading
import time
from contextlib import closing
from datetime import datetime, timedelta

log = logging.getLogger("mcnv.safety")
_NAME = re.compile(r"^mcnv_(\d{8}-\d{6})_([a-z-]+)(?:_\d+)?\.db$")
KEEP_ALL_DAYS = 14
KEEP_MONTHLY_DAYS = 365
_LOCK = threading.Lock()


class BackupError(RuntimeError):
    pass


def sqlite_path(engine):
    if engine.url.get_backend_name() != "sqlite" or not engine.url.database:
        return None
    return os.path.abspath(engine.url.database)


def default_backup_dir(db_path: str) -> str:
    return os.getenv("MCNV_BACKUP_DIR") or os.path.join(os.path.dirname(db_path), "backups")


def verify_database(path: str) -> bool:
    try:
        with closing(sqlite3.connect(f"file:{path}?mode=ro", uri=True)) as con:
            return con.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    except sqlite3.Error:
        return False


def snapshot(source: str, target: str):
    """Consistent copy even while the app is writing; raises unless the copy verifies."""
    partial = target + ".part"
    try:
        with closing(sqlite3.connect(source)) as src, closing(sqlite3.connect(partial)) as dst:
            src.backup(dst)
            # Convert snapshot to standalone DELETE journal mode so a single .db file
            # is always self-contained and passes read-only integrity_check without -wal/-shm.
            dst.execute("PRAGMA journal_mode=DELETE")
            dst.commit()
        if not verify_database(partial):
            raise BackupError(f"Snapshot of {source} failed the integrity check")
        os.replace(partial, target)
    finally:
        for suffix in ("", "-wal", "-shm"):
            p = partial + suffix
            if os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass


def copy_new_files(source: str, target: str) -> int:
    """Recursively copies files missing from (or differing in size in) target. Never deletes."""
    if not source or not os.path.isdir(source):
        return 0
    os.makedirs(target, exist_ok=True)
    copied = 0
    for dirpath, dirnames, filenames in os.walk(source):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        rel_dir = os.path.relpath(dirpath, source)
        dst_dir = target if rel_dir == "." else os.path.join(target, rel_dir)
        os.makedirs(dst_dir, exist_ok=True)
        for name in sorted(filenames):
            if name.endswith(".part"):
                continue
            src = os.path.join(dirpath, name)
            dst = os.path.join(dst_dir, name)
            if not os.path.isfile(src) or (os.path.exists(dst) and os.path.getsize(dst) == os.path.getsize(src)):
                continue
            shutil.copy2(src, dst + ".part")
            os.replace(dst + ".part", dst)
            copied += 1
    return copied


def list_backups(folder: str) -> list:
    if not os.path.isdir(folder):
        return []
    out = []
    for name in os.listdir(folder):
        m = _NAME.match(name)
        if m:
            when = datetime.strptime(m.group(1), "%Y%m%d-%H%M%S")
            out.append({"name": name, "created": when, "reason": m.group(2),
                        "size": os.path.getsize(os.path.join(folder, name))})
    return sorted(out, key=lambda b: (b["created"], b["name"]), reverse=True)


def prune(folder: str, now: datetime = None):
    """Keeps every backup of the last 14 days, then the first of each month for a year, every
    pre-migration snapshot of that year, and always the newest one."""
    now = now or datetime.utcnow()
    items = list_backups(folder)
    keep = {items[0]["name"]} if items else set()
    monthly = {}
    for b in sorted(items, key=lambda b: b["created"]):
        age = now - b["created"]
        if age <= timedelta(days=KEEP_ALL_DAYS):
            keep.add(b["name"])
        elif age <= timedelta(days=KEEP_MONTHLY_DAYS):
            monthly.setdefault((b["created"].year, b["created"].month), b["name"])
            if b["reason"] == "pre-migration":
                keep.add(b["name"])
    keep |= set(monthly.values())
    for b in items:
        if b["name"] not in keep:
            os.remove(os.path.join(folder, b["name"]))


def create_backup(engine, reason: str, media_dir: str = None, folder: str = None) -> dict:
    source = sqlite_path(engine)
    if not source or not os.path.exists(source):
        raise BackupError("Backups from the app support an existing SQLite database only")
    folder = folder or default_backup_dir(source)
    with _LOCK:
        os.makedirs(folder, exist_ok=True)
        stamp = datetime.utcnow().strftime("%Y%m%d-%H%M%S")
        name, n = f"mcnv_{stamp}_{reason}.db", 1
        while os.path.exists(os.path.join(folder, name)):
            n += 1
            name = f"mcnv_{stamp}_{reason}_{n}.db"
        snapshot(source, os.path.join(folder, name))
        media_copied = copy_new_files(media_dir, os.path.join(folder, "media")) if media_dir else 0
        prune(folder)
    return {"name": name, "folder": folder, "reason": reason, "media_copied": media_copied,
            "size": os.path.getsize(os.path.join(folder, name))}


def backup_before_migration(engine, pending: list, media_dir: str = None, folder: str = None):
    """Called before any schema change on an existing database. Failure stops the startup."""
    source = sqlite_path(engine)
    if not pending or not source or not os.path.exists(source):
        return None
    made = create_backup(engine, "pre-migration", media_dir, folder)
    log.warning("Schema change pending (%s): verified backup written to %s", ", ".join(pending), made["name"])
    return made


def start_daily_backups(engine, media_dir: str):
    if os.getenv("MCNV_AUTO_BACKUP", "1") == "0" or not sqlite_path(engine):
        return

    def loop():
        while True:
            try:
                items = list_backups(default_backup_dir(sqlite_path(engine)))
                if not items or datetime.utcnow() - items[0]["created"] > timedelta(hours=20):
                    create_backup(engine, "auto", media_dir)
            except Exception:  # keep the app running; the safety screen shows the stale date
                log.exception("Automatic backup failed")
            time.sleep(3600)

    threading.Thread(target=loop, name="mcnv-backup", daemon=True).start()
