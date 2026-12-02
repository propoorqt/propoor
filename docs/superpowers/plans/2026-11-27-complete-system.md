# MCNV PRO-POOR: complete system and data safety — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, inline. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Close every open item from the 2026-11-27 review (paper forms, offline entry and sync, demo accounts, archive, money figures, sensitive data) with data safety as the first priority.

**Architecture:** Additive SQLite changes behind verified backups. Every record a person edits carries a `version`; every change keeps the previous state; nothing is hard-deleted; every write that a device may retry carries an operation id stored in the same transaction. Forms are code-defined templates validated and computed on the server. Offline mode is a service worker plus a password-encrypted IndexedDB vault with an operation outbox.

**Tech Stack:** FastAPI, SQLAlchemy 2, SQLite, openpyxl, python-docx; vanilla JS, WebCrypto, IndexedDB, Service Worker. No new frontend framework.

**Spec:** user request "hoàn thiện tất cả... chuẩn, hệ thống, logic, an toàn dữ liệu cao nhất"; ToR §4.2–4.3 and §5; the three paper forms (`17. *.docx`, `HKD_3c*.docx`, `Data/Kế hoạch SXKD*.docx`).

## Global Constraints
- Schema changes additive only; a verified backup is taken before any change to an existing database.
- Never modify real data, rewrite git history, move the real database, or commit. Provide tools and commands instead.
- UI strings in Vietnamese and English; light theme.
- Excel: every calculated cell is a formula; author "Lộc Vũ Trung"; gridlines on. Word: A4, 2 cm margins, Arial 13 pt justified, headings #1B5E20, table header #1B5E20 with white bold text.
- `viewer` never receives household or form data.
- Tests use temporary databases only (`python -m unittest discover -s tests`).

## Decisions (made by the implementer, reversible)
1. `support_amount_vnd` = approved budget (default 0, no longer 7,000,000); support packages = delivered. Both shown, never merged.
2. Archive (admin, reason required) replaces delete. Media and map features are soft-deleted; files are kept.
3. Accounts still using the published default password must change it before any other call (`MCNV_ALLOW_DEFAULT_PASSWORD=1` disables this for demos and tests). New passwords: 8+ characters, not the default.
4. Demo buttons on the login page only with `MCNV_DEMO=1`.
5. Field intake rows move out of source into untracked `private_data/field_households.json`.
6. Offline needs HTTPS or localhost; map tiles are not cached.
7. Form review roles: `approve` permission, added to admin and project_manager.

## Review Focus
1. Two devices edit the same record: the second gets a conflict with both versions; nothing is overwritten silently.
2. The network drops after the server saved: replaying the operation creates nothing twice.
3. Session expires or the user logs out with unsynced entries: entries survive, encrypted.
4. Upgrading the existing database: backup first, no row lost, app starts if the backup folder is new.
5. Free text in forms (leading "=", HTML, very long input) is never executed, never a formula, and bounded.

## Tasks
- [x] **T1 Storage safety** — `safety.py`: SQLite pragmas (`foreign_keys`, `synchronous=FULL`, `busy_timeout`); `create_backup(reason) -> Path` (online snapshot, `integrity_check`, incremental media copy, retention 14 days + monthly 12); `backup_before_migration()`; daily thread; `GET /api/admin/safety`, `POST /api/admin/backups`; `tools/restore.py`, `tools/move_data.py`; data location pointer. Tests `tests/test_safety.py`.
- [x] **T2 Record integrity** — `auth.py` (moved from main), `integrity.py`: `check_version`, `snapshot`, `replayed`, `remember`; columns `version`, `archived_*`, `deleted_*`; tables `record_revisions`, `client_operations`; history, restore, archive endpoints. Tests `tests/test_integrity.py`.
- [x] **T3 Security and privacy** — forced password change, demo gating, CSP, vendored libraries in `static/vendor/`, field data out of source, anonymised seed and tests, login `autocomplete`. Tests `tests/test_security.py`.
- [x] **T4 Money and data quality** — `delivered_vnd` in API, dashboard, reports, Excel; `GET /api/data-quality`. Tests in `tests/test_integrity.py`.
- [x] **T5 Forms** — `form_templates.py` (3 templates), `form_engine.py` (`validate(template, data, final) -> (clean, errors)`, `compute(template, data) -> dict`), `form_export.py` (DOCX, XLSX), `routes_forms.py` (`/api/form-templates`, `/api/forms` CRUD, `/submit`, `/approve`, `/return`, `/archive`, history, export). Tests `tests/test_forms.py`.
- [x] **T6 Screens** — `static/forms.js` (list, editor from template), `static/safety-ui.js` (conflicts, history, archive, data check, safety panel); versions sent on every save.
- [x] **T7 Offline** — `static/offline.js` (vault, outbox, sync, conflicts), `static/sw.js`, manifest, `/api/sync/bundle`, `/api/auth/verify-password`. Browser tests with the network switched off.
- [x] **T8 Verification and handover** — full test run, browser end-to-end, restore drill on a copy of the real database, README.
