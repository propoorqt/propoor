# -*- coding: utf-8 -*-
"""Checks form answers against a template and computes every calculated value on the server."""
import math
import re
from datetime import date

MAX_TEXT, MAX_TEXTAREA, MAX_ROWS, MAX_NUMBER = 500, 5000, 100, 10 ** 12


class Invalid(ValueError):
    pass


def _empty(v):
    return v is None or v == "" or v == [] or v is False


def _clean_value(spec: dict, v):
    """Returns the normalised value, or None when left blank; raises Invalid."""
    kind = spec["type"]
    if kind == "checkbox":
        if v is None:
            return None
        if not isinstance(v, bool):
            raise Invalid("type")
        return v
    if v is None or v == "" or v == []:
        return None
    if kind in ("text", "textarea"):
        if not isinstance(v, str):
            raise Invalid("type")
        v = v.strip()
        if len(v) > (MAX_TEXT if kind == "text" else MAX_TEXTAREA):
            raise Invalid("too_long")
        if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", v):
            raise Invalid("characters")
        return v or None
    if kind in ("int", "number", "money"):
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            raise Invalid("type")
        if kind == "int" and v != int(v):
            raise Invalid("type")
        if v < spec.get("min", 0) or v > spec.get("max", MAX_NUMBER):
            raise Invalid("range")
        return int(v) if v == int(v) else v
    if kind in ("date", "month"):
        pattern = r"\d{4}-\d{2}-\d{2}" if kind == "date" else r"\d{4}-\d{2}"
        if not isinstance(v, str) or not re.fullmatch(pattern, v):
            raise Invalid("date")
        try:
            date.fromisoformat(v if kind == "date" else v + "-01")
        except ValueError:
            raise Invalid("date")
        return v
    if kind == "select":
        if v not in spec["options"]:
            raise Invalid("option")
        return v
    if kind == "multiselect":
        if not isinstance(v, list) or any(x not in spec["options"] for x in v):
            raise Invalid("option")
        return [o for o in spec["options"] if o in v]
    raise Invalid("type")


def fields_of(template: dict):
    for s in template["sections"]:
        yield from s["fields"]


def _clean_table(spec: dict, rows, errors: list) -> list:
    if rows is None:
        return []
    if not isinstance(rows, list) or len(rows) > MAX_ROWS:
        errors.append(_error(spec, "rows"))
        return []
    columns = {c["id"]: c for c in spec["columns"]}
    out = []
    for n, row in enumerate(rows, start=1):
        if not isinstance(row, dict) or set(row) - set(columns):
            errors.append(_error(spec, "unknown", n))
            continue
        clean = {}
        for cid, col in columns.items():
            if "formula" in col:
                continue  # always recalculated
            try:
                value = _clean_value(col, row.get(cid))
            except Invalid as e:
                errors.append(_error(spec, str(e), n, col))
                continue
            if value is not None:
                clean[cid] = value
        if clean:
            out.append(clean)
    return out


def _error(spec, code, row=None, column=None):
    label_vi, label_en = spec["label_vi"], spec["label_en"]
    if column:
        label_vi, label_en = f"{label_vi} – {column['label_vi']}", f"{label_en} – {column['label_en']}"
    return {"field": spec["id"], "code": code, "row": row, "label_vi": label_vi, "label_en": label_en}


def validate(template: dict, data: dict, final: bool = False):
    """(clean, errors). final=True also demands every required answer (used on submission)."""
    errors, clean = [], {}
    specs = {f["id"]: f for f in fields_of(template)}
    for key in set(data) - set(specs):
        errors.append({"field": key, "code": "unknown", "row": None, "label_vi": key, "label_en": key})
    for fid, spec in specs.items():
        if spec["type"] == "computed":
            continue
        if spec["type"] == "table":
            rows = _clean_table(spec, data.get(fid), errors)
            if rows:
                clean[fid] = rows
        else:
            try:
                value = _clean_value(spec, data.get(fid))
            except Invalid as e:
                errors.append(_error(spec, str(e)))
                continue
            if value is not None:
                clean[fid] = value
        if final and spec.get("required") and _empty(clean.get(fid)):
            errors.append(_error(spec, "required"))
    return clean, errors


def _number(v):
    return v if isinstance(v, (int, float)) else 0


def _tidy(v):
    v = round(v, 2)
    return int(v) if v == int(v) else v


def compute(template: dict, values: dict) -> dict:
    """Fills calculated table columns in place and returns the calculated fields, in template order."""
    results = {}
    for spec in fields_of(template):
        if spec["type"] == "table":
            for col in spec["columns"]:
                if "formula" not in col:
                    continue
                for row in values.get(spec["id"], []):
                    args = [row.get(a) for a in col["formula"]["args"]]
                    if all(isinstance(a, (int, float)) for a in args):
                        row[col["id"]] = _tidy(math.prod(args))
        elif spec["type"] == "computed":
            formula = spec["formula"]
            if formula["op"] == "sum":
                result = sum(_number(r.get(formula["column"])) for r in values.get(formula["table"], []))
            else:
                nums = [_number(results.get(a, values.get(a))) for a in formula["args"]]
                if formula["op"] == "add":
                    result = sum(nums)
                elif formula["op"] == "sub":
                    result = nums[0] - sum(nums[1:])
                else:  # pct
                    result = nums[0] / nums[1] * 100 if nums[1] else 0
            results[spec["id"]] = _tidy(result)
    return results
