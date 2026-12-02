# Financial & Field-Officer M&E Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add key-person contacts, financial support/counterpart tracking, support stage/cycle, and field-officer M&E progress tracking to the MCNV PRO-POOR household system, exposed through extended APIs, an extended Excel export, and matching bilingual UI.

**Architecture:** Purely additive SQLAlchemy schema changes applied through the existing `ensure_schema()` ALTER-TABLE pattern (the live `mcnv_propoor.db` is tracked in git and must never be dropped/recreated); new fields flow through the existing `household_dict()` / `household_detail` / `scoped_households()` pipeline in `main.py`; the existing `build_households_workbook()` live-formula Excel pipeline gains new columns and breakdown sections; the UI reuses the existing filter-bar / modal-form / profile-panel patterns in `static/app.js` and `static/index.html`.

**Tech Stack:** FastAPI, SQLAlchemy (SQLite), Pydantic, openpyxl, vanilla JS + `static/i18n.js`, `unittest` + `fastapi.testclient.TestClient`.

**Spec:** the user's own message (reproduced verbatim in this plan's originating brainstorming-skill call); no separate spec file exists — this plan is the design record.

## Global Constraints

- 100% bilingual VI/EN UI via the existing `static/i18n.js` `I18N.vi`/`I18N.en` + `DATA_EN` system — every new label needs both a `data-i18n` key and, for any new enumerated stored value (e.g. `current_stage` codes), a `DATA_EN` entry so `tv()` translates it.
- Light theme only: backgrounds `#FFFFFF` / `#F8FAFC`, accent `#1B5E20` — no dark panels. Reuse existing CSS classes (`card`, `filters`, `psec`, `badge`, `kpi`) rather than introducing new color tokens.
- Every exported Excel file keeps `wb.properties.creator = wb.properties.lastModifiedBy = "Lộc Vũ Trung"`, and every calculated/summary cell is a live formula (`SUM`/`COUNTIF`/`SUMIF`/`COUNTA`/`IF`/`IFERROR`) referencing the raw-data sheet — never a hardcoded number.
- Schema changes are additive only, applied through `database.py`'s `_NEW_COLUMNS`/`_NEW_INDEXES` + `ensure_schema()` mechanism (new tables are picked up automatically by the existing `Base.metadata.create_all(bind=engine)` call in `main.py`). Never drop or recreate `households`, `monitoring_rounds`, or any existing table.
- `Household.model_type` stays the existing free-text 16-group catalog (`field_data.MODEL_GROUPS`) — do not reintroduce a fixed H/T/N enum anywhere in new code.
- Every new/changed endpoint goes through the existing `require(user, *needed)` RBAC check and `check_scope(user, hh)` commune scoping, and writes an `audit(db, user, action, table, target_id, detail)` row, matching `upsert_monitoring_round`/`upload_media`.
- Tests go in `tests/test_api.py`, reusing the existing `DATABASE_URL`/`MEDIA_DIR` env-var isolation set up at the top of that file — never touch the real `mcnv_propoor.db`.
- Commit after each task (Conventional Commits), which satisfies "commit after each phase" with finer granularity.

## Decisions (explicit deviations from the literal request, made to avoid duplication)

1. **No separate `/api/households/{id}/full-profile` endpoint.** `GET /api/households/{hh_id}` (`household_detail`) already returns the household + `rounds` + `gis_features` in one payload — that is the existing "full profile" endpoint. Task 3/4 extend its output with `key_person_phone`, `support_packages`, and the new round fields instead of duplicating it under a new path.
2. **No separate `/api/export/excel` endpoint.** `GET /api/export/households.xlsx` (`export_households_xlsx` / `build_households_workbook`) already produces the two-sheet, all-formula workbook with `Lộc Vũ Trung` authorship the spec asks for. Task 6 extends its existing `DATA_COLUMNS`/breakdown sections (keeping the current Vietnamese sheet names `Dữ liệu hộ` / `Tổng hợp`, which the existing tests already assert) rather than adding a second, near-identical export route.
3. **One "primary" support package per household in list/table/Excel views**, same convention `household_dict()` already uses for `livelihood_models[0]`. A household can have multiple `support_packages` rows (full history shown in the profile panel); list views, filters, and the Excel per-household sheet use the first one (`support_packages[0]`) for its single funding/financial columns.
4. **Filtering by `funding_source` matches any of a household's support packages** (`Household.support_packages.any(SupportPackage.funding_source == ...)`), not just the primary one, since that is the more correct answer to "does this household receive money from X".
5. **The "M&E & field-officer progress" UI lives inside the existing `v-me` view** as a new card section, not a new top-level nav item — it is M&E-adjacent data the existing `nav_me`/`me` view already owns.

## Review Focus

- A household with **zero `support_packages` rows** (every existing household, until someone adds one) must render its profile/financials section as "no package yet", not throw/show `undefined` — covered in Task 3's test and Task 8's manual check.
- The **`funding_source` filter and `/api/analytics/overview` aggregates must not double count** a household with more than one support package differently between the two call sites — covered in Task 5's test by creating a household with two packages from different sources and asserting the overview's totals equal the sum across packages, not the household count.
- **`next_due_date` overdue detection must use "today" at query time**, not the round's creation date, so a round that was on-time when created can still show as overdue later — Task 4's test creates a round with a past `next_due_date` and asserts `/api/analytics/overview` counts it as overdue.
- **`current_stage`/`household_status`/`disbursement_status` are closed vocabularies** (per the spec's literal code lists) — Task 2/3 reject an unknown value with a 400 rather than silently storing free text, since unlike `model_type` these were specified as fixed enums, not free text.
- **RBAC/commune scoping must apply to the new endpoints exactly like existing ones** — Task 3's and Task 5's tests include a `field_hp` (commune-scoped) and `viewer` (aggregates-only) call alongside the admin/PM call, mirroring `RbacTests`.

---

### Task 1: Schema — `support_packages` table and new columns on `households` / `monitoring_rounds`

**Files:**
- Modify: `models.py` (add fields to `Household`, `MonitoringRound`; add `SupportPackage` class)
- Modify: `database.py:21-33` (`_NEW_COLUMNS`, `_NEW_INDEXES`)
- Test: `tests/test_api.py` (new `SchemaUpgradeTests` class)

**Interfaces:**
- Produces: `models.SupportPackage` with columns `id, household_id, funding_source (String(120)), support_cash_vnd (Float, default=0.0), support_inkind_desc (Text, default=""), support_inkind_value_vnd (Float, default=0.0), counterpart_vnd (Float, default=0.0), disbursement_status (String(30), default="chua_giai_ngan"), disbursed_at (DateTime, nullable=True), created_at (DateTime, default=datetime.utcnow)`, `__tablename__ = "support_packages"`, relationship `household = relationship("Household", back_populates="support_packages")`.
- Produces: `Household.support_packages = relationship("SupportPackage", back_populates="household")` plus new columns `key_person_name (String(120), default=""), key_person_phone (String(30), default=""), current_cycle (Integer, default=1), current_stage (String(30), default="cap_phat"), household_status (String(30), default="tot"), last_updated_at (DateTime, nullable=True)`.
- Produces: `MonitoringRound` new columns `update_frequency (String(20), default="monthly"), field_officer_name (String(120), default=""), form_progress_pct (Integer, default=0), next_due_date (String(20), nullable=True)` — stored as `String(20)` (`YYYY-MM-DD`), matching the existing `monitoring_date = Column(String(20), ...)` convention in this table (no `Date` type elsewhere in this model).

- [ ] **Step 1: Write the failing test**

```python
class SchemaUpgradeTests(unittest.TestCase):
    def test_new_columns_and_table_exist(self):
        from sqlalchemy import inspect
        insp = inspect(main.engine)
        hh_cols = {c["name"] for c in insp.get_columns("households")}
        self.assertTrue({"key_person_name", "key_person_phone", "current_cycle",
                          "current_stage", "household_status", "last_updated_at"} <= hh_cols)
        mr_cols = {c["name"] for c in insp.get_columns("monitoring_rounds")}
        self.assertTrue({"update_frequency", "field_officer_name",
                          "form_progress_pct", "next_due_date"} <= mr_cols)
        self.assertIn("support_packages", insp.get_table_names())
        sp_cols = {c["name"] for c in insp.get_columns("support_packages")}
        self.assertTrue({"id", "household_id", "funding_source", "support_cash_vnd",
                          "support_inkind_desc", "support_inkind_value_vnd", "counterpart_vnd",
                          "disbursement_status", "disbursed_at"} <= sp_cols)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_api.SchemaUpgradeTests -v`
Expected: FAIL (`AssertionError`, missing columns/table — the model changes don't exist yet)

- [ ] **Step 3: Implement the model changes**

In `models.py`: add the `SupportPackage` class after `LivelihoodModel` (same style: `Column`/`relationship`, one-line comment only where non-obvious, e.g. why `disbursement_status` default is `"chua_giai_ngan"`). Add the six new columns + `support_packages` relationship to `Household`. Add the four new columns to `MonitoringRound`.

In `database.py`: extend `_NEW_COLUMNS["households"]` with the six new columns' `(name, SQL type)` pairs (e.g. `("key_person_name", "VARCHAR(120)")`, `("current_cycle", "INTEGER DEFAULT 1")`, `("last_updated_at", "DATETIME")`); add a new `_NEW_COLUMNS["monitoring_rounds"]` entry with its four columns; add `"support_packages": ["household_id"]` to `_NEW_INDEXES` (the table itself needs no `ensure_schema` handling — `Base.metadata.create_all` in `main.py` creates it automatically since it doesn't exist yet).

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_api.SchemaUpgradeTests -v`
Expected: PASS

- [ ] **Step 5: Run the full existing suite to confirm nothing broke**

Run: `python -m unittest discover -s tests -v`
Expected: all previously-passing tests still PASS

- [ ] **Step 6: Commit**

```bash
git add models.py database.py tests/test_api.py
git commit -m "feat(db): add support_packages table and key-person/stage columns"
```

---

### Task 2: Household key-person, stage & status fields — create/update/detail/filters

**Files:**
- Modify: `main.py` (`HouseholdCreate`, `HouseholdUpdate`, `household_dict`, `create_household`, `update_household`, `scoped_households`, `list_households`)
- Test: `tests/test_api.py` (extend `HouseholdTests`, or a new `ExtendedFieldsTests` class)

**Interfaces:**
- Consumes: `Household` columns from Task 1.
- Produces: `HouseholdCreate` gains `key_person_name: str = ""`, `key_person_phone: str = ""`, `current_stage: str = "cap_phat"`, `household_status: str = "tot"` (all optional, with the spec's fixed vocabularies validated — see Step 3). `HouseholdUpdate` gains the same four as `Optional[...] = None`, plus `current_cycle: Optional[int] = Field(None, ge=1)`.
- Produces: `household_dict(h)` output gains keys `"key_person_name"`, `"current_cycle"`, `"current_stage"`, `"household_status"`, `"last_updated_at"` (ISO string or `None`).
- Produces: `list_households`/`scoped_households` gain query params `current_stage: Optional[str]`, `household_status: Optional[str]`; `search` now also matches `h.key_person_name`/`h.key_person_phone`.

- [ ] **Step 1: Write the failing test**

```python
class ExtendedFieldsTests(unittest.TestCase):
    def test_create_and_update_key_person_and_stage(self):
        h = auth("mcnv_pm")
        r = new_hh(h, key_person_name="Chị Hồ Thị Lan", key_person_phone="0905123456",
                   current_stage="theo_doi_3m", household_status="can_ho_tro")
        self.assertEqual(r.status_code, 200, r.text)
        hh_id = r.json()["id"]
        self.assertEqual(r.json()["key_person_name"], "Chị Hồ Thị Lan")
        self.assertEqual(r.json()["current_stage"], "theo_doi_3m")
        r2 = client.put(f"/api/households/{hh_id}", json={"household_status": "rui_ro"}, headers=h)
        self.assertEqual(r2.status_code, 200, r2.text)
        self.assertEqual(r2.json()["household_status"], "rui_ro")
        self.assertIsNotNone(r2.json()["last_updated_at"])

    def test_rejects_unknown_stage_or_status(self):
        h = auth("mcnv_pm")
        r = new_hh(h, current_stage="not_a_stage")
        self.assertEqual(r.status_code, 400)

    def test_filters_by_stage_status_and_key_person_search(self):
        h = auth("mcnv_pm")
        new_hh(h, head_name="Unique Stage Test", current_stage="nghiem_thu", household_status="rui_ro",
               key_person_name="Anh Nguyễn Văn Tìm", key_person_phone="0987000111")
        rows = client.get("/api/households?current_stage=nghiem_thu", headers=h).json()
        self.assertTrue(all(r["current_stage"] == "nghiem_thu" for r in rows))
        rows = client.get("/api/households?household_status=rui_ro", headers=h).json()
        self.assertTrue(any(r["head_name"] == "Unique Stage Test" for r in rows))
        rows = client.get("/api/households?search=0987000111", headers=h).json()
        self.assertTrue(any(r["head_name"] == "Unique Stage Test" for r in rows))
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_api.ExtendedFieldsTests -v`
Expected: FAIL (`KeyError`/422 — fields and filters don't exist yet)

- [ ] **Step 3: Implement**

Define `STAGES = ("cap_phat", "theo_doi_3m", "theo_doi_6m", "nghiem_thu")` and `HH_STATUSES = ("tot", "can_ho_tro", "rui_ro")` near `STATUSES` (`main.py:65`). Add the fields to `HouseholdCreate`/`HouseholdUpdate` as in Interfaces. In `create_household` and `update_household`, validate `current_stage in STAGES` and `household_status in HH_STATUSES` (400 `HTTPException` otherwise, same style as the existing `status not in STATUSES` check at `main.py:558`), set the new `Household` attributes, and set `h.last_updated_at = datetime.utcnow()` on every successful create/update. Add the four new keys to `household_dict()` (format `last_updated_at` as `h.last_updated_at.strftime("%Y-%m-%d %H:%M") if h.last_updated_at else None`, matching the existing `media_dict` date formatting style). Add `current_stage`/`household_status` params to `list_households` and thread them into `scoped_households(user, db, search=None, commune=None, model_type=None, current_stage=None, household_status=None)`, filtering with `q.filter(Household.current_stage == current_stage)` / `household_status` the same way `model_type` is filtered at `main.py:325-326`. Extend the Python-side `search` loop (`main.py:328-334`) to also check `s in (h.key_person_name or "").lower()` and `s in (h.key_person_phone or "")`.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_api.ExtendedFieldsTests -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add main.py tests/test_api.py
git commit -m "feat(api): key-person contact, support stage/status fields and filters"
```

---

### Task 3: Support packages — create endpoint + inclusion in household detail

**Files:**
- Modify: `main.py` (new `SupportPackageCreate` schema, new `POST /api/households/{hh_id}/support` route, extend `household_detail`)
- Test: `tests/test_api.py` (new `SupportPackageTests` class)

**Interfaces:**
- Consumes: `models.SupportPackage` (Task 1), `require`, `check_scope`, `audit`, `get_household_or_404` (all existing).
- Produces: `SupportPackageCreate(BaseModel)` with `funding_source: str = Field(min_length=1, max_length=120)`, `support_cash_vnd: float = Field(0, ge=0)`, `support_inkind_desc: str = ""`, `support_inkind_value_vnd: float = Field(0, ge=0)`, `counterpart_vnd: float = Field(0, ge=0)`, `disbursement_status: str = "chua_giai_ngan"`.
- Produces: `POST /api/households/{hh_id}/support` → `household_detail`'s shape (returns the updated household detail dict, same convention as `upsert_monitoring_round` returning `household_dict(h)`).
- Produces: `household_detail` response gains `data["support_packages"] = [support_package_dict(p) for p in h.support_packages]`, each dict with keys `id, funding_source, support_cash_vnd, support_inkind_desc, support_inkind_value_vnd, counterpart_vnd, disbursement_status, disbursed_at (ISO string or None), created_at (ISO string)`.

- [ ] **Step 1: Write the failing test**

```python
class SupportPackageTests(unittest.TestCase):
    def test_create_support_package_and_appears_in_detail(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        r = client.post(f"/api/households/{hh_id}/support", headers=h, json={
            "funding_source": "MCNV", "support_cash_vnd": 5000000,
            "support_inkind_desc": "10 con lợn giống", "support_inkind_value_vnd": 3000000,
            "counterpart_vnd": 1000000, "disbursement_status": "da_giai_ngan_1"})
        self.assertEqual(r.status_code, 200, r.text)
        detail = client.get(f"/api/households/{hh_id}", headers=h).json()
        self.assertEqual(len(detail["support_packages"]), 1)
        self.assertEqual(detail["support_packages"][0]["funding_source"], "MCNV")

    def test_household_with_no_package_returns_empty_list(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        detail = client.get(f"/api/households/{hh_id}", headers=h).json()
        self.assertEqual(detail["support_packages"], [])

    def test_rejects_unknown_disbursement_status(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        r = client.post(f"/api/households/{hh_id}/support", headers=h,
                         json={"funding_source": "MCNV", "disbursement_status": "bogus"})
        self.assertEqual(r.status_code, 400)

    def test_scope_and_permission(self):
        hh_id = new_hh(auth("mcnv_pm")).json()["id"]  # HS village -> HP commune
        r = client.post(f"/api/households/{hh_id}/support", headers=auth("field_hp"),
                         json={"funding_source": "MCNV"})
        self.assertEqual(r.status_code, 200)  # field_hp is scoped to HP and has edit
        self.assertEqual(
            client.post(f"/api/households/{hh_id}/support", headers=auth("viewer1"),
                         json={"funding_source": "MCNV"}).status_code, 403)
```

(Use whichever existing demo usernames `RbacTests` already uses for a commune-scoped editor and a `viewer` role — read `tests/test_api.py`'s `RbacTests` class for the exact usernames before writing this step for real.)

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_api.SupportPackageTests -v`
Expected: FAIL (404 — route doesn't exist)

- [ ] **Step 3: Implement**

Add `DISBURSEMENT_STATUSES = ("chua_giai_ngan", "da_giai_ngan_1", "hoan_thanh")` near `STAGES`. Add `SupportPackageCreate` schema. Add `support_package_dict(p)` helper near `media_dict`. Add route, mirroring `upsert_monitoring_round`'s structure (`require(user, "edit")`, `get_household_or_404`, `check_scope`, validate `disbursement_status in DISBURSEMENT_STATUSES` → 400, `db.add(SupportPackage(household_id=h.id, **req.model_dump()))`, `audit(db, user, "CREATE", "support_packages", h.id, f"{req.funding_source} for {h.smart_id}")`, `db.commit()`, `db.refresh(h)`, `return household_dict(h)`). In `_household_query` (`main.py:306-315`), add `selectinload(Household.support_packages)` so `h.support_packages` is loaded without N+1 queries. In `household_detail`, add the `support_packages` key as in Interfaces.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_api.SupportPackageTests -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add main.py tests/test_api.py
git commit -m "feat(api): support package creation and household financial history"
```

---

### Task 4: Monitoring round field-officer fields + overdue detection

**Files:**
- Modify: `main.py` (`MonitoringRoundCreate`, `upsert_monitoring_round`, `household_detail`'s `rounds` block)
- Test: `tests/test_api.py` (extend `MonitoringRoundTests`)

**Interfaces:**
- Consumes: `MonitoringRound` new columns (Task 1).
- Produces: `MonitoringRoundCreate` gains `update_frequency: Literal["monthly", "quarterly"] = "monthly"`, `field_officer_name: str = ""`, `form_progress_pct: int = Field(0, ge=0, le=100)`, `next_due_date: Optional[str] = None` (validated `YYYY-MM-DD` — reuse the existing `monitoring_date: str` convention of not strictly parsing, but add a cheap format check since this field drives overdue math: `if next_due_date and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", next_due_date): raise HTTPException(400, ...)`).
- Produces: `household_detail`'s per-round dict gains `"update_frequency"`, `"field_officer_name"`, `"form_progress_pct"`, `"next_due_date"`, and `"overdue": bool(r.next_due_date) and r.next_due_date < datetime.utcnow().strftime("%Y-%m-%d")` (string comparison is safe for `YYYY-MM-DD`).

- [ ] **Step 1: Write the failing test**

```python
def test_round_field_officer_fields_and_overdue_flag(self):
    h = auth("mcnv_pm")
    hh_id = new_hh(h).json()["id"]
    client.post(f"/api/households/{hh_id}/rounds", headers=h, json={
        "round_number": 1, "monitoring_date": "2026-01-10", "progress_percent": 50,
        "update_frequency": "quarterly", "field_officer_name": "Cán bộ Trần Văn B",
        "form_progress_pct": 80, "next_due_date": "2020-01-01"})
    detail = client.get(f"/api/households/{hh_id}", headers=h).json()
    rnd = detail["rounds"][0]
    self.assertEqual(rnd["field_officer_name"], "Cán bộ Trần Văn B")
    self.assertEqual(rnd["form_progress_pct"], 80)
    self.assertTrue(rnd["overdue"])  # next_due_date is in the past
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_api.MonitoringRoundTests.test_round_field_officer_fields_and_overdue_flag -v`
Expected: FAIL (`KeyError`)

- [ ] **Step 3: Implement**

Add `import re` to `main.py`'s imports if not already present (check first — it is not currently imported). Extend `MonitoringRoundCreate` as in Interfaces, with the format check in a Pydantic `field_validator` or inline in the route (match the codebase's existing style of inline checks in the route body, as done for `status` in `update_household`). `upsert_monitoring_round` needs no change beyond the schema already covering the new fields via `req.model_dump()`. Extend `household_detail`'s round-dict comprehension (`main.py:466-475`) with the four new keys.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_api.MonitoringRoundTests -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add main.py tests/test_api.py
git commit -m "feat(api): field-officer name, update frequency and overdue tracking on rounds"
```

---

### Task 5: `GET /api/analytics/overview`

**Files:**
- Modify: `main.py` (new route)
- Test: `tests/test_api.py` (new `AnalyticsTests` class)

**Interfaces:**
- Consumes: `scoped_households` (Task 2 signature), `Household.support_packages`, `MonitoringRound` with Task 4 fields.
- Produces: `GET /api/analytics/overview` → `{"by_model": {group: count}, "by_funding_source": {source: {"count": int, "support_vnd": float, "counterpart_vnd": float}}, "totals": {"support_vnd": float, "counterpart_vnd": float}, "me_progress": {"on_time": int, "overdue": int, "no_schedule": int, "risk_flagged": int}}`. `require(user, "view", "view_summary")` (same permission set as `dashboard_summary`), scoped the same way via `scoped_households(user, db)`.

- [ ] **Step 1: Write the failing test**

```python
class AnalyticsTests(unittest.TestCase):
    def test_overview_aggregates_across_multiple_packages_without_double_counting_by_household(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        client.post(f"/api/households/{hh_id}/support", headers=h,
                     json={"funding_source": "MCNV", "support_cash_vnd": 1000000, "counterpart_vnd": 100000})
        client.post(f"/api/households/{hh_id}/support", headers=h,
                     json={"funding_source": "Đối tác A", "support_cash_vnd": 2000000, "counterpart_vnd": 200000})
        data = client.get("/api/analytics/overview", headers=h).json()
        self.assertEqual(data["by_funding_source"]["MCNV"]["support_vnd"], 1000000)
        self.assertEqual(data["by_funding_source"]["Đối tác A"]["support_vnd"], 2000000)
        self.assertGreaterEqual(data["totals"]["support_vnd"], 3000000)

    def test_overdue_round_counted_in_me_progress(self):
        h = auth("mcnv_pm")
        hh_id = new_hh(h).json()["id"]
        client.post(f"/api/households/{hh_id}/rounds", headers=h,
                     json={"round_number": 1, "monitoring_date": "2026-01-01", "progress_percent": 10,
                           "next_due_date": "2000-01-01"})
        data = client.get("/api/analytics/overview", headers=h).json()
        self.assertGreaterEqual(data["me_progress"]["overdue"], 1)

    def test_viewer_role_gets_overview_but_not_households(self):
        self.assertEqual(client.get("/api/analytics/overview", headers=auth("viewer1")).status_code, 200)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_api.AnalyticsTests -v`
Expected: FAIL (404)

- [ ] **Step 3: Implement**

```python
@app.get("/api/analytics/overview")
def analytics_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ...
```

Query `rows = scoped_households(user, db)` for `by_model` (reuse the `model_counts` pattern from `dashboard_summary`). For `by_funding_source`/`totals`, iterate `(p for h in rows for p in h.support_packages)` — summing per `p.funding_source`. For `me_progress`, iterate every `MonitoringRound` belonging to a household in `rows`: `on_time` = has a round with `next_due_date` present and `>= today`; `overdue` = any round with `next_due_date < today`; `no_schedule` = households with rounds but no `next_due_date` set anywhere; `risk_flagged` = households with any `risk_flag` round (reuse the existing `risk_flag` logic already computed in `household_dict`, i.e. count from `[household_dict(h) for h in rows]`'s `risk_flag` key rather than re-deriving it).

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_api.AnalyticsTests -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add main.py tests/test_api.py
git commit -m "feat(api): project-level analytics overview endpoint"
```

---

### Task 6: Excel export — financial, key-person and M&E-progress columns/breakdowns

**Files:**
- Modify: `excel_export.py` (`DATA_COLUMNS`, `build_households_workbook`, new breakdown call)
- Modify: `main.py` (`export_households_xlsx` row-building — pass the primary support package's fields into each row dict)
- Test: `tests/test_api.py` (extend `ExportTests`)

**Interfaces:**
- Consumes: `household_dict(h)` (Task 2 keys) plus, per Decision 3, the primary support package's fields flattened onto the export row dict (not part of `household_dict` itself, since that's an API-wide function — build this flattening only inside `export_households_xlsx`, to avoid changing the shape every API consumer of `household_dict` gets).
- Produces: `DATA_COLUMNS` gains 5 entries: `("Người đầu mối", "key_person_name", 18, "text")`, `("SĐT đầu mối", "key_person_phone", 14, "text")`, `("Nguồn tiền", "funding_source", 16, "text")`, `("Tiền mặt hỗ trợ (VND)", "support_cash_vnd", 16, "int")`, `("Đối ứng (VND)", "counterpart_vnd", 16, "int")`.
- Produces: `build_households_workbook` adds a 5th breakdown section "5. Theo nguồn tiền" via the existing `_breakdown_table` helper, keyed on `"funding_source"`.

- [ ] **Step 1: Write the failing test**

```python
def test_xlsx_includes_financial_and_key_person_columns(self):
    h = auth("mcnv_pm")
    hh_id = new_hh(h, key_person_name="Chị Hồ Thị Lan", key_person_phone="0905123456").json()["id"]
    client.post(f"/api/households/{hh_id}/support", headers=h,
                 json={"funding_source": "MCNV", "support_cash_vnd": 4000000, "counterpart_vnd": 500000})
    r = client.get("/api/export/households.xlsx", headers=h)
    wb = openpyxl.load_workbook(io.BytesIO(r.content))
    data = wb["Dữ liệu hộ"]
    header = [c.value for c in next(data.iter_rows(min_row=1, max_row=1))]
    self.assertIn("Người đầu mối", header)
    self.assertIn("Nguồn tiền", header)
    summary = wb["Tổng hợp"]
    self.assertTrue(any(c.value == "5. Theo nguồn tiền" for row in summary.iter_rows() for c in row))
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_api.ExportTests.test_xlsx_includes_financial_and_key_person_columns -v`
Expected: FAIL (`AssertionError`)

- [ ] **Step 3: Implement**

In `main.py`'s `export_households_xlsx`, after building `rows = [household_dict(h) for h in scoped_households(...)]`, flatten the primary package onto each row before passing to `build_households_workbook`: fetch the matching `Household` objects (already available via the query inside `scoped_households`, or re-look-up by id) and set `row["funding_source"] = h.support_packages[0].funding_source if h.support_packages else ""`, similarly for `support_cash_vnd`/`counterpart_vnd` (default `0`). Simplest approach: change `scoped_households` usage in this one route only to keep the `Household` objects (`hh_objs = scoped_households(...)`) and zip `household_dict(h)` with the flattening in the same loop, rather than changing `household_dict` itself. In `excel_export.py`, add the 5 columns to `DATA_COLUMNS` and add a `row = _breakdown_table(summary, row, last_row, "5. Theo nguồn tiền", "funding_source", sorted({h["funding_source"] for h in rows if h["funding_source"]}))` call after the existing model-group breakdown.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_api.ExportTests -v`
Expected: PASS (including the pre-existing `test_xlsx_export_formulas_match_api_totals`, which pins exact cell addresses — re-run it and fix any shifted cell references caused by the new columns before committing)

- [ ] **Step 5: Run the full suite**

Run: `python -m unittest discover -s tests -v`
Expected: all PASS

- [ ] **Step 6: Commit**

```bash
git add excel_export.py main.py tests/test_api.py
git commit -m "feat(export): add key-person, financial and funding-source columns to xlsx report"
```

---

### Task 7: Household form & filter bar — key person, financial package, stage/cycle, status

**Files:**
- Modify: `static/index.html` (household form fields in `#modal-hh`, filter selects in `#v-households .filters`)
- Modify: `static/app.js` (`openHhForm`, `submitHhForm`, `hlFilters`, `matchHH`, `buildSelects`)
- Modify: `static/i18n.js` (new keys + `DATA_EN` entries for the enum values)

**Interfaces:**
- Consumes: `household_dict` keys from Task 2 (`key_person_name`, `current_stage`, `household_status`), the `POST /api/households/{id}/support` route from Task 3 for a one-shot "initial support package" field group inside the same form.
- Produces: new filter selects `#hl-stage`, `#hl-hhstatus` wired to `renderHouseholds()` exactly like the existing `#hl-model`/`#hl-status`. `hlFilters()` gains `stage: val("hl-stage")`, `hhstatus: val("hl-hhstatus")`. `matchHH` gains the matching `if (f.stage && f.stage !== "ALL" && h.current_stage !== f.stage) return false;` / same for `hhstatus`.

- [ ] **Step 1: Add the HTML**

In `static/index.html`'s `#v-households .filters` (`:333-339`), add `<select id="hl-stage" onchange="renderHouseholds()"></select>` and `<select id="hl-hhstatus" onchange="renderHouseholds()"></select>`. In `#modal-hh`'s `.form-grid` (`:424-450`), add inputs: `#f-key-name` (text, maxlength 120), `#f-key-phone` (text, maxlength 30), `#f-stage` (select), `#f-hhstatus` (select), and a `full`-width mini fieldset for the initial package: `#f-fund-source` (text), `#f-cash` (number), `#f-counterpart` (number) — only shown/required when creating (`id ? "none" : ""` display, mirroring how `#f-status-wrap` already toggles on `!!h` at `app.js:1004`), since editing financials happens through the profile panel's support-package history in Task 8, not this form.

- [ ] **Step 2: Add i18n keys**

In `static/i18n.js`, add VI/EN pairs for: `fm_key_name`, `fm_key_phone`, `fm_stage`, `fm_hhstatus`, `fm_fund_source`, `fm_cash`, `fm_counterpart`, `fm_initial_support_hint` (explains the one-time-at-creation note), `th_stage`, `th_hhstatus`, and `DATA_EN` entries for the four `current_stage` codes and three `household_status` codes (e.g. `"cap_phat": "Disbursed"`, `"theo_doi_3m": "3-month follow-up"`, `"theo_doi_6m": "6-month follow-up"`, `"nghiem_thu": "Final review"`; `"tot": "Good"`, `"can_ho_tro": "Needs support"`, `"rui_ro": "At risk"`).

- [ ] **Step 3: Implement the JS**

In `app.js`: add `const stageOpts = withAll => [...(withAll?[{v:"ALL",l:t("common_all")}]:[]), ...["cap_phat","theo_doi_3m","theo_doi_6m","nghiem_thu"].map(v=>({v,l:tv(v)}))];` and the equivalent `hhStatusOpts` for `["tot","can_ho_tro","rui_ro"]`. In `buildSelects()`, add `fillSelect("hl-stage", stageOpts(true)); fillSelect("hl-hhstatus", hhStatusOpts(true)); fillSelect("f-stage", stageOpts(false)); fillSelect("f-hhstatus", hhStatusOpts(false));`. Update `hlFilters()` and `matchHH()` as in Interfaces. In `openHhForm`, set `$("f-key-name").value = h ? h.key_person_name : ""`, same for phone/stage/hhstatus, and show/hide the initial-package fieldset by `id` as described in Step 1. In `submitHhForm`, add `key_person_name`, `key_person_phone` to the shared `common` body object; for the create branch only, after `saved = await api("/api/households", {...})`, if any of `f-fund-source`/`f-cash`/`f-counterpart` is non-empty, immediately `await api("/api/households/" + id + "/support", {method:"POST", body:{funding_source: val("f-fund-source").trim(), support_cash_vnd: +val("f-cash")||0, counterpart_vnd: +val("f-counterpart")||0}})`. Send `current_stage`/`household_status` on both create and update paths.

- [ ] **Step 4: Manual verification**

Start the app (`python -m uvicorn main:app --reload` from `mcnv_propoor_app/`), log in as `mcnv_pm`, open "Thêm hộ mới", fill in key person + initial package fields, save, and confirm the new household appears with the stage/status chosen; then filter the households list by the new stage/status selects and confirm it narrows correctly; switch the language toggle and confirm every new label and enum value translates (no raw key strings visible).

- [ ] **Step 5: Commit**

```bash
git add static/index.html static/app.js static/i18n.js
git commit -m "feat(ui): key-person, stage/status fields and filters on the household form"
```

---

### Task 8: Profile panel — Key Person, Financials, Stage & extended M&E round display

**Files:**
- Modify: `static/app.js` (`openProfile`)
- Modify: `static/i18n.js` (new keys)

**Interfaces:**
- Consumes: `household_detail`'s `support_packages` (Task 3), `key_person_name`/`key_person_phone`/`current_cycle`/`current_stage`/`household_status`/`last_updated_at` (Task 2), rounds' `update_frequency`/`field_officer_name`/`form_progress_pct`/`next_due_date`/`overdue` (Task 4).

- [ ] **Step 1: Add i18n keys**

`prof_sec_keyperson`, `prof_sec_financials`, `prof_sec_stage`, `prof_fund_source`, `prof_cash`, `prof_inkind`, `prof_counterpart`, `prof_disb_status`, `prof_cycle`, `prof_last_updated`, `th_officer`, `th_due`, `badge_overdue`.

- [ ] **Step 2: Implement**

In `openProfile`'s template (`app.js:769-805`), add three `.psec` blocks after the existing `prof_sec_support` block: (a) Key Person — `key_person_name`/`key_person_phone` via `kv()`, hidden entirely (`d.key_person_name ? ... : ""`) when both are empty; (b) Financials — if `d.support_packages.length`, render one row per package (`funding_source`, `support_cash_vnd` via `num()`, `support_inkind_desc` + value, `counterpart_vnd`, `disbursement_status` via `tv()`), else `<div class="muted">${t("common_none")}</div>`; (c) Stage — `current_cycle`, `current_stage` via `tv()`, `household_status` via `tv()` as a colored `badge` (reuse `b-ok`/`b-warn`/`b-bad` classes keyed off the status value), `last_updated_at`. In the existing rounds table (`:796-801`), add two `<th>`/`<td>` columns for `field_officer_name` and, when `r.overdue`, a `badge_overdue` badge next to the date.

- [ ] **Step 3: Manual verification**

Open a household profile with a support package and an overdue round added in earlier manual testing; confirm all new sections render with correct values in both VI and EN, and that a household with no package/no key person shows the "none" placeholder instead of breaking the panel.

- [ ] **Step 4: Commit**

```bash
git add static/app.js static/i18n.js
git commit -m "feat(ui): show key person, financial history and stage in the household profile"
```

---

### Task 9: Field-officer M&E progress table (in the existing M&E view) + direct Excel export shortcut

**Files:**
- Modify: `static/index.html` (`#v-me`)
- Modify: `static/app.js` (`renderMe`)
- Modify: `static/i18n.js` (new keys)

**Interfaces:**
- Consumes: `GET /api/analytics/overview` (Task 5).
- Produces: a new card in `#v-me`, below the existing KPI grid and above the per-household table, showing `me_progress.on_time`/`overdue`/`no_schedule`/`risk_flagged` as KPI tiles (reuse the `card()` helper already defined in `renderMe`, `app.js:1084`) and, per spec bullet 3, a `data-i18n="rep_export_xlsx_btn"`-labelled button calling the existing `downloadXlsx()` directly from this view.

- [ ] **Step 1: Add the HTML**

In `static/index.html`'s `#v-me` (`:353-365`), add `<div class="kpi-grid" id="me-officer-kpis"></div>` right after `#me-kpis`, and a button `<button class="btn ghost sm" onclick="downloadXlsx()" data-i18n="rep_export_xlsx_btn"></button>` near the page head, gated by `can("export")` the same way `#btn-export-xlsx` already is in `applyI18n()` (`app.js:130`) — add this button's id to that same show/hide line.

- [ ] **Step 2: Add i18n keys**

`kpi_me_on_time`, `kpi_me_overdue`, `kpi_me_no_schedule`, `kpi_me_risk_flagged`.

- [ ] **Step 3: Implement**

In `renderMe()` (`app.js:1079-1095`), make it `async`, call `const ov = await api("/api/analytics/overview")` at the top, and render `$("me-officer-kpis").innerHTML` using the existing local `card()` helper with `ov.me_progress.on_time/overdue/no_schedule/risk_flagged`. Update the call site in `renderView` (`app.js:113`, `else if (id === "me") renderMe();`) to `await renderMe();` since it is now async.

- [ ] **Step 4: Manual verification**

Open the M&E tab, confirm the new KPI tiles show numbers consistent with the per-household table below them (e.g. overdue count matches the number of rows whose round carries an overdue badge from Task 8), and confirm the export button downloads the same `.xlsx` as the Reports tab's button.

- [ ] **Step 5: Run the full backend test suite one more time (nothing in this task touches it, but confirm the branch is clean)**

Run: `python -m unittest discover -s tests -v`
Expected: all PASS

- [ ] **Step 6: Commit**

```bash
git add static/index.html static/app.js static/i18n.js
git commit -m "feat(ui): field-officer M&E progress KPIs and direct Excel export in the M&E tab"
```
