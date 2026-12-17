# -*- coding: utf-8 -*-
"""Planning forms: draft -> submitted -> approved (or returned for changes). Every saved state is
kept, approved forms are locked, and nothing is erased (administrators can archive)."""
import io
import json
from datetime import datetime, timedelta
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy.orm import Session

from auth import audit, check_scope, get_current_user, perms_of, require, scope_commune
from database import get_db
from form_engine import compute, validate
from form_export import build_docx, build_forms_workbook
from form_templates import OPTION_EN, TEMPLATES
from integrity import claim, operation_id, remember, replayed, snapshot
from models import FormSubmission, Household, RecordRevision, User, Village

router = APIRouter()
EDITABLE = ("draft", "returned")
VN_OFFSET = timedelta(hours=7)


class FormCreate(BaseModel):
    template_code: str
    household_id: Optional[int] = None
    village_code: Optional[str] = None
    data: dict = Field(default_factory=dict)


class FormUpdate(BaseModel):
    data: dict
    base_version: int


class FormAction(BaseModel):
    base_version: int
    note: str = Field("", max_length=1000)


class FormArchive(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


def _local(dt):
    return (dt + VN_OFFSET).strftime("%Y-%m-%d %H:%M") if dt else None


def _bad(errors):
    return HTTPException(status_code=400, detail={"code": "invalid_form", "errors": errors,
                                                  "message": "Phiếu còn thiếu hoặc sai thông tin / The form is incomplete or invalid"})


def form_dict(db: Session, form: FormSubmission, full: bool = True, names: Optional[dict] = None) -> dict:
    hh = db.get(Household, form.household_id) if form.household_id else None
    village = db.get(Village, form.village_id)
    if names is None:
        ids = {i for i in (form.created_by, form.updated_by, form.reviewed_by) if i}
        names = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(ids)).all()} if ids else {}
    out = {
        "id": form.id, "version": form.version, "template_code": form.template_code, "template_version": form.template_version,
        "title": form.title, "status": form.status, "household_id": form.household_id,
        "smart_id": hh.smart_id if hh else "", "head_name": hh.head_name if hh else "",
        "village_code": village.code, "village_vi": village.name_vi, "village_en": village.name_en,
        "commune_code": village.commune.code,
        "created_by": names.get(form.created_by, ""), "updated_by": names.get(form.updated_by, ""),
        "updated_at": _local(form.updated_at), "submitted_at": _local(form.submitted_at),
        "reviewed_by": names.get(form.reviewed_by, ""), "reviewed_at": _local(form.reviewed_at),
        "review_note": form.review_note or "", "archived_at": _local(form.archived_at), "archive_reason": form.archive_reason or "",
    }
    if full:
        stored = json.loads(form.data_json)
        out["data"], out["computed"] = stored["values"], stored["computed"]
    return out


def _accessible(db: Session, user: User, form_id: int) -> FormSubmission:
    require(user, "view")
    form = db.get(FormSubmission, form_id)
    if not form or (form.archived_at and "delete" not in perms_of(user)):
        raise HTTPException(status_code=404, detail="Form not found")
    sc = scope_commune(user)
    if sc and db.get(Village, form.village_id).commune.code != sc:
        raise HTTPException(status_code=403, detail="Form is outside your assigned commune")
    return form


def _store(template: dict, data: dict, final: bool = False) -> tuple:
    values, errors = validate(template, data, final)
    if errors:
        raise _bad(errors)
    computed_values = compute(template, values)
    title = str(values.get(template["title_field"]) or "")[:200]
    return json.dumps({"values": values, "computed": computed_values}, ensure_ascii=False), title


def _visible_forms(db: Session, user: User, household_id=None, template=None, status=None, archived=False) -> list:
    q = db.query(FormSubmission).join(Village, FormSubmission.village_id == Village.id)
    q = q.filter(FormSubmission.archived_at.isnot(None) if archived else FormSubmission.archived_at.is_(None))
    if household_id:
        q = q.filter(FormSubmission.household_id == household_id)
    if template:
        q = q.filter(FormSubmission.template_code == template)
    if status:
        q = q.filter(FormSubmission.status == status)
    forms = q.order_by(FormSubmission.updated_at.desc(), FormSubmission.id.desc()).all()
    sc = scope_commune(user)
    return [f for f in forms if not sc or db.get(Village, f.village_id).commune.code == sc]


@router.get("/api/form-templates")
def list_templates(user: User = Depends(get_current_user)):
    require(user, "view")
    return [{**t, "option_en": OPTION_EN} for t in TEMPLATES.values()]


@router.get("/api/forms")
def list_forms(household_id: Optional[int] = None, template: Optional[str] = None, status: Optional[str] = None,
               archived: bool = False, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "delete" if archived else "view")
    names = {u.id: u.full_name for u in db.query(User).all()}
    return [form_dict(db, f, False, names) for f in _visible_forms(db, user, household_id, template, status, archived)]


@router.post("/api/forms")
def create_form(req: FormCreate, op_id: Optional[str] = Depends(operation_id),
                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "edit")
    done = replayed(db, user, op_id, "form.create")
    if done:
        return form_dict(db, _accessible(db, user, done))
    template = TEMPLATES.get(req.template_code)
    if not template:
        raise HTTPException(status_code=400, detail="Unknown form template")
    household = None
    if req.household_id:
        household = db.get(Household, req.household_id)
        if not household:
            raise HTTPException(status_code=404, detail="Household not found")
        check_scope(user, household)
        if household.archived_at:
            raise HTTPException(status_code=409, detail="Hộ đã lưu trữ / The household is archived")
        village = household.village
    elif template["subject"] == "household":
        raise HTTPException(status_code=400, detail="Chọn hộ cho phiếu này / This form belongs to a household")
    else:
        village = db.query(Village).filter(Village.code == (req.village_code or "")).first()
        if not village:
            raise HTTPException(status_code=400, detail="Chọn thôn / Choose a village")
        sc = scope_commune(user)
        if sc and village.commune.code != sc:
            raise HTTPException(status_code=403, detail="Village is outside your assigned commune")
    data_json, title = _store(template, req.data)
    form = FormSubmission(template_code=template["code"], template_version=template["version"],
                          household_id=household.id if household else None, village_id=village.id, title=title,
                          data_json=data_json, created_by=user.id, updated_by=user.id, updated_at=datetime.utcnow())
    db.add(form)
    db.flush()
    audit(db, user, "CREATE", "form_submissions", form.id, f"{template['code']} {household.smart_id if household else village.code}")
    remember(db, user, op_id, "form.create", form.id)
    db.commit()
    return form_dict(db, form)


@router.get("/api/forms/{form_id}")
def get_form(form_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return form_dict(db, _accessible(db, user, form_id))


def _change(db: Session, user: User, form: FormSubmission, base_version: Optional[int], action: str, **values):
    """Keeps the previous state, moves to the next version and applies the new values."""
    before = form.version
    claim(db, form, base_version, lambda: form_dict(db, db.get(FormSubmission, form.id)))
    previous_json = form.data_json
    snapshot(db, user, "form", form, action, household_id=form.household_id,
             extra={"version": before, "data_json": None, **json.loads(previous_json)})
    for k, v in values.items():
        setattr(form, k, v)
    form.updated_by, form.updated_at = user.id, datetime.utcnow()
    audit(db, user, action.upper(), "form_submissions", form.id, f"version {before} -> {form.version}")


@router.put("/api/forms/{form_id}")
def update_form(form_id: int, req: FormUpdate, op_id: Optional[str] = Depends(operation_id),
                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "edit")
    form = _accessible(db, user, form_id)
    if replayed(db, user, op_id, "form.update"):
        return form_dict(db, form)
    if form.archived_at or form.status not in EDITABLE:
        raise HTTPException(status_code=409, detail={"code": "locked", "message": "Phiếu đã gửi hoặc đã duyệt, không sửa được / "
                            "Submitted or approved forms are locked", "current": form_dict(db, form)})
    data_json, title = _store(TEMPLATES[form.template_code], req.data)
    _change(db, user, form, req.base_version, "update", data_json=data_json, title=title)
    remember(db, user, op_id, "form.update", form.id)
    db.commit()
    return form_dict(db, form)


def _transition(db, user, form_id, req: FormAction, allowed: tuple, action: str, **values):
    form = _accessible(db, user, form_id)
    if form.archived_at or form.status not in allowed:
        raise HTTPException(status_code=409, detail={"code": "state", "message": "Trạng thái phiếu đã thay đổi / The form moved on",
                                                     "current": form_dict(db, form)})
    _change(db, user, form, req.base_version, action, **values)
    db.commit()
    return form_dict(db, form)


@router.post("/api/forms/{form_id}/submit")
def submit_form(form_id: int, req: FormAction, op_id: Optional[str] = Depends(operation_id),
                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "edit")
    form = _accessible(db, user, form_id)
    if replayed(db, user, op_id, "form.submit"):
        return form_dict(db, form)
    if form.status in EDITABLE:  # completeness is checked before anything changes
        _store(TEMPLATES[form.template_code], json.loads(form.data_json)["values"], final=True)
    remember(db, user, op_id, "form.submit", form.id)
    return _transition(db, user, form_id, req, EDITABLE, "submit", status="submitted",
                       submitted_at=datetime.utcnow(), submitted_by=user.id)


@router.post("/api/forms/{form_id}/approve")
def approve_form(form_id: int, req: FormAction, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "approve")
    return _transition(db, user, form_id, req, ("submitted",), "approve", status="approved",
                       reviewed_by=user.id, reviewed_at=datetime.utcnow(), review_note=req.note.strip())


@router.post("/api/forms/{form_id}/return")
def return_form(form_id: int, req: FormAction, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "approve")
    if not req.note.strip():
        raise HTTPException(status_code=400, detail="Cần ghi lý do trả lại / Say what must change")
    return _transition(db, user, form_id, req, ("submitted", "approved"), "return", status="returned",
                       reviewed_by=user.id, reviewed_at=datetime.utcnow(), review_note=req.note.strip())


@router.post("/api/forms/{form_id}/archive")
def archive_form(form_id: int, req: FormArchive, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "delete")
    form = _accessible(db, user, form_id)
    if form.archived_at:
        raise HTTPException(status_code=409, detail="Already archived")
    _change(db, user, form, None, "archive", archived_at=datetime.utcnow(), archived_by=user.id, archive_reason=req.reason)
    db.commit()
    return form_dict(db, form)


@router.post("/api/forms/{form_id}/unarchive")
def unarchive_form(form_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "delete")
    form = _accessible(db, user, form_id)
    if not form.archived_at:
        raise HTTPException(status_code=409, detail="Not archived")
    _change(db, user, form, None, "restore", archived_at=None, archived_by=None, archive_reason=None)
    db.commit()
    return form_dict(db, form)


@router.get("/api/forms/{form_id}/history")
def form_history(form_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    form = _accessible(db, user, form_id)
    names = {u.id: u.full_name for u in db.query(User).all()}
    revs = db.query(RecordRevision).filter(RecordRevision.entity == "form", RecordRevision.entity_id == form.id) \
        .order_by(RecordRevision.id.desc()).limit(100).all()
    return [{"id": r.id, "version": r.version, "action": r.action, "changed_by": names.get(r.changed_by, ""),
             "changed_at": _local(r.changed_at), "data": json.loads(r.data_json)} for r in revs]


@router.get("/api/forms/{form_id}/docx")
def form_docx(form_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "view")
    form = _accessible(db, user, form_id)
    content = build_docx(TEMPLATES[form.template_code], form_dict(db, form))
    audit(db, user, "EXPORT", "form_submissions", form.id, "docx")
    db.commit()
    return Response(content=content, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    headers={"Content-Disposition": f'attachment; filename="MCNV_PROPOOR_phieu_{form.id}.docx"'})


@router.get("/api/export/forms.xlsx")
def forms_xlsx(template: Optional[str] = None, status: Optional[str] = None,
               user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require(user, "export")
    names = {u.id: u.full_name for u in db.query(User).all()}
    forms = [form_dict(db, f, True, names) for f in _visible_forms(db, user, None, template, status)]
    buf = io.BytesIO()
    build_forms_workbook(forms).save(buf)
    audit(db, user, "EXPORT", "form_submissions", "xlsx", f"{len(forms)} forms")
    db.commit()
    return Response(content=buf.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="MCNV_PROPOOR_forms.xlsx"'})
