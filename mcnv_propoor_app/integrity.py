# -*- coding: utf-8 -*-
"""Three rules that protect records people type:
  * every edit moves a record to its next version, and an edit based on an older version is refused;
  * the state before each change is kept (record_revisions);
  * a write a device may retry carries an operation id stored in the same transaction."""
import json
import re
from datetime import date, datetime
from typing import Callable, Optional

from fastapi import Header, HTTPException
from sqlalchemy import DateTime, update
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import set_committed_value

from models import ClientOperation, RecordRevision, User


def row_dict(obj) -> dict:
    out = {}
    for c in obj.__table__.columns:
        v = getattr(obj, c.name)
        out[c.name] = v.isoformat() if isinstance(v, (date, datetime)) else v
    return out


def snapshot(db: Session, user: User, entity: str, obj, action: str = "update",
             household_id: Optional[int] = None, extra: Optional[dict] = None):
    """Call before changing obj."""
    data = row_dict(obj)
    data.update(extra or {})
    db.add(RecordRevision(entity=entity, entity_id=obj.id, household_id=household_id,
                          version=data.get("version") or 1, action=action,
                          data_json=json.dumps(data, ensure_ascii=False), changed_by=user.id))


def apply_snapshot(obj, data: dict, skip: set):
    for c in obj.__table__.columns:
        if c.name in skip or c.name not in data:
            continue
        v = data[c.name]
        if v and isinstance(c.type, DateTime):
            v = datetime.fromisoformat(v)
        setattr(obj, c.name, v)


def conflict(current: dict) -> HTTPException:
    return HTTPException(status_code=409, detail={
        "code": "conflict",
        "message": "Bản ghi đã được người khác thay đổi / The record was changed by someone else",
        "current": current,
    })


def claim(db: Session, obj, base_version: Optional[int], current: Callable[[], dict]):
    """Atomically moves obj to its next version; raises 409 when someone else saved first.
    base_version None (older clients) accepts the version just read."""
    expected = obj.version if base_version is None else base_version
    model = type(obj)
    done = db.execute(update(model).where(model.id == obj.id, model.version == expected)
                      .values(version=expected + 1).execution_options(synchronize_session=False)).rowcount
    if done != 1:
        db.rollback()
        raise conflict(current())
    set_committed_value(obj, "version", expected + 1)


def operation_id(x_operation_id: Optional[str] = Header(None, alias="X-Operation-Id")) -> Optional[str]:
    if x_operation_id and not re.fullmatch(r"[A-Za-z0-9-]{8,64}", x_operation_id):
        raise HTTPException(status_code=400, detail="Invalid X-Operation-Id")
    return x_operation_id


def replayed(db: Session, user: User, op_id: Optional[str], kind: str) -> Optional[int]:
    """Id of the record this operation already produced, or None if it has not run."""
    row = db.get(ClientOperation, op_id) if op_id else None
    if row is None:
        return None
    if row.user_id != user.id or row.kind != kind:
        raise HTTPException(status_code=409, detail="Operation id already used")
    return row.ref_id


def remember(db: Session, user: User, op_id: Optional[str], kind: str, ref_id: int):
    if op_id:
        db.add(ClientOperation(op_id=op_id, user_id=user.id, kind=kind, ref_id=ref_id))
