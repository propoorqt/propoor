# Ribbon Navigation + Clickable KPI Design

## Intent and why

The user wants the app's navigation restyled after a reference screenshot of
an unrelated forestry FSC system: a horizontal ribbon of icon tiles across
the top of the page (with dropdown sub-menus for tiles that have more than
one destination), replacing the current 248px-wide left sidebar
(`static/index.html:39` `.nav`, populated by `app.js`'s `renderNav()`) on
every screen of the app, not just the dashboard. Reference screenshots
(FSC Sustainable Forest Management System) were supplied by the user; their
content (forest-plot KPIs, FSC menu labels) is not relevant — only the
layout is being borrowed.

The user also wants the dashboard's KPI tiles (`#kpi-grid`, built in
`loadDash()`) to become clickable shortcuts that jump straight to the
relevant filtered view, instead of being static numbers.

## Goals

- Replace the left sidebar with a horizontal ribbon of tiles, one tile per
  existing `NAV` group (`static/app.js:70-83`): Tổng quan, Dữ liệu hiện
  trường, Báo cáo, Quản trị. A tile with one item (Tổng quan, Báo cáo)
  navigates directly on click. A tile with multiple items (Dữ liệu hiện
  trường → Map/Households/M&E/Offline-soon; Quản trị → Users/Audit) opens a
  dropdown list of its items on click, matching the current sidebar's
  items 1:1 — no items added or removed.
- Keep today's RBAC-based show/hide behavior unchanged in effect: a tile or
  item never appears if the signed-in user lacks every permission in its
  `need` array, exactly as `renderNav()` already filters today.
- Make the dashboard's `#kpi-grid` tiles that map onto an *already-existing*
  filter clickable, navigating to that view with the filter pre-applied:
  - "Hộ đã giám sát" (`monitored_households`) → M&E view,
    `#me-filter` = `monitored`
  - "Hộ chưa giám sát" (`not_monitored_households`) → M&E view,
    `#me-filter` = `not`
  - "Cảnh báo rủi ro" (`risk_alerts`) → M&E view, `#me-filter` = `risk`
  - "Chậm tiến độ" (`delayed_households`) → M&E view, `#me-filter` = `delayed`
  - "Hộ đã nhập / mục tiêu" (`total_households`) → Households view, no filter
  - "Hỗ trợ (triệu VND)" (`total_budget_m`) → Reports view, no filter
  Tiles with no existing matching filter ("Hộ đã xác minh", "Chưa có tọa
  độ", "Tỷ lệ phụ nữ làm chủ") stay informational (not clickable) — adding
  new filters for them is out of scope (see Non-goals).
- Keep the existing bilingual VI/EN system (`static/i18n.js`) and the
  light `#FFFFFF`/`#F8FAFC`/`#1B5E20` theme; no new colors beyond the
  existing `--g`/`--g2`/`--g3`/`--g-soft`/`--warn`/`--danger` tokens.
- Keep the app usable at phone width: today's sidebar already collapses to
  an overlay below a breakpoint (`static/index.html:185`); the ribbon needs
  an equivalent mobile behavior (e.g. collapsing tiles into a horizontally
  scrollable row, or into the existing hamburger-triggered overlay).

- **Settings tile hosts the existing RBAC-visible content, relocated
  only — no new permission-editing feature.** The current `Quản trị` ribbon
  tile (today: Users, Audit — both gated on `manage_users`) is renamed
  `Cài đặt` / `Settings` and becomes the home for `v-users` (which already
  shows the read-only role/permission chip table, `app.js`'s
  `renderUsers()`) and `v-audit`. Same two destinations, same `need`
  arrays, same permission gating — only the tile's label/icon and grouping
  change. No `PUT /api/roles` or any permission-editing UI is added; that
  stays a possible future Settings feature, not built now.
- **Universal top-bar search**, reusing the already-present but unused
  `search_placeholder` i18n key. A single `<input>` in the `.topbar`
  (visible to everyone, since it degrades gracefully — see below). On
  input (debounced), it searches two local, already-loaded sources and
  shows a dropdown of up to ~8 results:
  - **Households** — over `S.hh` (already loaded for any role with
    `"view"`; for `viewer`-only accounts `S.hh` is never populated by
    `reloadData()`, so this source is simply empty for them — no new
    fetch, no new permission check needed). Match `smart_id`, `head_name`,
    `beneficiary_woman_name`, `key_person_name`, `key_person_phone`
    case/diacritic-insensitively (reuse the existing `fold()` helper used
    by map search). Clicking a household result calls `openProfile(id)`.
  - **Menu destinations** — over the same `NAV` array the ribbon is built
    from (already filtered through `can(...)`, so a result never points
    somewhere the user can't open). Match each item's translated label.
    Clicking a menu result calls `go(id)`.
  No new backend endpoint; this is pure client-side filtering of data the
  app already holds.

## Non-goals

- Do not add new household-list filters (e.g. "unlocated", "woman-headed",
  "verified") to make the remaining KPI tiles clickable. That is a
  separate, later request if the user wants it.
- Do not change what RBAC permits — only how the allowed set of
  destinations is drawn on screen. `perms_of()`/`require()`/`check_scope()`
  on the backend are untouched; `allowedViews()`/each item's `need` array
  stay the source of truth for *which* items can appear.
- Do not build permission-editing (admin changes a role's permission set
  from the UI). Settings only relocates the existing read-only
  Users/Roles/Audit screens; see Goals above. If the user later wants
  editable RBAC, that is new backend + UI scope for a separate request.
- Do not build server-side/full-text search, fuzzy ranking, or search
  across anything beyond households + menu destinations (e.g. GIS
  features, media, audit logs are not search targets in this pass).
- Do not restyle the org-info bar seen in the reference image's second row
  beyond what already exists. `i18n.js` already carries unused
  `org_badge`/`org_desc`/`project_code` keys from an earlier, abandoned
  pass at this same idea — Builder may reuse those strings for an org-info
  bar under the top bar if it fits cleanly, but it is optional, not
  required by this plan.

## Anti-goals

- The ribbon must not hide or crowd out any destination that the sidebar
  currently exposes — every `NAV` item must remain reachable in exactly
  as many clicks as today (1 for a single-item group's tile, 2 for a
  dropdown item: open dropdown, click item).
- Must not break deep-linking: `location.hash` / `go(id)` must keep working
  identically — a bookmarked `#me` URL still lands on the M&E view.

## Constraints

- Pure VI/EN bilingual, no third language.
- Light theme only (`CLAUDE.md` project rule) — no dark ribbon/mega-menu
  panel, unlike the dark-chip style in the reference images.
- Must not regress any of the 50 passing backend tests (none of this
  touches the backend) nor the manual Playwright smoke checks used so far
  in this project for UI changes.
- Git history: this is UI-only, no schema/API changes, so no new
  migration/endpoint work is implied.

## Decided (the "how" calls already made)

- **Data source for the ribbon stays `NAV`** (`static/app.js:70-83`) — no
  new config file. Each group becomes one ribbon tile; a group's `items`
  array becomes its dropdown (if `items.length > 1`) or its direct target
  (if `items.length === 1`).
- **Global replacement**: the ribbon replaces `.nav`/`#nav` on every view,
  not just the dashboard (confirmed by the user pointing at the FSC
  reference, which has no sidebar anywhere).
- **KPI-to-filter wiring is a small, explicit mapping** (listed in Goals
  above) hardcoded as a lookup next to `loadDash()`, not a generic
  "any KPI can declare a target" framework — there are only 6 clickable
  tiles and no indication more are coming before a human asks.
- **Mobile**: reuse the existing hamburger (`#nav-toggle`/`toggleNav()`)
  pattern rather than inventing a second mobile nav; the builder picks
  the exact collapse breakpoint/visual treatment following the existing
  `@media` block at `static/index.html:185`.
- **Viewer-role KPI tiles**: the real `viewer` role (`seed_data.py`,
  `permissions="view_summary"` only, no `"view"`) cannot open Households
  or M&E. 5 of the 6 newly-clickable KPI tiles target those views. Builder
  check flagged this; call made here rather than asking the user, since it
  is a direct application of the existing pattern at `app.js:267`
  (`if (can("view")) ...` already hides view-gated dashboard content from
  `viewer`): the 5 tiles targeting Households/M&E render as plain,
  non-clickable numbers (no pointer cursor, no onclick) for any user
  without `"view"` in their permission set; only "Hỗ trợ (triệu VND)" →
  Reports stays clickable for everyone, since Reports already accepts
  `["view", "view_summary"]`.

## What's left to the builder

- Exact HTML/CSS for the ribbon tiles and their dropdown panels (sizing,
  icon treatment, active/hover states, dropdown open/close interaction —
  click-to-toggle vs. hover, matching whichever seems more reliable on
  both desktop and the mobile collapse path).
- Whether the org-info bar (reusing the dormant i18n keys) is included in
  this pass or left for later — builder's judgment per the Non-goals note
  above; if included, it must not duplicate information already in the
  top `.topbar`.
- Exact function/CSS-class names inside `app.js`/`index.html`, as long as
  `renderNav()`'s role (building the nav DOM from `NAV`, filtered by
  `can()`) and `go(id)`'s role (switching `.view`/updating the hash) are
  preserved or cleanly replaced with equivalent behavior.
