/* MCNV PRO-POOR M&E - application shell, dashboard, WebGIS, households, M&E, reports, admin.
   All user-entered text goes through esc() before reaching innerHTML. */
'use strict';

const token = localStorage.getItem("mcnv_token");
if (!token) location.href = "/login";
let me = JSON.parse(localStorage.getItem("mcnv_user") || "{}");
let PERMS = new Set(me.permissions || []);
const can = (...p) => p.some(x => PERMS.has(x));

const S = { meta: null, modelGroups: [], layerVisible: {}, hh: [], hhById: {}, gis: [], dash: null, view: null, profileId: null, profileDetail: null, editId: null, roles: [] };
let coordDirty = false;

// ---------------------------------------------------------------- helpers
const $ = id => document.getElementById(id);
const val = id => $(id) ? $(id).value : "";
const chk = id => $(id) ? $(id).checked : false;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nm = (o, base) => (getLang() === "vi" ? o[base + "_vi"] : o[base + "_en"]) ?? "";
const num = n => Number(n || 0).toLocaleString(getLang() === "vi" ? "vi-VN" : "en-US");
const fold = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

// Livelihood model groups are free text from the field intake sheet (e.g. "Nuôi lợn"), not a
// fixed H/T/N set, so colors/options are built from whatever S.modelGroups holds at the time.
const GROUP_PALETTE = ["#22C55E", "#38BDF8", "#F59E0B", "#A855F7", "#EF4444", "#14B8A6", "#EC4899",
  "#6366F1", "#84CC16", "#F97316", "#06B6D4", "#D946EF", "#64748B", "#CA8A04", "#0EA5E9", "#DC2626"];
function groupColor(name) {
  const groups = S.modelGroups || [];
  const i = groups.indexOf(name);
  return GROUP_PALETTE[(i < 0 ? 0 : i) % GROUP_PALETTE.length];
}
function distinctGroupsInData() {
  return [...new Set(S.hh.map(h => h.model_type))].sort((a, b) => a.localeCompare(b));
}

function toast(msg, isErr) {
  const el = document.createElement("div");
  el.className = "toast" + (isErr ? " err" : "");
  el.textContent = msg;
  $("toasts").appendChild(el);
  setTimeout(() => el.remove(), isErr ? 5000 : 2600);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || "GET",
    headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  if (res.status === 401) { logout(); throw new Error("401"); }
  if (!res.ok) {
    let d = "";
    try { d = (await res.json()).detail; } catch (e) { /* ignore */ }
    if (Array.isArray(d)) d = d.map(x => (x.loc || []).slice(1).join(".") + ": " + x.msg).join("; ");
    throw new Error(res.status === 403 ? t("err_denied") : (d || t("err_generic")));
  }
  return res.json();
}

function logout() {
  fetch("/api/auth/logout", { method: "POST", headers: { "Authorization": "Bearer " + token } }).catch(() => {});
  localStorage.removeItem("mcnv_token");
  localStorage.removeItem("mcnv_user");
  location.href = "/login";
}

function closeModal(id) { $(id).classList.remove("on"); }

// ---------------------------------------------------------------- navigation
const NAV = [
  { g: "nav_g_overview", ico: "📊", items: [{ id: "dashboard", k: "nav_dashboard", ico: "📊", need: ["view", "view_summary"] }] },
  { g: "nav_g_field", ico: "🗺️", items: [
    { id: "map", k: "nav_map", ico: "🗺️", need: ["view"] },
    { id: "households", k: "nav_households", ico: "👨‍👩‍👧", need: ["view"] },
    { id: "me", k: "nav_me", ico: "📈", need: ["view"] },
    { id: "offline", k: "nav_offline", ico: "🔄", soon: true, need: ["view"] }
  ] },
  { g: "nav_g_reports", ico: "📥", items: [{ id: "reports", k: "nav_reports", ico: "📥", need: ["view", "view_summary"] }] },
  { g: "nav_g_admin", ico: "🔐", items: [
    { id: "users", k: "nav_users", ico: "🔐", need: ["manage_users"] },
    { id: "audit", k: "nav_audit", ico: "🧾", need: ["manage_users"] }
  ] }
];
const allowedViews = () => NAV.flatMap(g => g.items).filter(i => !i.soon && can(...i.need)).map(i => i.id);

// ---------------------------------------------------------------- ribbon nav + dropdowns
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

function renderNav() {
  openDropdownKey = null;
  $("ribbon").innerHTML = NAV.map(g => {
    const items = g.items.filter(i => can(...i.need));
    if (!items.length) return "";
    const active = items.some(i => i.id === S.view);
    if (items.length === 1) {
      const i = items[0];
      return `<button class="ribbon-tile${active ? " active" : ""}" onclick="go('${i.id}')"><span class="ico">${g.ico}</span><span class="lbl">${esc(t(g.g))}</span></button>`;
    }
    return `<div class="ribbon-tile-wrap">
      <button class="ribbon-tile${active ? " active" : ""}" onclick="toggleRibbonDropdown('${g.g}')"><span class="ico">${g.ico}</span><span class="lbl">${esc(t(g.g))}</span><span class="chev">▾</span></button>
      <div class="ribbon-dropdown" id="rd-${g.g}">${items.map(i => i.soon
        ? `<button class="ribbon-dropdown-item soon" disabled><span class="ico">${i.ico}</span>${esc(t(i.k))}<span class="soon-tag">${esc(t("nav_soon"))}</span></button>`
        : `<button class="ribbon-dropdown-item${S.view === i.id ? " active" : ""}" onclick="go('${i.id}')"><span class="ico">${i.ico}</span>${esc(t(i.k))}</button>`
      ).join("")}</div>
    </div>`;
  }).join("");
  renderMobileNav();
}

function renderMobileNav() {
  $("mobile-nav").innerHTML = NAV.map(g => {
    const items = g.items.filter(i => can(...i.need));
    if (!items.length) return "";
    return `<div class="nav-group">${esc(t(g.g))}</div>` + items.map(i => i.soon
      ? `<button class="nav-item soon" disabled><span class="ico">${i.ico}</span>${esc(t(i.k))}<span class="soon-tag">${esc(t("nav_soon"))}</span></button>`
      : `<button class="nav-item${S.view === i.id ? " active" : ""}" onclick="go('${i.id}')"><span class="ico">${i.ico}</span>${esc(t(i.k))}</button>`
    ).join("");
  }).join("");
}

function toggleNav() { closeRibbonDropdown(); $("mobile-nav").classList.toggle("on"); }

async function go(id) {
  if (!allowedViews().includes(id)) id = allowedViews()[0];
  S.view = id;
  history.replaceState(null, "", "#" + id);
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("on", v.id === "v-" + id));
  $("mobile-nav").classList.remove("on");
  renderNav();
  try { await renderView(id); } catch (e) { if (e.message !== "401") toast(e.message, true); }
}

async function renderView(id) {
  if (id === "dashboard") await loadDash();
  else if (id === "map") { initMap(); renderMap(); setTimeout(() => M.map.invalidateSize(), 120); }
  else if (id === "households") renderHouseholds();
  else if (id === "me") await renderMe();
  else if (id === "reports") await renderReports();
  else if (id === "users") await renderUsers();
  else if (id === "audit") await renderAudit();
}

// ---------------------------------------------------------------- i18n + selects
function applyI18n() {
  const lang = getLang();
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-ph]").forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  $("btn-vi").classList.toggle("active", lang === "vi");
  $("btn-en").classList.toggle("active", lang === "en");
  $("user-badge").textContent = `${me.full_name || me.username} • ${nm(me, "role_name")}`;
  $("btn-add-hh").style.display = can("create") ? "" : "none";
  ["tool-point", "tool-line", "tool-poly"].forEach(id => { $(id).style.display = can("edit") ? "" : "none"; });
  $("btn-export-csv").style.display = $("btn-export-xlsx").style.display = $("btn-export-xlsx-me").style.display = can("export") ? "" : "none";
  $("rep-export-desc").textContent = can("export") ? t("rep_export_desc") : t("rep_no_export");
  $("btn-geojson").title = t("act_geojson");
  document.querySelectorAll(".map-tools .tool-btn").forEach(b => { const sp = b.querySelector("span"); if (sp) b.title = sp.textContent; });
}

function fillSelect(id, opts) {
  const el = $(id);
  if (!el) return;
  const prev = el.value;
  el.innerHTML = opts.map(o => `<option value="${esc(o.v)}">${esc(o.l)}</option>`).join("");
  if (opts.some(o => o.v === prev)) el.value = prev;
}

const communeOpts = () => {
  const o = S.meta.communes.map(c => ({ v: c.code, l: nm(c, "name") }));
  return o.length > 1 ? [{ v: "ALL", l: t("common_all") }, ...o] : o;
};
const villageOpts = (commune, withAll = true) => [
  ...(withAll ? [{ v: "ALL", l: t("common_all") }] : []),
  ...S.meta.villages.filter(v => !commune || commune === "ALL" || v.commune_code === commune)
    .map(v => ({ v: v.code, l: nm(v, "name") }))
];
const modelFilterOpts = withAll => [...(withAll ? [{ v: "ALL", l: t("common_all") }] : []), ...distinctGroupsInData().map(g => ({ v: g, l: tv(g) }))];
const stageOpts = withAll => [...(withAll ? [{ v: "ALL", l: t("common_all") }] : []), ...["cap_phat", "theo_doi_3m", "theo_doi_6m", "nghiem_thu"].map(v => ({ v, l: tv(v) }))];
const hhStatusOpts = withAll => [...(withAll ? [{ v: "ALL", l: t("common_all") }] : []), ...["tot", "can_ho_tro", "rui_ro"].map(v => ({ v, l: tv(v) }))];
const modelFormOpts = () => [...S.modelGroups.map(g => ({ v: g, l: tv(g) })), { v: "__other__", l: t("fm_model_other") }];
const statusOpts = withAll => [...(withAll ? [{ v: "ALL", l: t("common_all") }] : []), ...S.meta.statuses.map(s => ({ v: s, l: tv(s) }))];
const ETHNICITIES = ["Vân Kiều", "Pa Cô", "Khác"];
const POVERTY = ["Hộ nghèo", "Hộ cận nghèo"];

function buildSelects() {
  fillSelect("mf-commune", communeOpts());
  fillSelect("mf-village", villageOpts(val("mf-commune")));
  fillSelect("mf-status", statusOpts(true));
  fillSelect("mf-mon", [{ v: "ALL", l: t("common_all") }, { v: "monitored", l: t("f_mon_monitored") }, { v: "not", l: t("f_mon_not") }, { v: "risk", l: t("f_mon_risk") }, { v: "delayed", l: t("f_mon_delayed") }]);
  fillSelect("mf-ver", [{ v: "ALL", l: t("common_all") }, { v: "yes", l: t("f_ver_yes") }, { v: "no", l: t("f_ver_no") }]);
  fillSelect("mf-radius", [{ v: "0", l: t("map_radius_none") }, ...[1, 2, 5, 10].map(k => ({ v: String(k), l: `${k} km` }))]);
  fillSelect("hl-commune", communeOpts());
  fillSelect("hl-village", villageOpts(val("hl-commune")));
  fillSelect("hl-model", modelFilterOpts(true));
  fillSelect("hl-status", statusOpts(true));
  fillSelect("hl-stage", stageOpts(true));
  fillSelect("hl-hhstatus", hhStatusOpts(true));
  fillSelect("f-stage", stageOpts(false));
  fillSelect("f-hhstatus", hhStatusOpts(false));
  fillSelect("me-filter", [{ v: "ALL", l: t("common_all") }, { v: "not", l: t("f_mon_not") }, { v: "risk", l: t("f_mon_risk") }, { v: "delayed", l: t("f_mon_delayed") }, { v: "monitored", l: t("f_mon_monitored") }]);
  fillSelect("f-model", modelFormOpts());
  fillSelect("f-village", villageOpts(null, false).map(o => { const v = S.meta.villages.find(x => x.code === o.v); return { v: o.v, l: `${o.l} (${v.commune_code})` }; }));
  fillSelect("f-eth", ETHNICITIES.map(v => ({ v, l: tv(v) })));
  fillSelect("f-pov", POVERTY.map(v => ({ v, l: tv(v) })));
  fillSelect("f-status", statusOpts(false));
  fillSelect("u-scope", [{ v: "ALL", l: t("usr_scope_all") }, ...S.meta.communes.map(c => ({ v: c.code, l: nm(c, "name") }))]);
  fillSelect("u-role", S.roles.map(r => ({ v: r.code, l: nm(r, "name") })));
}

function changeLang(lang) {
  setLang(lang);
  applyI18n();
  buildSelects();
  renderNav();
  if (S.view) renderView(S.view).catch(() => {});
  if (S.profileId && $("prof-panel").classList.contains("on")) openProfile(S.profileId);
}

// ---------------------------------------------------------------- data + filtering
async function reloadData() {
  if (!can("view")) return;
  [S.hh, S.gis] = await Promise.all([api("/api/households"), api("/api/gis-features")]);
  S.hhById = Object.fromEntries(S.hh.map(h => [h.id, h]));
}

// Merge a single updated/created household into local state without refetching the whole list.
// Field data connections are limited (ToR §2), so create/edit/relocate patch in place instead.
function putHousehold(h) {
  const i = S.hh.findIndex(x => x.id === h.id);
  if (i === -1) S.hh.push(h); else S.hh[i] = h;
  S.hhById[h.id] = h;
}

function putGisFeature(g) {
  const i = S.gis.findIndex(x => x.id === g.id);
  if (i === -1) S.gis.push(g); else S.gis[i] = g;
}

function removeGisFeature(id) { S.gis = S.gis.filter(g => g.id !== id); }

function matchHH(h, f) {
  if (f.commune && f.commune !== "ALL" && h.commune_code !== f.commune) return false;
  if (f.village && f.village !== "ALL" && h.village_code !== f.village) return false;
  if (f.model && f.model !== "ALL" && h.model_type !== f.model) return false;
  if (f.models && !f.models[h.model_type]) return false;
  if (f.status && f.status !== "ALL" && h.status !== f.status) return false;
  if (f.stage && f.stage !== "ALL" && h.current_stage !== f.stage) return false;
  if (f.hhstatus && f.hhstatus !== "ALL" && h.household_status !== f.hhstatus) return false;
  if (f.mon === "monitored" && !h.monitored) return false;
  if (f.mon === "not" && h.monitored) return false;
  if (f.mon === "risk" && !h.risk_flag) return false;
  if (f.mon === "delayed" && !h.delayed) return false;
  if (f.ver === "yes" && !h.verified) return false;
  if (f.ver === "no" && h.verified) return false;
  if (f.q) {
    const q = fold(f.q.trim());
    const hay = fold([h.smart_id, h.head_name, h.beneficiary_woman_name, h.village_vi, h.village_en, h.activity_vi, h.activity_en].join(" "));
    if (!hay.includes(q)) return false;
  }
  return true;
}

const modelChip = m => `<span class="m-chip" style="background:${groupColor(m)}" title="${esc(tv(m))}">${esc(tv(m))}</span>`;
const progBar = p => `<div class="bar${p < (S.meta.delay_threshold || 70) ? " low" : ""}" title="${p}%"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
const yesNo = b => b ? `<span class="badge b-ok">✓</span>` : `<span class="badge b-mute">–</span>`;
const issueBadges = h => (h.risk_flag ? `<span class="badge b-bad">${esc(t("att_risk"))}</span> ` : "") + (h.delayed ? `<span class="badge b-warn">${esc(t("att_delayed"))}</span>` : "");

// ---------------------------------------------------------------- dashboard
async function goMeFiltered(f) {
  await go("me");
  $("me-filter").value = f;
  await renderMe();
}

const charts = {};
function drawChart(key, canvasId, cfg) {
  if (typeof Chart === "undefined") return;
  if (charts[key]) charts[key].destroy();
  charts[key] = new Chart($(canvasId), cfg);
}

async function loadDash() {
  S.dash = await api("/api/dashboard/summary");
  const k = S.dash.kpis, c = S.dash.charts;
  const pct = k.target_households ? Math.min(100, Math.round(k.total_households / k.target_households * 100)) : 0;
  const card = (cls, v, l, extra = "", onclick = "") => `<div class="kpi ${cls}${onclick ? " clickable" : ""}"${onclick ? ` onclick="${onclick}"` : ""}><div class="kpi-val">${v}</div><div class="kpi-lbl">${esc(l)}</div>${extra}</div>`;
  const cards = [
    card("", `${num(k.total_households)} / ${num(k.target_households)}`, t("kpi_hh_target"), progBar(pct), can("view") ? "go('households')" : ""),
    card("", `${num(k.verified_households)} / ${num(k.total_households)}`, t("kpi_verified")),
    card("", num(k.total_budget_m), t("kpi_budget_m"), "", "go('reports')"),
    card("", `${k.woman_headed_pct}%`, t("kpi_woman_pct")),
    card("", num(k.monitored_households), t("kpi_monitored_hh"), "", can("view") ? "goMeFiltered('monitored')" : ""),
    card(k.not_monitored_households ? "warn" : "", num(k.not_monitored_households), t("kpi_not_monitored"), "", can("view") ? "goMeFiltered('not')" : ""),
    card(k.delayed_households ? "warn" : "", num(k.delayed_households), `${t("kpi_delayed")} (${t("kpi_delayed_hint")} ${k.delay_threshold}%)`, "", can("view") ? "goMeFiltered('delayed')" : ""),
    card(k.risk_alerts ? "bad" : "", num(k.risk_alerts), t("kpi_risk_alerts"), "", can("view") ? "goMeFiltered('risk')" : "")
  ];
  if (can("view")) cards.push(card(k.unlocated_households ? "mute" : "", num(k.unlocated_households), t("kpi_unlocated")));
  $("kpi-grid").innerHTML = cards.join("");

  const md = c.model_distribution;
  const mdGroups = Object.keys(md).sort((a, b) => md[b] - md[a]);  // largest group first
  drawChart("model", "ch-model", {
    type: "doughnut",
    data: { labels: mdGroups.map(tv), datasets: [{ data: mdGroups.map(g => md[g]), backgroundColor: mdGroups.map(groupColor) }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });
  drawChart("village", "ch-village", {
    type: "bar",
    data: {
      labels: c.village_stats.map(v => nm(v, "name")),
      datasets: [
        { label: t("chart_bar_hh"), data: c.village_stats.map(v => v.count), backgroundColor: "#1B5E20" },
        { label: t("chart_monitored"), data: c.village_stats.map(v => v.monitored), backgroundColor: "#86EFAC" }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }, plugins: { legend: { position: "bottom" } } }
  });
  const sd = c.status_distribution;
  drawChart("status", "ch-status", {
    type: "doughnut",
    data: { labels: Object.keys(sd).map(tv), datasets: [{ data: Object.values(sd), backgroundColor: ["#1B5E20", "#86EFAC", "#F59E0B", "#94A3B8"] }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });

  $("attention-card").style.display = can("view") ? "" : "none";
  const att = S.dash.attention;
  $("attention-body").innerHTML = !att.length ? `<div class="empty">${esc(t("att_empty"))}</div>` : `<div class="tbl-wrap"><table>
    <thead><tr><th>${esc(t("th_smart_id"))}</th><th>${esc(t("th_head"))}</th><th>${esc(t("th_village"))}</th><th>${esc(t("th_progress"))}</th><th>${esc(t("th_issue"))}</th><th>${esc(t("th_needs"))}</th></tr></thead>
    <tbody>${att.map(a => `<tr class="clickable" onclick="openProfileBySmartId('${esc(a.smart_id)}')">
      <td><b>${esc(a.smart_id)}</b></td><td>${esc(a.head_name)}</td><td>${esc(nm(a, "village"))}</td>
      <td style="min-width:110px">${a.progress}% ${progBar(a.progress)}</td><td>${issueBadges(a)}</td><td>${esc(tv(a.needs_support))}</td></tr>`).join("")}</tbody></table></div>`;
}

function openProfileBySmartId(sid) {
  const h = S.hh.find(x => x.smart_id === sid);
  if (h) openProfile(h.id);
}

// ---------------------------------------------------------------- WebGIS
const BASEMAPS = {
  google_hybrid: { url: "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}", attr: "&copy; Google" },
  esri_sat: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attr: "&copy; Esri" },
  google_terrain: { url: "https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}", attr: "&copy; Google" },
  esri_topo: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", attr: "&copy; Esri" },
  carto_light: { url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", attr: "&copy; CARTO" },
  osm: { url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", attr: "&copy; OpenStreetMap" }
};
const COMMUNE_CENTER = { HP: [16.742, 106.612], HL: [16.818, 106.568] };
const M = { map: null, tile: null, cluster: null, gisGroup: null, drawGroup: null, centerGroup: null, locGroup: null,
            markers: {}, tool: "select", pts: [], pick: null, pickCancel: null, center: null, pending: null, shownIds: new Set() };

function initMap() {
  if (M.map) return;
  M.map = L.map("map", { zoomControl: false, doubleClickZoom: true }).setView([16.76, 106.60], 12);
  L.control.zoom({ position: "bottomright" }).addTo(M.map);
  L.control.scale({ metric: true, imperial: false, position: "bottomright" }).addTo(M.map);
  switchBasemap("google_hybrid");
  M.cluster = L.markerClusterGroup({ maxClusterRadius: 45, showCoverageOnHover: false, spiderfyOnMaxZoom: true, disableClusteringAtZoom: 19 });
  M.gisGroup = L.featureGroup().addTo(M.map);
  M.drawGroup = L.layerGroup().addTo(M.map);
  M.centerGroup = L.layerGroup().addTo(M.map);
  M.locGroup = L.layerGroup().addTo(M.map);
  M.map.addLayer(M.cluster);
  M.map.on("mousemove", e => { $("coords").textContent = `WGS84: ${e.latlng.lat.toFixed(5)}° N, ${e.latlng.lng.toFixed(5)}° E`; });
  M.map.on("click", onMapClick);
  M.map.on("dblclick", onMapDblClick);
  M.map.on("zoomend", updateLabels);
  M.map.on("popupopen", e => {
    const el = e.popup.getElement();
    if (!el) return;
    el.querySelectorAll("[data-act]").forEach(b => { b.onclick = () => popupAct(b.dataset.act, +b.dataset.id); });
  });
}

function switchBasemap(key) {
  if (!M.map) return;
  if (M.tile) M.map.removeLayer(M.tile);
  const bm = BASEMAPS[key] || BASEMAPS.google_hybrid;
  M.tile = L.tileLayer(bm.url, { attribution: bm.attr, maxZoom: 20, subdomains: "abc" }).addTo(M.map);
  M.tile.bringToBack();
}

function updateLabels() {
  const on = chk("lyr-labels") && M.map && M.map.getZoom() >= 15;
  $("map").classList.toggle("show-labels", !!on);
}

const distKm = (a, b) => M.map.distance(a, b) / 1000;

function mapFilters() {
  return {
    commune: val("mf-commune"), village: val("mf-village"), status: val("mf-status"), mon: val("mf-mon"),
    ver: val("mf-ver"), q: val("mf-q"), models: S.layerVisible
  };
}

function radiusOk(h) {
  const r = parseFloat(val("mf-radius") || "0");
  if (!r || !M.center) return true;
  return h.lat != null && h.lng != null && distKm(M.center, [h.lat, h.lng]) <= r;
}

function mapFilterChanged(which) {
  if (which === "commune") fillSelect("mf-village", villageOpts(val("mf-commune")));
  renderMap();
  if (which === "commune" && val("mf-commune") !== "ALL") fitResults();
}

function resetMapFilters() {
  ["mf-commune", "mf-status", "mf-mon", "mf-ver"].forEach(id => { $(id).selectedIndex = 0; });
  fillSelect("mf-village", villageOpts(val("mf-commune")));
  $("mf-village").selectedIndex = 0;
  $("mf-q").value = "";
  distinctGroupsInData().forEach(g => { S.layerVisible[g] = true; });
  $("lyr-gis").checked = true;
  clearCenter();
}

function renderLayerGroups(base) {
  const groups = distinctGroupsInData();
  $("layer-groups").innerHTML = groups.map(g => {
    if (!(g in S.layerVisible)) S.layerVisible[g] = true;
    const cnt = base.filter(h => h.model_type === g).length;
    const safe = g.replace(/'/g, "\\'");
    return `<label class="lyr"><input type="checkbox" ${S.layerVisible[g] ? "checked" : ""} onchange="layerToggled('${safe}', this.checked)">
      <span class="dot" style="background:${groupColor(g)}"></span><span>${esc(tv(g))}</span><span class="cnt">${cnt}</span></label>`;
  }).join("");
}

function layerToggled(group, checked) { S.layerVisible[group] = checked; renderMap(); }

function renderLegendGroups() {
  $("legend-groups").innerHTML = distinctGroupsInData().map(g =>
    `<div><span class="pin" style="background:${groupColor(g)}"></span>${esc(tv(g))}</div>`).join("");
}

function pinIcon(h) {
  const cls = `pin${h.risk_flag ? " risk" : ""}${h.verified ? "" : " unv"}`;
  return L.divIcon({ className: "hh-icon", html: `<span class="${cls}" style="background:${groupColor(h.model_type)}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12] });
}

function popupHtml(h) {
  return `<div class="pop">
    <div class="pid">${esc(h.smart_id)} ${modelChip(h.model_type)}</div>
    <div><b>${esc(h.head_name)}</b> • ${esc(nm(h, "village"))}</div>
    <div class="muted">${esc(t("th_woman"))}: ${esc(h.beneficiary_woman_name)}</div>
    <div><i>${esc(nm(h, "activity"))}</i></div>
    <div>${esc(t("th_budget"))}: <b>${num(h.support_amount_vnd)}</b></div>
    <div>${esc(t("th_progress"))}: ${h.progress}%${progBar(h.progress)}</div>
    <div style="margin-top:4px">${h.verified ? `<span class="badge b-ok">${esc(t("f_ver_yes"))}</span>` : `<span class="badge b-mute">${esc(t("f_ver_no"))}</span>`} ${issueBadges(h)}</div>
    <div class="pbtns"><button class="btn sm" data-act="profile" data-id="${h.id}">${esc(t("btn_view_profile"))}</button></div>
  </div>`;
}

function renderMap() {
  if (!M.map) return;
  distinctGroupsInData().forEach(g => { if (!(g in S.layerVisible)) S.layerVisible[g] = true; });
  const f = mapFilters();
  const base = S.hh.filter(h => matchHH(h, { ...f, models: null }) && radiusOk(h));
  renderLayerGroups(base);
  renderLegendGroups();
  const shown = base.filter(h => f.models[h.model_type]);
  M.shownIds = new Set(shown.map(h => h.id));

  M.cluster.clearLayers();
  M.markers = {};
  shown.forEach(h => {
    if (h.lat == null || h.lng == null) return;
    const mk = L.marker([h.lat, h.lng], { icon: pinIcon(h), title: h.smart_id });
    mk.bindTooltip(esc(h.smart_id), { permanent: true, direction: "top", offset: [0, -14], className: "hh-label" });
    mk.bindPopup(() => popupHtml(h), { minWidth: 220 });
    mk.on("popupopen", () => highlightRow(h.id));
    M.markers[h.id] = mk;
    M.cluster.addLayer(mk);
  });

  M.gisGroup.clearLayers();
  let nGis = 0;
  if (chk("lyr-gis")) {
    S.gis.forEach(g => {
      if (!M.shownIds.has(g.household_id)) return;
      if (isMirrorPoint(g)) return;
      const lyr = L.geoJSON(g.geometry, {
        style: g.feature_type === "Polygon" ? { color: "#1B5E20", weight: 2, fillColor: "#22C55E", fillOpacity: .25 } : { color: "#0369A1", weight: 3 },
        pointToLayer: (_, ll) => L.circleMarker(ll, { radius: 6, color: "#0369A1", fillColor: "#fff", fillOpacity: 1, weight: 3 })
      });
      lyr.bindPopup(() => gisPopupHtml(g));
      lyr.addTo(M.gisGroup);
      nGis++;
    });
  }
  $("cnt-gis").textContent = nGis;

  $("map-result").textContent = `${shown.length} ${t("map_result")} / ${S.hh.length}`;
  const unl = shown.filter(h => h.lat == null || h.lng == null).length;
  $("map-unlocated").textContent = unl ? `${unl} ${t("map_unlocated")}` : "";
  renderAttrTable(shown);
  updateLabels();
}

// The auto-created Point that mirrors a household's own location is already drawn as its pin
function isMirrorPoint(g) {
  const h = S.hhById[g.household_id];
  return g.feature_type === "Point" && !!h && h.lat != null &&
    Math.abs(h.lat - g.geometry.coordinates[1]) < 5e-5 && Math.abs(h.lng - g.geometry.coordinates[0]) < 5e-5;
}

function gisPopupHtml(g) {
  const metric = g.feature_type === "Polygon" ? `${t("m_area")}: <b>${g.area_ha.toFixed(3)} ha</b>`
    : g.feature_type === "Line" ? `${t("m_length")}: <b>${fmtLen(g.length_m)}</b>` : "";
  return `<div class="pop"><div class="pid">${esc(g.label || g.smart_id)}</div>
    <div>${esc(t("ft_" + g.feature_type))} • ${esc(g.smart_id)}</div><div>${metric}</div>
    <div class="pbtns">
      <button class="btn sm" data-act="gishh" data-id="${g.household_id}">${esc(t("btn_view_profile"))}</button>
      ${can("edit") ? `<button class="btn ghost sm" data-act="gisrename" data-id="${g.id}">${esc(t("btn_rename"))}</button>
      <button class="btn danger sm" data-act="gisdel" data-id="${g.id}">${esc(t("btn_delete"))}</button>` : ""}
    </div></div>`;
}

async function popupAct(act, id) {
  try {
    if (act === "profile" || act === "gishh") openProfile(id);
    else if (act === "gisdel") {
      if (!confirm(t("confirm_delete"))) return;
      await api("/api/gis-features/" + id, { method: "DELETE" });
      removeGisFeature(id);
      M.map.closePopup(); renderMap();
    } else if (act === "gisrename") {
      const g = S.gis.find(x => x.id === id);
      const name = prompt(t("feat_label"), g ? g.label : "");
      if (name === null) return;
      putGisFeature(await api("/api/gis-features/" + id, { method: "PUT", body: { label: name } }));
      M.map.closePopup(); renderMap();
    }
  } catch (e) { if (e.message !== "401") toast(e.message, true); }
}

function renderAttrTable(shown) {
  $("attr-body").innerHTML = shown.map(h => `<tr class="clickable" id="ar-${h.id}" onclick="focusHH(${h.id})">
    <td><b>${esc(h.smart_id)}</b></td><td class="ctr">${modelChip(h.model_type)}</td><td>${esc(nm(h, "commune"))}</td><td>${esc(nm(h, "village"))}</td>
    <td>${esc(h.head_name)}</td><td>${esc(h.beneficiary_woman_name)}</td><td>${esc(nm(h, "activity"))}</td>
    <td class="num">${num(h.support_amount_vnd)}</td><td>${esc(tv(h.status))}</td><td style="min-width:90px">${h.progress}%${progBar(h.progress)}</td></tr>`).join("");
}

function highlightRow(id) {
  document.querySelectorAll("#attr-body tr.sel").forEach(r => r.classList.remove("sel"));
  const row = $("ar-" + id);
  if (row) { row.classList.add("sel"); row.scrollIntoView({ block: "nearest" }); }
}

function toggleDrawer() { $("attr-drawer").classList.toggle("on"); }

async function focusHH(id) {
  const h = S.hhById[id];
  if (!h) return;
  if (h.lat == null) { toast(t("prof_no_gps"), true); return; }
  if (S.view !== "map") await go("map");
  if (!M.markers[id]) { resetMapFilters(); renderMap(); }
  const mk = M.markers[id];
  if (mk) M.cluster.zoomToShowLayer(mk, () => { M.map.setView([h.lat, h.lng], Math.max(M.map.getZoom(), 17)); mk.openPopup(); });
}

function fitResults() {
  const pts = Object.keys(M.markers).map(id => M.markers[id].getLatLng());
  if (pts.length) M.map.fitBounds(L.latLngBounds(pts).pad(0.2), { maxZoom: 17 });
}

function searchEnter() {
  const ids = [...M.shownIds].filter(id => M.markers[id]);
  if (ids.length === 1) focusHH(ids[0]); else fitResults();
}

// ---- radius / centre
function drawCenter() {
  M.centerGroup.clearLayers();
  const r = parseFloat(val("mf-radius") || "0");
  if (M.center && r > 0) {
    L.circle(M.center, { radius: r * 1000, color: "#1B5E20", weight: 2, fillColor: "#1B5E20", fillOpacity: .08, interactive: false }).addTo(M.centerGroup);
    L.circleMarker(M.center, { radius: 5, color: "#1B5E20", fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(M.centerGroup);
  }
}
function radiusChanged() {
  if (parseFloat(val("mf-radius")) > 0 && !M.center) M.center = M.map.getCenter();
  drawCenter(); renderMap();
}
function pickCenter() {
  if (parseFloat(val("mf-radius")) <= 0) $("mf-radius").value = "2";
  startPick(t("map_center_hint"), ll => { M.center = ll; drawCenter(); renderMap(); }, null, false);
}
function clearCenter() {
  M.center = null; $("mf-radius").value = "0";
  if (M.map) { drawCenter(); renderMap(); }
}

// ---- interaction state (drawing / measuring / picking)
function showBar(info, o = {}) {
  $("map-bar").classList.add("on");
  $("map-bar-info").textContent = info;
  $("bar-finish").style.display = o.finish ? "" : "none";
  $("bar-finish").textContent = o.finishLabel || t("tool_finish");
  $("bar-gps").style.display = o.gps ? "" : "none";
}
function hideBar() { $("map-bar").classList.remove("on"); }

function resetInteraction() {
  const cb = M.pickCancel;
  M.pick = null; M.pickCancel = null; M.pts = []; M.pending = null;
  if (M.drawGroup) M.drawGroup.clearLayers();
  hideBar();
  if (cb) cb();
}

function cancelAction() { resetInteraction(); setTool("select"); }

function setTool(tool) {
  resetInteraction();
  M.tool = tool;
  document.querySelectorAll(".tool-btn").forEach(b => b.classList.remove("active"));
  $("tool-" + tool).classList.add("active");
  M.map.getContainer().style.cursor = tool === "select" ? "" : "crosshair";
  if (tool === "line" || tool === "poly") M.map.doubleClickZoom.disable(); else M.map.doubleClickZoom.enable();
  if (tool !== "select") updateBar();
}

function startPick(text, cb, onCancel, withGps = true) {
  resetInteraction();
  M.tool = "select";
  document.querySelectorAll(".tool-btn").forEach(b => b.classList.remove("active"));
  $("tool-select").classList.add("active");
  M.pick = cb; M.pickCancel = onCancel || null;
  M.map.doubleClickZoom.enable();
  M.map.getContainer().style.cursor = "crosshair";
  showBar(text, { gps: withGps });
}

function pickGps() {
  if (!M.pick) return;
  navigator.geolocation.getCurrentPosition(pos => {
    const cb = M.pick; M.pick = null; M.pickCancel = null; hideBar();
    M.map.getContainer().style.cursor = "";
    cb(L.latLng(pos.coords.latitude, pos.coords.longitude));
  }, () => toast(t("gps_unavailable"), true), { enableHighAccuracy: true, timeout: 15000 });
}

function ringAreaM2(ll) {
  const R = 6371008.8, rad = Math.PI / 180;
  let s = 0;
  for (let i = 0; i < ll.length; i++) {
    const a = ll[i], b = ll[(i + 1) % ll.length];
    s += (b.lng - a.lng) * rad * (2 + Math.sin(a.lat * rad) + Math.sin(b.lat * rad));
  }
  return Math.abs(s) * R * R / 2;
}
const pathLen = ll => ll.reduce((s, p, i) => i ? s + M.map.distance(ll[i - 1], p) : s, 0);
const fmtLen = m => m >= 1000 ? (m / 1000).toFixed(2) + " km" : Math.round(m) + " m";
const fmtArea = m2 => `${Math.round(m2).toLocaleString()} m² (${(m2 / 10000).toFixed(3)} ha)`;

function metricsText() {
  const n = M.pts.length, tool = M.tool;
  let s = `${n} ${t("m_points")}`;
  if ((tool === "line" || tool === "dist") && n >= 2) s += ` • ${t("m_length")}: ${fmtLen(pathLen(M.pts))}`;
  if ((tool === "poly" || tool === "area") && n >= 3) s += ` • ${t("m_area")}: ${fmtArea(ringAreaM2(M.pts))}`;
  return s;
}

function updateBar() {
  const tool = M.tool;
  const hint = t("hint_" + tool);
  const measure = tool === "dist" || tool === "area";
  const hasFinish = tool === "line" || tool === "poly" || measure;
  showBar(M.pts.length ? `${hint} — ${metricsText()}` : hint, { finish: hasFinish, finishLabel: measure ? t("tool_clear") : t("tool_finish") });
}

function redrawTmp() {
  M.drawGroup.clearLayers();
  const st = { color: "#B45309", weight: 3, dashArray: "6 4", fillOpacity: .15, interactive: false };
  if (M.pts.length >= 3 && (M.tool === "poly" || M.tool === "area")) L.polygon(M.pts, st).addTo(M.drawGroup);
  else if (M.pts.length >= 2) L.polyline(M.pts, st).addTo(M.drawGroup);
  M.pts.forEach(p => L.circleMarker(p, { radius: 5, color: "#B45309", fillColor: "#fff", fillOpacity: 1, weight: 2, interactive: false }).addTo(M.drawGroup));
  updateBar();
}

function onMapClick(e) {
  if (M.pick) {
    const cb = M.pick; M.pick = null; M.pickCancel = null; hideBar();
    M.map.getContainer().style.cursor = "";
    cb(e.latlng);
    return;
  }
  if (M.tool === "point") openFeatureDialog("Point", [e.latlng]);
  else if (["line", "poly", "dist", "area"].includes(M.tool)) { M.pts.push(e.latlng); redrawTmp(); }
}

function onMapDblClick() {
  if (!["line", "poly", "dist", "area"].includes(M.tool) || !M.pts.length) return;
  M.pts.pop(); // the second click of a double-click added a duplicate vertex
  if (M.tool === "line" || M.tool === "poly") finishDraw(); else redrawTmp();
}

function finishDraw() {
  if (M.tool === "dist" || M.tool === "area") { M.pts = []; redrawTmp(); return; }
  const min = M.tool === "line" ? 2 : 3;
  if (M.pts.length < min) return;
  openFeatureDialog(M.tool === "line" ? "Line" : "Polygon", [...M.pts]);
}

// ---- saving drawn features to a household
function openFeatureDialog(type, pts) {
  M.pending = { type, pts };
  const first = pts[0];
  const withDist = S.hh.map(h => ({ h, d: h.lat != null ? M.map.distance(first, [h.lat, h.lng]) : Infinity }))
    .sort((a, b) => a.d - b.d);
  $("feat-hh").innerHTML = withDist.map(({ h, d }, i) =>
    `<option value="${h.id}">${esc(h.smart_id)} – ${esc(h.head_name)}${d !== Infinity ? ` (${fmtLen(d)}${i === 0 ? ", " + esc(t("feat_nearest")) : ""})` : ""}</option>`).join("");
  $("feat-label").value = "";
  let m = t("ft_" + type);
  if (type === "Line") m += ` • ${t("m_length")}: ${fmtLen(pathLen(pts))}`;
  if (type === "Polygon") m += ` • ${t("m_area")}: ${fmtArea(ringAreaM2(pts))}`;
  $("feat-metrics").textContent = m;
  $("modal-feat").classList.add("on");
}

function cancelFeature() { closeModal("modal-feat"); if (M.pending && M.pending.type === "Point") M.pending = null; }

async function submitFeature(e) {
  e.preventDefault();
  const p = M.pending;
  if (!p) return;
  const c = p.pts.map(l => [+l.lng.toFixed(7), +l.lat.toFixed(7)]);
  const geometry = p.type === "Point" ? { type: "Point", coordinates: c[0] }
    : p.type === "Line" ? { type: "LineString", coordinates: c } : { type: "Polygon", coordinates: [[...c, c[0]]] };
  try {
    const saved = await api("/api/gis-features", { method: "POST", body: { household_id: +val("feat-hh"), feature_type: p.type, geometry, label: val("feat-label") } });
    putGisFeature(saved);
    closeModal("modal-feat");
    toast(t("feat_saved"));
    resetInteraction();
    if (M.tool !== "select") updateBar();
    renderMap();
  } catch (err) { if (err.message !== "401") toast(err.message, true); }
}

// ---- locate / export
function locateMe() {
  navigator.geolocation.getCurrentPosition(pos => {
    const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
    M.locGroup.clearLayers();
    L.circle(ll, { radius: pos.coords.accuracy, color: "#0369A1", weight: 1, fillOpacity: .1, interactive: false }).addTo(M.locGroup);
    L.circleMarker(ll, { radius: 7, color: "#fff", weight: 2, fillColor: "#0369A1", fillOpacity: 1, interactive: false }).addTo(M.locGroup);
    M.map.flyTo(ll, Math.max(M.map.getZoom(), 16));
  }, () => toast(t("gps_unavailable"), true), { enableHighAccuracy: true, timeout: 15000 });
}

function download(name, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function exportGeoJSON() {
  // Privacy: no names or phone numbers in this export
  const feats = S.hh.filter(h => M.shownIds.has(h.id) && h.lat != null).map(h => ({
    type: "Feature", geometry: { type: "Point", coordinates: [h.lng, h.lat] },
    properties: { smart_id: h.smart_id, model: h.model_type, commune: h.commune_code, village: h.village_vi, activity: h.activity_vi,
                  support_vnd: h.support_amount_vnd, status: h.status, verified: h.verified, progress: h.progress, risk: h.risk_flag }
  }));
  S.gis.filter(g => M.shownIds.has(g.household_id) && !isMirrorPoint(g)).forEach(g => feats.push({
    type: "Feature", geometry: g.geometry,
    properties: { smart_id: g.smart_id, feature_type: g.feature_type, label: g.label, area_ha: g.area_ha, length_m: g.length_m }
  }));
  download(`MCNV_PROPOOR_map_${new Date().toISOString().slice(0, 10)}.geojson`,
    new Blob([JSON.stringify({ type: "FeatureCollection", features: feats }, null, 1)], { type: "application/geo+json" }));
}

// ---------------------------------------------------------------- households list
function hlFilters() {
  return {
    commune: val("hl-commune"), village: val("hl-village"), model: val("hl-model"), status: val("hl-status"),
    stage: val("hl-stage"), hhstatus: val("hl-hhstatus"), q: val("hl-q")
  };
}
function hlCommuneChanged() { fillSelect("hl-village", villageOpts(val("hl-commune"))); renderHouseholds(); }

function renderHouseholds() {
  const rows = S.hh.filter(h => matchHH(h, hlFilters()));
  $("hl-count").textContent = `${rows.length} / ${S.hh.length}`;
  $("hl-body").innerHTML = rows.length ? rows.map(h => `<tr class="clickable" onclick="openProfile(${h.id})">
    <td><b>${esc(h.smart_id)}</b></td><td class="ctr">${modelChip(h.model_type)}</td><td>${esc(nm(h, "village"))}</td>
    <td>${esc(h.head_name)}</td><td>${esc(h.beneficiary_woman_name)}</td><td>${esc(nm(h, "activity"))}</td>
    <td class="num">${num(h.support_amount_vnd)}</td><td>${esc(tv(h.status))}</td><td class="ctr">${yesNo(h.verified)}</td>
    <td class="ctr">${h.lat != null ? "📍" : `<span class="badge b-warn">${esc(t("prof_no_gps"))}</span>`}</td>
    <td style="white-space:nowrap" onclick="event.stopPropagation()">
      ${can("edit") ? `<button class="btn ghost sm" onclick="openHhForm(${h.id})">${esc(t("btn_edit"))}</button>` : ""}
      <button class="btn ghost sm" onclick="focusHH(${h.id})">${esc(t("btn_on_map"))}</button></td></tr>`).join("")
    : `<tr><td colspan="11" class="empty">${esc(t("common_none"))}</td></tr>`;
}

// ---------------------------------------------------------------- profile panel
async function openProfile(id) {
  S.profileId = id;
  $("prof-panel").classList.add("on");
  $("prof-body").innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  try {
    const d = await api("/api/households/" + id);
    if (S.profileId !== id) return;
    S.profileDetail = d;
    const kv = (k, v) => `<dt>${esc(t(k))}</dt><dd>${v}</dd>`;
    $("prof-body").innerHTML = `
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap">
        <h3 style="color:var(--g);font-size:18px">${esc(d.smart_id)}</h3> ${modelChip(d.model_type)}
        ${d.verified ? `<span class="badge b-ok">${esc(t("f_ver_yes"))}</span>` : `<span class="badge b-mute">${esc(t("f_ver_no"))}</span>`} ${issueBadges(d)}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        ${can("edit") ? `<button class="btn sm" onclick="openHhForm(${d.id})">${esc(t("btn_edit"))}</button>
        <button class="btn ghost sm" onclick="relocate(${d.id})">${esc(t("prof_relocate"))}</button>` : ""}
        <button class="btn ghost sm" onclick="closeProfile();focusHH(${d.id})">${esc(t("btn_on_map"))}</button>
      </div>
      <div class="psec"><h4>${esc(t("prof_sec_id"))}</h4><dl class="kv">
        ${kv("th_commune", esc(nm(d, "commune")))}${kv("th_village", esc(nm(d, "village")))}
        ${kv("prof_gps", d.lat != null ? `<code>${d.lat.toFixed(5)}, ${d.lng.toFixed(5)}</code>` : `<span class="badge b-warn">${esc(t("prof_no_gps"))}</span>`)}
      </dl></div>
      <div class="psec"><h4>${esc(t("prof_sec_demo"))}</h4><dl class="kv">
        ${kv("th_head", esc(d.head_name))}${kv("th_woman", esc(d.beneficiary_woman_name))}
        ${kv("prof_woman_headed", esc(d.is_woman_headed ? t("common_yes") : t("common_no")))}
        ${kv("prof_ethnicity", esc(tv(d.ethnicity)))}${kv("prof_members", d.member_count)}
        ${kv("prof_poverty", esc(tv(d.poverty_status)))}${kv("prof_phone", esc(d.phone))}
      </dl></div>
      <div class="psec green"><h4>${esc(t("prof_sec_support"))}</h4><dl class="kv">
        ${kv("th_activity", esc(nm(d, "activity")))}${kv("th_budget", `<span style="color:var(--g)">${num(d.support_amount_vnd)} VND</span>`)}
        ${kv("prof_disb", esc(tv(d.livelihood.disbursement_status)))}${kv("prof_counterpart", esc(d.livelihood.counterpart_description))}
        ${kv("th_status", esc(tv(d.status)))}
      </dl></div>
      ${d.key_person_name || d.key_person_phone ? `<div class="psec"><h4>${esc(t("prof_sec_keyperson"))}</h4><dl class="kv">
        ${kv("fm_key_name", esc(d.key_person_name))}${kv("fm_key_phone", esc(d.key_person_phone))}
      </dl></div>` : ""}
      <div class="psec"><h4>${esc(t("prof_sec_financials"))}</h4>${d.support_packages.length ? d.support_packages.map(p => `
        <dl class="kv">
          ${kv("prof_fund_source", esc(p.funding_source))}${kv("prof_cash", num(p.support_cash_vnd) + " VND")}
          ${kv("prof_inkind", p.support_inkind_desc ? `${esc(p.support_inkind_desc)} (${num(p.support_inkind_value_vnd)} VND)` : "–")}
          ${kv("prof_counterpart", num(p.counterpart_vnd) + " VND")}${kv("prof_disb_status", esc(tv(p.disbursement_status)))}
        </dl>`).join("<hr>") : `<div class="muted">${esc(t("common_none"))}</div>`}</div>
      <div class="psec"><h4>${esc(t("prof_sec_stage"))}</h4><dl class="kv">
        ${kv("prof_cycle", d.current_cycle)}${kv("th_stage", esc(tv(d.current_stage)))}
        ${kv("th_hhstatus", `<span class="badge ${d.household_status === "rui_ro" ? "b-bad" : d.household_status === "can_ho_tro" ? "b-warn" : "b-ok"}">${esc(tv(d.household_status))}</span>`)}
        ${kv("prof_last_updated", esc(d.last_updated_at || "–"))}
      </dl></div>
      <div class="psec"><h4>${esc(t("prof_sec_me"))}
        ${can("edit") ? `<button class="btn ghost sm" style="float:right" onclick="openRoundForm(${d.id})">${esc(t("btn_add_round"))}</button>` : ""}
      </h4>${d.rounds.length ? `<div class="tbl-wrap"><table>
        <thead><tr><th>${esc(t("th_round"))}</th><th>${esc(t("th_date"))}</th><th>${esc(t("th_progress"))}</th><th>${esc(t("th_health"))}</th>
          <th>${esc(t("th_officer"))}</th><th>${esc(t("th_due"))}</th><th>${esc(t("th_notes"))}</th></tr></thead>
        <tbody>${d.rounds.map(r => `<tr><td class="ctr">${r.round_number}</td><td>${esc(r.monitoring_date)}</td><td>${r.progress_percent}%</td>
          <td>${esc(tv(r.health_status))} ${r.risk_flag ? `<span class="badge b-bad">${esc(t("att_risk"))}</span>` : ""}</td>
          <td>${esc(r.field_officer_name)}</td>
          <td>${esc(r.next_due_date || "–")} ${r.overdue ? `<span class="badge b-bad">${esc(t("badge_overdue"))}</span>` : ""}</td>
          <td>${esc(r.notes)}${r.needs_support && r.needs_support !== "Không" ? `<br><i>${esc(t("th_needs"))}: ${esc(r.needs_support)}</i>` : ""}</td></tr>`).join("")}</tbody></table></div>`
        : `<div class="muted">${esc(t("prof_no_rounds"))}</div>`}</div>
      <div class="psec"><h4>${esc(t("prof_gis"))}</h4>${d.gis_features.length ? d.gis_features.map(g => `<div>• ${esc(t("ft_" + g.feature_type))}: ${esc(g.label)}${g.area_ha ? ` — ${g.area_ha.toFixed(3)} ha` : ""}${g.length_m && g.feature_type === "Line" ? ` — ${fmtLen(g.length_m)}` : ""}</div>`).join("") : `<div class="muted">${esc(t("common_none"))}</div>`}</div>
      <div class="psec"><h4>${esc(t("prof_media"))}
        ${can("edit") ? `<button class="btn ghost sm" style="float:right" onclick="openMediaForm(${d.id})">${esc(t("btn_add_media"))}</button>` : ""}
      </h4><div id="prof-media-list" class="media-grid"><div class="muted">${esc(t("common_loading"))}</div></div></div>`;
    loadProfileMedia(id);
  } catch (e) {
    if (e.message !== "401") { $("prof-body").innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }
}

function closeProfile() { $("prof-panel").classList.remove("on"); S.profileId = null; revokeMediaBlobs(); }

// ---------------------------------------------------------------- monitoring round form (ToR §4.2)
function roundForDisplay() {
  return (S.profileDetail && S.profileDetail.id === S.roundHhId) ? S.profileDetail.rounds : [];
}

function roundNumberChanged() {
  const n = +val("rnd-number");
  const r = roundForDisplay().find(x => x.round_number === n);
  $("rnd-date").value = r ? r.monitoring_date : new Date().toISOString().slice(0, 10);
  $("rnd-progress").value = r ? r.progress_percent : 0;
  $("rnd-health").value = r ? r.health_status : "";
  $("rnd-risk").checked = r ? r.risk_flag : false;
  $("rnd-notes").value = r ? r.notes : "";
  $("rnd-needs").value = r ? r.needs_support : "";
}

function openRoundForm(hhId) {
  S.roundHhId = hhId;
  const rounds = roundForDisplay();
  const nextN = Math.min(4, (rounds.length ? Math.max(...rounds.map(r => r.round_number)) : 0) + 1);
  fillSelect("rnd-number", [1, 2, 3, 4].map(n => ({ v: String(n), l: rounds.some(r => r.round_number === n) ? `${n} (${t("common_actions")}: ${t("btn_edit")})` : String(n) })));
  $("rnd-number").value = String(nextN);
  $("rnd-number").onchange = roundNumberChanged;
  roundNumberChanged();
  $("modal-round").classList.add("on");
}

async function submitRoundForm(e) {
  e.preventDefault();
  const body = {
    round_number: +val("rnd-number"), monitoring_date: val("rnd-date"), progress_percent: +val("rnd-progress"),
    health_status: val("rnd-health").trim(), risk_flag: chk("rnd-risk"), notes: val("rnd-notes").trim(), needs_support: val("rnd-needs").trim()
  };
  try {
    const saved = await api(`/api/households/${S.roundHhId}/rounds`, { method: "POST", body });
    putHousehold(saved);
    closeModal("modal-round");
    toast(t("rnd_saved"));
    if (S.view) await renderView(S.view);
    if (S.profileId === S.roundHhId) openProfile(S.roundHhId);
  } catch (err) { if (err.message !== "401") toast(err.message, true); }
}

// ---------------------------------------------------------------- evidence media: photos & audio (ToR §4.2)
const mediaBlobCache = {};  // media id -> object URL, revoked whenever the profile panel reloads/closes

function revokeMediaBlobs() {
  Object.values(mediaBlobCache).forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { /* already revoked */ } });
  Object.keys(mediaBlobCache).forEach(k => delete mediaBlobCache[k]);
}

async function authFetchBlobUrl(url) {
  const res = await fetch(url, { headers: { "Authorization": "Bearer " + token } });
  if (res.status === 401) { logout(); throw new Error("401"); }
  if (!res.ok) throw new Error(t("err_generic"));
  return URL.createObjectURL(await res.blob());
}

async function loadProfileMedia(hhId) {
  let items;
  try { items = await api(`/api/households/${hhId}/media`); }
  catch (e) { if (e.message !== "401" && S.profileId === hhId) $("prof-media-list").innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  if (S.profileId !== hhId) return;
  revokeMediaBlobs();
  if (!items.length) { $("prof-media-list").innerHTML = `<div class="muted">${esc(t("common_none"))}</div>`; return; }
  $("prof-media-list").innerHTML = items.map(m => `
    <div class="media-card">
      <div class="media-thumb" id="mt-${m.id}">${m.media_type === "photo" ? "📷" : "🎙️"}</div>
      <div class="media-meta">
        <div>${esc(m.captured_at)}${m.round_number ? ` • ${esc(t("th_round"))} ${m.round_number}` : ""}</div>
        ${m.description ? `<div class="muted">${esc(m.description)}</div>` : ""}
        ${m.watermark_gps ? `<div class="muted">📍 ${esc(m.watermark_gps)}</div>` : ""}
      </div>
      ${can("edit") ? `<button class="btn danger sm" onclick="deleteMedia(${m.id},${hhId})">${esc(t("btn_delete"))}</button>` : ""}
    </div>`).join("");
  items.forEach(async m => {
    try {
      const url = await authFetchBlobUrl(`/api/media/${m.id}/file`);
      mediaBlobCache[m.id] = url;
      const el = $("mt-" + m.id);
      if (!el) { URL.revokeObjectURL(url); return; }
      el.innerHTML = m.media_type === "photo" ? `<img src="${url}" alt="" onclick="window.open('${url}','_blank')">` : `<audio controls src="${url}"></audio>`;
    } catch (e) { /* keep the icon placeholder */ }
  });
}

function deleteMedia(id, hhId) {
  if (!confirm(t("confirm_delete"))) return;
  api(`/api/media/${id}`, { method: "DELETE" }).then(() => loadProfileMedia(hhId))
    .catch(e => { if (e.message !== "401") toast(e.message, true); });
}

function mediaTypeChanged() {
  const isPhoto = val("media-type") === "photo";
  $("media-file").accept = isPhoto ? "image/jpeg,image/png,image/webp" : "audio/*";
  $("media-watermark-wrap").style.display = isPhoto ? "" : "none";
}

function openMediaForm(hhId) {
  S.mediaHhId = hhId;
  const rounds = (S.profileDetail && S.profileDetail.id === hhId) ? S.profileDetail.rounds : [];
  fillSelect("media-round", [{ v: "", l: t("common_none") }, ...rounds.map(r => ({ v: String(r.round_number), l: `${t("th_round")} ${r.round_number} (${r.monitoring_date})` }))]);
  $("media-file").value = "";
  $("media-desc").value = "";
  $("media-type").value = "photo";
  mediaTypeChanged();
  const hh = S.hhById[hhId];
  $("media-lat").value = hh && hh.lat != null ? hh.lat : "";
  $("media-lng").value = hh && hh.lng != null ? hh.lng : "";
  $("media-watermark").checked = true;
  $("modal-media").classList.add("on");
}

function mediaUseGps() {
  navigator.geolocation.getCurrentPosition(pos => {
    $("media-lat").value = pos.coords.latitude.toFixed(6);
    $("media-lng").value = pos.coords.longitude.toFixed(6);
  }, () => toast(t("gps_unavailable"), true), { enableHighAccuracy: true, timeout: 15000 });
}

async function submitMediaForm(e) {
  e.preventDefault();
  const f = $("media-file").files[0];
  if (!f) { toast(t("media_pick_file"), true); return; }
  const isPhoto = val("media-type") === "photo";
  const wantWatermark = isPhoto && chk("media-watermark");
  if (wantWatermark && (val("media-lat") === "" || val("media-lng") === "")) { toast(t("media_need_gps"), true); return; }

  const fd = new FormData();
  fd.append("file", f);
  fd.append("media_type", val("media-type"));
  fd.append("description", val("media-desc").trim());
  if (val("media-round")) fd.append("round_number", val("media-round"));
  if (wantWatermark) { fd.append("lat", val("media-lat")); fd.append("lng", val("media-lng")); fd.append("watermark", "true"); }

  try {
    const res = await fetch(`/api/households/${S.mediaHhId}/media`, { method: "POST", headers: { "Authorization": "Bearer " + token }, body: fd });
    if (res.status === 401) return logout();
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(Array.isArray(d.detail) ? t("err_generic") : (d.detail || t("err_generic"))); }
    closeModal("modal-media");
    toast(t("media_saved"));
    loadProfileMedia(S.mediaHhId);
  } catch (err) { toast(err.message, true); }
}

async function relocate(id) {
  const h = S.hhById[id];
  closeProfile();
  await go("map");
  startPick(`${t("pick_banner_relocate")} ${h.smart_id}`, async ll => {
    try {
      const updated = await api("/api/households/" + id, { method: "PUT", body: { lat: +ll.lat.toFixed(7), lng: +ll.lng.toFixed(7) } });
      putHousehold(updated);
      S.gis = await api("/api/gis-features");  // the household's own Point feature moved with it server-side
      toast(t("reloc_done"));
      renderMap(); focusHH(id);
    } catch (e) { if (e.message !== "401") toast(e.message, true); }
  });
}

// ---------------------------------------------------------------- household form
function villageCentroid(code) {
  const pts = S.hh.filter(h => h.village_code === code && h.lat != null);
  if (pts.length) return [pts.reduce((s, h) => s + h.lat, 0) / pts.length, pts.reduce((s, h) => s + h.lng, 0) / pts.length];
  const v = S.meta.villages.find(x => x.code === code);
  return COMMUNE_CENTER[v ? v.commune_code : "HP"];
}

function villageChangedInForm() {
  if (S.editId || coordDirty) return;
  const c = villageCentroid(val("f-village"));
  $("f-lat").value = c[0].toFixed(6); $("f-lng").value = c[1].toFixed(6);
}

function modelSelectChanged() {
  const other = val("f-model") === "__other__";
  $("f-model-other-wrap").style.display = other ? "" : "none";
  $("f-model-other").required = other;
}

function selectedModelGroup() {
  return val("f-model") === "__other__" ? val("f-model-other").trim() : val("f-model");
}

function openHhForm(id) {
  S.editId = id || null;
  coordDirty = !!id;
  const h = id ? S.hhById[id] : null;
  $("hh-form-title").textContent = h ? `${t("fm_edit_title")} • ${h.smart_id}` : t("fm_add_title");
  $("f-model").disabled = $("f-village").disabled = !!h;
  $("f-status-wrap").style.display = h ? "" : "none";
  $("f-immutable").style.display = h ? "" : "none";
  $("f-model").value = h ? h.model_type : S.modelGroups[0];
  $("f-model-other").value = "";
  $("f-model-other-wrap").style.display = "none";
  if (h) $("f-village").value = h.village_code;
  $("f-head").value = h ? h.head_name : "";
  $("f-woman").value = h ? h.beneficiary_woman_name : "";
  $("f-eth").value = h ? h.ethnicity : "Vân Kiều";
  $("f-pov").value = h ? h.poverty_status : "Hộ nghèo";
  $("f-members").value = h ? h.member_count : 4;
  $("f-phone").value = h ? h.phone : "";
  $("f-womanhead").checked = h ? h.is_woman_headed : false;
  $("f-act").value = h ? h.activity_vi : "";
  $("f-act-en").value = h ? h.activity_en : "";
  $("f-amount").value = h ? h.support_amount_vnd : 7000000;
  $("f-status").value = h ? h.status : S.meta.statuses[0];
  $("f-verified").checked = h ? h.verified : false;
  $("f-key-name").value = h ? h.key_person_name : "";
  $("f-key-phone").value = h ? h.key_person_phone : "";
  $("f-stage").value = h ? h.current_stage : "cap_phat";
  $("f-hhstatus").value = h ? h.household_status : "tot";
  $("f-support-wrap").style.display = h ? "none" : "";
  $("f-fund-source").value = ""; $("f-cash").value = ""; $("f-counterpart").value = "";
  if (h) { $("f-lat").value = h.lat ?? ""; $("f-lng").value = h.lng ?? ""; } else villageChangedInForm();
  $("modal-hh").classList.add("on");
}

function setFormCoords(lat, lng) {
  $("f-lat").value = (+lat).toFixed(6); $("f-lng").value = (+lng).toFixed(6); coordDirty = true;
}

async function formPickOnMap() {
  const prev = S.view;
  closeModal("modal-hh");
  await go("map");
  const back = () => { go(prev); $("modal-hh").classList.add("on"); };
  startPick(t("pick_banner_form"), ll => { setFormCoords(ll.lat, ll.lng); back(); }, back);
}

function formUseGps() {
  navigator.geolocation.getCurrentPosition(
    pos => setFormCoords(pos.coords.latitude, pos.coords.longitude),
    () => toast(t("gps_unavailable"), true), { enableHighAccuracy: true, timeout: 15000 });
}

async function submitHhForm(e) {
  e.preventDefault();
  const lat = val("f-lat"), lng = val("f-lng");
  const hasCoord = lat !== "" && lng !== "";
  if ((lat === "") !== (lng === "")) { toast(t("fm_lat") + " / " + t("fm_lng"), true); return; }
  const common = {
    head_name: val("f-head").trim(), beneficiary_woman_name: val("f-woman").trim(), is_woman_headed: chk("f-womanhead"),
    ethnicity: val("f-eth"), poverty_status: val("f-pov"), member_count: +val("f-members"), phone: val("f-phone").trim(),
    activity_name_vi: val("f-act").trim(), activity_name_en: val("f-act-en").trim() || val("f-act").trim(),
    support_amount_vnd: +val("f-amount"), verified: chk("f-verified"),
    key_person_name: val("f-key-name").trim(), key_person_phone: val("f-key-phone").trim(),
    current_stage: val("f-stage"), household_status: val("f-hhstatus")
  };
  try {
    let id = S.editId, saved, coordsChanged;
    if (id) {
      const prev = S.hhById[id];
      const body = { ...common, status: val("f-status") };
      coordsChanged = hasCoord && (+lat !== prev.lat || +lng !== prev.lng);
      if (hasCoord) { body.lat = +lat; body.lng = +lng; }
      saved = await api("/api/households/" + id, { method: "PUT", body });
    } else {
      saved = await api("/api/households", { method: "POST", body: { ...common, model_type: selectedModelGroup(), village_code: val("f-village"), lat: hasCoord ? +lat : null, lng: hasCoord ? +lng : null } });
      id = saved.id;
      coordsChanged = hasCoord;  // the server auto-creates a Point feature for the new household
      if (val("f-fund-source").trim()) {
        saved = await api("/api/households/" + id + "/support", { method: "POST", body: {
          funding_source: val("f-fund-source").trim(), support_cash_vnd: +val("f-cash") || 0, counterpart_vnd: +val("f-counterpart") || 0
        } });
      }
    }
    putHousehold(saved);
    if (coordsChanged) S.gis = await api("/api/gis-features");  // skip this fetch when only non-spatial fields changed
    closeModal("modal-hh");
    toast(t("saved_ok"));
    renderNav();
    if (S.view) await renderView(S.view);
    if (S.profileId === id) openProfile(id);
  } catch (err) { if (err.message !== "401") toast(err.message, true); }
}

// ---------------------------------------------------------------- M&E tracking
async function renderMe() {
  const k = {
    monitored: S.hh.filter(h => h.monitored).length, not: S.hh.filter(h => !h.monitored).length,
    delayed: S.hh.filter(h => h.delayed).length, risk: S.hh.filter(h => h.risk_flag).length
  };
  const card = (cls, v, l) => `<div class="kpi ${cls}"><div class="kpi-val">${v}</div><div class="kpi-lbl">${esc(l)}</div></div>`;
  $("me-kpis").innerHTML = card("", `${k.monitored} / ${S.hh.length}`, t("kpi_monitored_hh")) + card(k.not ? "warn" : "", k.not, t("kpi_not_monitored")) +
    card(k.delayed ? "warn" : "", k.delayed, t("kpi_delayed")) + card(k.risk ? "bad" : "", k.risk, t("kpi_risk_alerts"));

  if (can("view", "view_summary")) {
    const ov = await api("/api/analytics/overview");
    const p = ov.me_progress;
    $("me-officer-kpis").innerHTML = card("", p.on_time, t("kpi_me_on_time")) + card(p.overdue ? "bad" : "", p.overdue, t("kpi_me_overdue")) +
      card(p.no_schedule ? "warn" : "", p.no_schedule, t("kpi_me_no_schedule")) + card(p.risk_flagged ? "bad" : "", p.risk_flagged, t("kpi_me_risk_flagged"));
  }

  const f = val("me-filter");
  const rows = S.hh.filter(h => matchHH(h, { mon: f }));
  $("me-body").innerHTML = rows.length ? rows.map(h => `<tr class="clickable" onclick="openProfile(${h.id})">
    <td><b>${esc(h.smart_id)}</b></td><td>${esc(nm(h, "village"))}</td><td>${esc(h.head_name)}</td>
    <td class="ctr">${h.rounds_done} ${esc(t("me_of4"))}</td><td>${esc(h.last_round_date || "–")}</td>
    <td style="min-width:110px">${h.monitored ? h.progress + "%" + progBar(h.progress) : "–"}</td>
    <td>${esc(tv(h.health_status))}</td><td>${issueBadges(h) || (h.monitored ? "" : `<span class="badge b-mute">${esc(t("f_mon_not"))}</span>`)}</td>
    <td>${esc(tv(h.needs_support))}</td></tr>`).join("") : `<tr><td colspan="9" class="empty">${esc(t("common_none"))}</td></tr>`;
}

// ---------------------------------------------------------------- reports
async function renderReports() {
  S.dash = await api("/api/dashboard/summary");
  const vs = S.dash.charts.village_stats;
  const commune = code => nm(S.meta.communes.find(c => c.code === code) || { name_vi: code, name_en: code }, "name");
  const tot = vs.reduce((a, v) => ({ c: a.c + v.count, m: a.m + v.monitored, b: a.b + v.budget_m }), { c: 0, m: 0, b: 0 });
  $("rep-body").innerHTML = vs.map(v => `<tr><td>${esc(commune(v.commune_code))}</td><td>${esc(nm(v, "name"))}</td><td class="num">${v.count}</td><td class="num">${v.monitored}</td><td class="num">${num(v.budget_m)}</td></tr>`).join("") +
    `<tr style="font-weight:800;background:var(--g-soft)"><td colspan="2">${esc(t("common_total"))}</td><td class="num">${tot.c}</td><td class="num">${tot.m}</td><td class="num">${num(tot.b)}</td></tr>`;
}

async function downloadCsv() {
  try {
    const res = await fetch("/api/export/households.csv", { headers: { "Authorization": "Bearer " + token } });
    if (res.status === 401) return logout();
    if (!res.ok) throw new Error(res.status === 403 ? t("err_denied") : t("err_generic"));
    download(`MCNV_PROPOOR_households_${new Date().toISOString().slice(0, 10)}.csv`, await res.blob());
  } catch (e) { toast(e.message, true); }
}

async function downloadXlsx() {
  try {
    const res = await fetch("/api/export/households.xlsx", { headers: { "Authorization": "Bearer " + token } });
    if (res.status === 401) return logout();
    if (!res.ok) throw new Error(res.status === 403 ? t("err_denied") : t("err_generic"));
    download(`MCNV_PROPOOR_households_${new Date().toISOString().slice(0, 10)}.xlsx`, await res.blob());
  } catch (e) { toast(e.message, true); }
}

// ---------------------------------------------------------------- admin
async function renderUsers() {
  const [users, roles] = await Promise.all([api("/api/users"), api("/api/roles")]);
  S.roles = roles;
  fillSelect("u-role", roles.map(r => ({ v: r.code, l: nm(r, "name") })));
  $("users-body").innerHTML = users.map(u => `<tr><td><b>${esc(u.username)}</b></td><td>${esc(u.full_name)}</td><td>${esc(nm(u, "role_name"))}</td>
    <td>${esc(u.assigned_commune === "ALL" ? t("usr_scope_all") : u.assigned_commune)}</td><td>${yesNo(u.is_active)}</td></tr>`).join("");
  $("roles-body").innerHTML = roles.map(r => `<tr><td><b>${esc(nm(r, "name"))}</b><br><span class="muted">${esc(r.code)}</span></td>
    <td>${r.permissions.map(p => `<span class="perm-chip">${esc(p)}</span>`).join("")}</td><td>${esc(nm(r, "description"))}</td></tr>`).join("");
}

function openUserForm() { $("modal-user").classList.add("on"); }

async function submitUser(e) {
  e.preventDefault();
  try {
    await api("/api/users", { method: "POST", body: {
      username: val("u-username").trim(), password: val("u-password"), full_name: val("u-fullname").trim(),
      email: val("u-email").trim(), phone: val("u-phone").trim(), role_code: val("u-role"), assigned_commune: val("u-scope")
    } });
    closeModal("modal-user"); toast(t("saved_ok"));
    e.target.reset();
    await renderUsers();
  } catch (err) { if (err.message !== "401") toast(err.message, true); }
}

async function renderAudit() {
  const logs = await api("/api/audit-logs");
  $("audit-body").innerHTML = logs.map(a => `<tr><td style="white-space:nowrap">${esc(a.created_at)}</td><td>${esc(a.username)}</td>
    <td><span class="badge b-mute">${esc(a.action)}</span></td><td>${esc(a.target_table)} ${esc(a.target_id)}</td><td>${esc(a.detail)}</td></tr>`).join("");
}

// ---------------------------------------------------------------- boot
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if ($("modal-feat").classList.contains("on")) cancelFeature();
    else if (openDropdownKey) closeRibbonDropdown();
    else if (M.map && (M.pick || M.tool !== "select" || M.pts.length)) cancelAction();
    else closeProfile();
  } else if (e.key === "Enter" && M.map && (M.tool === "line" || M.tool === "poly") && S.view === "map" && !document.querySelector(".modal-backdrop.on") && document.activeElement.tagName !== "INPUT") {
    finishDraw();
  }
});

(async function boot() {
  try {
    me = await api("/api/auth/me");
    localStorage.setItem("mcnv_user", JSON.stringify(me));
    PERMS = new Set(me.permissions || []);
    S.meta = await api("/api/meta");
    S.modelGroups = S.meta.model_groups;
    if (can("manage_users")) S.roles = await api("/api/roles");
    await reloadData();
  } catch (e) { if (e.message !== "401") toast(e.message, true); return; }
  applyI18n();
  buildSelects();
  renderNav();
  const want = location.hash.replace("#", "");
  await go(allowedViews().includes(want) ? want : "dashboard");
})();
