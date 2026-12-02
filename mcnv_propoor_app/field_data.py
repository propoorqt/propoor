# -*- coding: utf-8 -*-
"""Livelihood model groups, and a loader for the field intake rows.

The intake rows hold personal and sensitive information about beneficiaries, so they are NOT part of
the source code: they live in private_data/field_households.json (ignored by git), or wherever
MCNV_FIELD_DATA points. Without the file nothing is imported; an existing database is unaffected.
Each row keeps 'import_ref' (source sheet + number) so the importer stays idempotent.

MODEL_GROUPS is the source workbook's own "Danh muc nhom mo hinh" list; new groups can still be typed.
"""
import json
import os

MODEL_GROUPS = ['Trồng cà phê', 'Trồng keo/tràm', 'Trồng lạc', 'Vườn rau', 'Nấm', 'Nuôi bò', 'Nuôi lợn', 'Nuôi dê', 'Nuôi gà', 'Nuôi gia cầm khác', 'Nuôi cá', 'Mô hình kết hợp', 'Kinh doanh nhỏ', 'Dịch vụ xay xát', 'Dịch vụ làm đẹp', 'Khác']

FIELD_DATA_PATH = os.getenv(
    "MCNV_FIELD_DATA", os.path.join(os.path.dirname(os.path.abspath(__file__)), "private_data", "field_households.json"))


def load_field_households(path: str = FIELD_DATA_PATH) -> list:
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f)


FIELD_HOUSEHOLDS = load_field_households()
