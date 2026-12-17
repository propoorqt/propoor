# -*- coding: utf-8 -*-
"""Sessions, roles, commune scoping, password policy and the audit trail, shared by every router."""
import json
import os
import time
from typing import Optional

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from database import get_db
from models import AuditLog, Household, User

# Simple in-memory session store: token -> (user_id, expires_at). Single process by design.
ACTIVE_TOKENS = {}
RESTRICTED_TOKENS = set()  # signed in with a temporary or published password: may only change it
TOKEN_TTL_SECONDS = 12 * 3600
DEFAULT_PASSWORD = "mcnv2026"  # the password of the seeded demo accounts, therefore public
MIN_PASSWORD = 8
_OPEN_WHEN_RESTRICTED = {"/api/auth/me", "/api/auth/change-password", "/api/auth/logout"}


def strict_passwords() -> bool:
    """Off only for demonstrations and automated tests (MCNV_ALLOW_DEFAULT_PASSWORD=1)."""
    return os.getenv("MCNV_ALLOW_DEFAULT_PASSWORD") != "1"


def password_problem(password: str, username: str) -> Optional[str]:
    if len(password) < MIN_PASSWORD:
        return f"Mật khẩu cần tối thiểu {MIN_PASSWORD} ký tự / Password needs {MIN_PASSWORD}+ characters"
    if strict_passwords() and password.lower() in (DEFAULT_PASSWORD, username.lower()):
        return "Không dùng mật khẩu mặc định hoặc trùng tên đăng nhập / Do not use the default password or the username"
    return None


def token_from(authorization: Optional[str]) -> str:
    return (authorization or "").replace("Bearer ", "").strip()


def revoke_sessions(user_id: int, keep: Optional[str] = None):
    for tok, (uid, _) in list(ACTIVE_TOKENS.items()):
        if uid == user_id and tok != keep:
            ACTIVE_TOKENS.pop(tok, None)
            RESTRICTED_TOKENS.discard(tok)


def user_custom_perms(user: User) -> Optional[dict]:
    raw = (getattr(user, "custom_permissions_json", None) or "").strip()
    if not raw:
        return None
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def allowed_blocks_of(user: User) -> Optional[set]:
    raw = (getattr(user, "allowed_blocks", None) or "ALL").strip()
    if not raw or raw.upper() == "ALL":
        return None
    blocks = {b.strip().upper() for b in raw.split(",") if b.strip()}
    return blocks or None


def perms_of(user: User) -> set:
    base = {p.strip() for p in (user.role.permissions or "").split(",") if p.strip()}
    cp = user_custom_perms(user)
    if not cp:
        return base
    out = set()
    actions_map = cp.get("actions") or {}
    views_list = cp.get("views") or []
    for scope_key, acts in actions_map.items():
        if isinstance(acts, list):
            for a in acts:
                out.add(str(a).strip())
    if "users" in views_list and any(a in (actions_map.get("users") or []) for a in ("view", "create", "edit", "delete")):
        out.add("manage_users")
    if "audit" in views_list and "view" in (actions_map.get("audit") or []):
        out.add("view_audit")
    if "safety" in views_list and any(a in (actions_map.get("safety") or []) for a in ("view", "export")):
        out.add("backup")
    if "view_summary" in base and "view" not in out:
        out.add("view_summary")
    return out


def is_admin(user: User) -> bool:
    return bool(user and user.role and user.role.code == "admin")


def is_read_only_role(user: User) -> bool:
    return bool(user and user.role and user.role.code in ("viewer", "director", "mcnv_observer", "guest"))


def get_client_ip(request: Request) -> str:
    """Extract client IP safely behind Nginx/LiteSpeed reverse proxy."""
    real_ip = (request.headers.get("x-real-ip") or "").strip()
    if real_ip:
        return real_ip[:64]
    fwd = (request.headers.get("x-forwarded-for") or "").strip()
    if fwd:
        return fwd.split(",")[0].strip()[:64]
    return (request.client.host if request.client else "unknown")[:64]


def require(user: User, *needed: str):
    if not perms_of(user) & set(needed):
        raise HTTPException(status_code=403, detail="Permission denied")


def require_view(user: User, view_key: str, *needed_actions: str):
    """Enforce both role permissions AND per-view custom_permissions_json on backend."""
    if is_admin(user):
        return
    cp = user_custom_perms(user)
    if cp:
        views_list = cp.get("views")
        if isinstance(views_list, list) and view_key and view_key not in views_list:
            raise HTTPException(status_code=403, detail="View access denied")
        if needed_actions:
            acts_map = cp.get("actions") or {}
            allowed = set(acts_map.get(view_key) or [])
            if not (allowed & set(needed_actions)):
                raise HTTPException(status_code=403, detail="Action denied for this module")
        return
    if needed_actions:
        require(user, *needed_actions)


def require_block(user: User, block_code: Optional[str]):
    if not block_code or is_admin(user):
        return
    blks = allowed_blocks_of(user)
    if blks and block_code.strip().upper() not in blks:
        raise HTTPException(status_code=403, detail="Block is outside your assigned thematic groups")


def require_commune(user: User, commune_code: Optional[str]):
    if not commune_code or is_admin(user):
        return
    sc = scope_commune(user)
    norm = commune_code.strip().upper()
    if norm in ("HƯỚNG PHÙNG", "HUONG PHUNG"):
        norm = "HP"
    elif norm in ("HƯỚNG LẬP", "HUONG LAP"):
        norm = "HL"
    if sc and norm in ("HP", "HL") and norm != sc:
        raise HTTPException(status_code=403, detail="Resource is outside your assigned commune")


def scope_commune(user: User) -> Optional[str]:
    return user.assigned_commune if user.assigned_commune in ("HP", "HL") else None


def check_scope(user: User, hh: Household):
    sc = scope_commune(user)
    if sc and hh.village.commune.code != sc:
        raise HTTPException(status_code=403, detail="Household is outside your assigned commune")
    blks = allowed_blocks_of(user)
    if blks and getattr(hh, "target_group_code", None) and hh.target_group_code not in blks:
        raise HTTPException(status_code=403, detail="Household is outside your assigned thematic groups")


def get_current_user(
    request: Request,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = token_from(authorization)
    entry = ACTIVE_TOKENS.get(token)
    if not entry:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    user_id, expires = entry
    if expires < time.time():
        ACTIVE_TOKENS.pop(token, None)
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()  # noqa: E712
    if not user:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    if token in RESTRICTED_TOKENS and request.url.path not in _OPEN_WHEN_RESTRICTED:
        raise HTTPException(status_code=403, detail="password_change_required")
    # Populate audit actor metadata on SQLAlchemy Session for DeletedRecordVault
    db.info["actor_id"] = user.id
    db.info["actor_name"] = user.full_name or user.username
    return user


def audit(db: Session, user: User, action: str, table: str, target_id, detail: str = ""):
    db.add(AuditLog(user_id=user.id, action=action, target_table=table,
                    target_id=str(target_id), detail=detail))


def user_payload(user: User, token: str = "") -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "email": user.email or "",
        "phone": user.phone or "",
        "address": getattr(user, "address", None) or "",
        "avatar_url": getattr(user, "avatar_url", None) or "",
        "role_code": user.role.code,
        "role_name_vi": user.role.name_vi,
        "role_name_en": user.role.name_en,
        "assigned_commune": user.assigned_commune,
        "allowed_blocks": getattr(user, "allowed_blocks", None) or "ALL",
        "custom_permissions": user_custom_perms(user),
        "permissions": sorted(perms_of(user)),
        "must_change_password": token in RESTRICTED_TOKENS,
    }
