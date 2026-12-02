# Ribbon Navigation + Clickable KPIs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the MCNV PRO-POOR app's left sidebar with a horizontal ribbon of dropdown tiles (used on every screen), make 6 dashboard KPI tiles navigate to a pre-filtered view, relabel the admin tile as "Cài đặt"/"Settings", and add a client-side universal search box to the top bar.

**Architecture:** Pure front-end change to `mcnv_propoor_app/static/{index.html,app.js,i18n.js}`. The existing `NAV` data array, `go(id)`/`allowedViews()`/`can(...)` RBAC gate, and per-view `renderX()` functions are reused unchanged in *role*; only how navigation is drawn and entered changes. No backend, schema, or API changes.

**Tech Stack:** Vanilla JS, vanilla CSS (no build step), Chart.js (unaffected), Playwright (for manual/smoke verification — this project has no JS unit-test framework).

**Spec:** `docs/superpowers/specs/2026-11-17-ribbon-nav-design.md`

## Global Constraints

- Pure VI/EN bilingual (`static/i18n.js`) — every new label needs both languages; no third language.
- Light theme only: `#FFFFFF`/`#F8FAFC` backgrounds, `#1B5E20` (`--g`) accent — no dark ribbon/dropdown panel.
- No backend/schema/API changes of any kind.
- Must not regress the existing 50 passing backend tests (`python -m unittest discover -s tests -v` from `mcnv_propoor_app/`) — expected to stay untouched since nothing here changes Python code, but run it once at the end to confirm.
- No JS test framework exists in this project. Every task's test step is a short, throwaway Playwright script run against a **copy** of the real `mcnv_propoor.db` in a scratch directory — never the tracked file directly. Pattern (established earlier this session):
  1. Copy `mcnv_propoor_app/mcnv_propoor.db` to a scratch dir.
  2. Start the server in the background: `DATABASE_URL="sqlite:///<scratch>/mcnv_propoor.db" python -m uvicorn main:app --host 127.0.0.1 --port 8010` (run from `mcnv_propoor_app/`).
  3. Wait for `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8010/login` to return 200.
  4. Run the task's Playwright script against `http://127.0.0.1:8010`.
  5. Stop the background server.
  Demo accounts (from `tests/test_api.py`'s `auth()`/`RbacTests`, password `mcnv2026` for all): `mcnv_pm` (admin/PM, every permission), `field_hp` (commune-scoped field officer, `view`+`edit`+`create`, no `manage_users`), `commune_hl` (commune staff, `view`+`edit`, no `create`), `viewer_me` (`view_summary` only — no `view`, no `manage_users`).
  Before each task's commit, also run `node --check static/app.js` and `node --check static/i18n.js`.
- Git: commit after each task (Conventional Commits).

## Review Focus

- Viewer-role (`viewer_me`) must see 5 of the 6 newly-clickable KPI tiles as plain numbers — no pointer cursor, no click, no navigation — since `viewer_me` cannot open Households or M&E. Only the Reports-targeting KPI stays clickable. (Task 3)
- Deep-linking must still work after the sidebar is replaced: loading `/#me`, `/#users`, etc. directly (or via browser back/forward) must land on that view with its ribbon tile marked active, exactly as the old sidebar did. (Task 1)
- A ribbon dropdown must close on an outside click and on Escape, and must not break the existing Escape handler (`static/app.js:1207-1215`), which already closes the feature-save modal / cancels a map draw / closes the profile panel depending on what's open. (Task 1)
- The universal search must degrade gracefully for `viewer_me`, whose `S.hh` is never populated (`reloadData()` skips the fetch entirely when `!can("view")`): typing a household name must show zero household results without throwing, while a matching menu-destination result still appears. (Task 5)
- At the mobile breakpoint (`max-width: 900px`), every `NAV` destination reachable on desktop must still be reachable — the ribbon collapsing must not silently drop any destination behind a tile that no longer opens on a touch viewport. (Task 2)

---

## File Structure

- Modify `static/index.html`: replace the `.nav`/`#nav` sidebar markup+CSS with `.ribbon`/`#ribbon` (+ dropdown + mobile-overlay) markup+CSS; add the top-bar search input/dropdown; remove `.nav`'s now-dead CSS once the ribbon fully replaces it (end of Task 2).
- Modify `static/app.js`: `NAV` gains a per-group `ico`; `renderNav()` is rewritten in place to build the ribbon (kept under its existing name — it already has 4 call sites: `go()`, `changeLang()`, `submitHhForm()`, `boot()` — renaming it would mean touching all four for no benefit); new `toggleRibbonDropdown()`/`closeRibbonDropdown()`; `toggleNav()` repointed for the mobile fallback (Task 2); `loadDash()`'s `card()` helper gains an `onclick` arg and a new `goMeFiltered()` helper (Task 3); new `onSearchInput()`/`closeSearch()`/search-result-click handlers (Task 5).
- Modify `static/i18n.js`: `nav_g_admin`'s VI/EN text (Task 4); reuse the already-present `search_placeholder` key (Task 5); no new keys needed for Tasks 1–3 (all ribbon/dropdown text reuses existing `nav_*` keys).

---

### Task 1: Ribbon skeleton — replace the sidebar with tiles + dropdowns

**Files:**
- Modify: `static/index.html:27-50` (`.topbar`/`.body`/`.nav*` CSS), `static/index.html:219-220` (the `<div class="body"><nav class="nav" id="nav"></nav>` markup)
- Modify: `static/app.js:70-95` (`NAV`, `renderNav()`), `static/app.js:1207-1215` (Escape handler)

**Interfaces:**
- Consumes: `can(...perms)`, `t(key)`, `esc(s)`, `S.view`, `go(id)` (all existing, unchanged signatures).
- Produces: `NAV[i].ico: string` (one emoji per group, parallel to each item's existing `ico`). `renderNav(): void` now renders into `#ribbon` instead of `#nav`. `toggleRibbonDropdown(groupKey: string): void` and `closeRibbonDropdown(): void` — module-level `let openDropdownKey = null` tracks which group's dropdown (if any) is open; Task 2 and Task 5 reuse `closeRibbonDropdown`'s pattern for their own dropdown.

- [ ] **Step 1: Add `ico` to every `NAV` group and rewrite `renderNav()`**

In `static/app.js`, add `ico: "📊"` to the `nav_g_overview` group, `ico: "🗺️"` to `nav_g_field`, `ico: "📥"` to `nav_g_reports`, `ico: "🔐"` to `nav_g_admin` (same icon the `users` item already uses — Task 4 may revisit). Replace `renderNav()`'s body: for each group, filter `items` by `can(...i.need)`; skip the group entirely if nothing survives; if exactly one item survives, render a single `<button class="ribbon-tile">` whose `onclick="go('<id>')"` and whose `active` class is added when `S.view === item.id`; if more than one item survives, render a `<div class="ribbon-tile-wrap">` containing the tile button (`onclick="toggleRibbonDropdown('<group.g>')"`, with a `▾` chevron span, `active` class added when any surviving item's `id === S.view`) plus a sibling `<div class="ribbon-dropdown" id="rd-<group.g>">` holding one `<button class="ribbon-dropdown-item">` per surviving item (same `soon`-disabled rendering the old sidebar used, same `active` class rule as the old `.nav-item.active`). Reset `openDropdownKey = null` at the top of `renderNav()` so a rebuild never leaves a stale reference to a destroyed element.

- [ ] **Step 2: Implement dropdown open/close**

```js
let openDropdownKey = null;
function closeRibbonDropdown() {
  if (!openDropdownKey) return;
  const el = $("rd-" + openDropdownKey);
  if (el) el.classList.remove("on");
  openDropdownKey = null;
}
function toggleRibbonDropdown(key) {
  const wasOpen = openDropdownKey === key;
  closeRibbonDropdown();
  if (!wasOpen) { $("rd-" + key).classList.add("on"); openDropdownKey = key; }
}
document.addEventListener("click", e => {
  if (openDropdownKey && !e.target.closest(".ribbon-tile-wrap")) closeRibbonDropdown();
});
```

Add `else if (openDropdownKey) closeRibbonDropdown();` as the first `else if` inside the existing `if (e.key === "Escape")` branch at `static/app.js:1208`, before the `M.map` check — a one-line insertion into the existing handler, not a new listener.

- [ ] **Step 3: Replace the sidebar HTML/CSS**

In `static/index.html`, replace `<nav class="nav" id="nav"></nav>` (line 220) with `<div class="ribbon" id="ribbon"></div>` placed as a full-width sibling directly after `</header>` and before `<div class="body">` (not inside it — the ribbon is a horizontal strip above the content, not a column beside it). Update `.body` (line 37) to drop the now-nav-less flex row (`display: block` is enough; `<main>` is its only child). Replace the `.nav`/`.nav-group`/`.nav-item*` CSS block (lines 39-46) with `.ribbon` (flex row, `background: var(--card)`, `border-bottom: 1px solid var(--bd)`), `.ribbon-tile-wrap` (`position: relative`), `.ribbon-tile` (flex column, centered icon+label, `padding: 10px 18px`, `border-right: 1px solid var(--bd)`, `cursor: pointer`), `.ribbon-tile.active` (`background: var(--g-soft)`, `color: var(--g)`, `border-bottom: 3px solid var(--g)`, matching the old `.nav-item.active` accent), `.ribbon-tile .chev` (small, `margin-left: 4px`), `.ribbon-dropdown` (`position: absolute`, `top: 100%`, `left: 0`, `min-width: 220px`, `background: #fff`, `border: 1px solid var(--bd)`, `box-shadow: 0 8px 24px rgba(0,0,0,.12)`, `display: none`, `z-index: 1150`), `.ribbon-dropdown.on` (`display: block`), `.ribbon-dropdown-item` (block-level button, same padding/hover/soon-tag treatment the old `.nav-item`/`.soon-tag` had).

- [ ] **Step 4: Write the Playwright check**

Scratch-copy the DB, start the server on port 8010 (see Global Constraints), then:

```python
from playwright.sync_api import sync_playwright
BASE = "http://127.0.0.1:8010"
with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page()
    def login(user):
        page.goto(BASE + "/login")
        page.fill("#username", user); page.fill("#password", "mcnv2026")
        page.click("#btn-login"); page.wait_for_url(BASE + "/"); page.wait_for_selector("#ribbon")

    login("mcnv_pm")
    assert page.locator(".ribbon-tile-wrap").count() >= 2, "field-data and admin groups should be dropdowns"
    page.click("#ribbon >> text=Dữ liệu hiện trường")
    page.wait_for_selector("#rd-nav_g_field.on")
    page.click("#rd-nav_g_field >> text=Hồ sơ hộ hưởng lợi")
    page.wait_for_selector("#v-households.on")
    assert "#households" in page.url
    assert page.locator("#rd-nav_g_field.on").count() == 0, "dropdown should close after navigating"
    # outside click closes an open dropdown
    page.click("#ribbon >> text=Dữ liệu hiện trường")
    page.wait_for_selector("#rd-nav_g_field.on")
    page.click("body", position={"x": 5, "y": 400})
    assert page.locator("#rd-nav_g_field.on").count() == 0
    # Escape closes it too
    page.click("#ribbon >> text=Dữ liệu hiện trường")
    page.wait_for_selector("#rd-nav_g_field.on")
    page.keyboard.press("Escape")
    assert page.locator("#rd-nav_g_field.on").count() == 0
    # deep link
    page.goto(BASE + "/#users")
    page.wait_for_selector("#v-users.on")
    assert "active" in (page.locator("#rd-nav_g_admin .ribbon-dropdown-item.active").get_attribute("class") or "")

    login("viewer_me")
    assert page.locator("#ribbon >> text=Dữ liệu hiện trường").count() == 0
    assert page.locator("#ribbon >> text=Quản trị").count() == 0
    assert page.locator("#ribbon >> text=Báo cáo").count() == 1

    print("TASK1 OK"); b.close()
```

Run it; fix anything that fails; stop the background server.

- [ ] **Step 5: Commit**

```bash
git add static/index.html static/app.js
git commit -m "feat(ui): replace sidebar with a horizontal ribbon of dropdown tiles"
```

---

### Task 2: Mobile fallback + final sidebar CSS cleanup

**Files:**
- Modify: `static/index.html:182-194` (the `max-width: 900px` block), plus the same file's ribbon markup from Task 1
- Modify: `static/app.js` (`toggleNav()`)

**Interfaces:**
- Consumes: `closeRibbonDropdown()`, `NAV`, `can(...)` (Task 1).
- Produces: `toggleNav(): void` now toggles a mobile overlay (`#mobile-nav`) instead of the removed `#nav`.

- [ ] **Step 1: Add a mobile overlay nav**

In `static/index.html`, add `<div class="mobile-nav" id="mobile-nav"></div>` right after `#ribbon` (hidden by default via CSS, shown only under the 900px breakpoint when toggled `.on`, fixed-position full-height overlay like the old `.nav.on` behavior at the old line 185-186). It is populated the same way the old sidebar was: flat list of every allowed `NAV` item (not grouped into tiles — a plain vertical list is simplest and already proven at this breakpoint), each item's button calling `go(id)` same as before.

- [ ] **Step 2: Wire rendering and the breakpoint CSS**

Add a `renderMobileNav()` function (same filtering logic as the old sidebar body: one `<button class="nav-item">` per allowed item, grouped under `<div class="nav-group">` headers, reusing the still-present `.nav-item`/`.nav-group` CSS classes — keep those two classes rather than deleting them in Task 1, since this task still needs them). Call it from the same 4 places `renderNav()` is already called from (it's one line added next to each `renderNav()` call, or simplest: call it from inside `renderNav()` itself so every existing call site gets both for free). Add `#ribbon { display: none }` and `.mobile-nav` show/hide rules inside the existing `@media (max-width: 900px)` block; keep `#nav-toggle { display: inline-block }` from the old rule. Change `toggleNav()` to `$("mobile-nav").classList.toggle("on")`. Call `closeRibbonDropdown()` at the top of `toggleNav()` too, so opening the mobile overlay can't leave a desktop dropdown stuck open underneath (harmless on desktop since the overlay is hidden there, but keeps state consistent).

- [ ] **Step 3: Write the Playwright check**

Scratch-copy + start server as in Task 1. Set a mobile viewport and verify coverage:

```python
page.set_viewport_size({"width": 390, "height": 844})
# ... login as mcnv_pm ...
assert page.locator("#ribbon").is_hidden()
page.click("#nav-toggle")
page.wait_for_selector("#mobile-nav.on")
for label in ["Bảng điều khiển KPI", "Bản đồ hộ hưởng lợi", "Hồ sơ hộ hưởng lợi",
              "Giám sát & Đánh giá (M&E)", "Báo cáo & Xuất dữ liệu",
              "Người dùng & Phân quyền", "Nhật ký hệ thống"]:
    assert page.locator(f"#mobile-nav >> text={label}").count() == 1, label
page.click("#mobile-nav >> text=Hồ sơ hộ hưởng lợi")
page.wait_for_selector("#v-households.on")
print("TASK2 OK")
```

- [ ] **Step 4: Commit**

```bash
git add static/index.html static/app.js
git commit -m "feat(ui): mobile overlay nav for the ribbon, covering every destination"
```

---

### Task 3: Clickable KPI tiles with viewer-role gating

**Files:**
- Modify: `static/app.js` (`loadDash()`'s `card()` calls, plus a new `goMeFiltered()`)
- Modify: `static/index.html` (`.kpi.clickable` CSS)

**Interfaces:**
- Consumes: `go(id)`, `renderMe()`, `can("view")` (all existing).
- Produces: `card(cls, v, l, extra = "", onclick = ""): string` (existing `card()` gains a 5th optional arg). `goMeFiltered(filterValue: "monitored"|"not"|"risk"|"delayed"): Promise<void>`.

- [ ] **Step 1: Extend `card()` and add `goMeFiltered()`**

In `loadDash()`, change `card`'s signature to `(cls, v, l, extra = "", onclick = "") => `<div class="kpi ${cls}${onclick ? " clickable" : ""}"${onclick ? ` onclick="${onclick}"` : ""}><div class="kpi-val">${v}</div><div class="kpi-lbl">${esc(l)}</div>${extra}</div>``. Add, next to `loadDash()`:

```js
async function goMeFiltered(f) {
  await go("me");
  $("me-filter").value = f;
  await renderMe();
}
```

- [ ] **Step 2: Wire the 6 cards**

In the `cards` array inside `loadDash()`, pass the 5th arg: the `total_households` card (index 0) → `can("view") ? "go('households')" : ""`; `total_budget_m` (index 2) → `"go('reports')"` unconditionally; `monitored_households` (index 4) → `can("view") ? "goMeFiltered('monitored')" : ""`; `not_monitored_households` (index 5) → `can("view") ? "goMeFiltered('not')" : ""`; `delayed_households` (index 6) → `can("view") ? "goMeFiltered('delayed')" : ""`; `risk_alerts` (index 7) → `can("view") ? "goMeFiltered('risk')" : ""`. Leave `verified_households` (1), `woman_headed_pct` (3), and the `can("view")`-gated `unlocated_households` card unchanged (no 5th arg → stays non-clickable).

- [ ] **Step 3: Add the CSS**

In `static/index.html`'s `.kpi` rules, add `.kpi.clickable { cursor: pointer; transition: box-shadow .15s; } .kpi.clickable:hover { box-shadow: 0 2px 10px rgba(0,0,0,.08); }`.

- [ ] **Step 4: Write the Playwright check**

```python
# as mcnv_pm, on the dashboard:
page.wait_for_selector("#kpi-grid .kpi")
risk_tile = page.locator("#kpi-grid .kpi.clickable", has_text="Cảnh báo rủi ro")
assert risk_tile.count() == 1
risk_tile.click()
page.wait_for_selector("#v-me.on")
assert page.eval_on_selector("#me-filter", "el => el.value") == "risk"

page.goto(BASE); page.wait_for_selector("#kpi-grid .kpi")  # back to dashboard as the same user
budget_tile = page.locator("#kpi-grid .kpi.clickable", has_text="Triệu VND")
budget_tile.click()
page.wait_for_selector("#v-reports.on")

# login as viewer_me: the 5 households/M&E-targeting tiles must not be clickable
login("viewer_me")
page.wait_for_selector("#kpi-grid .kpi")
assert page.locator("#kpi-grid .kpi.clickable", has_text="Hộ đã giám sát").count() == 0
assert page.locator("#kpi-grid .kpi.clickable", has_text="Triệu VND").count() == 1  # still clickable
print("TASK3 OK")
```

- [ ] **Step 5: Commit**

```bash
git add static/app.js static/index.html
git commit -m "feat(ui): clickable dashboard KPI tiles that jump to a filtered view"
```

---

### Task 4: Relabel the admin tile as "Cài đặt" / "Settings"

**Files:**
- Modify: `static/i18n.js` (`nav_g_admin` in both `I18N.vi` and `I18N.en`)

**Interfaces:**
- Consumes/Produces: nothing new — `nav_g_admin`'s *value* changes, its key and the `NAV` group's `need`/`items` stay exactly as they are (`users`, `audit`, both `need: ["manage_users"]`).

- [ ] **Step 1: Change the two strings**

In `static/i18n.js`, change `nav_g_admin: "Quản trị"` to `nav_g_admin: "Cài đặt"` (VI block) and `nav_g_admin: "Administration"` to `nav_g_admin: "Settings"` (EN block).

- [ ] **Step 2: Write the Playwright check**

```python
login("mcnv_pm")
assert page.locator("#ribbon >> text=Cài đặt").count() == 1
page.click("#ribbon >> text=Cài đặt")
page.wait_for_selector("#rd-nav_g_admin.on")
assert page.locator("#rd-nav_g_admin >> text=Người dùng & Phân quyền").count() == 1
page.click("#rd-nav_g_admin >> text=Người dùng & Phân quyền")
page.wait_for_selector("#v-users.on")
page.click("#btn-en"); page.wait_for_timeout(200)
assert page.locator("#ribbon >> text=Settings").count() == 1
print("TASK4 OK")
```

- [ ] **Step 3: Commit**

```bash
git add static/i18n.js
git commit -m "feat(ui): relabel the admin ribbon tile as Cài đặt / Settings"
```

---

### Task 5: Universal search box

**Files:**
- Modify: `static/index.html` (`.topbar` — add the search input + results dropdown; CSS)
- Modify: `static/app.js` (new `onSearchInput()`, `closeSearch()`, result-click handlers)

**Interfaces:**
- Consumes: `S.hh`, `fold(s)`, `t(key)`, `esc(s)`, `openProfile(id)`, `go(id)`, `NAV` (all existing).
- Produces: `onSearchInput(): void` (bound to the new input's `oninput`), `closeSearch(): void`.

- [ ] **Step 1: Add the HTML**

In `static/index.html`'s `.topbar` (between `.brand` and `.top-right`, or wherever fits without crowding — builder's call on exact placement, not on markup shape), add:
```html
<div class="topbar-search">
  <input type="text" id="search-box" data-i18n-ph="search_placeholder" oninput="onSearchInput()" onkeydown="if(event.key==='Escape')closeSearch()">
  <div class="search-results" id="search-results"></div>
</div>
```
Add CSS: `.topbar-search { position: relative; flex: 1; max-width: 420px; margin: 0 16px; }`, `#search-box { width: 100%; ... }` (light input on the dark topbar — white background, matching `.map-search`'s existing look if that class is reusable), `.search-results { position: absolute; top: 100%; left: 0; right: 0; display: none; background: #fff; border: 1px solid var(--bd); box-shadow: 0 8px 24px rgba(0,0,0,.12); z-index: 1300; max-height: 320px; overflow-y: auto; }`, `.search-results.on { display: block; }`, `.search-result-item` (block button, padding, hover background `var(--g-soft)`, small muted sub-label for "household" vs "menu" kind).

- [ ] **Step 2: Implement the search**

```js
function closeSearch() { $("search-results").classList.remove("on"); }

function onSearchInput() {
  const q = val("search-box").trim();
  if (!q) { closeSearch(); return; }
  const fq = fold(q);
  const hhResults = S.hh.filter(h =>
    [h.smart_id, h.head_name, h.beneficiary_woman_name, h.key_person_name, h.key_person_phone]
      .some(v => v && fold(v).includes(fq))
  ).slice(0, 6);
  const navResults = NAV.flatMap(g => g.items)
    .filter(i => !i.soon && can(...i.need) && fold(t(i.k)).includes(fq))
    .slice(0, 4);
  if (!hhResults.length && !navResults.length) { closeSearch(); return; }
  $("search-results").innerHTML =
    hhResults.map(h => `<button class="search-result-item" onclick="openProfile(${h.id});closeSearch()">
      <b>${esc(h.smart_id)}</b> — ${esc(h.head_name)}</button>`).join("") +
    navResults.map(i => `<button class="search-result-item" onclick="go('${i.id}');closeSearch()">
      ${esc(t(i.k))}</button>`).join("");
  $("search-results").classList.add("on");
}

document.addEventListener("click", e => {
  if (!e.target.closest(".topbar-search")) closeSearch();
});
```

- [ ] **Step 3: Write the Playwright check**

```python
login("mcnv_pm")
page.fill("#search-box", "Giám sát")
page.wait_for_selector("#search-results.on")
assert page.locator("#search-results >> text=Giám sát & Đánh giá (M&E)").count() == 1
page.click("#search-results >> text=Giám sát & Đánh giá (M&E)")
page.wait_for_selector("#v-me.on")
assert page.locator("#search-results.on").count() == 0

# a household the demo data already has (adjust the query if this name isn't present)
rows = page.evaluate("S.hh.slice(0,1).map(h=>h.head_name)")
page.fill("#search-box", rows[0][:4])
page.wait_for_selector("#search-results.on")
page.click(".search-result-item >> nth=0")
page.wait_for_selector("#prof-panel.on")

login("viewer_me")
page.fill("#search-box", "ZZZ_definitely_not_a_name_12345")
page.wait_for_timeout(200)
assert page.locator("#search-results.on").count() == 0  # no crash, graceful empty
page.fill("#search-box", "Bảng điều khiển")
page.wait_for_selector("#search-results.on")  # menu results still work without S.hh
print("TASK5 OK")
```

- [ ] **Step 4: Run the full backend suite once more (nothing here touches it, but confirm the branch is clean)**

Run: `python -m unittest discover -s tests -v` (from `mcnv_propoor_app/`)
Expected: all PASS (50/50, unchanged by this plan)

- [ ] **Step 5: Commit**

```bash
git add static/index.html static/app.js
git commit -m "feat(ui): universal top-bar search over households and menu destinations"
```
