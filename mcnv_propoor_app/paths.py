# -*- coding: utf-8 -*-
"""Where the data lives. A single pointer file (written by tools/move_data.py) moves the database,
evidence files and backups out of the code folder, so every way of starting the app agrees."""
import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
POINTER_FILE = os.getenv("MCNV_POINTER_FILE", os.path.join(BASE_DIR, "data_location.txt"))


def resolve_data_dir(pointer: str = POINTER_FILE) -> str:
    """Folder holding mcnv_propoor.db. Refuses to continue when a recorded folder is gone (unplugged
    drive, renamed folder): silently starting on an empty database would look like data loss and
    split the records between two files."""
    if not os.path.exists(pointer):
        return BASE_DIR
    with open(pointer, encoding="utf-8") as f:
        folder = f.read().strip()
    if not folder:
        return BASE_DIR
    if not os.path.exists(os.path.join(folder, "mcnv_propoor.db")):
        raise RuntimeError(f"Data folder recorded in {pointer} has no database: {folder}. "
                           "Reconnect the drive or correct the file; the app will not create an empty database.")
    return folder


DATA_DIR = resolve_data_dir()
