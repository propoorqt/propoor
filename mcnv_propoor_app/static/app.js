/* MCNV PRO-POOR M&E - application shell, dashboard, WebGIS, households, M&E, reports, admin.
   All user-entered text goes through esc() before reaching innerHTML. */
'use strict';

window.PROPOOR_DEFAULT_NEEDS_VI = "Con giống; Một phần vật tư chuồng trại; Hướng dẫn kỹ thuật";
window.ppFormatNeedsSupport = function (val) {
  const s = String(val ?? "").trim();
  if (!s || /^(không|không cần hỗ trợ thêm|none)$/i.test(s)) {
    return tv(window.PROPOOR_DEFAULT_NEEDS_VI);
  }
  return tv(s);
};

// Reversible UI feature flag: hide all funding/grant (tài trợ) & counterpart (đối ứng) amounts without deleting code/data.
// Flip PROPOOR_SHOW_FUNDING to true to restore all budget views, KPIs, columns, forms, and print sections.
window.PROPOOR_SHOW_FUNDING = false;
window.ppShowFunding = function () { return Boolean(window.PROPOOR_SHOW_FUNDING); };
window.ppIsFundingIndicator = function (ind) {
  if (window.ppShowFunding() || !ind) return false;
  const code = String(ind.code || ind.indicator_code || "").toUpperCase();
  if (code === "CS-C02") return true;
  const txt = `${ind.name_vi || ""} ${ind.name_en || ""}`;
  return /đối\s*ứng|kinh\s*phí\s*hỗ\s*trợ|counterpart|support\s*budget/i.test(txt);
};
window.ppSanitizeIndicatorCodes = function (codesStr) {
  if (window.ppShowFunding() || !codesStr) return codesStr || "";
  return String(codesStr)
    .split(",")
    .map(s => s.trim())
    .filter(s => s && s.toUpperCase() !== "CS-C02")
    .join(", ");
};
window.ppSanitizeFundingText = function (txt) {
  if (window.ppShowFunding() || !txt) return txt || "";
  let s = String(txt);
  // Strip "• Tổng vốn góp: ... + Dự kiến tài trợ: ..." tails from THT intro notes
  s = s.replace(/\s*[•|]\s*(Tổng\s*vốn\s*góp|Vốn\s*đối\s*ứng|Dự\s*kiến\s*tài\s*trợ)[^•]*/gi, "");
  // Strip pipe-separated MCNV / Đối ứng budget notes (e.g. "MCNV: 9.690.000đ | Đối ứng: 6.500.000đ")
  const parts = s.split("|").map(p => p.trim()).filter(p => {
    if (!p) return false;
    if (/^(MCNV|Đối\s*ứng|THT\s*đối\s*ứng|Hộ\s*đối\s*ứng|Vốn\s*đối\s*ứng|Tổng\s*vốn\s*góp|Dự\s*kiến\s*tài\s*trợ)\s*:/i.test(p)) return false;
    if (/đối\s*ứng|vốn\s*góp|tài\s*trợ/i.test(p) && /\d[\d.,]*\s*(đ|vnđ|vnd|m\b|triệu)/i.test(p)) return false;
    return true;
  });
  return parts.join(" | ").replace(/\s*[•|]\s*$/, "").trim();
};
window.setPropoorShowFunding = function (show) {
  window.PROPOOR_SHOW_FUNDING = Boolean(show);
  if (document.body) document.body.classList.toggle("pp-hide-funding", !window.PROPOOR_SHOW_FUNDING);
  if (typeof renderNav === "function") renderNav();
  if (typeof renderSidebar === "function") renderSidebar();
  if (typeof renderBlockTabs === "function") renderBlockTabs();
  if (typeof S !== "undefined" && S.view && typeof renderView === "function") renderView(S.view);
};
if (document.body) document.body.classList.toggle("pp-hide-funding", !window.PROPOOR_SHOW_FUNDING);

let token = localStorage.getItem("mcnv_token") || "";
let me = JSON.parse(localStorage.getItem("mcnv_user") || "{}");
let PERMS = new Set(me.permissions || []);
const can = (...p) => {
  const cp = me && me.custom_permissions;
  const actionsMap = cp && cp.actions;
  if (!actionsMap) return p.some(x => PERMS.has(x));
  const globalOnly = new Set(["manage_users", "backup", "view_audit", "view_summary"]);
  const curView = (typeof S !== "undefined" && S.view) ? S.view : "";
  const curBlk = (typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "";
  return p.some(x => {
    if (globalOnly.has(x)) return PERMS.has(x);
    if (curBlk && Array.isArray(actionsMap[curBlk]) && !actionsMap[curBlk].includes(x)) return false;
    if (curView && Array.isArray(actionsMap[curView])) return actionsMap[curView].includes(x);
    return PERMS.has(x);
  });
};
const canView = (viewId) => {
  if (viewId === "propoor_budget" && !window.ppShowFunding()) return false;
  const cp = me && me.custom_permissions;
  if (viewId === "propoor_indicators") {
    if (me && me.role_code === "admin") return true;
    if (cp && Array.isArray(cp.views) && cp.views.length > 0) return cp.views.includes("propoor_indicators");
    return PERMS.has("approve") || PERMS.has("manage_users");
  }
  if (cp && Array.isArray(cp.views) && cp.views.length > 0) {
    if (viewId === "tht_portal" || viewId === "propoor_ops") {
      const blks = cp.blocks;
      if (!Array.isArray(blks) || blks.length === 0 || blks.includes("THT")) {
        return true;
      }
    }
    if (viewId === "mn_portal" || viewId === "ho_plans") {
      const blks = cp.blocks;
      if (!Array.isArray(blks) || blks.length === 0 || blks.includes(viewId === "mn_portal" ? "MN" : "HO")) {
        return true;
      }
    }
    return cp.views.includes(viewId);
  }
  return true;
};

const S = { meta: null, modelGroups: [], layerVisible: {}, hh: [], hhById: {}, gis: [], dash: null, view: null, profileId: null, profileDetail: null, editId: null, roles: [], users: [], editUserId: null, loadedAt: 0, dueTouched: false };
const STALE_MS = 2 * 60 * 1000;  // lists older than this are refreshed in the background on navigation

// ---------------------------------------------------------------- helpers
const $ = id => document.getElementById(id);
const val = id => $(id) ? $(id).value : "";
const chk = id => $(id) ? $(id).checked : false;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const escJs = s => String(s ?? "").replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, " ");
window.escJs = escJs;
const nm = (o, base) => (getLang() === "vi" ? o[base + "_vi"] : o[base + "_en"]) ?? "";
const num = (n, dec) => Number(n || 0).toLocaleString(
  getLang() === "en" ? "en-US" : "vi-VN",
  dec != null ? { minimumFractionDigits: dec, maximumFractionDigits: dec } : undefined
);
// the device's calendar date; toISOString() alone is UTC and gives "yesterday" before 07:00 in Vietnam
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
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

// every write carries an operation id: resending it after a lost connection cannot save twice
const newOpId = () => (crypto.randomUUID ? crypto.randomUUID() : `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`);

async function send(path, opts = {}) {
  const headers = { "Authorization": "Bearer " + token };
  if (opts.opId) headers["X-Operation-Id"] = opts.opId;
  let body = opts.form;
  if (opts.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(opts.body); }
  let res;
  try { res = await fetch(path, { method: opts.method || "GET", headers, body }); }
  catch (e) { throw Object.assign(new Error(t("login_network")), { network: true }); }
  if (res.ok) return res.json();
  let d = "";
  try { d = (await res.json()).detail; } catch (e) { /* not JSON */ }
  const message = res.status === 401 ? "401"
    : d === "password_change_required" ? t("acc_must_change")
      : res.status === 403 ? t("err_denied")
        : Array.isArray(d) ? d.map(x => (x.loc || []).slice(1).join(".") + ": " + x.msg).join("; ")
          : d && typeof d === "object" ? d.message : (d || t("err_generic"));
  throw Object.assign(new Error(message), { status: res.status, detail: d });
}

async function api(path, opts = {}) {
  const request = opts.method && opts.method !== "GET" ? { ...opts, opId: opts.opId || newOpId() } : opts;
  if (Offline.active()) return Offline.handle(path, request);
  try { return await send(path, request); }
  catch (e) {
    if (e.network && Offline.enabled() && !path.startsWith("/api/auth/") && await Offline.promptUnlock()) {
      Offline.setOffline(true);
      return Offline.handle(path, request);  // same operation id: safe even if the server did receive it
    }
    if (e.status === 401) logout(true);
    if (e.detail === "password_change_required") openForcedPasswordForm();
    throw e;
  }
}

// signing out removes the readable device copy; unsent entries stay, encrypted, for the next sign-in
async function logout(expired) {
  if (!expired && await Offline.pendingCount() && !confirm(t("off_logout_pending"))) return;
  fetch("/api/auth/logout", { method: "POST", headers: { "Authorization": "Bearer " + token } }).catch(() => { });
  try { await Offline.clearReadCache(); } catch (e) { /* storage unavailable */ }
  localStorage.removeItem("mcnv_token");
  localStorage.removeItem("mcnv_user");
  location.href = "/login";
}

function closeModal(id) { $(id).classList.remove("on"); }

// one request per form at a time: a second tap on a slow connection must not save the record twice
async function once(form, task) {
  if (form.dataset.busy) return;
  const btn = form.querySelector("[type=submit]");
  form.dataset.busy = "1"; btn.disabled = true;
  try { await task(); }
  catch (err) { if (err.message !== "401") toast(err.message, true); }
  finally { delete form.dataset.busy; btn.disabled = false; }
}

// ---------------------------------------------------------------- navigation
const NAV = [
  { g: "nav_g_overview", ico: "📊", items: [
    { id: "portal", k: "blk_all", ico: "🏠", need: ["view", "view_summary"] },
    { id: "dashboard", k: "nav_dashboard", ico: "📊", need: ["view", "view_summary"] }
  ] },
  {
    g: "nav_g_field", ico: "🗺️", items: [
      { id: "map", k: "nav_map", ico: "🗺️", need: ["view", "view_summary"] },
      { id: "households", k: "nav_households", ico: "👨‍👩‍👧", need: ["view"] },
      { id: "forms", k: "nav_forms", ico: "📝", need: ["view"] },
      { id: "me", k: "nav_me", ico: "📈", need: ["view"] },
      { id: "quality", k: "nav_quality", ico: "🔎", need: ["view"] },
      { id: "offline", k: "nav_offline", ico: "🔄", need: ["view"] }
    ]
  },
  { g: "nav_g_reports", ico: "📥", items: [{ id: "reports", k: "nav_reports", ico: "📥", need: ["view", "view_summary"] }] },
  {
    g: "nav_g_propoor", ico: "🧩", items: [
      { id: "propoor_indicators", k: "nav_propoor_indicators", ico: "📊", need: ["view", "view_summary"] },
      { id: "propoor_plan", k: "nav_propoor_plan", ico: "🗓️", need: ["view", "view_summary"] },
      { id: "propoor_budget", k: "nav_propoor_budget", ico: "💰", need: ["view", "view_summary"] },
      { id: "propoor_coord", k: "nav_propoor_coord", ico: "👥", need: ["view", "view_summary"] },
      { id: "propoor_leaders", k: "nav_propoor_leaders", ico: "🏡", need: ["view", "view_summary"] },
      { id: "propoor_photos", k: "nav_propoor_photos", ico: "📷", need: ["view", "view_summary"] },
      { id: "propoor_ops", k: "nav_propoor_ops", ico: "📒", need: ["view", "view_summary"] },
      { id: "tht_portal", k: "nav_tht_portal", ico: "🏢", need: ["view", "view_summary"] },
      { id: "mn_portal", k: "nav_mn_portal", ico: "🍼", need: ["view", "view_summary"] },
      { id: "ho_plans", k: "nav_ho_plans", ico: "🐄", need: ["view", "view_summary"] },
      { id: "mn_milk", k: "nav_mn_milk", ico: "🥛", need: ["view", "view_summary"] }
    ]
  },
  {
    g: "nav_g_admin", ico: "🔐", items: [
      { id: "users", k: "nav_users", ico: "🔐", need: ["manage_users", "view_audit"] },
      { id: "audit", k: "nav_audit", ico: "🧾", need: ["manage_users", "view_audit"] },
      { id: "safety", k: "nav_safety", ico: "🛡️", need: ["backup"] }
    ]
  }
];
const allowedViews = () => NAV.flatMap(g => g.items).filter(i => !i.soon && can(...i.need) && canView(i.id)).map(i => i.id);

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
  closeRibbonDropdown();
  $("ribbon").innerHTML = NAV.filter(g => g.g !== "nav_g_admin").map(g => {
    const items = g.items.filter(i => can(...i.need) && canView(i.id));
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
  renderSettingsMenu();
}

function renderSettingsMenu() {
  const vi = getLang() === "vi";
  const item = (ico, key, onclick, active) => `<button class="ribbon-dropdown-item${active ? " active" : ""}" onclick="${onclick}"><span class="ico">${ico}</span>${esc(t(key))}</button>`;
  const admin = NAV.find(g => g.g === "nav_g_admin").items.filter(i => can(...i.need) && canView(i.id));
  const tkOn = typeof isTickerEnabled === "function" ? isTickerEnabled() : true;
  $("rd-settings").innerHTML =
    `<button class="ribbon-dropdown-item" onclick="openMyProfileModal()"><span class="ico">👤</span>${esc(vi ? "Thông tin & Ảnh tài khoản" : "My Profile & Photo")}</button>` +
    item("🔑", "acc_change_pw", "openPasswordForm()") +
    `<button class="ribbon-dropdown-item" onclick="checkSoftwareUpdate()"><span class="ico">🔄</span>${esc(vi ? "Kiểm tra & Cập nhật phần mềm" : "Check for Software Updates")}</button>` +
    `<button class="ribbon-dropdown-item" onclick="window.openFixCenter && openFixCenter()"><span class="ico">💡</span>${esc(vi ? "Góp ý & Báo lỗi" : "Feedback & Report")}</button>` +
    (can("manage_users") ? `<button class="ribbon-dropdown-item" onclick="openTrashVaultModal()"><span class="ico">🛡️</span>${esc(vi ? "Kho Khôi phục Dữ liệu đã xóa" : "Deleted Data Recovery Vault")}</button>` : "") +
    `<button class="ribbon-dropdown-item" onclick="if(typeof toggleBottomTicker==='function')toggleBottomTicker()"><span class="ico">📰</span>${esc(vi ? "Dòng tin Thời tiết/Giá:" : "Market Ticker:")} <b style="margin-left:4px;color:${tkOn ? "#15803D" : "#B91C1C"}">${tkOn ? (vi ? "Bật" : "On") : (vi ? "Tắt" : "Off")}</b></button>` +
    admin.map(i => item(i.ico, i.k, `go('${i.id}')`, S.view === i.id)).join("") +
    (can("backup") ? item("💾", "acc_backup", "downloadBackup()") : "");
}

function renderMobileNav() {
  $("mobile-nav").innerHTML = NAV.map(g => {
    const items = g.items.filter(i => can(...i.need) && canView(i.id));
    if (!items.length) return "";
    return `<div class="nav-group">${esc(t(g.g))}</div>` + items.map(i => i.soon
      ? `<button class="nav-item soon" disabled><span class="ico">${i.ico}</span>${esc(t(i.k))}<span class="soon-tag">${esc(t("nav_soon"))}</span></button>`
      : `<button class="nav-item${S.view === i.id ? " active" : ""}" onclick="go('${i.id}')"><span class="ico">${i.ico}</span>${esc(t(i.k))}</button>`
    ).join("");
  }).join("");
}

function toggleNav() {
  closeRibbonDropdown();
  if (typeof renderSidebar === "function") renderSidebar();
  document.body.classList.toggle("sb-open");
}

// Auto-hide mobile sidebar/nav when tapping middle of screen (outside menu & toggle button)
document.addEventListener("click", (e) => {
  const sbOpen = document.body.classList.contains("sb-open");
  const mobEl = $("mobile-nav");
  const mobOpen = mobEl && mobEl.classList.contains("on");
  if (!sbOpen && !mobOpen) return;
  if (e.target.closest("#pp-sidebar") || e.target.closest("#mobile-nav") || e.target.closest("#nav-toggle")) return;
  document.body.classList.remove("sb-open");
  if (mobEl) mobEl.classList.remove("on");
});

// ---------------------------------------------------------------- universal search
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
    .filter(i => !i.soon && can(...i.need) && canView(i.id) && fold(t(i.k)).includes(fq))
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

async function go(id) {
  if (!allowedViews().includes(id)) id = allowedViews()[0];
  S.view = id;
  history.replaceState(null, "", "#" + id);
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("on", v.id === "v-" + id));
  document.body.classList.toggle("map-full", id === "map");
  document.body.classList.toggle("in-portal", id === "portal");
  document.body.classList.toggle("in-workspace", id !== "portal");
  if (typeof syncLiveClockPosition === "function") syncLiveClockPosition(id === "portal");
  document.body.classList.remove("sb-open");
  $("mobile-nav").classList.remove("on");
  renderNav();
  if (typeof renderSidebar === "function") renderSidebar();
  if (typeof renderBlockTabs === "function") renderBlockTabs();
  try { await renderView(id); } catch (e) { if (e.message !== "401") toast(e.message, true); }
  // colleagues edit the same records: refresh stale lists after showing what we already have
  if (["households", "me", "map"].includes(id) && Date.now() - S.loadedAt > STALE_MS) {
    reloadData().then(() => { if (S.view === id) return renderView(id); }).catch(() => { });
  }
}

async function renderView(id) {
  if (id === "portal") { if (typeof renderPortal === "function") renderPortal(); }
  else if (id === "dashboard") await loadDash();
  else if (id === "map") { initMap(); renderMap(); setTimeout(() => M.map.invalidateSize(), 120); }
  else if (id === "households") renderHouseholds();
  else if (id === "me") await renderMe();
  else if (id === "reports") await renderReports();
  else if (id === "users") await renderUsers();
  else if (id === "audit") await renderAudit();
  else if (id === "forms") await Forms.render();
  else if (id === "quality") await renderQuality();
  else if (id === "offline") await Offline.render();
  else if (id === "safety") await renderSafety();
  else if (id === "propoor_indicators") await renderPropoorIndicators();
  else if (id === "propoor_plan") await renderPropoorPlan();
  else if (id === "propoor_budget") await renderPropoorBudget();
  else if (id === "propoor_coord") await renderPropoorCoord();
  else if (id === "propoor_leaders") await renderPropoorLeaders();
  else if (id === "propoor_photos") { if (typeof renderPropoorPhotos === "function") await renderPropoorPhotos(); }
  else if (id === "propoor_ops") { if (typeof renderPropoorOps === "function") await renderPropoorOps(); }
  else if (id === "tht_portal") { if (typeof renderThtPortal === "function") await renderThtPortal(); }
  else if (id === "mn_portal") { if (typeof renderMnPortal === "function") await renderMnPortal(); }
  else if (id === "ho_plans") { if (typeof renderHoPlans === "function") await renderHoPlans(); }
  else if (id === "mn_milk") { if (typeof renderMnMilk === "function") await renderMnMilk(); }
  if (id === "dashboard" && typeof renderMarketWidget === "function") renderMarketWidget();
}

// ---------------------------------------------------------------- i18n + selects
function applyI18n() {
  const lang = getLang();
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const txt = t(el.dataset.i18n);
    el.textContent = txt;
    if (el.classList.contains("mob-lbl") && el.parentElement) {
      el.parentElement.title = txt;
      el.parentElement.setAttribute("aria-label", txt);
    }
  });
  document.querySelectorAll("[data-i18n-ph]").forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll("[data-i18n-title]").forEach(el => {
    const txt = t(el.dataset.i18nTitle);
    el.title = txt;
    el.setAttribute("aria-label", txt);
  });
  const svgVi = `<svg width="26" height="18" viewBox="0 0 30 20" style="display:block;border-radius:2px;"><rect width="30" height="20" fill="#DA251D"/><polygon points="15,4 16.8,9.5 22.5,9.5 17.9,12.8 19.6,18.3 15,15 10.4,18.3 12.1,12.8 7.5,9.5 13.2,9.5" fill="#FFCD00"/></svg>`;
  const svgEn = `<svg width="26" height="18" viewBox="0 0 60 30" style="display:block;border-radius:2px;"><clipPath id="s"><path d="M0,0 v30 h60 v-30 z"/></clipPath><path d="M0,0 v30 h60 v-30 z" fill="#012169"/><path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" stroke-width="4"/><path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/><path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6"/></svg>`;
  if ($("btn-lang-toggle")) $("btn-lang-toggle").innerHTML = lang === "vi" ? svgEn : svgVi;
  if ($("user-badge")) {
    const ub = $("user-badge");
    const avHtml = me.avatar_url ? `<img src="${esc(me.avatar_url)}" alt="" style="width:20px;height:20px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:5px;border:1px solid #BBF7D0;">` : "";
    ub.innerHTML = `${avHtml}<span>${esc(me.full_name || me.username || "")}</span>`;
    ub.title = (nm(me, "role_name") || "") + (lang === "vi" ? " — Bấm để sửa thông tin & ảnh" : " — Click to edit profile & photo");
    ub.style.cursor = "pointer";
    ub.onclick = () => { if (typeof openMyProfileModal === "function") openMyProfileModal(); };
  }
  if ($("btn-refresh-app")) $("btn-refresh-app").title = lang === "vi" ? "Kiểm tra & Cập nhật bản mới" : "Check for updates";
  if (typeof syncMobileBottomBar === "function") {
    syncMobileBottomBar();
  } else {
    const mobBtns = document.querySelectorAll("#pp-mob-bottom button span:last-child");
    const mobLbls = lang === "vi" ? ["Trang chủ", "Tổng quan", "Thành viên", "Bản đồ", "Tất cả"] : ["Home", "Overview", "Members", "Map", "All"];
    mobBtns.forEach((sp, i) => { if (mobLbls[i]) sp.textContent = mobLbls[i]; });
  }
  const authBtn = $("btn-auth-action");
  if (authBtn) {
    if (me.is_guest) {
      authBtn.textContent = lang === "vi" ? "Đăng nhập" : "Sign In";
      authBtn.style.background = "#15803D";
      authBtn.style.borderColor = "#166534";
      authBtn.onclick = () => { location.href = "/login"; };
    } else {
      authBtn.textContent = t("logout");
      authBtn.style.background = "#DC2626";
      authBtn.style.borderColor = "#B91C1C";
      authBtn.onclick = () => logout();
    }
  }
  $("btn-add-hh").style.display = can("create") ? "" : "none";
  $("btn-export-filtered").style.display = can("export") ? "" : "none";
  $("btn-archived").style.display = can("delete") ? "" : "none";
  $("btn-settings").title = t("acc_menu");
  ["tool-point", "tool-line", "tool-poly"].forEach(id => { $(id).style.display = can("edit") ? "" : "none"; });
  $("btn-export-csv").style.display = $("btn-export-xlsx").style.display = $("btn-export-xlsx-me").style.display = can("export") ? "" : "none";
  $("rep-export-desc").textContent = can("export") ? t("rep_export_desc") : t("rep_no_export");
  document.querySelectorAll(".map-tools .tool-btn").forEach(b => { const sp = b.querySelector("span"); if (sp) b.title = sp.textContent; });
  $("btn-geojson").title = t("act_geojson");
}

function fillSelect(id, opts) {
  const el = $(id);
  if (!el) return;
  const prev = el.value;
  // filter rows sit side by side, so their "All" entry has to say what it filters
  const label = o => o.v === "ALL" && el.dataset.all ? `${t(el.dataset.all)}: ${o.l}` : o.l;
  el.innerHTML = opts.map(o => `<option value="${esc(o.v)}">${esc(label(o))}</option>`).join("");
  if (el.dataset.all) el.title = t(el.dataset.all);
  if (opts.some(o => o.v === prev)) el.value = prev;
}

// keep a stored value selectable even when it is not in the preset list, so saving cannot blank it
function ensureOption(id, v) {
  const el = $(id);
  if (v && ![...el.options].some(o => o.value === v)) el.add(new Option(tv(v), v));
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
const LM_DISBURSEMENT = ["Chưa giải ngân", "Đã giải ngân một phần", "Đã giải ngân"];
const PKG_STATUSES = ["chua_giai_ngan", "da_giai_ngan_1", "hoan_thanh"];
const yesNoOpts = (yes, no) => [{ v: "ALL", l: t("common_all") }, { v: "yes", l: t(yes) }, { v: "no", l: t(no) }];
const monOpts = () => [{ v: "ALL", l: t("common_all") }, ...["monitored", "not", "risk", "delayed", "overdue"].map(v => ({ v, l: t("f_mon_" + v) }))];

function buildSelects() {
  fillSelect("mf-commune", communeOpts());
  fillSelect("mf-village", villageOpts(val("mf-commune")));
  fillSelect("mf-status", statusOpts(true));
  fillSelect("mf-mon", monOpts());
  fillSelect("mf-ver", yesNoOpts("f_ver_yes", "f_ver_no"));
  fillSelect("hl-ver", yesNoOpts("f_ver_yes", "f_ver_no"));
  fillSelect("hl-gps", yesNoOpts("f_gps_yes", "f_gps_no"));
  fillSelect("me-commune", communeOpts());
  fillSelect("f-disb", LM_DISBURSEMENT.map(v => ({ v, l: tv(v) })));
  fillSelect("sup-status", PKG_STATUSES.map(v => ({ v, l: tv(v) })));
  fillSelect("rnd-frequency", ["monthly", "quarterly"].map(v => ({ v, l: t("rnd_" + v) })));
  fillSelect("mf-radius", [{ v: "0", l: t("map_radius_none") }, ...[1, 2, 5, 10].map(k => ({ v: String(k), l: `${k} km` }))]);
  fillSelect("hl-commune", communeOpts());
  fillSelect("hl-village", villageOpts(val("hl-commune")));
  fillSelect("hl-model", modelFilterOpts(true));
  fillSelect("hl-status", statusOpts(true));
  fillSelect("hl-stage", stageOpts(true));
  fillSelect("hl-hhstatus", hhStatusOpts(true));
  fillSelect("f-stage", stageOpts(false));
  fillSelect("f-hhstatus", hhStatusOpts(false));
  fillSelect("me-filter", monOpts());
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
  document.querySelectorAll(".excel-bar").forEach(bar => {
    const vi = lang === "vi";
    const inp = bar.querySelector(".excel-search");
    const clr = bar.querySelector(".excel-clear");
    if (inp) inp.placeholder = vi ? "🔍 Lọc nhanh dữ liệu trong bảng..." : "🔍 Quick filter table...";
    if (clr) clr.textContent = vi ? "↺ Xóa lọc" : "↺ Clear";
  });
  if (typeof renderBlocksBar === "function") renderBlocksBar();
  if (typeof renderMarketWidget === "function") renderMarketWidget();
  if (typeof window.mcnvAiRefreshLang === "function") window.mcnvAiRefreshLang();
  if (S.view) renderView(S.view).catch(() => { });
  if (S.profileId && $("prof-panel").classList.contains("on")) openProfile(S.profileId);
}

// ---------------------------------------------------------------- data + filtering
async function reloadData() {
  if (can("view")) {
    [S.hh, S.gis] = await Promise.all([api("/api/households"), api("/api/gis-features")]);
  } else if (can("view_summary")) {
    const mp = await api("/api/propoor/map-points");
    S.hh = mp.households || [];
    S.gis = mp.gis || [];
  } else {
    return;
  }
  S.hhById = Object.fromEntries(S.hh.map(h => [h.id, h]));
  S.loadedAt = Date.now();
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

function classifyModelCategory(name) {
  const s = fold(name);
  if (/lam nghiep|vuon uom|keo|rung|may tre|cay giong/.test(s)) return "forestry";
  if (/phi nong nghiep|phi nn|kinh doanh|buon ban|dich vu|tap hoa|may mac|sua chua|thuong mai/.test(s)) return "nonagri";
  if (/chan nuoi|lon|heo|ga|vit|bo|trau|de|ca|thuy san|nong trai/.test(s)) return "livestock";
  if (/trong|lua|san|ca phe|chuoi|rau|cay an qua|ngo|khoai|hoa mau/.test(s)) return "crop";
  return "other";
}

function matchHH(h, f) {
  if (typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") {
    if ((h.target_group_code || "HO") !== PP.activeBlock) return false;
  }
  if (S.modelCatFilter && classifyModelCategory(h.model_type) !== S.modelCatFilter) return false;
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
  if (f.mon === "overdue" && !h.overdue) return false;
  if (f.gps === "yes" && h.lat == null) return false;
  if (f.gps === "no" && h.lat != null) return false;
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
  $("me-commune").selectedIndex = 0;
  $("me-filter").value = f;
  renderMe();
}

// open the household list showing exactly what a KPI tile counted
async function goHouseholds(filters = {}) {
  S.modelCatFilter = filters.modelCat || "";
  await go("households");
  $("hl-q").value = "";
  document.querySelectorAll("#v-households .filters select").forEach(s => { s.selectedIndex = 0; });
  fillSelect("hl-village", villageOpts(val("hl-commune")));
  Object.entries(filters).forEach(([id, v]) => { if ($(id)) $(id).value = v; });
  renderHouseholds();
}

const charts = {};
function drawChart(key, canvasId, cfg) {
  if (typeof Chart === "undefined") return;
  if (charts[key]) charts[key].destroy();
  charts[key] = new Chart($(canvasId), cfg);
}

async function loadDash() {
  const activeBlk = (typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "";
  const dashH2 = document.querySelector("#v-dashboard .page-head h2");
  if (dashH2) {
    const baseTitle = t("dash_title");
    const subLbl = typeof ppActiveSubLabel === "function" ? ppActiveSubLabel() : "";
    const blkName = activeBlk && typeof ppGroupShortLabel === "function"
      ? ppGroupShortLabel(activeBlk)
      : (activeBlk && typeof ppGroupLabel === "function" ? ppGroupLabel(activeBlk) : activeBlk);
    dashH2.textContent = subLbl
      ? `${baseTitle} — ${subLbl}`
      : (activeBlk ? `${baseTitle} — ${blkName}` : baseTitle);
  }
  const showMnKpi = (!me?.allowed_blocks || me.allowed_blocks === "ALL" || me.allowed_blocks.includes("MN"))
    && (typeof PP === "undefined" || PP.activeBlock === "ALL" || PP.activeBlock === "MN");
  const mnSchoolId = (activeBlk === "MN" && typeof MN !== "undefined" && MN.filterSchool) ? String(MN.filterSchool) : "";
  const mnSumUrl = mnSchoolId ? `/api/mn/summary?school_id=${encodeURIComponent(mnSchoolId)}` : "/api/mn/summary";
  const dashUrl = activeBlk ? `/api/dashboard/summary?target_group_code=${encodeURIComponent(activeBlk)}` : "/api/dashboard/summary";
  const [dashRes, mnRes] = await Promise.all([
    api(dashUrl),
    showMnKpi ? api(mnSumUrl).catch(() => null) : Promise.resolve(null),
  ]);
  S.dash = dashRes;
  let k = S.dash.kpis, c = S.dash.charts, att = S.dash.attention || [];
  if (activeBlk) {
    let blkHhs = (S.hh || []).filter(h => (h.target_group_code || "HO") === activeBlk);
    if (activeBlk === "MN" && mnSchoolId) {
      blkHhs = blkHhs.filter(h => String(h.id) === mnSchoolId);
    }
    let activeTeamObj = null;
    if (activeBlk === "THT" && typeof OPS !== "undefined" && OPS.selectedTeamId && Array.isArray(OPS.teams) && OPS.teams.length) {
      activeTeamObj = OPS.teams.find(x => Number(x.id) === Number(OPS.selectedTeamId)) || null;
      if (activeTeamObj) {
        const mIds = activeTeamObj.member_households || [];
        blkHhs = blkHhs.filter(h => mIds.includes(h.id));
      }
    }
    const blkSidSet = new Set(blkHhs.map(h => h.smart_id));
    const md = {}, sd = {}, vMap = {};
    let verified = 0, woman = 0, monitored = 0, notMon = 0, delayed = 0, risk = 0, unloc = 0, bud = 0, deliv = 0, cpTot = 0;
    const vMeta = (S.meta && S.meta.villages) ? S.meta.villages : [];
    blkHhs.forEach(h => {
      if (h.verified) verified++;
      if (h.is_woman_headed) woman++;
      if (h.monitored) monitored++; else notMon++;
      if (h.delayed) delayed++;
      if (h.risk_flag) risk++;
      if (h.lat == null || h.lng == null) unloc++;
      bud += Number(h.support_amount_vnd || 0);
      deliv += Number(h.delivered_vnd || 0);
      cpTot += Number(h.counterpart_vnd ?? h.counterpart_total_vnd ?? 0);
      const mt = h.model_type || "Khác";
      md[mt] = (md[mt] || 0) + 1;
      const st = h.status || "Khác";
      sd[st] = (sd[st] || 0) + 1;
      const vc = h.village_code || "OTHER";
      if (!vMap[vc]) {
        const vm = vMeta.find(v => v.code === vc || v.short_code === vc);
        vMap[vc] = { code: vc, name_vi: vm ? vm.name_vi : (h.village_vi || vc), name_en: vm ? vm.name_en : (h.village_en || vc), count: 0, monitored: 0 };
      }
      vMap[vc].count++;
      if (h.monitored) vMap[vc].monitored++;
    });
    k = {
      ...k,
      total_households: blkHhs.length,
      target_households: blkHhs.length,
      verified_households: verified,
      total_budget_m: Math.round(bud / 1e4) / 100,
      total_delivered_m: Math.round(deliv / 1e4) / 100,
      total_counterpart_m: Math.round(cpTot / 1e4) / 100,
      total_invest_m: Math.round((bud + cpTot) / 1e4) / 100,
      total_budget_vnd: Math.round(bud),
      total_delivered_vnd: Math.round(deliv),
      total_counterpart_vnd: Math.round(cpTot),
      total_invest_vnd: Math.round(bud + cpTot),
      woman_headed_pct: blkHhs.length ? Math.round(woman * 1000 / blkHhs.length) / 10 : 0,
      monitored_households: monitored,
      not_monitored_households: notMon,
      delayed_households: delayed,
      risk_alerts: risk,
      unlocated_households: unloc,
    };
    c = {
      model_distribution: md,
      village_stats: Object.values(vMap),
      status_distribution: sd,
    };
    att = att.filter(a => blkSidSet.has(a.smart_id));
  }
  const mnOverviewEl = $("dash-mn-overview");
  const defaultChartsEl = $("dash-default-charts");
  if (activeBlk === "MN" && typeof window.renderMnDashboardOverview === "function") {
    if ($("dash-tht-intro")) $("dash-tht-intro").innerHTML = "";
    if (defaultChartsEl) defaultChartsEl.style.display = "none";
    if ($("attention-card")) $("attention-card").style.display = "none";
    await window.renderMnDashboardOverview(mnSchoolId, mnRes);
    return;
  }
  if (mnOverviewEl) {
    mnOverviewEl.style.display = "none";
    mnOverviewEl.innerHTML = "";
  }
  if (defaultChartsEl) defaultChartsEl.style.display = "";
  const pct = k.target_households ? Math.min(100, Math.round(k.total_households / k.target_households * 100)) : 0;
  const card = (cls, v, l, extra = "", onclick = "") => `<div class="kpi ${cls}${onclick ? " clickable" : ""}"${onclick ? ` onclick="${onclick}"` : ""}><div class="kpi-val">${v}</div><div class="kpi-lbl">${esc(l)}</div>${extra}</div>`;
  const viDash = getLang() === "vi";
  let cards = [];
  if (activeBlk === "MN") {
    cards = [card("", `${num(k.total_households)}`, viDash ? "Trường Mầm non" : "Kindergartens", "", can("view") ? "goHouseholds()" : "")];
    if (mnRes && mnRes.kpis && (typeof canView !== "function" || canView("mn_milk"))) {
      const mk = mnRes.kpis;
      cards.push(card("", `${num(mk.total_sessions)} (${num(mk.total_liters, 1)} L)`, viDash ? "Buổi uống sữa hạt" : "Milk Sessions", "", "if(typeof MN!=='undefined')MN.tab='milk';go('mn_milk')"));
      cards.push(card("", `${num(mk.full_rate, 1)}% / ${num(mk.hygiene_rate, 1)}%`, viDash ? "Uống hết / Đạt VS" : "Full / Hygiene", "", "if(typeof MN!=='undefined')MN.tab='milk';go('mn_milk')"));
      cards.push(card((mk.active_allergies || mk.total_incidents) ? "warn" : "", `${num(mk.active_allergies)} / ${num(mk.total_incidents)}`, viDash ? "Trẻ dị ứng / Sự cố" : "Allergies / Incidents", "", "if(typeof MN!=='undefined')MN.tab='allergy';go('mn_milk')"));
    }
  } else if (activeBlk === "THT") {
    cards = [
      card("", `${num(k.total_households)}`, viDash ? "Tổ / Mô hình THT" : "Cooperative Teams", "", can("view") ? "goHouseholds()" : ""),
      card("pp-funding-only", num(k.total_delivered_m), t("kpi_delivered_m"), "", "openBudgetFiltered('THT','MCNV')"),
      card("pp-funding-only", k.total_households > 0 ? "9 triệu đ" : "0 đ", viDash ? "Tiền mặt TV đóng góp" : "Member Cash Contrib", "", "OPS.thtSection='staff';go('propoor_ops')"),
      card("pp-funding-only", k.total_households > 0 ? "309 triệu đ" : "0 đ", viDash ? "Tổng vốn góp TV (9M + 300M đất)" : "Total Member Equity", "", "OPS.thtSection='staff';go('propoor_ops')"),
      card("", num(k.monitored_households), t("kpi_monitored_hh"), "", can("view") ? "goMeFiltered('monitored')" : ""),
    ];
  } else if (activeBlk) {
    const fmtVndDash = v => `${num(Math.round(v || 0))} đ`;
    const mcnvVnd = k.total_budget_vnd != null ? k.total_budget_vnd : Math.round((k.total_budget_m || 0) * 1e6);
    const cpVnd = k.total_counterpart_vnd != null ? k.total_counterpart_vnd : Math.round((k.total_counterpart_m || 0) * 1e6);
    const invVnd = k.total_invest_vnd != null ? k.total_invest_vnd : (mcnvVnd + cpVnd);
    cards = [
      card("", `${num(k.total_households)} / ${num(k.target_households)}`, t("kpi_hh_target"), progBar(pct), can("view") ? "goHouseholds()" : ""),
      card("pp-funding-only", `<span style="color:#107C41;">${fmtVndDash(mcnvVnd)}</span>`, viDash ? "Tiền MCNV hỗ trợ" : "MCNV Support", "", `openBudgetFiltered('${esc(activeBlk)}','MCNV')`),
      card("pp-funding-only", `<span style="color:#B45309;">${fmtVndDash(cpVnd)}</span>`, viDash ? "Vốn đối ứng hộ" : "Counterpart", "", `openBudgetFiltered('${esc(activeBlk)}','Hộ/THT đối ứng')`),
      card("pp-funding-only", fmtVndDash(invVnd), viDash ? "Tổng kinh phí đầu tư" : "Total Investment", "", `openBudgetFiltered('${esc(activeBlk)}','')`),
      card("", num(k.monitored_households), t("kpi_monitored_hh"), "", can("view") ? "goMeFiltered('monitored')" : ""),
    ];
  } else {
    const fmtVndDash = v => `${num(Math.round(v || 0))} đ`;
    const mcnvVnd = k.total_budget_vnd != null ? k.total_budget_vnd : Math.round((k.total_budget_m || 0) * 1e6);
    const cpVnd = k.total_counterpart_vnd != null ? k.total_counterpart_vnd : Math.round((k.total_counterpart_m || 0) * 1e6);
    cards = [
      card("", `${num(k.total_households)} / ${num(k.target_households)}`, t("kpi_hh_target"), progBar(pct), can("view") ? "goHouseholds()" : ""),
      card("pp-funding-only", `<span style="color:#107C41;">${fmtVndDash(mcnvVnd)}</span>`, viDash ? "Tiền MCNV hỗ trợ" : "MCNV Support", "", "openBudgetFiltered('ALL','MCNV')"),
      card("pp-funding-only", `<span style="color:#B45309;">${fmtVndDash(cpVnd)}</span>`, viDash ? "Vốn đối ứng hộ" : "Counterpart", "", "openBudgetFiltered('ALL','Hộ/THT đối ứng')"),
      card("", `${k.woman_headed_pct}%`, t("kpi_woman_pct"), "", can("view") ? "goHouseholds()" : ""),
    ];
    if (dashRes && dashRes.block_counts) {
      const bc = dashRes.block_counts;
      cards.push(card("", `${num(bc.HO || 0)} ${viDash ? "hộ" : "HH"}`, viDash ? "Hộ cá thể (không gồm Trường MN)" : "Individual HH (excl. Schools)", "", "selectPropoorBlock('HO')"));
      cards.push(card("", `${num(bc.THT || 0)} ${viDash ? `tổ (${bc.THT_households || 31} hộ)` : "teams"}`, viDash ? `Tổ hợp tác (${bc.THT_households || 31} hộ)` : "Cooperatives", "", "selectPropoorBlock('THT')"));
      cards.push(card("", `${num(bc.MN || 0)} ${viDash ? "trường" : "schools"}`, viDash ? "Trường Mầm non (HP & HL)" : "Kindergartens", "", "selectPropoorBlock('MN')"));
    }
  }
  $("kpi-grid").innerHTML = cards.join("");
  const thtIntroEl = $("dash-tht-intro");
  if (thtIntroEl) {
    if (activeBlk === "THT") {
      thtIntroEl.innerHTML = `<div class="card" style="margin-bottom:12px;"><div class="muted">${esc(t("common_loading"))}</div></div>`;
      Promise.all([
        api("/api/ops/tht-teams").catch(() => ({ teams: [] })),
        api("/api/ops/documents?scope_type=THT").catch(() => ({ documents: [] })),
      ]).then(([tr, dr]) => {
        if (typeof OPS !== "undefined") {
          OPS.teams = tr.teams || OPS.teams || [];
          if (!OPS.selectedTeamId && OPS.teams.length) OPS.selectedTeamId = OPS.teams[0].id;
          if (typeof renderSidebar === "function") renderSidebar();
        }
        const selId = (typeof OPS !== "undefined" && OPS.selectedTeamId) ? Number(OPS.selectedTeamId) : 0;
        const tm = (tr.teams || []).find(x => Number(x.id) === selId) || (tr.teams || [])[0];
        if (!tm) { thtIntroEl.innerHTML = ""; return; }
        const docs = dr.documents || [];
        const notes = window.ppSanitizeFundingText((tm.notes || "").replace(/\s*\(nhân công[^)]*\)/gi, "").trim());
        const scaleTxt = tm.code === "THT-01" ? "08 thành viên (04 hộ gia đình, 2 người/hộ)" : tm.code === "THT-02" ? "27 thành viên (27 hộ gia đình, 1 người/hộ)" : "Đang cập nhật";
        const docsHtml = docs.length ? `
          <div style="margin-top:8px;padding-top:8px;border-top:1px solid #E2E8F0;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <b style="font-size:12.5px;color:#1B5E20;">📚 Văn bản đính kèm (${docs.length}):</b>
            ${docs.map(d => {
              const isPdf = (d.file_url || "").toLowerCase().endsWith(".pdf");
              const u = encodeURI(d.file_url || "");
              return isPdf
                ? `<button type="button" class="btn ghost sm" onclick="openPdfViewerModal('${escJs(u)}','${escJs(d.title || d.file_name || "Tài liệu PDF")}')">📄 ${esc(d.title || d.doc_category)}</button>`
                : `<a class="btn ghost sm" href="${esc(u)}" target="_blank" rel="noopener">📝 ${esc(d.title || d.doc_category)}</a>`;
            }).join("")}
          </div>` : "";
        thtIntroEl.innerHTML = `
          <div class="card" style="margin-bottom:12px;border-left:4px solid #1B5E20;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
              <div>
                <h3 style="margin:0;color:#1B5E20;">📌 Giới thiệu Mô hình Tổ hợp tác: ${esc(tm.name_vi)}</h3>
                <div class="muted" style="font-size:12px;">${esc(tm.code)} • ${esc(tm.team_type)} • ${esc(tm.village_name)} (${esc(tm.commune_code)})</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn sm" onclick="go('propoor_ops')">📒 Mở Sổ tay 7 mục THT</button>
              </div>
            </div>
            <div style="font-size:13px;line-height:1.55;color:#334155;">
              <div><b>Tổ trưởng:</b> ${esc(tm.leader_name || "Đang cập nhật")} • <b>Quy mô:</b> ${scaleTxt}</div>
              ${notes ? `<div class="pp-mob-hide" style="margin-top:6px;padding-top:6px;border-top:1px solid #E2E8F0;">${esc(notes)}</div>` : ""}
              ${docsHtml}
            </div>
          </div>`;
      });
    } else {
      thtIntroEl.innerHTML = "";
    }
  }

  const md = c.model_distribution || {};
  const vi = getLang() === "vi";
  const pieCats = [
    { key: "livestock", label: vi ? "Chăn nuôi" : "Livestock", color: "#1B5E20" },
    { key: "crop", label: vi ? "Trồng trọt" : "Crop Farming", color: "#22C55E" },
    { key: "forestry", label: vi ? "Lâm nghiệp" : "Forestry", color: "#0284C7" },
    { key: "nonagri", label: vi ? "Kinh doanh phi nông nghiệp" : "Non-agri Business", color: "#F59E0B" },
    { key: "other", label: vi ? "Khác" : "Other", color: "#94A3B8" },
  ];
  const pieCounts = { livestock: 0, crop: 0, forestry: 0, nonagri: 0, other: 0 };
  Object.entries(md).forEach(([k, v]) => { pieCounts[classifyModelCategory(k)] += Number(v || 0); });
  drawChart("model", "ch-model", {
    type: "pie",
    data: {
      labels: pieCats.map(x => x.label),
      datasets: [{ data: pieCats.map(x => pieCounts[x.key]), backgroundColor: pieCats.map(x => x.color), borderColor: "#fff", borderWidth: 2 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      onHover: (e, els) => { if (e?.native?.target) e.native.target.style.cursor = els.length ? "pointer" : "default"; },
      onClick: (_, els) => {
        if (!els.length || !can("view")) return;
        const cat = pieCats[els[0].index];
        goHouseholds({ modelCat: cat.key });
        toast(`${vi ? "Đang lọc nhóm" : "Filtered by"}: ${cat.label}`);
      },
      plugins: {
        legend: {
          position: "bottom",
          onClick: (_, legendItem) => {
            if (!can("view") || legendItem.index == null) return;
            const cat = pieCats[legendItem.index];
            if (!cat) return;
            goHouseholds({ modelCat: cat.key });
            toast(`${vi ? "Đang lọc nhóm" : "Filtered by"}: ${cat.label}`);
          }
        },
        tooltip: {
          callbacks: {
            label: ctx => {
              const tot = ctx.dataset.data.reduce((a, b) => a + b, 0) || 1;
              const pct = Math.round(ctx.parsed * 1000 / tot) / 10;
              return `${ctx.label}: ${ctx.parsed} (${pct}%)`;
            }
          }
        }
      }
    }
  });
  const EXCLUDED_CHART_VILLAGES = new Set(["HP07", "HP11"]); // FC-0112: bỏ Thôn Phùng Lâm & Thôn Cợp (nếu không có hộ)
  const FORCE_CHART_VILLAGES = new Set(["KT", "HL01", "HL", "HP01", "HL03"]); // FC-0112: luôn hiện Tà Rùng, Hướng Linh, Tri - Cuôi
  const chartVillageLabel = (v) => {
    const code = String(v.code || "").toUpperCase();
    const raw = nm(v, "name") || "";
    if (code === "HL03" || /cuôi\s*-\s*tri/i.test(raw)) {
      return getLang() === "en" ? "Tri - Cuoi Village" : "Thôn Tri - Cuôi";
    }
    return raw;
  };
  let vStats = (c.village_stats || []).filter(v => {
    const code = String(v.code || "").toUpperCase();
    const nameVi = String(v.name_vi || "");
    if ((EXCLUDED_CHART_VILLAGES.has(code) || /phùng\s*lâm|cợp/i.test(nameVi)) && !(Number(v.count) > 0)) {
      return false;
    }
    return true;
  });
  if (S.meta && Array.isArray(S.meta.villages) && (activeBlk === "ALL" || activeBlk === "HO")) {
    const existingCodes = new Set(vStats.map(v => String(v.code || "").toUpperCase()));
    S.meta.villages.forEach(vm => {
      const code = String(vm.code || "").toUpperCase();
      if (FORCE_CHART_VILLAGES.has(code) && !existingCodes.has(code)) {
        vStats.push({
          code: vm.code,
          commune_code: vm.commune_code,
          name_vi: vm.name_vi,
          name_en: vm.name_en,
          count: 0,
          monitored: 0,
        });
      }
    });
  }
  vStats = vStats.filter(v => {
    const code = String(v.code || "").toUpperCase();
    return (Number(v.count) > 0) || FORCE_CHART_VILLAGES.has(code);
  });
  vStats.sort((a, b) => (Number(b.count || 0) - Number(a.count || 0)) || chartVillageLabel(a).localeCompare(chartVillageLabel(b), "vi"));
  drawChart("village", "ch-village", {
    type: "bar",
    data: {
      labels: vStats.map(chartVillageLabel),
      datasets: [
        { label: t("chart_bar_hh"), data: vStats.map(v => v.count), backgroundColor: "#1B5E20" },
        { label: t("chart_monitored"), data: vStats.map(v => v.monitored), backgroundColor: "#86EFAC" }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      onHover: (e, els) => { if (e?.native?.target) e.native.target.style.cursor = els.length ? "pointer" : "default"; },
      onClick: (_, els) => { if (els.length && can("view") && vStats[els[0].index]) goHouseholds({ "hl-village": vStats[els[0].index].code }); },
      scales: {
        x: { ticks: { autoSkip: false, maxRotation: 40, minRotation: 25, font: { size: 11 } } },
        y: { beginAtZero: true, ticks: { precision: 0 } }
      },
      plugins: { legend: { position: "bottom" } }
    }
  });
  const sd = c.status_distribution;
  const sdKeys = Object.keys(sd);
  drawChart("status", "ch-status", {
    type: "doughnut",
    data: { labels: sdKeys.map(tv), datasets: [{ data: Object.values(sd), backgroundColor: ["#1B5E20", "#86EFAC", "#F59E0B", "#94A3B8"] }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      onHover: (e, els) => { if (e?.native?.target) e.native.target.style.cursor = els.length ? "pointer" : "default"; },
      onClick: (_, els) => { if (els.length && can("view")) goHouseholds({ "hl-status": sdKeys[els[0].index] }); },
      plugins: {
        legend: {
          position: "bottom",
          onClick: (_, legendItem) => {
            if (can("view") && legendItem.index != null && sdKeys[legendItem.index]) {
              goHouseholds({ "hl-status": sdKeys[legendItem.index] });
            }
          }
        }
      }
    }
  });

  $("attention-card").style.display = can("view") ? "" : "none";
  $("attention-body").innerHTML = !att.length ? `<div class="empty">${esc(t("att_empty"))}</div>` : `<div class="tbl-wrap"><table>
    <thead><tr><th>${esc(t("th_smart_id"))}</th><th>${esc(t("th_head"))}</th><th>${esc(t("th_village"))}</th><th>${esc(t("th_progress"))}</th><th>${esc(t("th_issue"))}</th><th>${esc(t("th_needs"))}</th></tr></thead>
    <tbody>${att.map(a => `<tr class="clickable" onclick="openProfileBySmartId('${escJs(a.smart_id)}')">
      <td><b>${esc(a.smart_id)}</b></td><td>${esc(a.head_name)}</td><td>${esc(nm(a, "village"))}</td>
      <td style="min-width:110px">${a.progress}% ${progBar(a.progress)}</td><td>${issueBadges(a)}</td><td>${esc(ppFormatNeedsSupport(a.needs_support))}</td></tr>`).join("")}</tbody></table></div>`;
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
const M = {
  map: null, tile: null, cluster: null, gisGroup: null, drawGroup: null, centerGroup: null, locGroup: null,
  markers: {}, tool: "select", pts: [], pick: null, pickCancel: null, center: null, pending: null, shownIds: new Set()
};

function initMap() {
  if (M.map) return;
  M.map = L.map("map", { zoomControl: false, doubleClickZoom: true, attributionControl: false }).setView([16.76, 106.60], 12);
  L.control.scale({ metric: true, imperial: false, position: "bottomleft" }).addTo(M.map);
  switchBasemap("google_hybrid");
  M.cluster = L.markerClusterGroup({ maxClusterRadius: 45, showCoverageOnHover: false, spiderfyOnMaxZoom: true, disableClusteringAtZoom: 19 });
  M.gisGroup = L.featureGroup().addTo(M.map);
  M.drawGroup = L.layerGroup().addTo(M.map);
  M.centerGroup = L.layerGroup().addTo(M.map);
  M.locGroup = L.layerGroup().addTo(M.map);
  M.map.addLayer(M.cluster);
  M.map.on("mousemove", e => { $("coords").textContent = `WGS84: ${e.latlng.lat.toFixed(5)}° N, ${e.latlng.lng.toFixed(5)}° E`; });
  M.map.on("click", e => {
    if (typeof MapPro !== "undefined" && MapPro.closeAllMapOverlays && MapPro.closeAllMapOverlays()) return;
    onMapClick(e);
  });
  M.map.on("movestart", () => {
    if (typeof MapPro !== "undefined" && MapPro.closeAllMapOverlays) MapPro.closeAllMapOverlays(true);
  });
  M.map.on("dblclick", onMapDblClick);
  M.map.on("zoomend", updateLabels);
  M.map.on("popupopen", e => {
    const el = e.popup.getElement();
    if (!el) return;
    el.querySelectorAll("[data-act]").forEach(b => { b.onclick = () => popupAct(b.dataset.act, +b.dataset.id); });
  });
  startLocationWatch();
}

function switchBasemap(key) {
  if (!M.map) return;
  if (M.tile) M.map.removeLayer(M.tile);
  const bm = BASEMAPS[key] || BASEMAPS.google_hybrid;
  M.tile = (typeof MapPro !== "undefined" && MapPro.createOfflineTileLayer)
    ? MapPro.createOfflineTileLayer(key, bm).addTo(M.map)
    : L.tileLayer(bm.url, { attribution: bm.attr, maxZoom: 20, subdomains: "abc" }).addTo(M.map);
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
    return `<label class="lyr"><input type="checkbox" ${S.layerVisible[g] ? "checked" : ""} data-group="${esc(g)}" onchange="layerToggled(this.dataset.group, this.checked)">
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
  if (typeof MapPro !== "undefined" && MapPro.householdPopupHtml) return MapPro.householdPopupHtml(h);
  return `<div class="pop">
    <div class="pid">${esc(h.smart_id)} ${modelChip(h.model_type)}</div>
    <div><b>${esc(h.head_name)}</b> • ${esc(nm(h, "village"))}</div>
    <div class="muted">${esc(t("th_woman"))}: ${esc(h.beneficiary_woman_name)}</div>
    <div><i>${esc(nm(h, "activity"))}</i></div>
    <div class="pp-funding-only">${esc(t("th_budget"))}: <b>${num(h.support_amount_vnd)}</b></div>
    <div>${esc(t("th_progress"))}: ${h.progress}%${progBar(h.progress)}</div>
    <div style="margin-top:4px">${h.verified ? `<span class="badge b-ok">${esc(t("f_ver_yes"))}</span>` : `<span class="badge b-mute">${esc(t("f_ver_no"))}</span>`} ${issueBadges(h)}</div>
    <div class="pbtns"><button class="btn sm" data-act="profile" data-id="${h.id}">${esc(t("btn_view_profile"))}</button></div>
  </div>`;
}

function renderMap() {
  if (!M.map) return;
  if ($("mf-block") && typeof PP !== "undefined") {
    $("mf-block").value = PP.activeBlock === "ALL" ? "" : PP.activeBlock;
    const fld = $("mf-block").closest(".fld");
    if (fld) fld.style.display = PP.activeBlock === "ALL" ? "" : "none";
  }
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
  if (typeof MapPro !== "undefined" && MapPro.renderCategoryFilterSelect) MapPro.renderCategoryFilterSelect();
  const activeGisCat = (typeof MapPro !== "undefined" && MapPro.state && MapPro.state.activeCatFilter) || "ALL";
  if (chk("lyr-gis")) {
    S.gis.forEach(g => {
      const isDraft = Boolean(g.is_draft || g.household_id == null);
      if (!isDraft && !M.shownIds.has(g.household_id)) return;
      if (isMirrorPoint(g)) return;
      const gCat = g.category || (g.feature_type === "Point" ? "interview_gps" : "other");
      if (activeGisCat === "DRAFT") {
        if (!isDraft) return;
      } else if (activeGisCat !== "ALL" && gCat !== activeGisCat) {
        return;
      }
      const st = (typeof MapPro !== "undefined" && MapPro.styleForFeature)
        ? MapPro.styleForFeature(g)
        : (g.feature_type === "Polygon" ? { color: "#1B5E20", weight: 2, fillColor: "#22C55E", fillOpacity: .25 } : { color: "#0369A1", weight: 3 });
      const lyr = L.geoJSON(g.geometry, {
        style: st,
        pointToLayer: (_, ll) => L.circleMarker(ll, g.feature_type === "Point" ? st : { radius: 6, color: "#0369A1", fillColor: "#fff", fillOpacity: 1, weight: 3 })
      });
      lyr._mcnvGisId = g.id;
      lyr.bindPopup(() => gisPopupHtml(g), { minWidth: 235 });
      lyr.addTo(M.gisGroup);
      nGis++;
    });
  }
  $("cnt-gis").textContent = nGis;

  $("map-result").textContent = `${shown.length} ${t("map_result")} / ${S.hh.length}`;
  const unl = shown.filter(h => h.lat == null || h.lng == null).length;
  $("map-unlocated").innerHTML = unl
    ? `<button type="button" class="btn ghost sm" style="width:100%;margin-top:4px;color:#B45309;border-color:#F59E0B;" onclick="MapPro.openUnlocatedModal()">📍 ${unl} ${esc(t("map_unlocated"))} → ${getLang() === "en" ? "Quick Pin" : "Cắm mốc nhanh"}</button>`
    : "";
  if (typeof PP === "undefined" || PP.activeBlock === "ALL" || PP.activeBlock === "MN") {
    const fetchMn = (typeof MapPro !== "undefined" && MapPro.getCachedMnTeachers)
      ? MapPro.getCachedMnTeachers()
      : api("/api/mn/teachers").then(res => res.items || []).catch(() => []);
    fetchMn.then(items => {
      (items || []).forEach(tc => {
        if (tc.lat == null || tc.lng == null) return;
        const ico = L.divIcon({
          className: "mn-campus-pin",
          html: `<div style="background:#1D4ED8;color:#fff;border:2px solid #fff;border-radius:50%;width:24px;height:24px;display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 2px 6px rgba(0,0,0,.35);">🏫</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        const mk = L.marker([tc.lat, tc.lng], { icon: ico, title: tc.site_name });
        mk.bindTooltip(`🏫 ${esc(tc.site_name)}`, { permanent: true, direction: "top", offset: [0, -12], className: "hh-label" });
        mk.bindPopup(`<div class="pop"><div class="pid">🏫 ${esc(tc.site_name)} (${esc(tc.teacher_code || "")})</div>
          <div><b>${esc(tc.school_name)}</b></div>
          <div><b>GV:</b> ${esc(tc.full_name)} ${tc.phone ? "• " + esc(tc.phone) : ""}</div>
          <div><b>Sĩ số:</b> ${tc.children_count != null ? tc.children_count + " trẻ" : "Chờ nhập"}</div>
          <div class="muted" style="font-size:11px;">GPS: ${tc.lat}, ${tc.lng}</div></div>`);
        mk.addTo(M.gisGroup);
      });
    }).catch(() => {});
  }
  renderAttrTable(shown);
  updateLabels();
}

// The auto-created Point that mirrors a household's own location is already drawn as its pin
function isMirrorPoint(g) {
  if (g.household_id == null) return false;
  const h = S.hhById[g.household_id];
  return g.feature_type === "Point" && !!h && h.lat != null &&
    Math.abs(h.lat - g.geometry.coordinates[1]) < 5e-5 && Math.abs(h.lng - g.geometry.coordinates[0]) < 5e-5;
}

function gisPopupHtml(g) {
  if (typeof MapPro !== "undefined" && MapPro.gisPopupHtml) return MapPro.gisPopupHtml(g);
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
    <td class="num pp-funding-only">${num(h.support_amount_vnd)}</td><td>${esc(tv(h.status))}</td><td style="min-width:90px">${h.progress}%${progBar(h.progress)}</td></tr>`).join("");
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
  if ($("bar-undo")) $("bar-undo").style.display = o.undo ? "" : "none";
}
function hideBar() { $("map-bar").classList.remove("on"); }

function resetInteraction() {
  const cb = M.pickCancel;
  M.pick = null; M.pickCancel = null; M.pts = []; M.pending = null;
  if (M.drawGroup) M.drawGroup.clearLayers();
  hideBar();
  if (cb) cb();
}

function cancelAction() {
  if (typeof MapPro !== "undefined" && MapPro.handleActionBarCancel && MapPro.handleActionBarCancel()) return;
  resetInteraction();
  setTool("select");
}

function setTool(tool) {
  resetInteraction();
  M.tool = tool;
  document.querySelectorAll(".tool-btn").forEach(b => b.classList.remove("active"));
  if ($("tool-" + tool)) $("tool-" + tool).classList.add("active");
  if (M.map) {
    M.map.getContainer().style.cursor = tool === "select" ? "" : "crosshair";
    if (tool === "line" || tool === "poly") M.map.doubleClickZoom.disable(); else M.map.doubleClickZoom.enable();
  }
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
  if (typeof MapPro !== "undefined" && MapPro.handleActionBarGps && MapPro.handleActionBarGps()) return;
  navigator.geolocation.getCurrentPosition(pos => {
    if (typeof MapPro !== "undefined" && MapPro.updateGpsHud) MapPro.updateGpsHud(pos);
    const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
    if (M.pick) {
      const cb = M.pick; M.pick = null; M.pickCancel = null; hideBar();
      M.map.getContainer().style.cursor = "";
      cb(ll);
      return;
    }
    if (M.tool === "point") {
      M.map.panTo(ll);
      openFeatureDialog("Point", [ll]);
    } else if (["line", "poly", "dist", "area"].includes(M.tool)) {
      M.pts.push(ll);
      M.map.panTo(ll);
      redrawTmp();
      toast(`📍 +1 điểm GPS (${M.pts.length})`);
    }
  }, () => toast(t("gps_unavailable"), true), { enableHighAccuracy: true, timeout: 15000 });
}

function undoDrawPoint() {
  if (typeof MapPro !== "undefined" && MapPro.handleActionBarUndo && MapPro.handleActionBarUndo()) return;
  if (!M.pts.length) return;
  M.pts.pop();
  redrawTmp();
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
  const canGps = ["point", "line", "poly", "dist", "area"].includes(tool);
  showBar(M.pts.length ? `${hint} — ${metricsText()}` : hint, {
    finish: hasFinish,
    finishLabel: measure ? t("tool_clear") : t("tool_finish"),
    gps: canGps,
    undo: M.pts.length > 0,
  });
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
  if (typeof MapPro !== "undefined" && MapPro.handleActionBarFinish && MapPro.handleActionBarFinish()) return;
  if (M.tool === "dist" || M.tool === "area") { M.pts = []; redrawTmp(); return; }
  const min = M.tool === "line" ? 2 : 3;
  if (M.pts.length < min) return;
  openFeatureDialog(M.tool === "line" ? "Line" : "Polygon", [...M.pts]);
}

// ---- saving drawn features to a household
function openFeatureDialog(type, pts) {
  if (typeof MapPro !== "undefined" && MapPro.openFeatureModal) {
    MapPro.openFeatureModal({ mode: "create", type, pts });
    return;
  }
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
  if (typeof MapPro !== "undefined" && MapPro.submitFeatureForm) {
    return MapPro.submitFeatureForm(e);
  }
  e.preventDefault();
  const p = M.pending;
  if (!p) return;
  const c = p.pts.map(l => [+l.lng.toFixed(7), +l.lat.toFixed(7)]);
  const geometry = p.type === "Point" ? { type: "Point", coordinates: c[0] }
    : p.type === "Line" ? { type: "LineString", coordinates: c } : { type: "Polygon", coordinates: [[...c, c[0]]] };
  await once(e.target, async () => {
    const saved = await api("/api/gis-features", { method: "POST", body: { household_id: +val("feat-hh"), feature_type: p.type, geometry, label: val("feat-label") } });
    putGisFeature(saved);
    closeModal("modal-feat");
    toast(t("feat_saved"));
    resetInteraction();
    if (M.tool !== "select") updateBar();
    renderMap();
  });
}

// ---- locate / export
function drawUserLocation(pos, fly = false) {
  if (!M.map || !M.locGroup || !pos || !pos.coords) return;
  const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
  M.lastUserPos = ll;
  M.locGroup.clearLayers();
  L.circle(ll, { radius: pos.coords.accuracy || 25, color: "#0284C7", weight: 1.5, fillColor: "#38BDF8", fillOpacity: 0.14, interactive: false }).addTo(M.locGroup);
  const pulse = L.divIcon({ className: "pp-gps-dot", iconSize: [18, 18], iconAnchor: [9, 9] });
  L.marker(ll, { icon: pulse, zIndexOffset: 900 }).bindTooltip(`📍 ${getLang() === "en" ? "Your location" : "Vị trí của bạn"} (±${Math.round(pos.coords.accuracy || 0)}m)`).addTo(M.locGroup);
  if (typeof MapPro !== "undefined" && MapPro.updateGpsHud) MapPro.updateGpsHud(pos);
  if (fly) M.map.flyTo(ll, Math.max(M.map.getZoom(), 16));
}

function startLocationWatch() {
  if (!navigator.geolocation || M.watchId != null) return;
  M.watchId = navigator.geolocation.watchPosition(
    pos => drawUserLocation(pos, false),
    () => {},
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
  );
}

function locateMe() {
  if (!navigator.geolocation) { toast(t("gps_unavailable"), true); return; }
  if (M.lastUserPos && M.map) M.map.flyTo(M.lastUserPos, Math.max(M.map.getZoom(), 16));
  navigator.geolocation.getCurrentPosition(
    pos => drawUserLocation(pos, true),
    () => { if (!M.lastUserPos) toast(t("gps_unavailable"), true); },
    { enableHighAccuracy: true, timeout: 15000 }
  );
}

async function download(name, blob) {
  try {
    const inApk = typeof isAndroidApk === "function" && isAndroidApk();
    if (inApk) {
      toast(getLang() === "en" ? `📥 Preparing ${name}...` : `📥 Đang tải tệp ${name}...`);
      const tok = localStorage.getItem("mcnv_token") || (typeof token === "string" ? token : "");
      const res = await fetch("/api/downloads/temp?filename=" + encodeURIComponent(name), {
        method: "POST",
        headers: Object.assign(
          { "Content-Type": (blob && blob.type) || "application/octet-stream" },
          tok ? { Authorization: "Bearer " + tok } : {}
        ),
        body: blob,
      });
      if (!res.ok) throw new Error(getLang() === "en" ? "Export failed" : "Không thể tạo liên kết tải tệp");
      const data = await res.json();
      if (data && data.url) {
        window.location.href = (location.origin || "") + data.url;
        return;
      }
    }
  } catch (e) {
    toast(e && e.message ? e.message : String(e), true);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 3000);
}

function exportGeoJSON() {
  // Privacy: no names or phone numbers in this export
  const feats = S.hh.filter(h => M.shownIds.has(h.id) && h.lat != null).map(h => ({
    type: "Feature", geometry: { type: "Point", coordinates: [h.lng, h.lat] },
    properties: {
      smart_id: h.smart_id, model: h.model_type, commune: h.commune_code, village: h.village_vi, activity: h.activity_vi,
      support_vnd: h.support_amount_vnd, status: h.status, verified: h.verified, progress: h.progress, risk: h.risk_flag
    }
  }));
  S.gis.filter(g => M.shownIds.has(g.household_id) && !isMirrorPoint(g)).forEach(g => feats.push({
    type: "Feature", geometry: g.geometry,
    properties: { smart_id: g.smart_id, feature_type: g.feature_type, label: g.label, area_ha: g.area_ha, length_m: g.length_m }
  }));
  download(`MCNV_PROPOOR_map_${today()}.geojson`,
    new Blob([JSON.stringify({ type: "FeatureCollection", features: feats }, null, 1)], { type: "application/geo+json" }));
}

// ---------------------------------------------------------------- households list
function hlFilters() {
  return {
    commune: val("hl-commune"), village: val("hl-village"), model: val("hl-model"), status: val("hl-status"),
    stage: val("hl-stage"), hhstatus: val("hl-hhstatus"), ver: val("hl-ver"), gps: val("hl-gps"), q: val("hl-q")
  };
}
function hlCommuneChanged() { fillSelect("hl-village", villageOpts(val("hl-commune"))); renderHouseholds(); }

function exportFiltered() {
  const ids = S.hh.filter(h => matchHH(h, hlFilters())).map(h => h.id);
  if (!ids.length) {
    toast(getLang() === "en" ? "No rows to export" : "Không có dữ liệu phù hợp để xuất Excel", true);
    return;
  }
  return downloadXlsx(ids);
}

function renderHouseholds() {
  const activeBlk = (typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : val("f-block");
  let rows = S.hh.filter(h => (!activeBlk || (h.target_group_code || "HO") === activeBlk) && matchHH(h, hlFilters()));
  let activeTeamObj = null;
  if (activeBlk === "THT" && typeof OPS !== "undefined" && OPS.selectedTeamId && Array.isArray(OPS.teams) && OPS.teams.length) {
    activeTeamObj = OPS.teams.find(x => Number(x.id) === Number(OPS.selectedTeamId)) || null;
    if (activeTeamObj) {
      const mIds = activeTeamObj.member_households || [];
      rows = rows.filter(h => mIds.includes(h.id));
    }
  }
  const catLabels = getLang() === "vi"
    ? { livestock: "Chăn nuôi", crop: "Trồng trọt", forestry: "Lâm nghiệp", nonagri: "Kinh doanh phi nông nghiệp", other: "Khác" }
    : { livestock: "Livestock", crop: "Crop Farming", forestry: "Forestry", nonagri: "Non-agri Business", other: "Other" };
  const catBadge = S.modelCatFilter
    ? ` <span class="badge b-ok" style="margin-left:8px">${esc(catLabels[S.modelCatFilter] || S.modelCatFilter)} <button type="button" onclick="S.modelCatFilter='';renderHouseholds()" style="border:none;background:none;color:inherit;font-weight:800;margin-left:4px;cursor:pointer">✕</button></span>`
    : "";
  const blkTotal = activeBlk
    ? S.hh.filter(h => (h.target_group_code || "HO") === activeBlk).length
    : S.hh.length;
  $("hl-count").innerHTML = `${rows.length === blkTotal ? `(${rows.length})` : `(${rows.length}/${blkTotal})`}${catBadge}`;
  $("hl-body").innerHTML = rows.length ? rows.map(h => {
    const phThumb = h.photo_url ? `<img src="${esc(h.photo_url)}" alt="" style="width:30px;height:30px;border-radius:6px;object-fit:cover;border:1px solid #CBD5E1;flex-shrink:0;">` : `<span style="font-size:16px;">🏡</span>`;
    const grp = h.target_group_code || "HO";
    const workFn = grp === "HO" ? `openBlockView('HO','ho_plans')` : grp === "THT" ? `openBlockView('THT','tht_portal')` : grp === "MN" ? `openBlockView('MN','mn_milk')` : `openProfile(${h.id})`;
    return `<tr class="clickable" onclick="openProfile(${h.id})">
    <td><b>${esc(h.smart_id)}</b></td>
    <td class="ctr" onclick="event.stopPropagation();goHouseholds({'hl-model':'${escJs(h.model_type)}'})">${modelChip(h.model_type)}</td>
    <td onclick="event.stopPropagation();go('propoor_leaders')">${esc(nm(h, "village"))}</td>
    <td>${esc(h.head_name)}</td><td>${esc(h.beneficiary_woman_name)}</td>
    <td onclick="event.stopPropagation()">
      <div style="display:flex;align-items:center;gap:6px;">
        ${phThumb}
        <div style="font-size:12px;line-height:1.25;">
          ${h.phone ? `<a href="tel:${esc(h.phone)}" style="color:#1B5E20;font-weight:700;text-decoration:none;">📞 ${esc(h.phone)}</a>` : `<span class="muted">—</span>`}
          ${can("edit") ? ` <button type="button" class="btn ghost sm" style="padding:1px 5px;font-size:11px;" title="${getLang() === "en" ? "Update Household Photo / Phone" : "Cập nhật Ảnh / SĐT hộ"}" onclick="quickUpdateHhContact(${h.id})">📷/📞</button>` : ""}
        </div>
      </div>
    </td>
    <td>${esc(nm(h, "activity"))}</td>
    <td class="num pp-funding-only" onclick="event.stopPropagation();openBlockView('${escJs(grp)}','propoor_budget')">${num(h.support_amount_vnd)}</td>
    <td class="num pp-funding-only" onclick="event.stopPropagation();openBlockView('${escJs(grp)}','propoor_budget')">${num(h.delivered_vnd)}</td>
    <td>${esc(tv(h.status))}</td><td class="ctr">${yesNo(h.verified)}</td>
    <td class="ctr">${h.lat != null ? "📍" : `<span class="badge b-warn">${esc(t("prof_no_gps"))}</span>`}</td>
    <td style="white-space:nowrap" onclick="event.stopPropagation()">
      ${can("edit") ? `<button class="btn ghost sm" title="Sửa hồ sơ" onclick="openHhForm(${h.id})">✏️</button>` : ""}
      <button class="btn ghost sm" title="Thăm hộ & Tiến độ (M&E)" onclick="openRoundForm(${h.id})">📊</button>
      <button class="btn ghost sm" title="Kết nối công việc liên quan" onclick="${workFn}">🔗</button>
      <button class="btn ghost sm" title="Xem trên Bản đồ" onclick="focusHH(${h.id})">📍</button></td></tr>`;
  }).join("")
    : `<tr><td colspan="13" class="empty">${esc(t("common_none"))}</td></tr>`;

  const hlTblWrap = $("hl-body")?.closest(".tbl-wrap");
  if (hlTblWrap) hlTblWrap.style.display = (activeBlk === "THT") ? "none" : "";
  const hlFilterSlot = $("hl-filter-slot");
  const thtFilterSlot = $("hl-tht-filter-slot");
  const thtTopActions = $("hl-tht-top-actions");
  const btnExpFilt = $("btn-export-filtered");
  const thtMemHost = $("hl-tht-members");
  if (thtMemHost) {
    if (activeBlk === "THT") {
      if (btnExpFilt) btnExpFilt.style.display = "none";
      if (hlFilterSlot) hlFilterSlot.style.display = "none";
      if (thtFilterSlot) thtFilterSlot.style.display = "";
      if (thtTopActions) {
        const thtRow0 = rows[0];
        if (thtRow0) {
          thtTopActions.style.display = "inline-flex";
          thtTopActions.innerHTML = `<button type="button" class="btn ghost sm pp-mob-btn" onclick="focusHH(${thtRow0.id})" title="${getLang() === "en" ? "Map" : "Bản đồ"}"><span aria-hidden="true">🗺️</span><span class="mob-lbl">${getLang() === "en" ? "Map" : "Bản đồ"}</span></button>`;
        } else {
          thtTopActions.style.display = "none";
          thtTopActions.innerHTML = "";
        }
      }
      const mIds = activeTeamObj ? (activeTeamObj.member_households || []) : (rows[0] ? [rows[0].id] : []);
      if (!mIds.length) {
        if (hlTblWrap) hlTblWrap.style.display = "none";
        $("hl-count").innerHTML = `(0 thành viên)${catBadge}`;
        thtMemHost.innerHTML = `<div class="card"><div class="empty">${esc(activeTeamObj ? activeTeamObj.name_vi : "Tổ hợp tác này")} hiện chưa có dữ liệu thành viên / hộ tham gia.</div></div>`;
        return;
      }
      thtMemHost.innerHTML = `<div class="card"><div class="muted">${esc(t("common_loading"))}</div></div>`;
      const memUrl = activeTeamObj ? `/api/ops/members?team_id=${activeTeamObj.id}` : `/api/ops/members?household_id=${mIds[0]}`;
      api(memUrl).then(res => {
        if (typeof PP !== "undefined" && PP.activeBlock !== "THT") return;
        const mems = res.members || [];
        if (!mems.length) {
          if (hlTblWrap) hlTblWrap.style.display = "";
          if (hlFilterSlot) hlFilterSlot.style.display = "";
          if (thtFilterSlot) thtFilterSlot.style.display = "none";
          thtMemHost.innerHTML = "";
          return;
        }
        const parseCccd = txt => { const m = String(txt || "").match(/CCCD:\s*([0-9]+)/i); return m ? m[1] : (String(txt || "").includes("***") ? "***" : "—"); };
        const parseDob = txt => { const m = String(txt || "").match(/(\d{1,2}\/\d{1,2}\/\d{4})/); return m ? m[1] : ""; };
        const parseCash = txt => { const m = String(txt || "").match(/Tiền mặt:\s*([\d\.]+)\s*đ/i) || String(txt || "").match(/([\d\.]+)\s*đ/); return m ? Number(m[1].replace(/\./g, "")) : 0; };
        const parseInKind = txt => /quyền\s*SD\s*đất|đất đai/i.test(String(txt || "")) ? "Quyền SD đất 1.000 m² (10/2026–12/2028) + Lao động" : "Lao động";
        const hhGroups = new Set(mems.map((m, i) => { const mt = String(m.relation || "").match(/(Hộ\s*\d+)/i); return mt ? mt[1] : `mem_${m.id || i}`; })).size;
        const totCash = mems.reduce((s, m) => s + parseCash(m.role_in_model), 0);
        $("hl-count").innerHTML = `(${hhGroups} hộ • ${mems.length} TV)${catBadge}`;
        thtMemHost.innerHTML = `
          <div class="card" style="padding:8px;">
            <div class="tbl-wrap"><table class="pp-mob-cards" data-excel-slot="hl-tht-filter-slot">
              <thead><tr><th>#</th><th>Họ và tên</th><th>Ngày sinh</th><th>Giới tính</th><th class="num pp-funding-only">Tiền mặt góp (VNĐ)</th><th class="num pp-funding-only">%</th><th>Hiện vật / Lao động</th></tr></thead>
              <tbody>
                ${mems.map((m, idx) => {
                  const dob = parseDob(m.role_in_model) || (m.birth_year || "—");
                  const cccd = parseCccd(m.role_in_model);
                  const inKind = parseInKind(m.role_in_model);
                  const cash = parseCash(m.role_in_model);
                  const pct = totCash > 0 ? Math.round(cash * 1000 / totCash) / 10 : 0;
                  const relStr = String(m.relation || "").trim();
                  const isLeaderRole = relStr && !/^thành viên(\s+tht)?$/i.test(relStr);
                  return `<tr class="clickable" data-search="${esc([relStr, cccd, m.role_in_model].filter(Boolean).join(" "))}" onclick="if(typeof openThtMemberModal==='function'&&OPS._thtContext){openThtMemberModal(${idx});}else{OPS.thtSection='staff';go('propoor_ops');}">
                    <td>${idx + 1}</td>
                    <td data-lbl="Họ và tên"><b>${esc(m.full_name)}</b>${isLeaderRole ? ` <span class="badge ok" style="font-size:10.5px;margin-left:4px;">${esc(relStr)}</span>` : ""}</td>
                    <td data-lbl="Ngày sinh">${esc(dob)}</td>
                    <td data-lbl="Giới tính">${esc(m.gender || "—")}</td>
                    <td class="num pp-funding-only" data-lbl="Tiền mặt góp"><b style="color:#107C41;">${num(cash)} đ</b></td>
                    <td class="num pp-funding-only" data-lbl="Tỷ lệ">${pct}%</td>
                    <td data-lbl="Hiện vật / LĐ">${esc(inKind)}</td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table></div>
          </div>`;
      }).catch(() => { thtMemHost.innerHTML = ""; });
    } else {
      if (btnExpFilt) btnExpFilt.style.display = "";
      if (hlFilterSlot) hlFilterSlot.style.display = "";
      if (thtFilterSlot) {
        thtFilterSlot.style.display = "none";
        thtFilterSlot.innerHTML = "";
      }
      if (thtTopActions) {
        thtTopActions.style.display = "none";
        thtTopActions.innerHTML = "";
      }
      thtMemHost.innerHTML = "";
    }
  }
}

// ---------------------------------------------------------------- profile panel
window.openPdfViewerModal = function (url, title) {
  const safeUrl = encodeURI(decodeURI(String(url || "")));
  const old = document.getElementById("modal-pdf-viewer");
  if (old) old.remove();
  const html = `
    <div class="modal-backdrop on" id="modal-pdf-viewer" style="z-index:10050;" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:1020px;width:95vw;max-height:94vh;display:flex;flex-direction:column;">
        <div class="modal-head" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <h3 style="margin:0;font-size:15.5px;color:#1B5E20;">📄 ${esc(title || "Tài liệu PDF")}</h3>
          <div style="display:flex;gap:6px;align-items:center;">
            <a class="btn ghost sm" href="${esc(safeUrl)}" target="_blank" rel="noopener">↗️ Mở tab mới</a>
            <a class="btn ghost sm" href="${esc(safeUrl)}" download>⬇️ Tải về</a>
            <button type="button" class="x-btn" onclick="document.getElementById('modal-pdf-viewer')?.remove()">✕</button>
          </div>
        </div>
        <iframe src="${esc(safeUrl)}#view=FitH" style="width:100%;height:76vh;border:1px solid #CBD5E1;border-radius:8px;background:#F8FAFC;margin-top:8px;"></iframe>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
};

async function openProfile(id) {
  S.profileId = id;
  $("prof-panel").classList.add("on");
  $("prof-body").innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  try {
    const [d, hpRes, rel] = await Promise.all([
      api("/api/households/" + id),
      api("/api/ho-plans?household_id=" + id).catch(() => ({ items: [] })),
      api("/api/operations/household-relations/" + id).catch(() => ({ activities: [], trainings: [], assets: [], diaries: [], finances: [], kpi: {} })),
    ]);
    if (S.profileId !== id) return;
    S.profileDetail = d;
    const linkedPlans = hpRes.items || [];
    window._profileLinkedPlans = Object.fromEntries(linkedPlans.map(x => [x.id, x]));
    window._profileRelations = rel;
    window._profileRelById = {
      prod: Object.fromEntries([...(rel.trainings || []), ...(rel.assets || []), ...(rel.diaries || [])].map(x => [x.id, x])),
      fin: Object.fromEntries((rel.finances || []).map(x => [x.id, x])),
    };
    const rk = rel.kpi || {};
    const kv = (k, v) => `<dt>${esc(t(k))}</dt><dd>${v}</dd>`;
    const editable = can("edit") && !d.archived_at;
    const isViProf = getLang() === "vi";
    const bs = d.budget_summary || {};
    const batches = (Array.isArray(d.budget_batches) && d.budget_batches.length)
      ? d.budget_batches
      : linkedPlans.map(pl => ({
          plan_id: pl.id,
          batch_code: pl.batch_code || "",
          batch_label: pl.batch_label || pl.cycle_label || "",
          cycle_label: pl.cycle_label || "",
          category: pl.category || "",
          model_title: pl.model_title || "",
          status: pl.status || "",
          mcnv_support_vnd: Number(pl.mcnv_support_vnd || 0),
          counterpart_vnd: Number(pl.counterpart_vnd || 0),
          total_invest_vnd: Number(pl.total_invest_vnd || (Number(pl.mcnv_support_vnd || 0) + Number(pl.counterpart_vnd || 0))),
          budget_rows: pl.budget_rows || [],
          pdf_url: pl.pdf_url || "",
          doc_url: pl.doc_url || "",
        }));
    const hhMcnv = bs.mcnv_support_vnd != null ? Number(bs.mcnv_support_vnd) : Number(d.support_amount_vnd || 0);
    const hhCp = bs.counterpart_vnd != null ? Number(bs.counterpart_vnd) : Number(d.counterpart_vnd ?? d.counterpart_total_vnd ?? 0);
    const hhTotal = bs.total_invest_vnd != null ? Number(bs.total_invest_vnd) : (hhMcnv + hhCp);
    const hhBlk = d.target_group_code || "HO";
    const scrollBudgetSec = "document.getElementById('prof-budget-batches')?.scrollIntoView({behavior:'smooth',block:'start'})";
    const showFundProf = window.ppShowFunding();
    const renderBatchRowsHtml = b => {
      const rows = Array.isArray(b.budget_rows) ? b.budget_rows : [];
      if (!rows.length) {
        return `<div class="muted pp-funding-only" style="font-size:12px;margin-top:4px;">${isViProf ? "Chưa có bảng khoản mục chi tiết cho đợt này." : "No itemized rows for this batch yet."}</div>`;
      }
      return `<div class="tbl-wrap pp-funding-only" style="margin-top:6px;"><table>
        <thead><tr>
          <th>#</th>
          <th>${isViProf ? "Hạng mục chi" : "Item"}</th>
          <th>${isViProf ? "ĐVT" : "Unit"}</th>
          <th class="num">${isViProf ? "SL" : "Qty"}</th>
          <th>${isViProf ? "Nguồn vốn" : "Source"}</th>
          <th class="num">${isViProf ? "Thành tiền" : "Amount"}</th>
        </tr></thead>
        <tbody>
          ${rows.map((r, ri) => {
            const isMcnv = (r.source || "").toLowerCase().includes("mcnv");
            const srcBadge = isMcnv
              ? `<span class="badge ok" style="background:#DCFCE7;color:#166534;">${esc(r.source || "MCNV")}</span>`
              : `<span class="badge warn" style="background:#FEF3C7;color:#92400E;">${esc(r.source || "Hộ đối ứng")}</span>`;
            return `<tr>
              <td>${esc(r.stt || (ri + 1))}</td>
              <td><b>${esc(r.item || "")}</b></td>
              <td>${esc(r.unit || "")}</td>
              <td class="num">${esc(r.qty || "")}</td>
              <td>${srcBadge}</td>
              <td class="num" style="font-weight:700;color:${isMcnv ? "#107C41" : "#B45309"};">${esc(r.total || "0")} đ</td>
            </tr>`;
          }).join("")}
        </tbody>
        <tfoot>
          <tr style="background:#F0FDF4;">
            <td colspan="5" style="text-align:right;font-weight:700;color:#166534;">${isViProf ? "Cộng tiền MCNV hỗ trợ:" : "Subtotal MCNV:"}</td>
            <td class="num" style="font-weight:800;color:#107C41;">${num(b.mcnv_support_vnd)} đ</td>
          </tr>
          <tr style="background:#FFFBEB;">
            <td colspan="5" style="text-align:right;font-weight:700;color:#92400E;">${isViProf ? "Cộng vốn đối ứng hộ:" : "Subtotal Counterpart:"}</td>
            <td class="num" style="font-weight:800;color:#B45309;">${num(b.counterpart_vnd)} đ</td>
          </tr>
          <tr style="background:#F8FAFC;">
            <td colspan="5" style="text-align:right;font-weight:800;">${isViProf ? "Tổng kinh phí đợt:" : "Batch Total:"}</td>
            <td class="num" style="font-weight:800;">${num(b.total_invest_vnd)} đ</td>
          </tr>
        </tfoot>
      </table></div>`;
    };
    $("prof-body").innerHTML = `
      ${d.archived_at ? `<div class="notice bad">${esc(t("ar_banner"))}: ${esc(d.archive_reason)} (${esc(d.archived_at)})
        <button class="btn ghost sm" onclick="unarchiveHousehold(${d.id})">${esc(t("ar_undo"))}</button></div>` : ""}
      ${d.pending ? `<div class="notice">${esc(t("fr_pending"))}</div>` : ""}
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap">
        <h3 style="color:var(--g);font-size:18px">${esc(d.smart_id)}</h3> ${modelChip(d.model_type)}
        ${d.verified ? `<span class="badge b-ok">${esc(t("f_ver_yes"))}</span>` : `<span class="badge b-mute">${esc(t("f_ver_no"))}</span>`} ${issueBadges(d)}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        ${editable ? `<button class="btn sm" onclick="openHhForm(${d.id})">${esc(t("btn_edit"))}</button>
        <button class="btn ghost sm" onclick="relocate(${d.id})">${esc(t("prof_relocate"))}</button>` : ""}
        <button class="btn ghost sm" onclick="closeProfile();focusHH(${d.id})">${esc(t("btn_on_map"))}</button>
        <button class="btn ghost sm" onclick="printHouseholdSummaryPdf(${d.id})">🖨️ ${isViProf ? "In Hồ sơ Tổng hợp" : "Print Summary"}</button>
        <button class="btn ghost sm" onclick="openHistory(${d.id})">${esc(t("hs_button"))}</button>
        ${can("delete") && !d.archived_at ? `<button class="btn danger sm" onclick="archiveHousehold(${d.id})">${esc(t("ar_button"))}</button>` : ""}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;margin-bottom:10px;">
        <div class="kpi clickable pp-funding-only" style="padding:8px;border-left:3px solid #0F172A;" onclick="${scrollBudgetSec}" title="${isViProf ? "Bấm xem chi tiết theo từng đợt" : "View breakdown by batch"}">
          <div class="kpi-val" style="font-size:14px;color:#0F172A;">${num(hhTotal)} đ</div>
          <div class="kpi-lbl" style="font-size:11px;">${isViProf ? "Tổng kinh phí" : "Total Budget"}</div>
        </div>
        <div class="kpi clickable pp-funding-only" style="padding:8px;border-left:3px solid #107C41;" onclick="${scrollBudgetSec}" title="${isViProf ? "Bấm xem chi tiết tiền MCNV hỗ trợ" : "View MCNV support"}">
          <div class="kpi-val" style="font-size:14px;color:#107C41;">${num(hhMcnv)} đ</div>
          <div class="kpi-lbl" style="font-size:11px;">${isViProf ? "Tiền MCNV hỗ trợ" : "MCNV Support"}</div>
        </div>
        <div class="kpi clickable pp-funding-only" style="padding:8px;border-left:3px solid #B45309;" onclick="${scrollBudgetSec}" title="${isViProf ? "Bấm xem chi tiết vốn đối ứng" : "View counterpart"}">
          <div class="kpi-val" style="font-size:14px;color:#B45309;">${num(hhCp)} đ</div>
          <div class="kpi-lbl" style="font-size:11px;">${isViProf ? "Vốn đối ứng hộ" : "Counterpart"}</div>
        </div>
        <div class="kpi" style="padding:8px;"><div class="kpi-val" style="font-size:14px;">${rk.training_count || 0} / ${rk.diary_count || 0}</div><div class="kpi-lbl" style="font-size:11px;">${isViProf ? "Tập huấn / Nhật ký" : "Trainings / Logs"}</div></div>
        <div class="kpi" style="padding:8px;"><div class="kpi-val" style="font-size:14px;">${(d.rounds || []).length} ${isViProf ? "đợt" : "rounds"}</div><div class="kpi-lbl" style="font-size:11px;">${isViProf ? "Giám sát M&E" : "M&E Visits"}</div></div>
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
      <div class="psec green" id="prof-budget-batches">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
          <h4 style="margin:0;">${showFundProf ? `💰 ${isViProf ? "Ngân sách Hỗ trợ & Vốn Đối ứng theo từng Đợt" : "Support & Counterpart Budget by Batch"}` : `📋 ${isViProf ? "Kế hoạch Sinh kế theo từng Đợt" : "Livelihood Plans by Batch"}`}</h4>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn ghost sm pp-funding-only" onclick="closeProfile();if(typeof openBudgetFiltered==='function')openBudgetFiltered('${escJs(hhBlk)}','');else go('propoor_budget');">📊 ${isViProf ? "Bảng Ngân sách Khối" : "Block Budget Ledger"}</button>
            ${editable && typeof openHoPlanFormForHousehold === "function" ? `<button type="button" class="btn sm" onclick="openHoPlanFormForHousehold(${d.id})">+ ${isViProf ? "Thêm Đợt / Kế hoạch" : "Add Batch / Plan"}</button>` : ""}
          </div>
        </div>
        ${batches.length ? `
          <div class="tbl-wrap" style="margin-bottom:10px;"><table>
            <thead><tr>
              <th>${isViProf ? "Đợt hỗ trợ" : "Batch"}</th>
              <th>${isViProf ? "Mô hình" : "Model"}</th>
              <th class="num pp-funding-only">${isViProf ? "Tiền MCNV hỗ trợ" : "MCNV Support"}</th>
              <th class="num pp-funding-only">${isViProf ? "Vốn đối ứng" : "Counterpart"}</th>
              <th class="num pp-funding-only">${isViProf ? "Tổng kinh phí" : "Total Budget"}</th>
              <th>${isViProf ? "Trạng thái" : "Status"}</th>
            </tr></thead>
            <tbody>
              ${batches.map(b => `<tr>
                <td><span class="badge ok">${esc(b.batch_label || b.cycle_label || "—")}</span></td>
                <td><b>${esc(b.category || d.model_type || "")}</b><div class="muted" style="font-size:11.5px;">${esc(b.model_title || "")}</div></td>
                <td class="num pp-funding-only" style="color:#107C41;font-weight:700;">${num(b.mcnv_support_vnd)} đ</td>
                <td class="num pp-funding-only" style="color:#B45309;font-weight:700;">${num(b.counterpart_vnd)} đ</td>
                <td class="num pp-funding-only" style="font-weight:800;">${num(b.total_invest_vnd)} đ</td>
                <td><span class="badge">${esc(b.status || tv(d.status))}</span></td>
              </tr>`).join("")}
            </tbody>
            <tfoot class="pp-funding-only">
              <tr style="background:#F8FAFC;font-weight:800;">
                <td colspan="2" style="text-align:right;">${isViProf ? "TỔNG CỘNG HỘ:" : "HOUSEHOLD TOTAL:"}</td>
                <td class="num" style="color:#107C41;">${num(hhMcnv)} đ</td>
                <td class="num" style="color:#B45309;">${num(hhCp)} đ</td>
                <td class="num" style="color:#0F172A;">${num(hhTotal)} đ</td>
                <td></td>
              </tr>
            </tfoot>
          </table></div>
          ${batches.map(b => {
            const pl = b.plan_id ? (window._profileLinkedPlans || {})[b.plan_id] : null;
            return `<div class="rcard" style="margin-bottom:8px;">
              <div class="rhead">
                <b>📌 ${esc(b.batch_label || b.cycle_label)} — ${esc(b.category || d.model_type)}</b>
                <span class="badge">${esc(b.status || "")}</span>
              </div>
              ${b.model_title ? `<div style="font-size:12.5px;margin:4px 0;"><b>${esc(b.model_title)}</b></div>` : ""}
              ${pl && pl.current_income ? `<div style="font-size:12px;color:#334155;">💵 ${isViProf ? "Thu nhập hiện tại:" : "Current income:"} <b>${esc(pl.current_income)}</b></div>` : ""}
              ${pl && pl.expected_income_text ? `<div style="font-size:12px;color:#1B5E20;">📈 ${esc(pl.expected_income_text)}</div>` : ""}
              ${renderBatchRowsHtml(b)}
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                ${b.plan_id ? `<button type="button" class="btn sm" onclick="var pl=(window._profileLinkedPlans||{})[${b.plan_id}];if(pl&&typeof HO_P!=='undefined'){if(!HO_P.items.some(x=>x.id===pl.id))HO_P.items.push(pl);}if(typeof openHoPlanDetail==='function'){openHoPlanDetail(${b.plan_id});}else{go('ho_plans');}">🔍 ${isViProf ? "Xem toàn văn Kế hoạch & Rủi ro" : "Full Plan & Risks"}</button>` : ""}
                ${b.plan_id && editable && typeof openHoPlanForm === "function" ? `<button type="button" class="btn ghost sm" onclick="var pl=(window._profileLinkedPlans||{})[${b.plan_id}];if(pl&&typeof HO_P!=='undefined'){if(!HO_P.items.some(x=>x.id===pl.id))HO_P.items.push(pl);}openHoPlanForm(${b.plan_id})">✏️ ${showFundProf ? (isViProf ? "Sửa Dự toán đợt này" : "Edit Batch Budget") : (isViProf ? "Sửa Kế hoạch đợt này" : "Edit Batch Plan")}</button>` : ""}
                ${b.pdf_url ? `<button type="button" class="btn ghost sm" onclick="if(typeof openPdfViewerModal==='function'){openPdfViewerModal('${escJs(encodeURI(b.pdf_url))}','${escJs(b.model_title || d.beneficiary_woman_name || "Kế hoạch PDF")}');}else{window.open('${escJs(encodeURI(b.pdf_url))}','_blank');}">📄 PDF</button>` : ""}
                ${b.doc_url ? `<a class="btn ghost sm" href="${esc(b.doc_url)}" target="_blank" rel="noopener">📝 Word</a>` : ""}
              </div>
            </div>`;
          }).join("")}
        ` : `<dl class="kv">
          ${kv("th_activity", esc(nm(d, "activity")))}
          ${showFundProf ? kv("money_budget", `<span style="color:#107C41;font-weight:700;">${num(hhMcnv)} đ</span>`) : ""}
          ${showFundProf ? `<dt>${isViProf ? "Vốn đối ứng" : "Counterpart"}</dt><dd><span style="color:#B45309;font-weight:700;">${num(hhCp)} đ</span> ${d.livelihood.counterpart_description ? `(${esc(d.livelihood.counterpart_description)})` : ""}</dd>` : ""}
          ${showFundProf ? `<dt>${isViProf ? "Tổng kinh phí" : "Total Budget"}</dt><dd><b>${num(hhTotal)} đ</b></dd>` : ""}
          ${kv("th_status", esc(tv(d.status)))}
        </dl>`}
      </div>
      ${d.key_person_name || d.key_person_phone ? `<div class="psec"><h4>${esc(t("prof_sec_keyperson"))}</h4><dl class="kv">
        ${kv("fm_key_name", esc(d.key_person_name))}${kv("fm_key_phone", esc(d.key_person_phone))}
      </dl></div>` : ""}
      <div class="psec"><h4>🤝 ${getLang() === "vi" ? "Hoạt động Dự án hộ có thể tham gia" : "Project Activities"} (${(rel.activities || []).length})</h4>
        ${(rel.activities || []).length ? `<div class="tbl-wrap"><table>
          <thead><tr><th>Mã HĐ</th><th>Hoạt động</th><th>Thời gian</th><th>Trạng thái</th></tr></thead>
          <tbody>${rel.activities.map(a => `<tr class="clickable" onclick="if(typeof openPlanDetailModal==='function'){openPlanDetailModal(${a.id});}">
            <td><b>${esc(a.activity_code)}</b></td><td>${esc(a.title)}</td><td>${esc(a.start_date)} → ${esc(a.end_date)}</td><td><span class="badge">${esc(a.status)}</span></td>
          </tr>`).join("")}</tbody>
        </table></div>` : `<div class="muted">${esc(t("common_none"))}</div>`}
      </div>
      <div class="psec"><h4>🎓 ${getLang() === "vi" ? "Bảng Tập huấn kỹ thuật" : "Training Records"} (${(rel.trainings || []).length})
        ${editable ? `<button class="btn ghost sm" style="float:right" onclick="openHhChildProdModal(${d.id},'training')">+ Thêm tập huấn</button>` : ""}
      </h4>
        ${(rel.trainings || []).length ? `<div class="tbl-wrap"><table>
          <thead><tr><th>Ngày</th><th>Nội dung tập huấn</th><th>Số buổi / SL</th><th>Kết quả</th></tr></thead>
          <tbody>${rel.trainings.map(x => `<tr class="clickable" onclick="openHhChildProdDetail(${d.id},${x.id})">
            <td>${esc(x.log_date)}</td><td><b>${esc(x.item_name)}</b></td><td>${x.quantity} ${esc(x.unit)}</td><td><span class="badge">${esc(x.status)}</span></td>
          </tr>`).join("")}</tbody>
        </table></div>` : `<div class="muted">${esc(t("common_none"))}</div>`}
      </div>
      <div class="psec"><h4>🚜 ${getLang() === "vi" ? "Bảng Tài sản & Vật tư hộ" : "Household Assets"} (${(rel.assets || []).length})
        ${editable ? `<button class="btn ghost sm" style="float:right" onclick="openHhChildProdModal(${d.id},'fixed_asset')">+ Thêm tài sản</button>` : ""}
      </h4>
        ${(rel.assets || []).length ? `<div class="tbl-wrap"><table>
          <thead><tr><th>Ngày</th><th>Tên tài sản / Chuồng trại / Giống</th><th>SL</th><th class="num">Giá trị</th><th>Tình trạng</th></tr></thead>
          <tbody>${rel.assets.map(x => `<tr class="clickable" onclick="openHhChildProdDetail(${d.id},${x.id})">
            <td>${esc(x.log_date)}</td><td><b>${esc(x.item_name)}</b></td><td>${x.quantity} ${esc(x.unit)}</td><td class="num">${num(x.value_vnd)} đ</td><td><span class="badge">${esc(x.status)}</span></td>
          </tr>`).join("")}</tbody>
        </table></div>` : `<div class="muted">${esc(t("common_none"))}</div>`}
      </div>
      <div class="psec"><h4>📒 ${getLang() === "vi" ? "Nhật ký Hoạt động sản xuất hộ" : "Activity Diary"} (${(rel.diaries || []).length})
        ${editable ? `<button class="btn ghost sm" style="float:right" onclick="openHhChildProdModal(${d.id},'production')">+ Ghi nhật ký</button>` : ""}
      </h4>
        ${(rel.diaries || []).length ? `<div class="tbl-wrap"><table>
          <thead><tr><th>Ngày</th><th>Hoạt động / Diễn biến</th><th>SL</th><th>Trạng thái</th></tr></thead>
          <tbody>${rel.diaries.map(x => `<tr class="clickable" onclick="openHhChildProdDetail(${d.id},${x.id})">
            <td>${esc(x.log_date)}</td><td><b>${esc(x.item_name)}</b></td><td>${x.quantity} ${esc(x.unit)}</td><td><span class="badge">${esc(x.status)}</span></td>
          </tr>`).join("")}</tbody>
        </table></div>` : `<div class="muted">${esc(t("common_none"))}</div>`}
      </div>
      <div class="psec pp-funding-only"><h4>💰 ${getLang() === "vi" ? "Sổ Quỹ & Tài chính chi tiêu hộ" : "Household Financial Ledger"} (${(rel.finances || []).length})
        ${editable ? `<button class="btn ghost sm" style="float:right" onclick="openHhChildFinModal(${d.id})">+ Ghi Thu / Chi</button>` : ""}
      </h4>
        ${(rel.finances || []).length ? `<div class="tbl-wrap"><table>
          <thead><tr><th>Ngày</th><th>Loại</th><th>Hạng mục</th><th class="num">Số tiền</th></tr></thead>
          <tbody>${rel.finances.map(f => `<tr class="clickable" onclick="openHhChildFinDetail(${d.id},${f.id})">
            <td>${esc(f.entry_date)}</td><td><span class="badge ${f.direction === "in" ? "b-ok" : "b-warn"}">${f.direction === "in" ? "Thu" : "Chi"}</span></td><td><b>${esc(f.category)}</b></td><td class="num"><b>${num(f.amount_vnd)} đ</b></td>
          </tr>`).join("")}</tbody>
        </table></div>` : `<div class="muted">${esc(t("common_none"))}</div>`}
      </div>
      <div class="psec pp-funding-only"><h4>${esc(t("prof_sec_financials"))}
        ${editable ? `<button class="btn ghost sm" style="float:right" onclick="openSupportForm(${d.id})">${esc(t("btn_add_support"))}</button>` : ""}
      </h4>${d.support_packages.length ? d.support_packages.map(p => `
        <div class="rcard"><div class="rhead"><b>${esc(p.funding_source)}</b> <span class="badge b-mute">${esc(tv(p.disbursement_status))}</span>
          ${editable ? `<button class="btn ghost sm" onclick="openSupportForm(${d.id},${p.id})">${esc(t("btn_edit"))}</button>` : ""}</div>
        <dl class="kv">
          ${kv("prof_cash", num(p.support_cash_vnd) + " VND")}
          ${kv("prof_inkind", p.support_inkind_desc || p.support_inkind_value_vnd ? `${esc(p.support_inkind_desc)} (${num(p.support_inkind_value_vnd)} VND)` : "–")}
          ${kv("prof_counterpart", num(p.counterpart_vnd) + " VND")}${kv("sup_date", esc(p.disbursed_at || "–"))}
        </dl></div>`).join("") : `<div class="muted">${esc(t("common_none"))}</div>`}</div>
      <div class="psec"><h4>${esc(t("prof_sec_stage"))}</h4><dl class="kv">
        ${kv("prof_cycle", d.current_cycle)}${kv("th_stage", esc(tv(d.current_stage)))}
        ${kv("th_hhstatus", `<span class="badge ${d.household_status === "rui_ro" ? "b-bad" : d.household_status === "can_ho_tro" ? "b-warn" : "b-ok"}">${esc(tv(d.household_status))}</span>`)}
        ${kv("prof_last_updated", esc(d.last_updated_at || "–"))}
      </dl></div>
      <div class="psec"><h4>${esc(t("prof_sec_me"))}
        ${editable ? `<button class="btn ghost sm" style="float:right" onclick="openRoundForm(${d.id})">${esc(t("btn_add_round"))}</button>` : ""}
      </h4>${d.rounds.length ? d.rounds.map(r => `
        <div class="rcard"><div class="rhead"><b>${esc(t("th_round"))} ${r.round_number}</b> <span>${esc(r.monitoring_date)} • ${r.progress_percent}%</span>
          ${r.lat != null && r.lng != null ? `<span class="badge b-ok">📍 ${Number(r.lat).toFixed(4)}, ${Number(r.lng).toFixed(4)}</span>` : ""}
          ${r.risk_flag ? `<span class="badge b-bad">${esc(t("att_risk"))}</span>` : ""}
          ${editable ? `<button class="btn ghost sm" onclick="openRoundForm(${d.id},${r.round_number})">${esc(t("btn_edit"))}</button>` : ""}</div>
        ${progBar(r.progress_percent)}
        <dl class="kv" style="margin-top:6px">
          ${[["th_health", tv(r.health_status)], ["th_officer", r.field_officer_name || r.monitor_name], ["th_notes", r.notes],
             ["rnd_difficulties", r.difficulties], ["th_needs", ppFormatNeedsSupport(r.needs_support)]]
            .filter(([, v]) => v).map(([k, v]) => kv(k, esc(v))).join("")}
          ${r.next_due_date ? kv("th_due", `${esc(r.next_due_date)} ${r.overdue ? `<span class="badge b-bad">${esc(t("badge_overdue"))}</span>` : ""}`) : ""}
        </dl></div>`).join("")
        : `<div class="muted">${esc(t("prof_no_rounds"))}</div>`}</div>
      <div class="psec"><h4>${S.lang === "en" ? "Periodic M&E Indicators" : "Chỉ số Định kỳ & M&E (PRO-POOR)"}</h4><div id="prof-me-indicators"><div class="muted">${esc(t("common_loading"))}</div></div></div>
      <div class="psec"><h4>${esc(t("fr_section_in_profile"))}</h4><div id="prof-forms"><div class="muted">${esc(t("common_loading"))}</div></div></div>
      ${(typeof MapPro !== "undefined" && MapPro.renderProfileGisSection) ? MapPro.renderProfileGisSection(d, editable) : `<div class="psec"><h4>${esc(t("prof_gis"))}</h4>${d.gis_features.length ? d.gis_features.map(g => `<div>• ${esc(t("ft_" + g.feature_type))}: ${esc(g.label)}${g.area_ha ? ` — ${g.area_ha.toFixed(3)} ha` : ""}${g.length_m && g.feature_type === "Line" ? ` — ${fmtLen(g.length_m)}` : ""}</div>`).join("") : `<div class="muted">${esc(t("common_none"))}</div>`}</div>`}
      <div class="psec"><h4>${esc(t("prof_media"))}
        ${editable ? `<button class="btn ghost sm" style="float:right" onclick="openMediaForm(${d.id})">${esc(t("btn_add_media"))}</button>` : ""}
      </h4><div id="prof-media-list" class="media-grid"><div class="muted">${esc(t("common_loading"))}</div></div></div>`;
    loadProfileMedia(id);
    loadProfileIndicators(d);
    Forms.profileSection(id);
  } catch (e) {
    if (e.message !== "401") { $("prof-body").innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }
}

function closeProfile() { $("prof-panel").classList.remove("on"); S.profileId = null; revokeMediaBlobs(); }

document.addEventListener("click", e => {
  const panel = $("prof-panel");
  if (!panel || !panel.classList.contains("on")) return;
  if (e.target.closest("#prof-panel") || e.target.closest(".modal-backdrop") || e.target.closest("tbody tr.clickable") || e.target.closest("#search-results") || e.target.closest(".leaflet-popup")) return;
  closeProfile();
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape" && $("prof-panel")?.classList.contains("on") && !document.querySelector(".modal-backdrop.on")) {
    closeProfile();
  }
});

async function loadProfileIndicators(d) {
  const el = $("prof-me-indicators");
  if (!el) return;
  try {
    const res = await api("/api/propoor/periodic-records");
    const recs = (res.records || []).filter(r =>
      !window.ppIsFundingIndicator(r) && (
        r.household_id === d.id ||
        (d.cha_id && r.cha_id === d.cha_id) ||
        (d.smart_id && r.cha_id === d.smart_id)
      )
    );
    if (!recs.length) {
      el.innerHTML = `<div class="muted">${S.lang === "en" ? "No periodic M&E records yet for this profile." : "Chưa có bản ghi chỉ số định kỳ cho hồ sơ này."}</div>`;
      return;
    }
    el.innerHTML = recs.map(r => `
      <div class="rcard">
        <div class="rhead"><b>${esc(r.indicator_code)}</b> <span>${esc(r.period_code)} • ${esc(r.collected_date || "–")}</span></div>
        <div style="font-size:13px;margin-top:4px">
          <b>${r.value_num != null ? r.value_num : ""} ${esc(r.value_text || "")}</b> ${esc(r.unit || "")}
          ${r.lat != null && r.lng != null ? `<span class="badge b-ok" style="margin-left:6px">📍 ${Number(r.lat).toFixed(4)}, ${Number(r.lng).toFixed(4)}</span>` : ""}
        </div>
        ${r.note ? `<div class="muted" style="font-size:12px;margin-top:2px">${esc(r.note)}</div>` : ""}
      </div>`).join("");
  } catch (e) {
    el.innerHTML = `<div class="muted">${esc(e.message)}</div>`;
  }
}

// ---------------------------------------------------------------- monitoring round form (ToR §4.2)
function roundForDisplay() {
  return (S.profileDetail && S.profileDetail.id === S.roundHhId) ? S.profileDetail.rounds : [];
}

function roundNumberChanged() {
  const n = +val("rnd-number");
  const r = roundForDisplay().find(x => x.round_number === n);
  $("rnd-date").value = r ? r.monitoring_date : today();
  $("rnd-progress").value = r ? r.progress_percent : 0;
  $("rnd-health").value = (r && r.health_status) ? r.health_status : "Phát triển tốt";
  $("rnd-risk").checked = r ? r.risk_flag : false;
  $("rnd-notes").value = r ? r.notes : "";
  const rawNeeds = (r && r.needs_support) ? String(r.needs_support).trim() : "";
  const effNeeds = (!rawNeeds || /^(không|không cần hỗ trợ thêm|none)$/i.test(rawNeeds)) ? window.PROPOOR_DEFAULT_NEEDS_VI : rawNeeds;
  const needsEl = $("rnd-needs");
  if (needsEl) {
    if (![...needsEl.options].some(o => o.value === effNeeds)) {
      const opt = document.createElement("option");
      opt.value = effNeeds;
      opt.textContent = tv(effNeeds);
      needsEl.appendChild(opt);
    }
    needsEl.value = effNeeds;
  }
  $("rnd-difficulties").value = r ? r.difficulties : "";
  $("rnd-officer").value = r ? r.field_officer_name : (me.full_name || me.username);
  $("rnd-frequency").value = r ? r.update_frequency : "monthly";
  $("rnd-due").value = r ? (r.next_due_date || "") : "";
  if ($("rnd-lat")) $("rnd-lat").value = (r && r.lat != null) ? r.lat : "";
  if ($("rnd-lng")) $("rnd-lng").value = (r && r.lng != null) ? r.lng : "";
  $("rnd-overwrite").style.display = r ? "" : "none";
  S.dueTouched = !!r;
  suggestDue();
}

// a new visit proposes the next due date from the chosen frequency; typing a date overrides it
function suggestDue() {
  if (S.dueTouched || !val("rnd-date")) return;
  const d = new Date(val("rnd-date") + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + (val("rnd-frequency") === "quarterly" ? 3 : 1));
  $("rnd-due").value = d.toISOString().slice(0, 10);
}

function openRoundForm(hhId, roundNumber) {
  S.roundHhId = hhId;
  const vi = getLang() === "vi";
  const rounds = roundForDisplay();
  const hhObj = S.hhById[hhId];
  const maxDone = rounds.length ? Math.max(...rounds.map(r => r.round_number)) : Number(hhObj?.rounds_done || 0);
  const nextN = Math.min(4, maxDone + 1);
  const phaseLbl = vi
    ? { 1: "Đợt 1 (Đầu kỳ)", 2: "Đợt 2 (Giữa kỳ)", 3: "Đợt 3 (Theo dõi)", 4: "Đợt 4 (Cuối kỳ)" }
    : { 1: "Round 1 (Baseline)", 2: "Round 2 (Midline)", 3: "Round 3 (Follow-up)", 4: "Round 4 (Endline)" };
  fillSelect("rnd-number", [1, 2, 3, 4].map(n => ({ v: String(n), l: rounds.some(r => r.round_number === n) ? `${phaseLbl[n]} ${t("rnd_existing")}` : phaseLbl[n] })));
  fillSelect("rnd-health", [
    { v: "Phát triển tốt", l: vi ? "Phát triển tốt" : "Developing well" },
    { v: "Ổn định", l: vi ? "Ổn định" : "Stable" },
    { v: "Bình thường", l: vi ? "Bình thường" : "Normal" },
    { v: "Chậm phát triển", l: vi ? "Chậm phát triển" : "Slow growth" },
    { v: "Có dấu hiệu bệnh", l: vi ? "Có dấu hiệu bệnh" : "Signs of disease" },
    { v: "Cảnh báo thiếu nước", l: vi ? "Cảnh báo thiếu nước" : "Water shortage warning" },
    { v: "Ngừng / Rủi ro", l: vi ? "Ngừng / Rủi ro" : "Stopped / At risk" },
  ]);
  fillSelect("rnd-needs", [
    { v: window.PROPOOR_DEFAULT_NEEDS_VI, l: vi ? window.PROPOOR_DEFAULT_NEEDS_VI : tv(window.PROPOOR_DEFAULT_NEEDS_VI) },
    { v: "Không", l: vi ? "Không cần hỗ trợ thêm" : "No additional support needed" },
    { v: "Tập huấn kỹ thuật", l: vi ? "Tập huấn kỹ thuật" : "Technical training" },
    { v: "Vắc-xin / Thú y", l: vi ? "Vắc-xin / Thú y" : "Vaccines / Veterinary" },
    { v: "Bổ sung giống / Vật tư", l: vi ? "Bổ sung giống / Vật tư" : "Extra breeds / Inputs" },
    { v: "Kết nối đầu ra / Tiêu thụ", l: vi ? "Kết nối đầu ra / Tiêu thụ" : "Market linkage" },
    { v: "Hỗ trợ vốn / Khác", l: vi ? "Hỗ trợ vốn / Khác" : "Capital / Other support" },
  ]);
  if ($("rnd-meaning-box")) {
    $("rnd-meaning-box").innerHTML = vi
      ? `<b>Ý nghĩa:</b> Ghi nhận nhanh tình trạng phát triển, tiến độ (%) và tọa độ GPS tại thực địa cho riêng hộ/đối tượng này qua 4 đợt (Đầu kỳ → Giữa kỳ → Theo dõi → Cuối kỳ). Để đánh giá theo bộ chỉ số đầy đủ của cả chuyên đề, vào tab <b>Kế hoạch → + Đánh giá</b>.`
      : `<b>Purpose:</b> Quickly record field progress (%), model condition, and GPS for this specific household across 4 rounds (Baseline → Midline → Follow-up → Endline). For full thematic indicator scoring, open <b>Workplan → + Eval</b>.`;
  }
  if ($("rnd-notes-chips")) {
    const chips = vi
      ? [["+ Đúng tiến độ", "Mô hình phát triển đúng tiến độ"], ["+ Tuân thủ kỹ thuật", "Hộ tuân thủ tốt kỹ thuật"], ["+ Cần thăm lại", "Cần cán bộ kỹ thuật thăm lại"]]
      : [["+ On track", "Model progressing on schedule"], ["+ Good compliance", "Good technical compliance"], ["+ Follow-up needed", "Technical follow-up visit needed"]];
    $("rnd-notes-chips").innerHTML = chips.map(([lbl, txt]) => `<button type="button" class="btn ghost sm" onclick="$('rnd-notes').value='${escJs(txt)}'">${esc(lbl)}</button>`).join("");
  }
  if ($("rnd-diff-chips")) {
    const chips = vi
      ? [["+ Không có", "Không có khó khăn"], ["+ Thời tiết", "Thời tiết / Mưa bão"], ["+ Dịch bệnh", "Dịch bệnh vật nuôi / cây trồng"], ["+ Thiếu nước", "Thiếu nước tưới"], ...(window.ppShowFunding() ? [["+ Thiếu vốn", "Thiếu vốn đối ứng"]] : [])]
      : [["+ None", "No difficulties"], ["+ Weather", "Adverse weather / Storms"], ["+ Disease", "Livestock / crop disease"], ["+ Water shortage", "Irrigation water shortage"], ...(window.ppShowFunding() ? [["+ Capital", "Lack of counterpart capital"]] : [])];
    $("rnd-diff-chips").innerHTML = chips.map(([lbl, txt]) => `<button type="button" class="btn ghost sm" onclick="$('rnd-difficulties').value='${escJs(txt)}'">${esc(lbl)}</button>`).join("");
  }
  if ($("rnd-gps-btn")) $("rnd-gps-btn").textContent = vi ? "📍 Lấy GPS hiện tại" : "📍 Capture Current GPS";
  if ($("rnd-lat-lbl")) $("rnd-lat-lbl").textContent = vi ? "Vĩ độ GPS" : "GPS Latitude";
  if ($("rnd-lng-lbl")) $("rnd-lng-lbl").textContent = vi ? "Kinh độ GPS" : "GPS Longitude";
  $("rnd-number").value = String(roundNumber || nextN);
  $("rnd-number").onchange = roundNumberChanged;
  roundNumberChanged();
  $("modal-round").classList.add("on");
}

function roundUseGps() {
  navigator.geolocation.getCurrentPosition(
    pos => {
      if ($("rnd-lat")) $("rnd-lat").value = pos.coords.latitude.toFixed(6);
      if ($("rnd-lng")) $("rnd-lng").value = pos.coords.longitude.toFixed(6);
    },
    () => toast(t("gps_unavailable"), true), { enableHighAccuracy: true, timeout: 15000 }
  );
}

async function submitRoundForm(e) {
  e.preventDefault();
  const rLat = val("rnd-lat"), rLng = val("rnd-lng");
  const body = {
    round_number: +val("rnd-number"), monitoring_date: val("rnd-date"), progress_percent: +val("rnd-progress"),
    health_status: val("rnd-health").trim(), risk_flag: chk("rnd-risk"), notes: val("rnd-notes").trim(), needs_support: val("rnd-needs").trim(),
    difficulties: val("rnd-difficulties").trim(), field_officer_name: val("rnd-officer").trim(),
    update_frequency: val("rnd-frequency"), next_due_date: val("rnd-due") || null,
    lat: rLat !== "" ? +rLat : null, lng: rLng !== "" ? +rLng : null
  };
  await once(e.target, async () => {
    const existing = roundForDisplay().find(r => r.round_number === body.round_number);
    const saved = await saveRecord(`/api/households/${S.roundHhId}/rounds`, "POST", { ...body, base_version: existing ? existing.version : 0 });
    closeModal("modal-round");
    if (saved) { putHousehold(saved); toast(t("rnd_saved")); }
    if (S.view) await renderView(S.view);
    if (S.profileId === S.roundHhId) openProfile(S.roundHhId);
  });
}

function openSupportForm(hhId, packageId) {
  const d = S.profileDetail;
  const p = packageId && d ? d.support_packages.find(x => x.id === packageId) : null;
  S.supportHhId = hhId; S.supportId = p ? p.id : null; S.supportVersion = p ? p.version : null;
  $("sup-source").value = p ? p.funding_source : "";
  $("sup-cash").value = p ? p.support_cash_vnd : "";
  $("sup-inkind-desc").value = p ? p.support_inkind_desc : "";
  $("sup-inkind-value").value = p ? p.support_inkind_value_vnd : "";
  $("sup-counterpart").value = p ? p.counterpart_vnd : "";
  $("sup-status").value = p ? p.disbursement_status : "chua_giai_ngan";
  $("sup-date").value = p ? (p.disbursed_at || "") : "";
  $("modal-support").classList.add("on");
}

async function submitSupportForm(e) {
  e.preventDefault();
  const body = {
    funding_source: val("sup-source").trim(), support_cash_vnd: +val("sup-cash") || 0,
    support_inkind_desc: val("sup-inkind-desc").trim(), support_inkind_value_vnd: +val("sup-inkind-value") || 0,
    counterpart_vnd: +val("sup-counterpart") || 0, disbursement_status: val("sup-status"), disbursed_at: val("sup-date") || null
  };
  await once(e.target, async () => {
    const base = `/api/households/${S.supportHhId}/support`;
    const saved = S.supportId ? await saveRecord(`${base}/${S.supportId}`, "PUT", { ...body, base_version: S.supportVersion })
      : await api(base, { method: "POST", body });
    closeModal("modal-support");
    if (saved) { putHousehold(saved); toast(t("saved_ok")); }
    if (S.profileId === S.supportHhId) openProfile(S.supportHhId);
  });
}

// ---------------------------------------------------------------- evidence media: photos & audio (ToR §4.2)
const mediaBlobCache = {};  // media id -> object URL, revoked whenever the profile panel reloads/closes

function revokeMediaBlobs() {
  Object.values(mediaBlobCache).forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { /* already revoked */ } });
  Object.keys(mediaBlobCache).forEach(k => delete mediaBlobCache[k]);
}

async function authFetchBlobUrl(url) {
  const res = await fetch(url, { headers: { "Authorization": "Bearer " + token } });
  if (res.status === 401) { logout(true); throw new Error("401"); }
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

// Phone cameras produce large files (weak field connections, 8 MB server limit): shrink before upload
async function shrinkPhoto(file) {
  if (file.size < 1.5e6) return file;
  try {
    const img = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(done => c.toBlob(done, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch (e) { return file; }  // unreadable here: let the server decide
}

async function submitMediaForm(e) {
  e.preventDefault();
  const f = $("media-file").files[0];
  if (!f) { toast(t("media_pick_file"), true); return; }
  const isPhoto = val("media-type") === "photo";
  const wantWatermark = isPhoto && chk("media-watermark");
  if (wantWatermark && (val("media-lat") === "" || val("media-lng") === "")) { toast(t("media_need_gps"), true); return; }

  await once(e.target, async () => {
    const fd = new FormData();
    fd.append("file", isPhoto ? await shrinkPhoto(f) : f);
    fd.append("media_type", isPhoto ? "photo" : "audio");
    fd.append("description", val("media-desc").trim());
    if (val("media-round")) fd.append("round_number", val("media-round"));
    if (wantWatermark) { fd.append("lat", val("media-lat")); fd.append("lng", val("media-lng")); fd.append("watermark", "true"); }

    await api(`/api/households/${S.mediaHhId}/media`, { method: "POST", form: fd });
    closeModal("modal-media");
    toast(t("media_saved"));
    loadProfileMedia(S.mediaHhId);
  });
}

async function relocate(id) {
  const h = S.hhById[id];
  closeProfile();
  await go("map");
  startPick(`${t("pick_banner_relocate")} ${h.smart_id}`, async ll => {
    try {
      const updated = await saveRecord("/api/households/" + id, "PUT", { lat: +ll.lat.toFixed(7), lng: +ll.lng.toFixed(7), base_version: h.version });
      if (!updated) return;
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
  const h = id ? S.hhById[id] : null;
  S.editVersion = h ? h.version : null;  // what the user saw when they started typing
  $("hh-form-title").textContent = h ? `${t("fm_edit_title")} • ${h.smart_id}` : t("fm_add_title");
  $("f-model").disabled = $("f-village").disabled = !!h;
  $("f-status-wrap").style.display = h ? "" : "none";
  $("f-immutable").style.display = h ? "" : "none";
  fillSelect("f-model", modelFormOpts());
  fillSelect("f-eth", ETHNICITIES.map(v => ({ v, l: tv(v) })));
  fillSelect("f-pov", POVERTY.map(v => ({ v, l: tv(v) })));
  fillSelect("f-disb", LM_DISBURSEMENT.map(v => ({ v, l: tv(v) })));
  if (h) { ensureOption("f-model", h.model_type); ensureOption("f-eth", h.ethnicity); ensureOption("f-pov", h.poverty_status); ensureOption("f-disb", h.disbursement_status); }
  $("f-model").value = h ? h.model_type : S.modelGroups[0];
  $("f-model-other").value = "";
  modelSelectChanged();  // also clears "required" left over from an earlier "Other" choice
  if (h) $("f-village").value = h.village_code;
  $("f-head").value = h ? h.head_name : "";
  $("f-woman").value = h ? h.beneficiary_woman_name : "";
  $("f-eth").value = h ? h.ethnicity : "Vân Kiều";
  $("f-pov").value = h ? h.poverty_status : "Hộ nghèo";
  $("f-members").value = h ? h.member_count : 4;
  $("f-phone").value = h ? h.phone : "";
  if ($("f-photo-file")) $("f-photo-file").value = "";
  if ($("f-photo-preview")) {
    $("f-photo-preview").innerHTML = (h && h.photo_url) ? `<img src="${esc(h.photo_url)}" style="width:100%;height:100%;object-fit:cover;">` : "🏡";
  }
  $("f-womanhead").checked = h ? h.is_woman_headed : false;
  $("f-act").value = h ? h.activity_vi : "";
  $("f-act-en").value = h ? h.activity_en : "";
  $("f-amount").value = h ? (h.support_amount_vnd ?? 0) : 0;
  $("f-disb").value = (h && h.disbursement_status) || "Chưa giải ngân";
  $("f-counterpart-desc").value = h ? h.counterpart_description : "";
  $("f-status").value = h ? h.status : S.meta.statuses[0];
  $("f-verified").checked = h ? h.verified : false;
  $("f-key-name").value = h ? h.key_person_name : "";
  $("f-key-phone").value = h ? h.key_person_phone : "";
  $("f-stage").value = h ? h.current_stage : "cap_phat";
  $("f-hhstatus").value = h ? h.household_status : "tot";
  if ($("f-target-group")) {
    $("f-target-group").value = h ? (h.target_group_code || "HO") : ((typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "HO");
  }
  $("f-support-wrap").style.display = h ? "none" : "";
  if ($("f-open-plan-wrap")) {
    $("f-open-plan-wrap").style.display = h ? "none" : "";
    const tg = $("f-target-group") ? $("f-target-group").value : "HO";
    if ($("f-open-plan")) $("f-open-plan").checked = !h && tg === "HO";
    const lblSpan = $("f-open-plan-wrap").querySelector("span[data-i18n='fm_open_plan_next']");
    if (lblSpan && !window.ppShowFunding()) {
      lblSpan.textContent = getLang() === "en"
        ? "📋 Continue to Production Plan & Risk Analysis right after saving"
        : "📋 Tiếp tục lập Kế hoạch Sản xuất & Phân tích rủi ro ngay sau khi lưu hộ";
    }
  }
  $("f-fund-source").value = ""; $("f-cash").value = ""; $("f-counterpart").value = "";
  // never pre-fill a guessed position: it would be saved as the household's real GPS fix
  $("f-lat").value = h?.lat ?? ""; $("f-lng").value = h?.lng ?? "";
  $("modal-hh").classList.add("on");
}

function setFormCoords(lat, lng) {
  $("f-lat").value = (+lat).toFixed(6); $("f-lng").value = (+lng).toFixed(6);
}

async function formPickOnMap() {
  const prev = S.view, profile = S.profileId;
  const start = val("f-lat") !== "" && val("f-lng") !== "" ? [+val("f-lat"), +val("f-lng")] : villageCentroid(val("f-village"));
  closeModal("modal-hh");
  closeProfile();  // on a phone the profile panel covers the whole map
  await go("map");
  M.map.setView(start, 16);
  const back = async () => { await go(prev); $("modal-hh").classList.add("on"); if (profile) openProfile(profile); };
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
  const rawMoney = v => typeof window.ppRawMoney === "function" ? window.ppRawMoney(v) : (Number(String(v || "").replace(/[^\d]/g, "")) || 0);
  const common = {
    head_name: val("f-head").trim(), beneficiary_woman_name: val("f-woman").trim(), is_woman_headed: chk("f-womanhead"),
    ethnicity: val("f-eth"), poverty_status: val("f-pov"), member_count: parseInt(val("f-members"), 10) || 1, phone: val("f-phone").trim(),
    activity_name_vi: val("f-act").trim(), activity_name_en: val("f-act-en").trim() || val("f-act").trim(),
    support_amount_vnd: rawMoney(val("f-amount")), verified: chk("f-verified"),
    counterpart_description: val("f-counterpart-desc").trim(), disbursement_status: val("f-disb"),
    key_person_name: val("f-key-name").trim(), key_person_phone: val("f-key-phone").trim(),
    current_stage: val("f-stage"), household_status: val("f-hhstatus"),
    target_group_code: val("f-target-group") || ((typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "HO")
  };
  let initialSupport = null;
  if (!S.editId) {
    const source = val("f-fund-source").trim(), cash = +val("f-cash") || 0, counterpart = +val("f-counterpart") || 0;
    if (!source && (cash || counterpart)) { toast(t("fm_need_source"), true); return; }
    if (source) initialSupport = { funding_source: source, support_cash_vnd: cash, counterpart_vnd: counterpart };
    const village = val("f-village"), name = fold(common.head_name);
    const same = S.hh.filter(h => h.village_code === village && fold(h.head_name) === name);
    if (same.length && !confirm(`${t("fm_dup_confirm")} ${same.map(h => h.smart_id).join(", ")}`)) return;
  }
  await once(e.target, async () => {
    let id = S.editId, saved, coordsChanged;
    if (id) {
      const prev = S.hhById[id];
      const body = { ...common, status: val("f-status") };
      coordsChanged = hasCoord && (+lat !== prev.lat || +lng !== prev.lng);
      if (hasCoord) { body.lat = +lat; body.lng = +lng; }
      saved = await saveRecord("/api/households/" + id, "PUT", { ...body, base_version: S.editVersion });
      if (!saved) { closeModal("modal-hh"); openProfile(id); return; }
    } else {
      saved = await api("/api/households", { method: "POST", body: { ...common, model_type: selectedModelGroup(), village_code: val("f-village"), lat: hasCoord ? +lat : null, lng: hasCoord ? +lng : null, initial_support: initialSupport } });
      id = saved.id;
      coordsChanged = hasCoord;  // the server auto-creates a Point feature for the new household
    }
    putHousehold(saved);
    const hhPhotoInput = $("f-photo-file");
    if (hhPhotoInput && hhPhotoInput.files && hhPhotoInput.files[0]) {
      if (Number(id) < 0 || !navigator.onLine) {
        toast(getLang() === "en" ? "Saved household offline (photo upload skipped until online)" : "Đã lưu hộ ngoại tuyến (ảnh sẽ tải lên khi có mạng)");
      } else {
        try {
          const fd = new FormData();
          fd.append("file", hhPhotoInput.files[0]);
          const up = await fetch(`/api/households/${id}/photo`, {
            method: "POST",
            headers: { Authorization: "Bearer " + token },
            body: fd,
          });
          if (up.ok) {
            const upData = await up.json();
            if (upData.household) putHousehold(upData.household);
          } else {
            toast(getLang() === "en" ? "Saved household, but photo upload failed" : "Đã lưu hộ nhưng lỗi tải ảnh", true);
          }
        } catch (_) {
          toast(getLang() === "en" ? "Saved household, but photo upload failed" : "Đã lưu hộ nhưng lỗi tải ảnh", true);
        }
      }
    }
    if (!S.modelGroups.includes(saved.model_type)) S.modelGroups.push(saved.model_type);
    const isNewHh = !S.editId;
    const openPlanNext = isNewHh && $("f-open-plan") && $("f-open-plan").checked;
    closeModal("modal-hh");
    toast(t("saved_ok"));
    if (coordsChanged) S.gis = await api("/api/gis-features");  // skip this fetch when only non-spatial fields changed
    buildSelects();
    renderNav();
    if (S.view) await renderView(S.view);
    if (S.profileId === id) openProfile(id);
    if (openPlanNext && typeof openHoPlanFormForHousehold === "function") {
      openHoPlanFormForHousehold(id);
    }
  });
}

// ---------------------------------------------------------------- M&E tracking
function setMeKpiFilter(filterVal) {
  S.meExtraFilter = "";
  const sel = $("me-filter");
  if (["on_time", "overdue", "no_due"].includes(filterVal)) {
    S.meExtraFilter = filterVal;
    if (sel) sel.value = "";
  } else if (sel) {
    sel.value = filterVal;
  }
  renderMe();
  $("me-body")?.closest(".card")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderMe() {
  const activeBlk = (typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "";
  const activeTeamObj = (activeBlk === "THT" && typeof OPS !== "undefined" && OPS.selectedTeamId && Array.isArray(OPS.teams))
    ? OPS.teams.find(x => Number(x.id) === Number(OPS.selectedTeamId))
    : null;
  const base = S.hh.filter(h => {
    const tg = h.target_group_code || "HO";
    if (activeBlk ? tg !== activeBlk : tg === "MN") return false;
    if (activeTeamObj && !(activeTeamObj.member_households || []).includes(h.id)) return false;
    return matchHH(h, { commune: val("me-commune") });
  });
  const count = test => base.filter(test).length;
  const not = count(h => !h.monitored), delayed = count(h => h.delayed), risk = count(h => h.risk_flag);
  const overdue = count(h => h.overdue), onTime = count(h => h.monitored && h.next_due_date && !h.overdue);
  const f = val("me-filter");
  if (f) S.meExtraFilter = "";
  const activeKey = S.meExtraFilter || f || "";
  const pill = (key, lbl, valTxt, color) => {
    const isAct = activeKey === key;
    const st = isAct
      ? `background:#1B5E20;color:#fff;border-color:#1B5E20;`
      : `background:#fff;color:#0F172A;border:1px solid #CBD5E1;`;
    const valSt = isAct ? `color:#fff;` : `color:${color || "#107C41"};`;
    return `<button type="button" class="btn ghost sm" style="${st}padding:4px 9px;font-size:12.5px;font-weight:600;gap:5px;" onclick="setMeKpiFilter('${isAct ? "" : key}')"><span>${esc(lbl)}:</span><b style="${valSt}">${valTxt}</b></button>`;
  };
  $("me-kpis").innerHTML = [
    pill("monitored", t("kpi_monitored_hh"), `${base.length - not}/${base.length}`, "#107C41"),
    pill("not", t("kpi_not_monitored"), `${not}`, not ? "#B45309" : "#475569"),
    pill("on_time", t("kpi_me_on_time"), `${onTime}`, "#107C41"),
    pill("overdue", t("kpi_me_overdue"), `${overdue}`, overdue ? "#DC2626" : "#475569"),
    pill("delayed", t("kpi_delayed"), `${delayed}`, delayed ? "#B45309" : "#475569"),
    pill("risk", t("kpi_risk_alerts"), `${risk}`, risk ? "#DC2626" : "#475569"),
  ].join("");
  if ($("me-officer-kpis")) $("me-officer-kpis").innerHTML = "";

  const rows = base.filter(h => {
    if (S.meExtraFilter === "on_time") return h.monitored && h.next_due_date && !h.overdue;
    if (S.meExtraFilter === "overdue") return !!h.overdue;
    if (S.meExtraFilter === "no_due") return h.monitored && !h.next_due_date;
    return matchHH(h, { mon: f });
  });
  if ($("me-count")) {
    $("me-count").textContent = rows.length === base.length ? `(${rows.length})` : `(${rows.length}/${base.length})`;
  }
  const isViMe = getLang() === "vi";
  $("me-body").innerHTML = rows.length ? rows.map(h => {
    const statusHtml = issueBadges(h) || (h.monitored
      ? `<span class="badge b-ok">${esc(isViMe ? "Đang theo dõi" : "Monitored")}</span>`
      : `<span class="badge b-mute">${esc(t("f_mon_not"))}</span>`);
    return `<tr class="clickable" onclick="openProfile(${h.id})">
    <td><b>${esc(h.smart_id)}</b></td><td>${esc(nm(h, "village"))}</td><td>${esc(h.head_name)}</td>
    <td class="ctr">${h.rounds_done} ${esc(t("me_of4"))}</td><td>${esc(h.last_round_date || "–")}</td>
    <td style="min-width:110px">${h.monitored ? h.progress + "%" + progBar(h.progress) : "–"}</td>
    <td>${esc(tv(h.health_status))}</td>
    <td class="clickable" onclick="event.stopPropagation();openMeQuickActionModal(${h.id})" title="${esc(isViMe ? "Bấm để thực hiện giám sát ngay, thăm vườn hoặc xem hoạt động kế hoạch liên quan" : "Click to start monitoring, garden visit, or related planned activities")}">
      <div style="display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;cursor:pointer;padding:2px 4px;border-radius:6px;transition:background .15s;" onmouseover="this.style.background='#F0FDF4'" onmouseout="this.style.background=''">
        ${statusHtml}${h.overdue ? ` <span class="badge b-bad">${esc(t("badge_overdue"))}</span>` : ""}<span style="font-size:11px;color:#1B5E20;font-weight:800;">→</span>
      </div>
    </td>
    <td>${esc(ppFormatNeedsSupport(h.needs_support))}</td>
    <td style="white-space:nowrap;" onclick="event.stopPropagation()">
      ${can("edit", "create") ? `<button type="button" class="btn ghost sm" onclick="openRoundForm(${h.id})">+ Thăm hộ</button>` : `<button type="button" class="btn ghost sm" onclick="openProfile(${h.id})">🔍 Xem</button>`}
    </td></tr>`;
  }).join("") : `<tr><td colspan="10" class="empty">${esc(t("common_none"))}</td></tr>`;
  if ($("btn-me-add-round")) $("btn-me-add-round").style.display = can("edit", "create") ? "" : "none";
  if ($("btn-me-add-act")) $("btn-me-add-act").style.display = can("edit", "create") ? "" : "none";
}

window.openMeQuickActionModal = async function (hhId) {
  const h = S.hhById[hhId];
  if (!h) return;
  const vi = getLang() === "vi";
  const grp = h.target_group_code || "HO";
  const editable = can("edit", "create") && !h.archived_at;
  const nextRound = Math.min(4, Number(h.rounds_done || 0) + 1);
  const closeMeQa = "document.getElementById('modal-me-quick')?.remove();";

  let gardenTitle = vi ? "Thăm vườn / Nhật ký sản xuất" : "Garden Visit / Production Log";
  let gardenSub = vi ? "Ghi nhận thăm vườn, chuồng trại, diễn biến mô hình" : "Record garden/farm visit & livelihood progress";
  let gardenClick = `${closeMeQa}openHhChildProdModal(${h.id},'production')`;
  if (grp === "THT") {
    gardenTitle = vi ? "Thăm vườn ươm / Nhật ký THT" : "Nursery Visit / THT Log";
    gardenSub = vi ? "Mở sổ sản xuất, vườn ươm & vật tư Tổ hợp tác" : "Open THT nursery & production notebook";
    gardenClick = `${closeMeQa}if(typeof OPS!=='undefined')OPS.thtSection='prod';go('propoor_ops')`;
  } else if (grp === "MN") {
    gardenTitle = vi ? "Thăm vườn rau sạch Mầm non" : "Kindergarten Clean Garden";
    gardenSub = vi ? "Ghi nhận chăm sóc & thu hoạch vườn rau trường" : "Record school clean garden log";
    gardenClick = `${closeMeQa}if(typeof MN!=='undefined'){MN.filterSchool='${h.id}';MN.tab='garden';}go('mn_milk')`;
  }

  const extraChips = [];
  if (editable && (grp === "HO" || grp === "NT")) {
    extraChips.push(`<button type="button" class="btn ghost sm" onclick="${closeMeQa}openHhChildProdModal(${h.id},'training')">🎓 ${vi ? "+ Tập huấn kỹ thuật" : "+ Training"}</button>`);
    extraChips.push(`<button type="button" class="btn ghost sm" onclick="${closeMeQa}openHhChildProdModal(${h.id},'fixed_asset')">🚜 ${vi ? "+ Tài sản / Vật tư" : "+ Asset / Input"}</button>`);
  } else if (editable && grp === "MN") {
    extraChips.push(`<button type="button" class="btn ghost sm" onclick="${closeMeQa}if(typeof MN!=='undefined'){MN.filterSchool='${h.id}';MN.tab='milk';}go('mn_milk')">🥛 ${vi ? "Ghi nhận Nấu sữa hạt" : "Nut Milk Log"}</button>`);
  }
  extraChips.push(`<button type="button" class="btn ghost sm" onclick="${closeMeQa}openProfile(${h.id})">👤 ${window.ppShowFunding() ? (vi ? "Hồ sơ & Dự toán hộ" : "Profile & Budget") : (vi ? "Hồ sơ hộ" : "Household Profile")}</button>`);
  extraChips.push(`<button type="button" class="btn ghost sm" onclick="${closeMeQa}focusHH(${h.id})">📍 ${vi ? "Xem trên Bản đồ" : "View on Map"}</button>`);

  const statusChips = `${issueBadges(h) || (h.monitored
    ? `<span class="badge b-ok">${esc(vi ? "Đang theo dõi" : "Monitored")}</span>`
    : `<span class="badge b-mute">${esc(t("f_mon_not"))}</span>`)}${h.overdue ? ` <span class="badge b-bad">${esc(t("badge_overdue"))}</span>` : ""}`;

  document.getElementById("modal-me-quick")?.remove();
  const html = `
    <div class="modal-backdrop on" id="modal-me-quick" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:660px;width:95vw;max-height:92vh;overflow-y:auto;">
        <div class="modal-head">
          <h3>⚡ ${vi ? "Thực hiện Giám sát & Hoạt động Thực địa" : "Quick Field Monitoring & Actions"}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-me-quick')?.remove()">✕</button>
        </div>

        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div>
              <b style="color:#1B5E20;font-size:15px;">${esc(h.smart_id)}</b>
              <span style="font-weight:700;margin-left:6px;">${esc(h.beneficiary_woman_name || h.head_name)}</span>
              ${h.beneficiary_woman_name && h.head_name && h.beneficiary_woman_name !== h.head_name ? `<span class="muted" style="font-size:12px;"> (${vi ? "Chủ hộ" : "Head"}: ${esc(h.head_name)})</span>` : ""}
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">${statusChips}</div>
          </div>
          <div class="muted" style="font-size:12.5px;margin-top:4px;">
            📍 ${esc(nm(h, "village"))} • ${esc(h.model_type || "")} • ${vi ? "Đã thăm:" : "Visits:"} <b>${h.rounds_done || 0}/4</b>${h.monitored ? ` • ${vi ? "Tiến độ:" : "Progress:"} <b>${h.progress || 0}%</b>` : ""}
          </div>
        </div>

        ${editable ? `
        <div style="margin-bottom:12px;">
          <div style="font-weight:700;font-size:13px;color:#1B5E20;margin-bottom:6px;">1. ${vi ? "Thực hiện ngay tại hiện trường" : "Immediate Field Actions"}</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;">
            <button type="button" class="btn" style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;padding:10px 12px;gap:3px;height:auto;" onclick="${closeMeQa}openRoundForm(${h.id}, ${nextRound})">
              <span style="font-size:13.5px;font-weight:700;">📊 ${vi ? `Giám sát Đợt ${nextRound}/4 ngay` : `Start Round ${nextRound}/4 Visit`}</span>
              <span style="font-size:11.5px;opacity:.9;font-weight:400;">${vi ? "Cập nhật tiến độ %, tình trạng & GPS" : "Update progress %, status & GPS"}</span>
            </button>
            <button type="button" class="btn ghost" style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;padding:10px 12px;gap:3px;height:auto;border-color:#107C41;color:#166534;background:#F0FDF4;" onclick="${gardenClick}">
              <span style="font-size:13.5px;font-weight:700;">🌱 ${esc(gardenTitle)}</span>
              <span style="font-size:11.5px;color:#334155;font-weight:400;">${esc(gardenSub)}</span>
            </button>
            <button type="button" class="btn ghost" style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;padding:10px 12px;gap:3px;height:auto;" onclick="${closeMeQa}openMediaForm(${h.id})">
              <span style="font-size:13.5px;font-weight:700;">📷 ${vi ? "Chụp / Tải ảnh hiện trường" : "Capture Field Photo (GPS)"}</span>
              <span style="font-size:11.5px;color:#64748B;font-weight:400;">${vi ? "Đính kèm ảnh có tọa độ GPS cho hộ" : "Attach GPS-watermarked photo"}</span>
            </button>
          </div>
        </div>` : `<div class="muted" style="font-size:12.5px;margin-bottom:10px;">👁️ ${vi ? "Tài khoản chế độ chỉ xem — bạn có thể mở hồ sơ, kế hoạch hộ và chi tiết các hoạt động liên quan bên dưới." : "Read-only mode — you can inspect profile, household plan, and related planned activities below."}</div>`}

        <div id="me-qa-plan-slot" style="margin-bottom:10px;"></div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
          ${extraChips.join("")}
        </div>

        <div style="border-top:1px solid #E2E8F0;padding-top:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
            <b style="font-size:13px;color:#1B5E20;">2. ${vi ? "Hoạt động theo Kế hoạch liên quan" : "Related Planned Activities"}</b>
            <button type="button" class="btn ghost sm" onclick="${closeMeQa}openBlockView('${escJs(grp)}','propoor_plan')">📅 ${vi ? "Xem toàn bộ Kế hoạch →" : "All Workplan →"}</button>
          </div>
          <div id="me-qa-acts-slot"><div class="muted" style="font-size:12.5px;">${esc(t("common_loading"))}</div></div>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);

  try {
    const tasks = [];
    if (typeof PP !== "undefined") {
      if (!Array.isArray(PP.activities) || !PP.activities.length) {
        tasks.push(api("/api/propoor/activities").then(r => { PP.activities = r.activities || r.items || []; }).catch(() => {}));
      }
      if (!Array.isArray(PP.indicators) || !PP.indicators.length) {
        tasks.push(api("/api/propoor/indicators").then(r => { PP.indicators = r.indicators || r.items || []; }).catch(() => {}));
      }
    }
    let linkedPlans = [];
    if (grp === "HO") {
      tasks.push(api(`/api/ho-plans?household_id=${h.id}`).then(r => { linkedPlans = r.items || []; }).catch(() => {}));
    }
    await Promise.all(tasks);
    if (!document.getElementById("modal-me-quick")) return;

    const planSlot = document.getElementById("me-qa-plan-slot");
    if (planSlot && linkedPlans.length) {
      if (window.HO_P && Array.isArray(window.HO_P.items)) {
        linkedPlans.forEach(lp => {
          if (!window.HO_P.items.some(x => x.id === lp.id)) window.HO_P.items.push(lp);
        });
      }
      planSlot.innerHTML = linkedPlans.map(lp => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:7px 10px;font-size:12.5px;">
          <div>
            <b>📋 ${vi ? "Kế hoạch Hộ:" : "Household Plan:"}</b> ${esc(lp.model_title || lp.category)}
            <span class="muted">(${esc(lp.cycle_label || "")}<span class="pp-funding-only"> • MCNV ${num(lp.mcnv_support_vnd)} đ</span>)</span>
          </div>
          <button type="button" class="btn ghost sm" onclick="${closeMeQa}if(typeof openHoPlanDetail==='function'){openHoPlanDetail(${lp.id});}else{openBlockView('HO','ho_plans');}">${vi ? "Mở Kế hoạch Hộ →" : "Open Plan →"}</button>
        </div>`).join("");
    }

    const actsSlot = document.getElementById("me-qa-acts-slot");
    if (actsSlot) {
      const allActs = (typeof PP !== "undefined" && Array.isArray(PP.activities)) ? PP.activities : [];
      const relActs = allActs
        .filter(a => a.target_group_code === grp || a.target_group_code === "ALL")
        .sort((a, b) => {
          const sa = (a.target_group_code === grp ? 2 : 0) + (a.commune_code === h.commune_code ? 1 : 0);
          const sb = (b.target_group_code === grp ? 2 : 0) + (b.commune_code === h.commune_code ? 1 : 0);
          return sb - sa;
        })
        .slice(0, 6);
      if (!relActs.length) {
        actsSlot.innerHTML = `<div class="muted" style="font-size:12.5px;">${vi ? "Chưa có hoạt động kế hoạch nào cho chuyên đề này." : "No planned activities found for this group."}</div>`;
      } else {
        actsSlot.innerHTML = `<div style="display:flex;flex-direction:column;gap:6px;">
          ${relActs.map(a => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 10px;border:1px solid #E2E8F0;border-radius:8px;background:#fff;">
              <div style="min-width:200px;flex:1;">
                <div style="font-size:13px;"><b>${esc(a.code)}</b> — ${esc(vi ? a.title_vi : (a.title_en || a.title_vi))}</div>
                <div class="muted" style="font-size:11.5px;">📅 ${esc(a.start_date || "—")} → ${esc(a.end_date || "—")} • <span class="badge">${esc(a.status || "")}</span></div>
              </div>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                ${editable ? `<button type="button" class="btn sm" onclick="${closeMeQa}if(typeof openActivityEvalForm==='function')openActivityEvalForm(${a.id});">📊 ${vi ? "Giám sát HĐ" : "Evaluate"}</button>` : ""}
                <button type="button" class="btn ghost sm" onclick="${closeMeQa}if(typeof openPlanDetailModal==='function')openPlanDetailModal(${a.id});">🔍 ${vi ? "Chi tiết" : "Detail"}</button>
              </div>
            </div>`).join("")}
        </div>`;
      }
    }
  } catch (e) {
    const actsSlot = document.getElementById("me-qa-acts-slot");
    if (actsSlot) actsSlot.innerHTML = `<div class="muted">${esc(e.message)}</div>`;
  }
};

function openMeQuickRound() {
  const activeBlk = (typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "";
  const list = (S.hh || []).filter(h => !activeBlk || (h.target_group_code || "HO") === activeBlk);
  if (!list.length) { toast("Chưa có thành viên nào để ghi nhận thăm hộ", true); return; }
  if (list.length === 1) { openRoundForm(list[0].id); return; }
  const html = `<div class="modal-backdrop on" id="modal-me-pick">
    <div class="modal-box" style="max-width:460px;">
      <div class="modal-head"><h3>📋 Chọn Thành viên để Ghi nhận Thăm hộ</h3><button type="button" class="x-btn" onclick="document.getElementById('modal-me-pick')?.remove()">✕</button></div>
      <div class="form-grid">
        <div class="full"><label class="fl">Thành viên / Hộ *</label>
          <select id="me-pick-hh">${list.map(h => `<option value="${h.id}">${esc(h.smart_id)} — ${esc(h.head_name)} (${esc(h.model_type)})</option>`).join("")}</select>
        </div>
      </div>
      <div class="form-actions">
        <button type="button" class="btn ghost" onclick="document.getElementById('modal-me-pick')?.remove()">Hủy</button>
        <button type="button" class="btn" onclick="var id=Number(document.getElementById('me-pick-hh').value);document.getElementById('modal-me-pick')?.remove();openRoundForm(id);">Tiếp tục</button>
      </div>
    </div></div>`;
  document.getElementById("modal-me-pick")?.remove();
  document.body.insertAdjacentHTML("beforeend", html);
}

// ---------------------------------------------------------------- reports
async function renderReports() {
  const activeBlk = (typeof PP !== "undefined" && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "";
  S.dash = await api(activeBlk ? `/api/dashboard/summary?target_group_code=${encodeURIComponent(activeBlk)}` : "/api/dashboard/summary");
  const vs = S.dash.charts.village_stats;
  const commune = code => nm(S.meta.communes.find(c => c.code === code) || { name_vi: code, name_en: code }, "name");
  const tot = vs.reduce((a, v) => ({ c: a.c + v.count, m: a.m + v.monitored, b: a.b + v.budget_m, d: a.d + v.delivered_m }), { c: 0, m: 0, b: 0, d: 0 });
  const isViRep = getLang() === "vi";
  $("rep-body").innerHTML = vs.map(v => `<tr>
    <td>${esc(commune(v.commune_code))}</td>
    <td>
      <b>${esc(nm(v, "name"))}</b>
      <a class="row-detail-only" href="javascript:void(0)" onclick="goHouseholds({'hl-commune':'${escJs(v.commune_code)}','hl-village':'${escJs(v.code)}'})">👥 ${isViRep ? "Xem danh sách hộ thôn này →" : "View village households →"}</a>
      <a class="row-detail-only" href="javascript:void(0)" onclick="if(typeof openVillageOnMap==='function')openVillageOnMap('${escJs(v.commune_code)}')">📍 ${isViRep ? "Xem trên Bản đồ" : "View on Map"}</a>
    </td>
    <td class="num">${v.count}</td>
    <td class="num">${v.monitored}</td>
    <td class="num pp-funding-only">${num(v.budget_m)}</td>
    <td class="num pp-funding-only">${num(v.delivered_m)}</td>
  </tr>`).join("") +
    `<tr style="font-weight:800;background:var(--g-soft)" data-no-detail="1"><td colspan="2">${esc(t("common_total"))}</td><td class="num">${tot.c}</td><td class="num">${tot.m}</td><td class="num pp-funding-only">${num(Math.round(tot.b * 100) / 100)}</td><td class="num pp-funding-only">${num(Math.round(tot.d * 100) / 100)}</td></tr>`;
}

async function downloadFile(path, name) {
  try {
    const res = await fetch(path, { headers: { "Authorization": "Bearer " + token } });
    if (res.status === 401) return logout(true);
    if (!res.ok) throw new Error(res.status === 403 ? t("err_denied") : t("err_generic"));
    download(name, await res.blob());
  } catch (e) { toast(e instanceof TypeError ? t("login_network") : e.message, true); }
}

function downloadCsv() {
  return downloadFile("/api/export/households.csv?lang=" + encodeURIComponent(getLang()), `MCNV_PROPOOR_households_${today()}.csv`);
}

// ids = the rows currently filtered on screen; omitted = everything in the user's scope
function downloadXlsx(ids) {
  const qs = [];
  if (Array.isArray(ids)) qs.push("ids=" + ids.join(","));
  qs.push("lang=" + encodeURIComponent(getLang()));
  return downloadFile("/api/export/households.xlsx?" + qs.join("&"), `MCNV_PROPOOR_households_${today()}.xlsx`);
}

function downloadBackup() {
  closeRibbonDropdown();
  toast(t("acc_backup_busy"));
  return downloadFile("/api/admin/backup", `MCNV_PROPOOR_backup_${today()}.zip`);
}

function openPasswordForm() {
  closeRibbonDropdown();
  $("modal-pw").classList.remove("forced");
  $("pw-forced").textContent = "";
  $("modal-pw").querySelector("form").reset();
  $("modal-pw").classList.add("on");
}

async function submitPassword(e) {
  e.preventDefault();
  if (val("pw-new") !== val("pw-confirm")) { toast(t("acc_pw_mismatch"), true); return; }
  await once(e.target, async () => {
    const current = val("pw-current"), next = val("pw-new");
    await api("/api/auth/change-password", { method: "POST", body: { current_password: current, new_password: next } });
    await Offline.rewrap(current, next);  // keeps the encrypted device copy openable
    const forced = $("modal-pw").classList.contains("forced");
    closeModal("modal-pw");
    toast(t("acc_pw_changed"));
    if (forced) location.reload();
  });
}

// ---------------------------------------------------------------- admin
function isSuperAdminUser() {
  const un = (me.username || "").toLowerCase();
  return un === "locvutrung" || un === "nguyenthanhtung" || me.role_code === "admin";
}
function canEditAccount(u) {
  return isSuperAdminUser() || (u && u.id === me.id);
}
function openRelatedWorkForUser(uId) {
  const u = (S.users || []).find(x => x.id === uId);
  if (!u) return;
  const un = (u.username || "").toLowerCase();
  const blk = (u.allowed_blocks || "ALL").toUpperCase();
  if (un.startsWith("mn-") || un.startsWith("mn_") || blk === "MN") {
    openBlockView("MN", "mn_milk");
  } else if (blk === "THT") {
    openBlockView("THT", "tht_portal");
  } else if (blk === "HO") {
    openBlockView("HO", "ho_plans");
  } else if (blk === "NT") {
    openBlockView("NT", "households");
  } else {
    go("propoor_plan");
  }
}

window.quickUpdateHhContact = function (hhId) {
  const h = S.hhById[hhId];
  if (!h) return;
  const en = getLang() === "en";
  const old = document.getElementById("modal-pp-dynamic");
  if (old) old.remove();
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:440px;">
        <div class="modal-head"><h3>🏡 ${en ? "Update Photo &amp; Phone" : "Cập nhật Ảnh &amp; SĐT"} — ${esc(h.smart_id)}</h3><button type="button" class="x-btn" onclick="document.getElementById('modal-pp-dynamic')?.remove()">✕</button></div>
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;padding:10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;">
          <div id="qhh-av-prev" style="width:56px;height:56px;border-radius:8px;overflow:hidden;border:1.5px solid #1B5E20;background:#E2E8F0;display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;">
            ${h.photo_url ? `<img src="${esc(h.photo_url)}" style="width:100%;height:100%;object-fit:cover;">` : "🏡"}
          </div>
          <div>
            <div><b>${esc(h.head_name)}</b></div>
            <div class="muted" style="font-size:12px;">${esc(h.beneficiary_woman_name || "")}</div>
          </div>
        </div>
        <form onsubmit="submitQuickHhContact(event, ${h.id})">
          <div class="form-grid">
            <div class="full"><label class="fl">${en ? "Household Phone Number" : "Số điện thoại hộ gia đình"}</label><input id="qhh-phone" value="${esc(h.phone || "")}" maxlength="30" placeholder="${en ? "e.g. 098..." : "VD: 098..."}"></div>
            <div class="full"><label class="fl">${en ? "Update household photo (choose file to replace)" : "Cập nhật ảnh hộ (chọn file mới nếu đổi)"}</label><input type="file" id="qhh-photo" accept="image/*"></div>
          </div>
          <div class="form-actions" style="margin-top:12px;">
            <button type="button" class="btn ghost" onclick="document.getElementById('modal-pp-dynamic')?.remove()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${en ? "Save &amp; Log History" : "Lưu &amp; Ghi lịch sử"}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
};

window.submitQuickHhContact = async function (e, hhId) {
  e.preventDefault();
  const h = S.hhById[hhId];
  if (!h) return;
  try {
    const newPhone = val("qhh-phone").trim();
    if (newPhone !== (h.phone || "")) {
      const saved = await saveRecord("/api/households/" + hhId, "PUT", { phone: newPhone, base_version: h.version });
      if (saved) putHousehold(saved);
    }
    const fInput = document.getElementById("qhh-photo");
    if (fInput && fInput.files && fInput.files[0]) {
      const fd = new FormData();
      fd.append("file", fInput.files[0]);
      const up = await fetch(`/api/households/${hhId}/photo`, { method: "POST", headers: { Authorization: "Bearer " + token }, body: fd });
      const upData = await up.json();
      if (!up.ok) throw new Error(upData.detail || "Upload failed");
      if (upData.household) putHousehold(upData.household);
    }
    document.getElementById("modal-pp-dynamic")?.remove();
    toast(t("saved_ok"));
    renderHouseholds();
  } catch (err) { toast(err.message, true); }
};

async function renderUsers() {
  const [users, roles] = await Promise.all([api("/api/users"), api("/api/roles")]);
  S.roles = roles;
  S.users = users;
  const addUserBtn = document.querySelector("#v-users .page-head button");
  if (addUserBtn) addUserBtn.style.display = can("manage_users") ? "" : "none";
  fillSelect("u-role", roles.map(r => ({ v: r.code, l: nm(r, "name") })));
  const isAdm = isSuperAdminUser();
  $("users-body").innerHTML = users.map(u => {
    const vi = getLang() === "vi";
    const blkText = !u.allowed_blocks || u.allowed_blocks === "ALL" ? (vi ? "Tất cả (04 Chuyên đề)" : "All (4 Groups)") : u.allowed_blocks;
    const customBadge = u.custom_permissions ? `<span class="badge b-ok" style="margin-left:4px">${vi ? "Chi tiết" : "Custom"} (${(u.custom_permissions.views || []).length})</span>` : "";
    const isSelf = u.id === me.id;
    const canEdit = canEditAccount(u);
    const avHtml = u.avatar_url
      ? `<img src="${esc(u.avatar_url)}" alt="" style="width:28px;height:28px;border-radius:50%;object-fit:cover;border:1px solid #BBF7D0;flex-shrink:0;">`
      : `<div style="width:28px;height:28px;border-radius:50%;background:#E2E8F0;display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;">👤</div>`;
    const statusBadge = u.is_active
      ? `<span title="${vi ? "Hoạt động" : "Active"}" style="font-size:15px;">🟢</span>`
      : `<span class="badge warn" title="${vi ? "Chờ duyệt / Ngừng" : "Pending / Inactive"}">⏳ ${vi ? "Chờ duyệt" : "Pending"}</span>`;
    return `<tr class="clickable" onclick="openUserDetail(${u.id})" style="${!u.is_active ? "background:#FFFBEB;" : ""}">
      <td><div style="display:flex;align-items:center;gap:7px;">${avHtml}<b>${esc(u.username)}</b></div></td>
      <td>${esc(u.full_name)}${u.phone ? `<div class="muted" style="font-size:11.5px;">📞 ${esc(u.phone)}</div>` : ""}</td>
      <td>${u.email ? `<a href="mailto:${esc(u.email)}" onclick="event.stopPropagation()" style="color:#1B5E20;text-decoration:none;">${esc(u.email)}</a>` : `<span class="muted">—</span>`}</td>
      <td>${esc(nm(u, "role_name"))}${customBadge}</td>
      <td>${esc(u.assigned_commune === "ALL" ? t("usr_scope_all") : u.assigned_commune)} <span class="muted">(${esc(blkText)})</span></td>
      <td class="ctr">${statusBadge}</td>
      <td style="white-space:nowrap" onclick="event.stopPropagation()">
        <button class="btn ghost sm" title="${vi ? "Xem chi tiết hồ sơ" : "View Detail"}" onclick="openUserDetail(${u.id})">👁️</button>
        <button class="btn ghost sm" title="${vi ? "Kết nối công việc liên quan" : "Related Work"}" onclick="openRelatedWorkForUser(${u.id})">🔗</button>
        ${canEdit ? `<button class="btn ghost sm" title="${vi ? "Chỉnh sửa / Phân quyền" : "Edit / Permissions"}" onclick="openUserForm(${u.id})">🔐</button>` : ""}
        ${isAdm ? `<button class="btn ghost sm" title="${vi ? "Reset mật khẩu (gửi Email / Zalo)" : "Reset Password (Email / Zalo)"}" onclick="openAdminResetPasswordModal(${u.id})">🔑</button>` : ""}
        ${isAdm && !isSelf ? `<button class="btn ${u.is_active ? "ghost" : ""} sm" title="${u.is_active ? (vi ? "Ngừng hoạt động" : "Deactivate") : (vi ? "Duyệt & Kích hoạt" : "Approve & Activate")}" onclick="toggleUserActive(${u.id}, ${!u.is_active})">${u.is_active ? "⏸️" : (vi ? "✅ Duyệt" : "✅ Approve")}</button>` : ""}
        ${isAdm && !isSelf ? `<button class="btn danger sm" title="${vi ? "Xóa" : "Delete"}" onclick="deleteUser(${u.id}, '${escJs(u.username)}')">🗑️</button>` : ""}
      </td>
    </tr>`;
  }).join("");
  const uTbl = $("users-body")?.closest("table");
  if (uTbl) {
    uTbl.classList.add("users-tbl");
    if (window.innerWidth > 768) {
      const lastTh = uTbl.tHead?.rows[0]?.cells[6];
      const w = lastTh ? lastTh.offsetWidth : 150;
      uTbl.querySelectorAll("tr").forEach(tr => {
        if (tr.cells[5]) tr.cells[5].style.right = w + "px";
      });
    } else {
      uTbl.querySelectorAll("tr").forEach(tr => {
        if (tr.cells[5]) tr.cells[5].style.right = "";
      });
    }
  }
  $("roles-body").innerHTML = roles.map(r => `<tr><td><b>${esc(nm(r, "name"))}</b><br><span class="muted">${esc(r.code)}</span></td>
    <td>${r.permissions.map(p => `<span class="perm-chip">${esc(p)}</span>`).join("")}</td><td>${esc(nm(r, "description"))}</td></tr>`).join("");
}

async function toggleUserActive(id, nextActive) {
  const en = getLang() === "en";
  const msg = nextActive
    ? (en ? "Activate this user account?" : "Kích hoạt (Active) tài khoản này?")
    : (en ? "Deactivate this user account?" : "Ngừng hoạt động (Inactive) tài khoản này?");
  if (!confirm(msg)) return;
  try {
    await api("/api/users/" + id, { method: "PUT", body: { is_active: nextActive } });
    toast(t("saved_ok"));
    await renderUsers();
  } catch (e) { toast(e.message, true); }
}

async function deleteUser(id, username) {
  const en = getLang() === "en";
  if (!confirm(en ? `Permanently delete user "${username}"?` : `Xóa vĩnh viễn tài khoản "${username}"?`)) return;
  try {
    await api("/api/users/" + id, { method: "DELETE" });
    toast(en ? `Deleted user ${username}` : "Đã xóa tài khoản " + username);
    await renderUsers();
  } catch (e) { toast(e.message, true); }
}

const PERM_BLOCKS = [
  { code: "THT", label: "THT — Tổ hợp tác", label_en: "THT — Cooperative Teams" },
  { code: "HO", label: "HO — Hộ cá thể", label_en: "HO — Individual Households" },
  { code: "NT", label: "NT — SXKD Nông Trại", label_en: "NT — Farm Business" },
  { code: "MN", label: "MN — Trường Mầm non", label_en: "MN — Kindergartens" },
];
const PERM_VIEWS = [
  { id: "portal", label: "Trang chủ (Cổng 04 Chuyên đề)", label_en: "Home Portal (4 Blocks)" },
  { id: "dashboard", label: "Bảng điều khiển KPI", label_en: "KPI Dashboard" },
  { id: "households", label: "Thành viên", label_en: "Members / Households" },
  { id: "map", label: "Bản đồ WebGIS", label_en: "WebGIS Map" },
  { id: "forms", label: "Phiếu kế hoạch / Form", label_en: "Planning Forms" },
  { id: "me", label: "Giám sát & Đánh giá (M&E)", label_en: "Monitoring & Evaluation (M&E)" },
  { id: "quality", label: "Kiểm tra dữ liệu", label_en: "Data Quality Checks" },
  { id: "propoor_indicators", label: "Chỉ số & Báo cáo tổng hợp", label_en: "Indicators & Consolidated Reports" },
  { id: "propoor_plan", label: "Kế hoạch & Đánh giá Hoạt động", label_en: "Workplan & Activity Evaluation" },
  { id: "propoor_budget", label: "Bảng Ngân sách", label_en: "Budget Ledger" },
  { id: "propoor_coord", label: "Tổ Điều phối & Phân quyền", label_en: "Coordination Board & Roles" },
  { id: "propoor_leaders", label: "Danh sách Trưởng thôn", label_en: "Village Leaders Directory" },
  { id: "propoor_photos", label: "Nhật ký & Thư viện ảnh", label_en: "Photo Logs & Gallery" },
  { id: "propoor_ops", label: "Sổ tay Vận hành & THT", label_en: "Operations Suite & Cooperatives" },
  { id: "tht_portal", label: "Cổng Tổ hợp tác (THT)", label_en: "Cooperatives Portal (THT)" },
  { id: "mn_milk", label: "Sữa hạt & Dị ứng (Mầm non)", label_en: "Nut Milk & Allergies (Kindergarten)" },
  { id: "reports", label: "Báo cáo & Xuất dữ liệu", label_en: "Reports & Data Export" },
  { id: "users", label: "Quản lý người dùng & Phân quyền", label_en: "User Management & Permissions" },
  { id: "audit", label: "Nhật ký hệ thống", label_en: "Audit Log" },
  { id: "safety", label: "Sao lưu & An toàn dữ liệu", label_en: "Backup & Data Safety" },
];
const PERM_ACTIONS = [
  { code: "view", label: "Xem", label_en: "View" },
  { code: "create", label: "Thêm", label_en: "Create" },
  { code: "edit", label: "Sửa", label_en: "Edit" },
  { code: "delete", label: "Xóa", label_en: "Delete" },
  { code: "print", label: "In ấn", label_en: "Print" },
  { code: "export", label: "Xuất file", label_en: "Export" },
];
const permItemLabel = x => (getLang() === "en" && x.label_en) ? x.label_en : x.label;

function renderUserPermMatrix(u) {
  const host = $("u-perm-matrix");
  if (!host) return;
  const en = getLang() === "en";
  const blkRaw = (u && u.allowed_blocks) ? u.allowed_blocks : "ALL";
  const allBlk = blkRaw.toUpperCase() === "ALL";
  const selBlks = new Set(allBlk ? PERM_BLOCKS.map(b => b.code) : blkRaw.split(",").map(s => s.trim().toUpperCase()).filter(Boolean));
  const cp = (u && u.custom_permissions) || null;
  const useCustom = !!cp;
  const selViews = new Set((cp && cp.views) || PERM_VIEWS.map(v => v.id));
  const actionsMap = (cp && cp.actions) || {};

  const rowHtml = (scopeId, label, isView) => {
    const acts = new Set(actionsMap[scopeId] || (isView ? ["view"] : ["view"]));
    const hideCls = scopeId === "propoor_budget" ? ' class="pp-funding-only"' : "";
    return `<tr${hideCls}>
      <td style="font-weight:600;white-space:nowrap">${esc(label)}</td>
      <td style="text-align:center">${isView ? `<input type="checkbox" class="pm-view-cb" data-view="${esc(scopeId)}" ${selViews.has(scopeId) ? "checked" : ""}>` : `<span class="muted">${en ? "Blk" : "CĐ"}</span>`}</td>
      ${PERM_ACTIONS.map(a => `<td style="text-align:center"><input type="checkbox" class="pm-act-cb" data-scope="${esc(scopeId)}" data-act="${a.code}" ${acts.has(a.code) ? "checked" : ""}></td>`).join("")}
    </tr>`;
  };

  host.innerHTML = `
    <div style="border:1px solid #d1d5db;border-radius:10px;padding:12px;background:#f8fafc;margin-top:6px">
      <div style="font-weight:700;color:#1B5E20;margin-bottom:8px">${en ? "1. Accessible Thematic Blocks (4 Blocks)" : "1. Phạm vi 04 Chuyên đề được truy cập"}</div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:12px">
        <label style="font-weight:600"><input type="checkbox" id="pm-blk-all" ${allBlk ? "checked" : ""} onchange="toggleAllPermBlocks(this.checked)"> ${en ? "All (4 Blocks)" : "Tất cả (04 chuyên đề)"}</label>
        ${PERM_BLOCKS.map(b => `<label><input type="checkbox" class="pm-blk-cb" value="${b.code}" ${selBlks.has(b.code) ? "checked" : ""} onchange="syncAllPermBlockToggle()"> ${esc(permItemLabel(b))}</label>`).join("")}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;border-top:1px solid #e5e7eb;padding-top:10px">
        <label style="font-weight:700;color:#1B5E20"><input type="checkbox" id="pm-use-custom" ${useCustom ? "checked" : ""} onchange="$('pm-matrix-wrap').style.display=this.checked?'block':'none'"> ${en ? "2. Granular Permissions by View & Block" : "2. Phân quyền chi tiết theo từng Giao diện & Chuyên đề"}</label>
        <div style="display:flex;gap:6px">
          <button type="button" class="btn ghost sm" onclick="setAllPermMatrix(true)">${en ? "Select all" : "Chọn tất cả"}</button>
          <button type="button" class="btn ghost sm" onclick="setAllPermMatrix(false)">${en ? "Clear all" : "Bỏ chọn tất cả"}</button>
        </div>
      </div>
      <div id="pm-matrix-wrap" style="display:${useCustom ? "block" : "none"};max-height:280px;overflow:auto;border:1px solid #e5e7eb;border-radius:8px;background:#fff">
        <table style="width:100%;font-size:12px;border-collapse:collapse">
          <thead style="position:sticky;top:0;background:#1B5E20;color:#fff">
            <tr>
              <th style="text-align:left;padding:6px 8px">${en ? "Screen / Block" : "Giao diện / Chuyên đề"}</th>
              <th style="padding:6px">${en ? "Access" : "Mở trang"}</th>
              ${PERM_ACTIONS.map(a => `<th style="padding:6px">${esc(permItemLabel(a))}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${PERM_VIEWS.map(v => rowHtml(v.id, permItemLabel(v), true)).join("")}
            <tr style="background:#eef6ee"><td colspan="8" style="padding:5px 8px;font-weight:700;color:#1B5E20">${en ? "Per-Block Action Permissions (4 Blocks)" : "Quyền thao tác riêng theo từng Chuyên đề (04 Chuyên đề)"}</td></tr>
            ${PERM_BLOCKS.map(b => rowHtml(b.code, permItemLabel(b), false)).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function toggleAllPermBlocks(checked) {
  document.querySelectorAll(".pm-blk-cb").forEach(cb => cb.checked = checked);
}
function syncAllPermBlockToggle() {
  const cbs = [...document.querySelectorAll(".pm-blk-cb")];
  const allCb = $("pm-blk-all");
  if (allCb) allCb.checked = cbs.length > 0 && cbs.every(c => c.checked);
}
function setAllPermMatrix(checked) {
  const uc = $("pm-use-custom");
  if (uc && !uc.checked) { uc.checked = true; $("pm-matrix-wrap").style.display = "block"; }
  document.querySelectorAll(".pm-view-cb, .pm-act-cb").forEach(cb => cb.checked = checked);
}

function collectUserPermPayload() {
  const allBlk = chk("pm-blk-all");
  const blkVals = [...document.querySelectorAll(".pm-blk-cb:checked")].map(c => c.value);
  const allowed_blocks = (allBlk || blkVals.length === PERM_BLOCKS.length || blkVals.length === 0) ? "ALL" : blkVals.join(",");
  let custom_permissions_json = "";
  if (chk("pm-use-custom")) {
    const views = [...document.querySelectorAll(".pm-view-cb:checked")].map(c => c.dataset.view);
    const actions = {};
    document.querySelectorAll(".pm-act-cb").forEach(cb => {
      const sc = cb.dataset.scope;
      if (!actions[sc]) actions[sc] = [];
      if (cb.checked) actions[sc].push(cb.dataset.act);
    });
    custom_permissions_json = JSON.stringify({ views, actions });
  }
  return { allowed_blocks, custom_permissions_json };
}

function openUserForm(id) {
  const u = id ? S.users.find(x => x.id === id) : null;
  if (u && !canEditAccount(u)) {
    toast("Chỉ Admin (locvutrung, nguyenthanhtung) hoặc chính chủ tài khoản mới có quyền chỉnh sửa", true);
    return;
  }
  S.editUserId = u ? u.id : null;
  $("modal-user").querySelector("form").reset();
  $("user-form-title").textContent = u ? `${t("usr_edit_title")} • ${u.username}` : t("modal_user_title");
  $("u-password-lbl").textContent = t(u ? "usr_new_password" : "usr_password");
  $("u-username").disabled = !!u;
  $("u-password").required = !u;
  $("u-active-wrap").style.display = u ? "" : "none";
  const isAdm = isSuperAdminUser();
  $("u-active").disabled = $("u-role").disabled = (!!u && u.id === me.id) || !isAdm;
  if ($("u-avatar-file")) $("u-avatar-file").value = "";
  if ($("u-avatar-preview")) {
    $("u-avatar-preview").innerHTML = (u && u.avatar_url) ? `<img src="${esc(u.avatar_url)}" style="width:100%;height:100%;object-fit:cover;">` : "👤";
  }
  if (u) {
    $("u-username").value = u.username; $("u-fullname").value = u.full_name;
    $("u-email").value = u.email || ""; $("u-phone").value = u.phone || "";
    if ($("u-address")) $("u-address").value = u.address || "";
    $("u-role").value = u.role_code; $("u-scope").value = u.assigned_commune; $("u-active").checked = u.is_active;
  } else if ($("u-address")) {
    $("u-address").value = "";
  }
  renderUserPermMatrix(u);
  $("modal-user").classList.add("on");
}

async function openUserDetail(id) {
  const u = (S.users || []).find(x => x.id === id);
  if (!u) return;
  const en = getLang() === "en";
  const old = document.getElementById("modal-pp-dynamic");
  if (old) old.remove();
  const canEdit = canEditAccount(u);
  const blockNames = en ? {
    THT: "THT — Cooperative Teams",
    HO: "HO — Individual Households (Agri & Non-Agri)",
    NT: "NT — Farm Business",
    MN: "MN — Kindergartens",
  } : {
    THT: "THT — Tổ hợp tác",
    HO: "HO — Hộ cá thể (SXNN & Phi NN)",
    NT: "NT — SXKD Nông Trại",
    MN: "MN — Trường Mầm non",
  };
  const blkRaw = (u.allowed_blocks || "ALL").trim().toUpperCase();
  const blkBadges = blkRaw === "ALL"
    ? `<span class="badge ok">${en ? "Project-wide (4 Blocks)" : "Toàn dự án (04 Chuyên đề)"}</span>`
    : blkRaw.split(",").map(b => `<span class="badge ok" style="margin:2px;">${esc(blockNames[b.trim()] || b.trim())}</span>`).join("");
  const roleObj = (S.roles || []).find(r => r.code === u.role_code);
  const permsList = (u.custom_permissions && Array.isArray(u.custom_permissions.views))
    ? u.custom_permissions.views.map(v => {
        const pv = PERM_VIEWS.find(x => x.id === v);
        return `<span class="perm-chip">${esc(pv ? permItemLabel(pv) : v)}</span>`;
      }).join("")
    : ((roleObj && roleObj.permissions) ? roleObj.permissions.map(p => `<span class="perm-chip">${esc(p)}</span>`).join("") : "—");
  const communeLabel = u.assigned_commune === "ALL"
    ? (en ? "All communes (Huong Phung & Huong Lap)" : "Tất cả các xã (Hướng Phùng & Hướng Lập)")
    : (u.assigned_commune === "HP" ? (en ? "Huong Phung Commune" : "Xã Hướng Phùng") : (en ? "Huong Lap Commune" : "Xã Hướng Lập"));

  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:680px;max-height:90vh;overflow-y:auto;">
        <div class="modal-head">
          <h3>👤 ${en ? "User Profile Details" : "Chi tiết Hồ sơ Người dùng"} • ${esc(u.username)}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-pp-dynamic')?.remove()">✕</button>
        </div>
        <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;margin-bottom:12px;">
          <div id="ud-av-prev" style="width:76px;height:76px;border-radius:50%;overflow:hidden;border:2.5px solid #1B5E20;background:#E2E8F0;display:flex;align-items:center;justify-content:center;font-size:32px;flex-shrink:0;">
            ${u.avatar_url ? `<img src="${esc(u.avatar_url)}" style="width:100%;height:100%;object-fit:cover;">` : "👤"}
          </div>
          <div style="flex:1;min-width:200px;">
            <div style="font-size:17px;font-weight:800;color:#0F172A;">${esc(u.full_name)} ${u.is_active ? `<span class="badge ok">${en ? "Active" : "Hoạt động"}</span>` : `<span class="badge warn">${en ? "Pending" : "Chờ duyệt"}</span>`}</div>
            <div class="muted" style="font-size:12.5px;margin-top:2px;">${en ? "Account:" : "Tài khoản:"} <code>${esc(u.username)}</code> • ${en ? "Role:" : "Chức vụ:"} <b>${esc(nm(u, "role_name"))}</b></div>
            ${canEdit ? `
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                <label class="btn ghost sm" style="cursor:pointer;">
                  📷 ${en ? "Change Photo" : "Đổi ảnh"}
                  <input type="file" accept="image/*" style="display:none;" onchange="uploadUserAvatarQuick(${u.id}, this)">
                </label>
                <button type="button" class="btn ghost sm" onclick="quickEditUserPhone(${u.id})">📞 ${en ? "Update Phone" : "Cập nhật SĐT"}</button>
                <button type="button" class="btn sm" onclick="document.getElementById('modal-pp-dynamic')?.remove();openUserForm(${u.id})">✏️ ${en ? "Full Edit" : "Chỉnh sửa đầy đủ"}</button>
                ${isSuperAdminUser() ? `<button type="button" class="btn ghost sm" style="border-color:#B45309;color:#B45309;" onclick="document.getElementById('modal-pp-dynamic')?.remove();openAdminResetPasswordModal(${u.id})">🔑 ${en ? "Reset Password (Email/Zalo)" : "Reset mật khẩu (Email/Zalo)"}</button>` : ""}
              </div>
            ` : ""}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin-bottom:12px;">
          <div style="padding:10px;border:1px solid #E2E8F0;border-radius:8px;">
            <div class="muted" style="font-size:11.5px;">📞 ${en ? "Phone Number" : "Số điện thoại"}</div>
            <div style="font-weight:700;margin-top:2px;">${u.phone ? `<a href="tel:${esc(u.phone)}" style="color:#1B5E20;text-decoration:none;">${esc(u.phone)}</a>` : (en ? "Not updated" : "Chưa cập nhật")}</div>
          </div>
          <div style="padding:10px;border:1px solid #E2E8F0;border-radius:8px;">
            <div class="muted" style="font-size:11.5px;">📧 Email</div>
            <div style="font-weight:700;margin-top:2px;word-break:break-all;">${u.email ? `<a href="mailto:${esc(u.email)}" style="color:#1B5E20;text-decoration:none;">${esc(u.email)}</a>` : (en ? "Not updated" : "Chưa cập nhật")}</div>
          </div>
          <div style="padding:10px;border:1px solid #E2E8F0;border-radius:8px;">
            <div class="muted" style="font-size:11.5px;">🏠 ${en ? "Address" : "Địa chỉ"}</div>
            <div style="font-weight:600;margin-top:2px;">${esc(u.address || (en ? "Not updated" : "Chưa cập nhật"))}</div>
          </div>
          <div style="padding:10px;border:1px solid #E2E8F0;border-radius:8px;">
            <div class="muted" style="font-size:11.5px;">🗺️ ${en ? "Geographic Scope" : "Phạm vi Địa bàn"}</div>
            <div style="font-weight:600;margin-top:2px;">${esc(communeLabel)}</div>
          </div>
        </div>
        <div style="padding:10px;border:1px solid #E2E8F0;border-radius:8px;margin-bottom:10px;">
          <div class="muted" style="font-size:11.5px;margin-bottom:4px;">🧩 ${en ? "Assigned Blocks / Pillars" : "Mô hình / Trụ cột / Chuyên đề phụ trách"}</div>
          <div>${blkBadges}</div>
        </div>
        <div style="padding:10px;border:1px solid #E2E8F0;border-radius:8px;margin-bottom:10px;">
          <div class="muted" style="font-size:11.5px;margin-bottom:4px;">🔐 ${en ? "Permissions" : "Quyền phân"} (${u.custom_permissions ? (en ? "Custom granular" : "Phân quyền chi tiết") : ((en ? "By role " : "Theo vai trò ") + esc(u.role_code))})</div>
          <div style="display:flex;flex-wrap:wrap;gap:4px;">${permsList}</div>
        </div>
        <div style="padding:10px;border:1px solid #BBF7D0;background:#F0FDF4;border-radius:8px;margin-bottom:10px;">
          <div style="font-weight:700;font-size:12.5px;color:#166534;margin-bottom:6px;">🔗 ${en ? "Related Workspace Shortcuts" : "Kết nối công việc liên quan"}</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button type="button" class="btn sm" onclick="document.getElementById('modal-pp-dynamic')?.remove();openRelatedWorkForUser(${u.id})">🚀 ${en ? "Open Primary Workspace" : "Mở không gian công việc chính"}</button>
            <button type="button" class="btn ghost sm" onclick="document.getElementById('modal-pp-dynamic')?.remove();go('propoor_plan')">📅 ${en ? "Workplan &amp; Activities" : "Kế hoạch &amp; Hoạt động"}</button>
            <button type="button" class="btn ghost sm" onclick="document.getElementById('modal-pp-dynamic')?.remove();go('me')">📊 ${en ? "M&amp;E Monitoring" : "Giám sát M&amp;E"}</button>
            <button type="button" class="btn ghost sm" onclick="document.getElementById('modal-pp-dynamic')?.remove();go('audit')">📜 ${en ? "Audit Log" : "Nhật ký chỉnh sửa"}</button>
          </div>
        </div>
        <div id="ud-audit-box" style="padding:10px;border:1px solid #E2E8F0;border-radius:8px;">
          <div class="muted" style="font-size:11.5px;">📜 ${en ? "Recent Activity History" : "Lịch sử điều chỉnh gần đây"}</div>
          <div class="muted" style="font-size:12px;margin-top:4px;">${esc(t("common_loading"))}</div>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
  try {
    const logs = await api("/api/audit-logs");
    const rel = (logs || []).filter(a => a.target_table === "users" && Number(a.target_id) === Number(u.id)).slice(0, 5);
    const box = document.getElementById("ud-audit-box");
    if (box) {
      box.innerHTML = `<div class="muted" style="font-size:11.5px;margin-bottom:4px;">📜 ${en ? "Recent Activity History" : "Lịch sử điều chỉnh gần đây"}</div>` +
        (rel.length ? rel.map(a => `<div style="font-size:12px;padding:3px 0;border-top:1px dashed #E2E8F0;"><b>${esc(a.created_at)}</b> • <code>${esc(a.username)}</code>: ${esc(a.detail)}</div>`).join("")
          : `<div class="muted" style="font-size:12px;">${en ? "No recent activity logs." : "Chưa có lịch sử chỉnh sửa gần đây."}</div>`);
    }
  } catch (_) {}
}

window.openAdminResetPasswordModal = function (userId) {
  if (!isSuperAdminUser()) {
    toast("Chỉ Admin mới có quyền reset mật khẩu thành viên", true);
    return;
  }
  const u = (S.users || []).find(x => x.id === userId);
  if (!u) return;
  const old = document.getElementById("modal-pp-dynamic");
  if (old) old.remove();
  const hasEmail = !!(u.email && u.email.trim());
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:520px;">
        <div class="modal-head">
          <h3>🔑 Reset mật khẩu — ${esc(u.full_name)}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-pp-dynamic')?.remove()">✕</button>
        </div>
        <div id="admin-reset-body">
          <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:13px;line-height:1.6;">
            <div><b>Tài khoản:</b> <code>${esc(u.username)}</code></div>
            <div><b>Email đăng ký:</b> ${hasEmail ? `<b style="color:#1B5E20;">${esc(u.email)}</b>` : `<span class="muted">Chưa có email</span>`}</div>
            <div><b>SĐT / Zalo:</b> ${u.phone ? `<b style="color:#1B5E20;">${esc(u.phone)}</b>` : `<span class="muted">Chưa có SĐT</span>`}</div>
          </div>
          <form onsubmit="submitAdminResetPassword(event, ${u.id})">
            <div class="form-grid">
              <div class="full">
                <label class="fl">Mật khẩu mới (để trống sẽ tự sinh ngẫu nhiên)</label>
                <div style="display:flex;gap:6px;">
                  <input type="text" id="arp-pwd" placeholder="VD: Mcnv@2026 (hoặc để trống tự tạo)" style="flex:1;">
                  <button type="button" class="btn ghost sm" onclick="document.getElementById('arp-pwd').value='Mcnv@'+(1000+Math.floor(Math.random()*9000))">🎲 Tự sinh</button>
                </div>
              </div>
              <div class="full">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;">
                  <input type="checkbox" id="arp-send-email" ${hasEmail ? "checked" : "disabled"} style="width:16px;height:16px;">
                  <span>📧 Tự động gửi mật khẩu mới về Email đăng ký ${hasEmail ? `(${esc(u.email)})` : "(tài khoản chưa có email)"}</span>
                </label>
              </div>
              <div class="full">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;">
                  <input type="checkbox" id="arp-req-change" checked style="width:16px;height:16px;">
                  <span>🔒 Yêu cầu thành viên đổi mật khẩu ở lần đăng nhập tiếp theo</span>
                </label>
              </div>
            </div>
            <div class="form-actions" style="margin-top:14px;">
              <button type="button" class="btn ghost" onclick="document.getElementById('modal-pp-dynamic')?.remove()">Hủy</button>
              <button type="submit" class="btn" id="arp-submit-btn">🔑 Xác nhận Reset mật khẩu</button>
            </div>
          </form>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
};

window.copyAdminResetText = async function (elId, okMsg) {
  const el = document.getElementById(elId);
  const txt = el ? (el.value || el.textContent || "") : "";
  if (!txt) return;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(txt);
    } else if (el && el.select) {
      el.select();
      document.execCommand("copy");
    }
    toast(okMsg || "Đã sao chép!");
  } catch (_) {
    if (el && el.select) {
      el.select();
      document.execCommand("copy");
      toast(okMsg || "Đã sao chép!");
    }
  }
};

window.submitAdminResetPassword = async function (e, userId) {
  e.preventDefault();
  const btn = document.getElementById("arp-submit-btn");
  if (btn) { btn.disabled = true; btn.textContent = "Đang xử lý..."; }
  try {
    const res = await api(`/api/users/${userId}/admin-reset-password`, {
      method: "POST",
      body: {
        new_password: val("arp-pwd").trim(),
        send_email: chk("arp-send-email"),
        require_change: chk("arp-req-change"),
      },
    });
    const bodyEl = document.getElementById("admin-reset-body");
    if (!bodyEl) return;
    const emailNotice = res.email_sent
      ? `<div style="background:#F0FDF4;border:1px solid #86EFAC;color:#166534;padding:8px 10px;border-radius:8px;font-size:12.5px;margin-bottom:10px;">✅ Đã gửi email mật khẩu mới tới <b>${esc(res.email)}</b>.</div>`
      : (res.email_error
          ? `<div style="background:#FFFBEB;border:1px solid #FCD34D;color:#92400E;padding:8px 10px;border-radius:8px;font-size:12.5px;margin-bottom:10px;">⚠️ Đã reset mật khẩu thành công nhưng gửi email chưa thành công (${esc(res.email_error)}). Vui lòng gửi qua Zalo bên dưới.</div>`
          : `<div style="background:#F8FAFC;border:1px solid #CBD5E1;color:#334155;padding:8px 10px;border-radius:8px;font-size:12.5px;margin-bottom:10px;">ℹ️ Đã reset mật khẩu thành công (không gửi email). Hãy copy tin nhắn bên dưới gửi qua Zalo cho thành viên.</div>`);
    bodyEl.innerHTML = `
      ${emailNotice}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:10px 12px;margin-bottom:10px;">
        <div>
          <div class="muted" style="font-size:11.5px;">Mật khẩu mới của <code>${esc(res.username)}</code></div>
          <div id="arp-new-pwd-txt" style="font-size:18px;font-weight:800;color:#1B5E20;letter-spacing:0.5px;">${esc(res.new_password)}</div>
        </div>
        <button type="button" class="btn ghost sm" onclick="copyAdminResetText('arp-new-pwd-txt','Đã copy mật khẩu mới!')">📋 Copy mật khẩu</button>
      </div>
      <div style="margin-bottom:10px;">
        <label class="fl">💬 Đoạn tin nhắn sẵn gửi qua Zalo cho thành viên</label>
        <textarea id="arp-zalo-msg" rows="6" readonly style="width:100%;font-family:inherit;font-size:13px;padding:8px 10px;border:1px solid #CBD5E1;border-radius:8px;background:#F8FAFC;">${esc(res.zalo_message)}</textarea>
      </div>
      <div class="form-actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn sm" onclick="copyAdminResetText('arp-zalo-msg','Đã copy đoạn tin nhắn Zalo!')">📋 Copy tin nhắn Zalo</button>
          ${res.zalo_url ? `<a class="btn ghost sm" style="border-color:#0068FF;color:#0068FF;" href="${esc(res.zalo_url)}" target="_blank" rel="noopener" onclick="copyAdminResetText('arp-zalo-msg','Đã copy tin nhắn — dán vào Zalo để gửi!')">💬 Mở Zalo (${esc(res.phone)})</a>` : ""}
        </div>
        <button type="button" class="btn ghost" onclick="document.getElementById('modal-pp-dynamic')?.remove()">Đóng</button>
      </div>`;
    toast(`Đã reset mật khẩu cho ${res.username}`);
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = "🔑 Xác nhận Reset mật khẩu"; }
    toast(err.message, true);
  }
};

window.uploadUserAvatarQuick = async function (userId, input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  try {
    const res = await fetch(`/api/users/${userId}/avatar`, {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Upload failed");
    const prev = document.getElementById("ud-av-prev");
    if (prev) prev.innerHTML = `<img src="${esc(data.avatar_url)}?t=${Date.now()}" style="width:100%;height:100%;object-fit:cover;">`;
    if (userId === me.id) {
      me.avatar_url = data.avatar_url;
      localStorage.setItem("mcnv_user", JSON.stringify(me));
      applyI18n();
    }
    toast(t("saved_ok"));
    await renderUsers();
  } catch (e) { toast(e.message, true); }
};

window.quickEditUserPhone = async function (userId) {
  const u = (S.users || []).find(x => x.id === userId);
  if (!u) return;
  const next = prompt(`Nhập số điện thoại mới cho ${u.full_name} (${u.username}):`, u.phone || "");
  if (next === null) return;
  try {
    await api(`/api/users/${userId}`, { method: "PUT", body: { phone: next.trim() } });
    toast(t("saved_ok"));
    await renderUsers();
    openUserDetail(userId);
  } catch (e) { toast(e.message, true); }
};

async function submitUser(e) {
  e.preventDefault();
  await once(e.target, async () => {
    const id = S.editUserId;
    const permData = collectUserPermPayload();
    const body = {
      full_name: val("u-fullname").trim(), email: val("u-email").trim(), phone: val("u-phone").trim(),
      address: $("u-address") ? val("u-address").trim() : "",
      role_code: val("u-role"), assigned_commune: val("u-scope"),
      allowed_blocks: permData.allowed_blocks,
      custom_permissions_json: permData.custom_permissions_json,
    };
    let targetId = id;
    if (id) {
      body.is_active = chk("u-active");
      if (val("u-password")) body.new_password = val("u-password");
      await api("/api/users/" + id, { method: "PUT", body });
    } else {
      const created = await api("/api/users", { method: "POST", body: { ...body, username: val("u-username").trim(), password: val("u-password") } });
      await renderUsers();
      const found = (S.users || []).find(x => x.username === created.username);
      if (found) targetId = found.id;
    }
    const avInput = $("u-avatar-file");
    if (targetId && avInput && avInput.files && avInput.files[0]) {
      const fd = new FormData();
      fd.append("file", avInput.files[0]);
      const up = await fetch(`/api/users/${targetId}/avatar`, { method: "POST", headers: { Authorization: "Bearer " + token }, body: fd });
      if (!up.ok) toast("Đã lưu tài khoản nhưng lỗi tải ảnh", true);
    }
    closeModal("modal-user"); toast(t("saved_ok"));
    await renderUsers();
  });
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

async function boot() {
  if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("/sw.js").catch(() => { });
  applyI18n();  // labels first: the unlock dialog can appear before any data arrives
  if (!token) {
    location.replace("/login");
    return;
  }
  try { await Offline.init(me.username); } catch (e) { /* private browsing: online only */ }
  try {
    try { me = await send("/api/auth/me"); }
    catch (e) {
      if (e.status === 401) {
        return logout(true);
      } else {
        if (!e.network) throw e;
        if (!await Offline.promptUnlock()) {
          $("v-dashboard").classList.add("on");
          $("v-dashboard").innerHTML = `<div class="empty">${esc(t("off_start_fail"))}</div>`;
          return;
        }
        Offline.setOffline(true);
        me = await api("/api/auth/me");
      }
    }
    if (!me || me.is_guest) return logout(true);
    localStorage.setItem("mcnv_user", JSON.stringify(me));
    PERMS = new Set(me.permissions || []);
    if (me.must_change_password) { applyI18n(); openForcedPasswordForm(); return; }
    S.meta = await api("/api/meta");
    S.modelGroups = S.meta.model_groups;
    if (can("manage_users") && !Offline.active()) S.roles = await api("/api/roles");
    await reloadData();
  } catch (e) { if (e.message !== "401") toast(e.message, true); return; }
  applyI18n();
  buildSelects();
  renderNav();
  if (typeof loadBlocksBar === "function") await loadBlocksBar();
  const want = location.hash.replace("#", "");
  await go(allowedViews().includes(want) ? want : "portal");
  if (Offline.ready()) Offline.sync();
  if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
    navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.update())).catch(() => {});
  }
  enhanceExcelTables();
  if (typeof renderMarketWidget === "function") renderMarketWidget();
}

// ---------------------------------------------------------------- Modern Excel quick filter + sort for all tables
function parseExcelSortVal(text) {
  const s = String(text || "").trim();
  const raw = s.replace(/[₫%\s]|VNĐ|VND|USD|\$/gi, "").trim();
  let norm = "";
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) norm = raw.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw)) norm = raw.replace(/,/g, "");
  else if (/^-?\d+,\d+$/.test(raw)) norm = raw.replace(",", ".");
  else if (/^-?\d+(\.\d+)?$/.test(raw)) norm = raw;
  if (norm !== "") return { num: parseFloat(norm), isNum: true };
  return { str: s.toLowerCase(), isNum: false };
}

function enhanceSingleTable(tbl) {
  if (!tbl) return;
  if (tbl.closest("#u-perm-matrix") || tbl.closest("#de-ind-box") || tbl.classList.contains("ftable")) return;
  const thead = tbl.tHead;
  const tbody = tbl.tBodies && tbl.tBodies[0];
  if (!thead || !tbody) return;
  const ths = [...thead.querySelectorAll("th")];
  if (!ths.length) return;

  // 1. Click-to-sort on every th (re-check whenever new/translated headers appear)
  ths.forEach((th) => {
    if (th.dataset.excelSortBound) return;
    const lbl = (th.textContent || "").trim();
    if (!lbl) return; // Wait until i18n or dynamic content populates the header
    if (lbl === "Thao tác" || lbl === "Actions" || th.dataset.i18n === "th_actions") {
      th.dataset.excelSortBound = "skip";
      return;
    }
    th.dataset.excelSortBound = "1";
    th.classList.add("excel-sort");
    th.title = getLang() === "vi" ? "Bấm để sắp xếp tăng / giảm" : "Click to sort ascending / descending";
    th.addEventListener("click", () => {
      const colIdx = th.cellIndex;
      if (colIdx < 0) return;
      const curDir = th.dataset.dir || "";
      const nextDir = curDir === "asc" ? "desc" : "asc";
      [...thead.querySelectorAll("th")].forEach(x => { if (x !== th) delete x.dataset.dir; });
      th.dataset.dir = nextDir;
      const rows = [...tbody.querySelectorAll("tr")];
      rows.sort((a, b) => {
        const ca = a.cells[colIdx] ? a.cells[colIdx].innerText : "";
        const cb = b.cells[colIdx] ? b.cells[colIdx].innerText : "";
        const va = parseExcelSortVal(ca);
        const vb = parseExcelSortVal(cb);
        let cmp = 0;
        if (va.isNum && vb.isNum) cmp = va.num - vb.num;
        else cmp = String(ca).localeCompare(String(cb), "vi", { numeric: true, sensitivity: "base" });
        return nextDir === "asc" ? cmp : -cmp;
      });
      rows.forEach(r => tbody.appendChild(r));
    });
  });

  if (tbl.dataset.excelBarReady === "1") {
    if (typeof tbl._ppAutoSizeCols === "function") tbl._ppAutoSizeCols();
    return;
  }
  tbl.dataset.excelBarReady = "1";

  // 2. Ensure table is wrapped in .tbl-wrap (for frozen sticky headers) and add quick filter bar
  let wrap = tbl.closest(".tbl-wrap");
  if (!wrap && tbl.parentNode) {
    wrap = document.createElement("div");
    wrap.className = "tbl-wrap";
    tbl.parentNode.insertBefore(wrap, tbl);
    wrap.appendChild(tbl);
  }
  const anchor = wrap || tbl;
  const slotId = tbl.getAttribute("data-excel-slot");
  const slotEl = slotId ? document.getElementById(slotId) : null;
  if (!slotEl && (!anchor.parentNode || anchor.previousElementSibling?.classList?.contains("excel-bar"))) return;
  const bar = slotEl || document.createElement("div");
  if (!slotEl) bar.className = "excel-bar";
  const countRows = () => {
    const all = [...tbody.querySelectorAll("tr")].filter(r => !r.querySelector("td.empty") && r.getAttribute("data-no-detail") !== "1");
    const vis = all.filter(r => r.style.display !== "none");
    return { total: all.length, vis: vis.length };
  };
  const vi = getLang() === "vi";
  const hideCnt = !!(slotEl && slotEl.getAttribute("data-hide-count") === "1");
  bar.innerHTML = `
    <input type="search" class="excel-search" placeholder="${vi ? "🔍 Lọc nhanh dữ liệu trong bảng..." : "🔍 Quick filter table..."}">
    <div class="excel-meta">
      <span class="excel-count"${hideCnt ? ' style="display:none"' : ""}></span>
      <button type="button" class="btn ghost sm excel-mob-toggle" title="${vi ? "Đổi chế độ Thẻ / Bảng" : "Switch Card / Table view"}">${vi ? "📊 Bảng" : "📊 Table"}</button>
      <button type="button" class="btn ghost sm excel-clear" style="display:none">${vi ? "↺ Xóa lọc" : "↺ Clear"}</button>
    </div>
  `;
  if (!slotEl) anchor.parentNode.insertBefore(bar, anchor);
  const inp = bar.querySelector(".excel-search");
  const cntEl = bar.querySelector(".excel-count");
  const clrBtn = bar.querySelector(".excel-clear");
  const mobBtn = bar.querySelector(".excel-mob-toggle");
  if (mobBtn) {
    const syncMobLbl = () => {
      const isCard = tbl.classList.contains("pp-mob-cards");
      mobBtn.textContent = isCard ? (vi ? "📊 Bảng 1 dòng" : "📊 1-line Table") : (vi ? "📱 Thẻ" : "📱 Cards");
    };
    syncMobLbl();
    mobBtn.addEventListener("click", () => {
      tbl.classList.toggle("pp-mob-cards");
      syncMobLbl();
      if (typeof tbl._ppAutoSizeCols === "function") tbl._ppAutoSizeCols();
    });
  }

  const applyFilter = () => {
    const q = fold(inp.value.trim());
    const rows = [...tbody.querySelectorAll("tr")];
    rows.forEach(r => {
      if (!q) { r.style.display = ""; return; }
      const txt = fold((r.innerText || r.textContent || "") + " " + (r.dataset.search || ""));
      r.style.display = txt.includes(q) ? "" : "none";
    });
    const { total, vis } = countRows();
    const isVi = getLang() === "vi";
    if (!hideCnt) {
      cntEl.textContent = q ? `${vis} / ${total} ${isVi ? "dòng" : "rows"}` : `${total} ${isVi ? "dòng" : "rows"}`;
    }
    clrBtn.style.display = q ? "" : "none";
    if (!slotEl) {
      bar.style.display = (!q && total <= 5) ? "none" : "";
    }
  };
  inp.addEventListener("input", applyFilter);
  clrBtn.addEventListener("click", () => { inp.value = ""; applyFilter(); });
  const autoAlignCols = () => {
    const numRe = /^-?[\d.,]+(\s*(%|₫|VNĐ|VND|USD|\$|L|ha|m²))?$/i;
    const hdrs = [...thead.querySelectorAll("th")].map(x => (x.textContent || "").trim());
    [...tbody.querySelectorAll("tr")].forEach(r => {
      [...r.cells].forEach((td, idx) => {
        if (hdrs[idx] && !td.dataset.lbl) td.dataset.lbl = hdrs[idx];
        if (td.querySelector("button, .btn, a.btn")) td.classList.add("pp-mob-act");
        if (td.classList.contains("num") || td.classList.contains("ctr")) return;
        const txt = (td.innerText || td.textContent || "").trim();
        if (txt && numRe.test(txt)) td.classList.add("num");
      });
      const isEmptyRow = !r.cells.length || r.querySelector("td.empty") || r.getAttribute("data-no-detail") === "1" || (r.cells.length === 1 && r.cells[0].colSpan > 1);
      if (!isEmptyRow && !r.getAttribute("onclick") && !r.dataset.detailBound) {
        r.dataset.detailBound = "1";
        r.classList.add("clickable");
        r.title = getLang() === "vi" ? "Bấm vào dòng để xem chi tiết" : "Click row to view details";
        r.addEventListener("click", (ev) => {
          if (ev.target.closest("a, button, input, select, textarea")) return;
          openTableRowDetail(tbl, r);
        });
      }
    });
  };
  let _ppSizingCols = false;
  const _COL_CLASSES = ["pp-col-tight", "pp-col-act", "pp-col-short", "pp-col-wrap-md", "pp-col-wrap-lg"];
  const autoSizeCols = () => {
    if (_ppSizingCols) return;
    _ppSizingCols = true;
    try {
      const thList = [...thead.querySelectorAll("th")];
      if (!thList.length) return;
      const hasSpanHdr = thList.some(th => (th.colSpan || 1) > 1 || (th.rowSpan || 1) > 1);
      const isMobCard = window.innerWidth <= 768 && tbl.classList.contains("pp-mob-cards");
      const oldCg = tbl.querySelector("colgroup.pp-smart-cg");
      if (isMobCard) {
        if (oldCg) oldCg.remove();
        tbl.style.width = "";
        tbl.style.tableLayout = "";
        return;
      }

      const dataRows = [...tbody.querySelectorAll("tr")].filter(r =>
        r.cells.length >= thList.length &&
        !r.querySelector("td.empty") &&
        r.getAttribute("data-no-detail") !== "1"
      );
      const hideFunding = typeof window.ppShowFunding === "function" && !window.ppShowFunding();
      const colMeta = [];
      let visCols = 0;

      thList.forEach((th, idx) => {
        th.classList.remove(..._COL_CLASSES);
        dataRows.forEach(r => { if (r.cells[idx]) r.cells[idx].classList.remove(..._COL_CLASSES); });
        const isHidden = (hideFunding && th.classList.contains("pp-funding-only")) ||
          th.style.display === "none" ||
          (th.offsetParent === null && getComputedStyle(th).display === "none");
        if (isHidden) {
          colMeta.push({ idx, hidden: true });
          return;
        }
        visCols++;

        const hdrTxt = (th.textContent || "").replace(/[↑↓⇅▲▼]/g, "").trim();
        const hdrLen = hdrTxt.length;
        const hdrLongestWord = hdrTxt.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
        const isActHdr = /^(thao tác|actions|hồ sơ gốc|chi tiết|)$/i.test(hdrTxt) ||
          th.dataset.i18n === "common_actions" || th.dataset.i18n === "th_actions";
        const isNumCol = th.classList.contains("num");
        const isCtrCol = th.classList.contains("ctr");

        let maxLen = 0;
        let hasBtn = false;
        let maxBtnCount = 0;
        let maxBtnTxtLen = 0;
        let hasBadge = false;
        let maxBadgeCount = 0;
        let hasImg = false;
        let hasFlex = false;
        let hasProg = false;
        let hasInput = false;
        let hasNonBtnText = false;
        let numCount = 0;
        let ctrCount = 0;
        let nonEmpty = 0;
        const lens = [];

        dataRows.forEach(r => {
          const td = r.cells[idx];
          if (!td) return;
          if (td.querySelector("input, select, textarea")) hasInput = true;
          const btns = td.querySelectorAll("button, .btn, a.btn");
          let btLen = 0;
          if (btns.length) {
            hasBtn = true;
            if (btns.length > maxBtnCount) maxBtnCount = btns.length;
            btns.forEach(b => { btLen += (b.innerText || b.textContent || "").trim().length; });
            if (btLen > maxBtnTxtLen) maxBtnTxtLen = btLen;
          }
          const badges = td.querySelectorAll(".badge, .chip, .pp-alt-badge");
          if (badges.length) {
            hasBadge = true;
            if (badges.length > maxBadgeCount) maxBadgeCount = badges.length;
          }
          if (td.querySelector("img")) hasImg = true;
          if (td.querySelector("div[style*='display:flex'], a[href^='tel:']")) hasFlex = true;
          if (td.querySelector(".bar, .prog, .prog-bar")) hasProg = true;
          if (td.classList.contains("num")) numCount++;
          if (td.classList.contains("ctr")) ctrCount++;
          const txt = (td.innerText || td.textContent || "").replace(/\s+/g, " ").trim();
          const len = txt.length;
          if (len - btLen > 4) hasNonBtnText = true;
          if (len > 0) {
            nonEmpty++;
            lens.push(len);
            if (len > maxLen) maxLen = len;
          }
        });

        lens.sort((a, b) => a - b);
        const p75Len = lens.length ? lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.75))] : 0;
        const p90Len = lens.length ? lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.90))] : 0;
        const majorityNum = isNumCol || (nonEmpty > 0 && numCount >= nonEmpty * 0.7);
        const majorityCtr = isCtrCol || (nonEmpty > 0 && ctrCount >= nonEmpty * 0.7);

        let colCls = "";
        if (hasInput) {
          colCls = "";
        } else if (isActHdr || (hasBtn && !hasNonBtnText && !hasFlex && !hasImg && maxLen <= 28)) {
          colCls = "pp-col-act";
        } else if (hasProg) {
          colCls = "pp-col-tight";
        } else if ((majorityNum || majorityCtr || maxLen <= 16) && !hasBtn && !hasFlex) {
          colCls = "pp-col-tight";
        } else if (maxLen <= 34 || hasFlex) {
          colCls = "pp-col-short";
        } else if (maxLen <= 78 && p75Len <= 68) {
          colCls = "pp-col-wrap-md";
        } else {
          colCls = "pp-col-wrap-lg";
        }

        if (colCls) {
          th.classList.add(colCls);
          dataRows.forEach(r => {
            const td = r.cells[idx];
            if (!td) return;
            td.classList.add(colCls);
            if (colCls === "pp-col-wrap-md" || colCls === "pp-col-wrap-lg") {
              const txt = (td.innerText || td.textContent || "").replace(/\s+/g, " ").trim();
              if (txt.length > 48 && !td.getAttribute("title")) td.setAttribute("title", txt);
              if (colCls === "pp-col-wrap-lg" && txt.length > 95 &&
                  !td.querySelector("button, a, input, select, textarea, img, .prog, .prog-bar, .pp-cell-clamp")) {
                const wrapDiv = document.createElement("div");
                wrapDiv.className = "pp-cell-clamp";
                while (td.firstChild) wrapDiv.appendChild(td.firstChild);
                td.appendChild(wrapDiv);
              }
            }
          });
        }

        colMeta.push({
          idx, hidden: false, colCls, hdrLen, hdrLongestWord,
          maxLen, p75Len, p90Len, hasBtn, maxBtnCount, maxBtnTxtLen,
          hasBadge, maxBadgeCount, hasImg, hasFlex, hasProg, hasInput,
        });
      });

      const dense = visCols >= 8;
      tbl.classList.add("pp-tbl-smart");
      tbl.classList.toggle("pp-tbl-dense", dense);

      // Compute smart proportional widths based on actual container width & content length (FC-0113)
      const wrapEl = tbl.closest(".tbl-wrap");
      const wrapW = wrapEl ? Math.floor(wrapEl.clientWidth - 2) : 0;
      if (hasSpanHdr || tbl.classList.contains("users-tbl") || wrapW <= 0 || !visCols) {
        if (oldCg) oldCg.remove();
        tbl.style.width = "";
        tbl.style.tableLayout = "";
        return;
      }

      const chW = dense ? 7.2 : 7.9;
      const padX = dense ? 18 : 26;
      const sortPad = 20;
      const visMeta = colMeta.filter(m => !m.hidden);

      visMeta.forEach(m => {
        const hdrSinglePx = Math.round(m.hdrLen * (dense ? 6.8 : 7.4) + padX + sortPad);
        const hdrWrapMinPx = Math.max(54, Math.round(m.hdrLongestWord * (dense ? 7.0 : 7.6) + padX + sortPad));
        const badgeBonus = m.hasBadge ? (18 * Math.max(1, m.maxBadgeCount)) : 0;
        const flexBonus = (m.hasFlex || m.hasImg ? 38 : 0) + (m.hasBtn && m.colCls !== "pp-col-act" ? m.maxBtnCount * 24 : 0);
        const estP90Px = Math.round(m.p90Len * chW + padX + badgeBonus + flexBonus);
        const estMaxPx = Math.round(m.maxLen * chW + padX + badgeBonus + flexBonus);

        if (m.hasInput) {
          m.minPx = 110; m.idealPx = 160; m.maxPx = 260;
        } else if (m.colCls === "pp-col-act") {
          const actPx = Math.max(76, Math.round(m.maxBtnCount * 30 + m.maxBtnTxtLen * 6.8 + 20));
          m.minPx = Math.min(185, Math.max(actPx, estMaxPx));
          m.idealPx = Math.min(200, m.minPx + 8);
          m.maxPx = Math.min(215, m.minPx + 16);
        } else if (m.hasProg) {
          m.minPx = 114; m.idealPx = 132; m.maxPx = 165;
        } else if (m.colCls === "pp-col-tight") {
          const base = Math.max(56, Math.min(165, Math.max(estMaxPx, hdrWrapMinPx)));
          m.minPx = Math.min(dense ? 128 : 155, base);
          m.idealPx = Math.max(m.minPx, Math.min(175, Math.max(estMaxPx, hdrSinglePx)));
          m.maxPx = Math.round(m.idealPx * 1.25);
        } else if (m.colCls === "pp-col-short") {
          m.minPx = m.hasFlex
            ? Math.max(175, Math.min(215, estMaxPx))
            : dense
              ? Math.max(92, Math.min(148, Math.max(estP90Px, hdrWrapMinPx)))
              : Math.max(115, Math.min(195, Math.max(estMaxPx, hdrWrapMinPx)));
          m.idealPx = Math.max(m.minPx, Math.min(240, Math.max(estMaxPx, hdrSinglePx)));
          m.maxPx = Math.round(m.idealPx * 1.25);
        } else if (m.colCls === "pp-col-wrap-md") {
          m.minPx = dense ? 155 : 195;
          m.idealPx = Math.max(m.minPx, Math.min(540, Math.max(estP90Px + 14, estMaxPx)));
          m.maxPx = Math.max(m.idealPx + 120, 620);
        } else {
          // pp-col-wrap-lg (long descriptions / outlier 199+ chars)
          m.minPx = dense ? 175 : 220;
          const refChars = Math.max(m.p90Len, Math.min(m.maxLen, Math.round(m.p75Len * 1.5 + 16)));
          m.idealPx = Math.max(m.minPx, Math.min(460, Math.round(refChars * chW + padX + 16)));
          m.maxPx = Math.max(m.idealPx + 140, 580);
        }
      });

      const sumMin = visMeta.reduce((s, m) => s + m.minPx, 0);
      const sumIdeal = visMeta.reduce((s, m) => s + m.idealPx, 0);
      let finalTotal = 0;

      if (wrapW <= sumMin) {
        visMeta.forEach(m => { m.finalPx = m.minPx; });
        finalTotal = sumMin;
      } else if (wrapW <= sumIdeal) {
        const extra = wrapW - sumMin;
        const growSum = visMeta.reduce((s, m) => s + Math.max(0, m.idealPx - m.minPx), 0) || 1;
        visMeta.forEach(m => {
          const share = Math.max(0, m.idealPx - m.minPx) / growSum;
          m.finalPx = Math.round(m.minPx + extra * share);
        });
        finalTotal = wrapW;
      } else {
        // Plenty of horizontal room (e.g. 1920px wide screen): give every col its idealPx first,
        // then distribute leftover width ONLY toward headroom (maxPx - idealPx), prioritizing wrap cols!
        let rem = wrapW - sumIdeal;
        visMeta.forEach(m => { m.finalPx = m.idealPx; });
        const headSum = visMeta.reduce((s, m) => s + Math.max(0, m.maxPx - m.idealPx), 0);
        if (rem > 0 && headSum > 0) {
          const alloc = Math.min(rem, headSum);
          visMeta.forEach(m => {
            const hr = Math.max(0, m.maxPx - m.idealPx);
            const add = Math.round(alloc * (hr / headSum));
            m.finalPx += add;
          });
          rem = wrapW - visMeta.reduce((s, m) => s + m.finalPx, 0);
        }
        if (rem > 0) {
          // Any remaining space on ultra-wide monitors: distribute gently across non-action cols weighted by finalPx
          const flexCols = visMeta.filter(m => m.colCls !== "pp-col-act");
          const pool = flexCols.length ? flexCols : visMeta;
          const wSum = pool.reduce((s, m) => s + m.finalPx, 0) || 1;
          pool.forEach(m => { m.finalPx += Math.round(rem * (m.finalPx / wSum)); });
        }
        finalTotal = wrapW;
      }

      // Reconcile rounding difference on the widest wrap/text column so total === finalTotal cleanly
      const diff = finalTotal - visMeta.reduce((s, m) => s + m.finalPx, 0);
      if (diff !== 0 && visMeta.length) {
        const target = visMeta.slice().sort((a, b) => b.finalPx - a.finalPx)[0];
        target.finalPx = Math.max(target.minPx, target.finalPx + diff);
      }

      let cg = oldCg;
      if (!cg) {
        cg = document.createElement("colgroup");
        cg.className = "pp-smart-cg";
        tbl.insertBefore(cg, tbl.firstChild);
      }
      cg.innerHTML = colMeta.map(m => m.hidden
        ? `<col style="display:none;">`
        : `<col style="width:${m.finalPx}px;">`
      ).join("");
      tbl.style.tableLayout = "fixed";
      tbl.style.width = `${finalTotal}px`;
    } finally {
      _ppSizingCols = false;
    }
  };
  tbl._ppAutoSizeCols = autoSizeCols;

  // Recalculate column widths automatically when container width changes (tab switch / window resize)
  if (wrap && typeof ResizeObserver !== "undefined" && !wrap.dataset.ppResizeBound) {
    wrap.dataset.ppResizeBound = "1";
    let _rsTimer = null;
    let _lastW = 0;
    new ResizeObserver(() => {
      const curW = Math.floor(wrap.clientWidth);
      if (curW <= 0 || Math.abs(curW - _lastW) < 4) return;
      _lastW = curW;
      clearTimeout(_rsTimer);
      _rsTimer = setTimeout(() => {
        if (typeof tbl._ppAutoSizeCols === "function") tbl._ppAutoSizeCols();
      }, 90);
    }).observe(wrap);
  }

  // Update count, alignment & smart column widths when tbody rows change dynamically
  new MutationObserver(() => { autoAlignCols(); autoSizeCols(); applyFilter(); }).observe(tbody, { childList: true });
  autoAlignCols();
  autoSizeCols();
  applyFilter();
}

function openTableRowDetail(tbl, tr) {
  if (!tbl || !tr) return;
  const old = document.getElementById("modal-tbl-detail");
  if (old) old.remove();
  const vi = getLang() === "vi";
  const thead = tbl.tHead;
  const tbody = tbl.tBodies && tbl.tBodies[0];
  const hdrs = thead ? [...thead.querySelectorAll("th")].map(x => (x.textContent || "").replace(/[↑↓⇅]/g, "").trim()) : [];
  const visRows = tbody ? [...tbody.querySelectorAll("tr")].filter(r => r.style.display !== "none" && r.getAttribute("data-no-detail") !== "1" && !r.querySelector("td.empty") && !(r.cells.length === 1 && r.cells[0].colSpan > 1)) : [tr];
  const rowIdx = visRows.indexOf(tr);

  const fields = [];
  const rowActions = [];
  const seenActionKeys = new Set();
  let rowImgSrc = "";
  const isDangerAction = (el, txt) => {
    const low = (txt || "").toLowerCase();
    const title = (el.getAttribute("title") || "").toLowerCase();
    const oc = (el.getAttribute("onclick") || "").toLowerCase();
    return el.classList.contains("danger") || /🗑️|\bxóa\b|\bdel\b|\bdelete\b/.test(low) || /xóa|delete/.test(title) || /delete\w*\(/.test(oc);
  };

  [...tr.cells].forEach((td, idx) => {
    const label = hdrs[idx] || td.dataset.lbl || `#${idx + 1}`;
    const img = td.querySelector("img[src]");
    if (img && !rowImgSrc) rowImgSrc = img.getAttribute("src") || "";

    // Collect real external/download links and interactive onclick links/buttons (excluding delete)
    td.querySelectorAll("a[href], a[onclick], button[onclick]").forEach(el => {
      const txt = (el.textContent || el.getAttribute("title") || "").trim();
      if (!txt || isDangerAction(el, txt)) return;
      const href = el.getAttribute("href") || "";
      const hasJsHref = !href || href === "#" || href.trim().toLowerCase().startsWith("javascript:");
      const hasOnclick = !!el.getAttribute("onclick");
      if (hasJsHref && !hasOnclick) return;
      const key = `${txt}|${href}|${el.getAttribute("onclick") || ""}`;
      if (seenActionKeys.has(key)) return;
      seenActionKeys.add(key);
      const isPrimary = el.tagName === "A" || txt.includes("→") || txt.includes("Chi tiết") || txt.includes("PDF") || txt.includes("Xem") || txt.includes("Thành viên");
      rowActions.push({
        type: (!hasJsHref && !hasOnclick) ? "link" : "trigger",
        href,
        target: el.getAttribute("target") || "",
        text: txt,
        el,
        primary: isPrimary,
      });
    });

    if (label === "Thao tác" || label === "Actions" || !label) return;
    const clone = td.cloneNode(true);
    clone.querySelectorAll("button, .btn, .row-detail-only, .row-detail-ignore, a[href^='javascript:'], input, select").forEach(n => n.remove());
    const valText = (clone.innerText || clone.textContent || "").replace(/\s+\n/g, "\n").trim();
    if (!valText && td.querySelector("button, .btn")) return;
    fields.push({ label, valText: valText || "—", isNum: td.classList.contains("num") });
  });

  // Fallback: if no explicit link/button action was found, promote primary clickable drill-down text (e.g. openProfileByChaId / openPlanDetailModal)
  if (!rowActions.length) {
    tr.querySelectorAll(".clickable[onclick]").forEach(el => {
      const oc = el.getAttribute("onclick") || "";
      if (!oc || /selectPropoorBlock|openBlockCommune/.test(oc)) return;
      const txt = (el.textContent || "").trim();
      if (!txt) return;
      const key = `click|${oc}`;
      if (seenActionKeys.has(key)) return;
      seenActionKeys.add(key);
      rowActions.push({
        type: "trigger",
        text: `🔍 ${vi ? "Mở" : "Open"} ${txt}`,
        el,
        primary: true,
      });
    });
  }

  const modal = document.createElement("div");
  modal.className = "modal-backdrop on";
  modal.id = "modal-tbl-detail";
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  modal.innerHTML = `
    <div class="modal-box" style="max-width:660px;max-height:90vh;overflow-y:auto;">
      <div class="modal-head">
        <h3>🔍 ${vi ? "Chi tiết Bản ghi" : "Record Details"}${rowIdx >= 0 ? ` (${rowIdx + 1} / ${visRows.length})` : ""}</h3>
        <button type="button" class="x-btn" onclick="document.getElementById('modal-tbl-detail')?.remove()">✕</button>
      </div>
      ${rowImgSrc ? `<div style="margin-bottom:10px;text-align:center;"><img src="${esc(rowImgSrc)}" alt="" style="max-height:140px;border-radius:8px;border:1px solid #CBD5E1;object-fit:cover;"></div>` : ""}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin-bottom:14px;">
        ${fields.map(f => `
          <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:8px 10px;">
            <div style="font-size:11.5px;font-weight:700;color:#64748B;margin-bottom:3px;">${esc(f.label)}</div>
            <div style="font-size:13.5px;font-weight:${f.isNum ? "700" : "500"};color:${f.isNum ? "#107C41" : "#0F172A"};word-break:break-word;white-space:pre-wrap;">${esc(f.valText)}</div>
          </div>`).join("")}
      </div>
      <div class="form-actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn ghost sm" ${rowIdx <= 0 ? "disabled" : ""} id="tbl-det-prev">← ${vi ? "Trước" : "Prev"}</button>
          <button type="button" class="btn ghost sm" ${rowIdx < 0 || rowIdx >= visRows.length - 1 ? "disabled" : ""} id="tbl-det-next">${vi ? "Tiếp" : "Next"} →</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;" id="tbl-det-actions">
          ${rowActions.map((a, ai) => a.type === "link"
            ? `<a class="btn ${a.primary ? "" : "ghost "}sm" href="${esc(a.href)}" ${a.target ? `target="${esc(a.target)}"` : ""}>${esc(a.text)}</a>`
            : `<button type="button" class="btn ${a.primary ? "" : "ghost "}sm" data-row-act="${ai}">${esc(a.text)}</button>`
          ).join("")}
          <button type="button" class="btn ghost" onclick="document.getElementById('modal-tbl-detail')?.remove()">${vi ? "Đóng" : "Close"}</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll("button[data-row-act]").forEach(btn => {
    const act = rowActions[Number(btn.getAttribute("data-row-act"))];
    if (act && act.el) {
      btn.onclick = () => {
        modal.remove();
        act.el.click();
      };
    }
  });
  const prevBtn = document.getElementById("tbl-det-prev");
  const nextBtn = document.getElementById("tbl-det-next");
  if (prevBtn && rowIdx > 0) prevBtn.onclick = () => openTableRowDetail(tbl, visRows[rowIdx - 1]);
  if (nextBtn && rowIdx >= 0 && rowIdx < visRows.length - 1) nextBtn.onclick = () => openTableRowDetail(tbl, visRows[rowIdx + 1]);
}

let _excelTimer = null;
function enhanceExcelTables() {
  clearTimeout(_excelTimer);
  _excelTimer = setTimeout(() => {
    document.querySelectorAll("table").forEach(enhanceSingleTable);
  }, 250);
}
const _EXCEL_OBS_IGNORE = ".pp-clock, .pp-live-clock, .ops-ticker, #pp-bottom-ticker, #toast, #toasts, .leaflet-pane, #pp-ai-drawer, .ai-drawer";
new MutationObserver(mutations => {
  for (const m of mutations) {
    const el = m.target && m.target.nodeType === 1 ? m.target : (m.target && m.target.parentElement);
    if (el && typeof el.closest === "function" && el.closest(_EXCEL_OBS_IGNORE)) continue;
    enhanceExcelTables();
    break;
  }
}).observe(document.documentElement, { childList: true, subtree: true });

// ---------------------------------------------------------------- Parent-Child Household CRUD & Print Helpers
function _hhProdKindLabel(k) {
  if (k === "training") return "Tập huấn kỹ thuật";
  if (k === "fixed_asset") return "Tài sản & Vật tư hộ";
  return "Nhật ký hoạt động hộ";
}

function openHhChildProdModal(hhId, logKind, editId) {
  const item = editId ? ((window._profileRelById && window._profileRelById.prod[editId]) || {}) : {};
  const kind = item.log_kind || logKind || "production";
  const today = new Date().toISOString().slice(0, 10);
  const title = (editId ? "✏️ Sửa " : "+ Thêm ") + _hhProdKindLabel(kind);
  const html = `<div class="modal-backdrop on" id="modal-hh-child">
    <div class="modal-box" style="max-width:540px;">
      <div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="x-btn" onclick="document.getElementById('modal-hh-child')?.remove()">✕</button></div>
      <form onsubmit="submitHhChildProdForm(event, ${hhId}, '${esc(kind)}', ${editId || "null"})">
        <div class="form-grid">
          <div><label class="fl">Ngày ghi nhận *</label><input type="date" id="hhc-date" value="${esc(item.log_date || today)}" required></div>
          <div><label class="fl">Trạng thái / Kết quả</label><input id="hhc-status" value="${esc(item.status || (kind === "training" ? "Đã tham gia" : "Tốt"))}"></div>
          <div class="full"><label class="fl">${kind === "training" ? "Nội dung / Lớp tập huấn *" : kind === "fixed_asset" ? "Tên tài sản / Chuồng trại / Con giống *" : "Nội dung hoạt động / Diễn biến *"}</label>
            <input id="hhc-name" value="${esc(item.item_name || "")}" required></div>
          <div><label class="fl">Số lượng</label><input type="number" step="0.1" id="hhc-qty" value="${item.quantity ?? 1}"></div>
          <div><label class="fl">Đơn vị tính</label><input id="hhc-unit" value="${esc(item.unit || (kind === "training" ? "Buổi" : "Cái"))}"></div>
          <div class="full"><label class="fl">Giá trị ước tính (VNĐ)</label><input type="number" id="hhc-val" value="${item.value_vnd ?? 0}"></div>
          <div class="full"><label class="fl">Ghi chú chi tiết</label><textarea id="hhc-notes" rows="2">${esc(item.notes || "")}</textarea></div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn ghost" onclick="document.getElementById('modal-hh-child')?.remove()">${esc(t("common_cancel"))}</button>
          <button type="submit" class="btn">${esc(t("common_save"))}</button>
        </div>
      </form>
    </div></div>`;
  document.getElementById("modal-hh-child")?.remove();
  document.body.insertAdjacentHTML("beforeend", html);
}

async function submitHhChildProdForm(e, hhId, logKind, editId) {
  e.preventDefault();
  const body = {
    scope_type: "HO",
    household_id: hhId,
    log_date: val("hhc-date"),
    log_kind: logKind,
    item_name: val("hhc-name").trim(),
    quantity: Number(val("hhc-qty") || 0),
    unit: val("hhc-unit").trim(),
    value_vnd: Number(val("hhc-val") || 0),
    status: val("hhc-status").trim() || "Tốt",
    notes: val("hhc-notes").trim(),
  };
  try {
    if (editId) await api(`/api/operations/production/${editId}`, { method: "PUT", body });
    else await api("/api/operations/production", { method: "POST", body });
    document.getElementById("modal-hh-child")?.remove();
    toast(t("saved_ok"));
    await openProfile(hhId);
  } catch (err) { toast(err.message, true); }
}

function openHhChildProdDetail(hhId, itemId) {
  const x = (window._profileRelById && window._profileRelById.prod[itemId]) || null;
  if (!x) return;
  const editable = can("edit");
  const html = `<div class="modal-backdrop on" id="modal-hh-child">
    <div class="modal-box" style="max-width:520px;">
      <div class="modal-head"><h3>🔍 Chi tiết ${_hhProdKindLabel(x.log_kind)}</h3><button type="button" class="x-btn" onclick="document.getElementById('modal-hh-child')?.remove()">✕</button></div>
      <dl class="kv" style="margin-bottom:12px;">
        <dt>Ngày</dt><dd>${esc(x.log_date)}</dd>
        <dt>Nội dung</dt><dd><b>${esc(x.item_name)}</b></dd>
        <dt>Số lượng</dt><dd>${x.quantity} ${esc(x.unit)}</dd>
        <dt>Giá trị</dt><dd><b>${num(x.value_vnd)} đ</b></dd>
        <dt>Trạng thái</dt><dd><span class="badge">${esc(x.status)}</span></dd>
        <dt>Ghi chú</dt><dd>${esc(x.notes || "—")}</dd>
      </dl>
      <div class="form-actions" style="justify-content:space-between;">
        <div>
          ${editable ? `<button type="button" class="btn sm" onclick="openHhChildProdModal(${hhId},'${escJs(x.log_kind)}',${x.id})">✏️ Sửa</button>` : ""}
          ${can("delete") ? `<button type="button" class="btn danger sm" onclick="deleteHhChildProd(${hhId},${x.id})">🗑️ Xóa</button>` : ""}
        </div>
        <button type="button" class="btn ghost" onclick="document.getElementById('modal-hh-child')?.remove()">Đóng</button>
      </div>
    </div></div>`;
  document.getElementById("modal-hh-child")?.remove();
  document.body.insertAdjacentHTML("beforeend", html);
}

async function deleteHhChildProd(hhId, itemId) {
  if (!confirm("Xóa bản ghi này?")) return;
  try {
    await api(`/api/operations/production/${itemId}`, { method: "DELETE" });
    document.getElementById("modal-hh-child")?.remove();
    toast("Đã xóa");
    await openProfile(hhId);
  } catch (err) { toast(err.message, true); }
}

function openHhChildFinModal(hhId, editId) {
  const f = editId ? ((window._profileRelById && window._profileRelById.fin[editId]) || {}) : {};
  const today = new Date().toISOString().slice(0, 10);
  const html = `<div class="modal-backdrop on" id="modal-hh-child">
    <div class="modal-box" style="max-width:540px;">
      <div class="modal-head"><h3>${editId ? "✏️ Sửa Thu / Chi Hộ" : "+ Ghi Thu / Chi Tài chính Hộ"}</h3><button type="button" class="x-btn" onclick="document.getElementById('modal-hh-child')?.remove()">✕</button></div>
      <form onsubmit="submitHhChildFinForm(event, ${hhId}, ${editId || "null"})">
        <div class="form-grid">
          <div><label class="fl">Ngày giao dịch *</label><input type="date" id="hhf-date" value="${esc(f.entry_date || today)}" required></div>
          <div><label class="fl">Loại *</label><select id="hhf-dir">
            <option value="in" ${f.direction === "in" ? "selected" : ""}>Thu (Nhận hỗ trợ / Bán SP)</option>
            <option value="out" ${!f.direction || f.direction === "out" ? "selected" : ""}>Chi (Mua giống / Thức ăn / Thuốc)</option>
          </select></div>
          <div><label class="fl">Nguồn vốn</label><select id="hhf-src">
            <option value="project" ${f.source_type === "project" ? "selected" : ""}>Ngân sách Dự án MCNV</option>
            <option value="family" ${!f.source_type || f.source_type === "family" ? "selected" : ""}>Vốn hộ gia đình</option>
          </select></div>
          <div><label class="fl">Số tiền (VNĐ) *</label><input type="number" id="hhf-amt" value="${f.amount_vnd ?? 0}" required></div>
          <div class="full"><label class="fl">Hạng mục Thu / Chi *</label><input id="hhf-cat" value="${esc(f.category || "")}" required></div>
          <div class="full"><label class="fl">Ghi chú</label><textarea id="hhf-note" rows="2">${esc(f.note || "")}</textarea></div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn ghost" onclick="document.getElementById('modal-hh-child')?.remove()">${esc(t("common_cancel"))}</button>
          <button type="submit" class="btn">${esc(t("common_save"))}</button>
        </div>
      </form>
    </div></div>`;
  document.getElementById("modal-hh-child")?.remove();
  document.body.insertAdjacentHTML("beforeend", html);
}

async function submitHhChildFinForm(e, hhId, editId) {
  e.preventDefault();
  const body = {
    scope_type: "HO",
    household_id: hhId,
    entry_date: val("hhf-date"),
    direction: val("hhf-dir"),
    source_type: val("hhf-src"),
    category: val("hhf-cat").trim(),
    amount_vnd: Number(val("hhf-amt") || 0),
    note: val("hhf-note").trim(),
  };
  try {
    if (editId) await api(`/api/operations/finances/${editId}`, { method: "PUT", body });
    else await api("/api/operations/finances", { method: "POST", body });
    document.getElementById("modal-hh-child")?.remove();
    toast(t("saved_ok"));
    await openProfile(hhId);
  } catch (err) { toast(err.message, true); }
}

function openHhChildFinDetail(hhId, finId) {
  const f = (window._profileRelById && window._profileRelById.fin[finId]) || null;
  if (!f) return;
  const editable = can("edit");
  const html = `<div class="modal-backdrop on" id="modal-hh-child">
    <div class="modal-box" style="max-width:500px;">
      <div class="modal-head"><h3>🔍 Chi tiết Giao dịch Tài chính</h3><button type="button" class="x-btn" onclick="document.getElementById('modal-hh-child')?.remove()">✕</button></div>
      <dl class="kv" style="margin-bottom:12px;">
        <dt>Ngày</dt><dd>${esc(f.entry_date)}</dd>
        <dt>Loại</dt><dd>${f.direction === "in" ? "Thu" : "Chi"} (${esc(f.source_type)})</dd>
        <dt>Hạng mục</dt><dd><b>${esc(f.category)}</b></dd>
        <dt>Số tiền</dt><dd><b>${num(f.amount_vnd)} đ</b></dd>
        <dt>Ghi chú</dt><dd>${esc(f.note || "—")}</dd>
      </dl>
      <div class="form-actions" style="justify-content:space-between;">
        <div>
          ${editable ? `<button type="button" class="btn sm" onclick="openHhChildFinModal(${hhId},${f.id})">✏️ Sửa</button>` : ""}
          ${can("delete") ? `<button type="button" class="btn danger sm" onclick="deleteHhChildFin(${hhId},${f.id})">🗑️ Xóa</button>` : ""}
        </div>
        <button type="button" class="btn ghost" onclick="document.getElementById('modal-hh-child')?.remove()">Đóng</button>
      </div>
    </div></div>`;
  document.getElementById("modal-hh-child")?.remove();
  document.body.insertAdjacentHTML("beforeend", html);
}

async function deleteHhChildFin(hhId, finId) {
  if (!confirm("Xóa giao dịch tài chính này?")) return;
  try {
    await api(`/api/operations/finances/${finId}`, { method: "DELETE" });
    document.getElementById("modal-hh-child")?.remove();
    toast("Đã xóa");
    await openProfile(hhId);
  } catch (err) { toast(err.message, true); }
}

function printHouseholdSummaryPdf() {
  const d = S.profileDetail;
  const rel = window._profileRelations || {};
  const plans = Object.values(window._profileLinkedPlans || {});
  if (!d) return;
  const w = window.open("", "_blank");
  if (!w) return;
  const showFundPrint = window.ppShowFunding();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.smart_id)}</title>
    <style>body{font-family:Arial,sans-serif;padding:20px;font-size:12.5px;color:#0F172A;}h2,h3{color:#1B5E20;margin:12px 0 6px;}table{width:100%;border-collapse:collapse;margin-bottom:10px;}th,td{border:1px solid #CBD5E1;padding:5px 7px;text-align:left;}th{background:#F1F5F9;}</style>
    </head><body>
    <h2>HỒ SƠ TỔNG HỢP THÀNH VIÊN: ${esc(d.smart_id)} — ${esc(d.beneficiary_woman_name || d.head_name)}</h2>
    <p><b>Chủ hộ:</b> ${esc(d.head_name)} | <b>Thôn/Xã:</b> ${esc(nm(d, "village"))}, ${esc(nm(d, "commune"))} | <b>Mô hình:</b> ${esc(d.model_type)}${showFundPrint ? ` | <b>MCNV hỗ trợ:</b> ${num(d.support_amount_vnd)} đ` : ""}</p>
    <h3>1. Kế hoạch Sản xuất (${plans.length})</h3>
    ${plans.length ? (showFundPrint
      ? `<table><thead><tr><th>Loại hình</th><th>Mô hình</th><th>MCNV</th><th>Đối ứng</th><th>Tổng</th></tr></thead><tbody>${plans.map(p => `<tr><td>${esc(p.category)}</td><td>${esc(p.model_title)}</td><td>${num(p.mcnv_support_vnd)}</td><td>${num(p.counterpart_vnd)}</td><td>${num(p.total_invest_vnd)}</td></tr>`).join("")}</tbody></table>`
      : `<table><thead><tr><th>Loại hình</th><th>Mô hình</th><th>Chu kỳ</th></tr></thead><tbody>${plans.map(p => `<tr><td>${esc(p.category)}</td><td>${esc(p.model_title)}</td><td>${esc(p.cycle_label || "—")}</td></tr>`).join("")}</tbody></table>`) : "<p>Chưa có</p>"}
    <h3>2. Tập huấn (${(rel.trainings || []).length}) &amp; 3. Tài sản (${(rel.assets || []).length}) &amp; 4. Nhật ký (${(rel.diaries || []).length})</h3>
    <table><thead><tr><th>Nhóm</th><th>Ngày</th><th>Nội dung</th><th>SL</th><th>Giá trị</th><th>Trạng thái</th></tr></thead><tbody>
      ${[...(rel.trainings || []).map(x => ({ ...x, _g: "Tập huấn" })), ...(rel.assets || []).map(x => ({ ...x, _g: "Tài sản" })), ...(rel.diaries || []).map(x => ({ ...x, _g: "Nhật ký" }))].map(x => `<tr><td>${x._g}</td><td>${esc(x.log_date)}</td><td>${esc(x.item_name)}</td><td>${x.quantity} ${esc(x.unit)}</td><td>${num(x.value_vnd)} đ</td><td>${esc(x.status)}</td></tr>`).join("") || "<tr><td colspan='6'>Chưa có</td></tr>"}
    </tbody></table>
    ${showFundPrint ? `<h3>5. Sổ Quỹ Tài chính hộ (${(rel.finances || []).length})</h3>
    <table><thead><tr><th>Ngày</th><th>Loại</th><th>Hạng mục</th><th>Số tiền</th></tr></thead><tbody>${(rel.finances || []).map(f => `<tr><td>${esc(f.entry_date)}</td><td>${f.direction === "in" ? "Thu" : "Chi"}</td><td>${esc(f.category)}</td><td>${num(f.amount_vnd)} đ</td></tr>`).join("") || "<tr><td colspan='4'>Chưa có</td></tr>"}</tbody></table>` : ""}
    <h3>${showFundPrint ? "6" : "5"}. Giám sát &amp; Đánh giá M&amp;E (${(d.rounds || []).length} đợt)</h3>
    <table><thead><tr><th>Đợt</th><th>Ngày</th><th>Tiến độ</th><th>Tình trạng</th><th>Ghi chú</th></tr></thead><tbody>${(d.rounds || []).map(r => `<tr><td>Đợt ${r.round_number}</td><td>${esc(r.monitoring_date)}</td><td>${r.progress_percent}%</td><td>${esc(r.health_status)}</td><td>${esc(r.notes)}</td></tr>`).join("") || "<tr><td colspan='5'>Chưa có</td></tr>"}</tbody></table>
    <script>window.onload=function(){window.print();}</script></body></html>`);
  w.document.close();
}

// --- Smart 1-time App Install Banner (Android APK / Desktop PWA / iOS Add to Home Screen) ---
let _deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  _deferredInstallPrompt = e;
  setTimeout(initSmartInstallBanner, 400);
});

function dismissInstallBanner() {
  localStorage.setItem("pp_install_dismissed", "1");
  document.getElementById("pp-install-banner")?.remove();
}

function initSmartInstallBanner() {
  if (localStorage.getItem("pp_install_dismissed") === "1") return;
  if (document.getElementById("pp-install-banner")) return;
  const ua = navigator.userAgent || "";
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isAndroidWebView = /;\s*wv\)|ProPoorAndroidAPK/i.test(ua);
  if (isStandalone || isAndroidWebView) return;

  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  if (!isAndroid && !isIOS && !_deferredInstallPrompt) return;

  let title = "", desc = "", actionHtml = "";
  if (isAndroid) {
    title = "📱 Cài App Android PRO-POOR (.APK)";
    desc = "Chạy mượt hơn, nhập liệu ngoài thực địa khi mất mạng & tự động cập nhật.";
    actionHtml = `<a class="btn sm" href="/downloads/propoor-latest.apk" onclick="localStorage.setItem('pp_install_dismissed','1');setTimeout(()=>document.getElementById('pp-install-banner')?.remove(),800);">⬇️ Tải &amp; Cài APK</a>`;
  } else if (isIOS) {
    title = "🍎 Cài Webapp ra Màn hình chính";
    desc = "Bấm biểu tượng Chia sẻ (□↑) ở thanh dưới Safari → chọn «Thêm vào MH chính».";
    actionHtml = `<button type="button" class="btn sm" onclick="dismissInstallBanner()">Đã hiểu</button>`;
  } else if (_deferredInstallPrompt) {
    title = "💻 Cài Webapp PRO-POOR ra Desktop";
    desc = "Mở nhanh từ màn hình máy tính như phần mềm độc lập (hỗ trợ offline).";
    actionHtml = `<button type="button" class="btn sm" id="btn-pwa-install">📲 Cài đặt ngay</button>`;
  }

  const div = document.createElement("div");
  div.id = "pp-install-banner";
  div.style.cssText = "position:fixed;bottom:16px;right:16px;z-index:9990;max-width:360px;background:#fff;border:2px solid #1B5E20;border-radius:12px;padding:12px 14px;box-shadow:0 10px 28px rgba(0,0,0,.18);font-size:13px;";
  div.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
      <b style="color:#1B5E20;font-size:13.5px;">${title}</b>
      <button type="button" onclick="dismissInstallBanner()" style="border:none;background:none;cursor:pointer;font-size:15px;color:#64748B;line-height:1;">✕</button>
    </div>
    <div style="color:#475569;margin:6px 0 10px;line-height:1.45;">${desc}</div>
    <div style="display:flex;gap:8px;align-items:center;justify-content:flex-end;">
      <button type="button" class="btn ghost sm" onclick="dismissInstallBanner()">Để sau</button>
      ${actionHtml}
    </div>`;
  document.body.appendChild(div);
  const pwaBtn = document.getElementById("btn-pwa-install");
  if (pwaBtn && _deferredInstallPrompt) {
    pwaBtn.onclick = async () => {
      _deferredInstallPrompt.prompt();
      const choice = await _deferredInstallPrompt.userChoice.catch(() => ({}));
      _deferredInstallPrompt = null;
      if (choice && choice.outcome === "accepted") dismissInstallBanner();
      else document.getElementById("pp-install-banner")?.remove();
    };
  }
}

window.isAndroidApk = function () {
  return /;\s*wv\)|ProPoorAndroidAPK/i.test(navigator.userAgent || "");
};

window.openMobileSettingsModal = function () {
  const vi = getLang() === "vi";
  const old = document.getElementById("modal-pp-dynamic");
  if (old) old.remove();
  const admin = NAV.find(g => g.g === "nav_g_admin").items.filter(i => can(...i.need) && canView(i.id));
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:420px;">
        <div class="modal-head">
          <h3>⚙️ ${esc(vi ? "Cài đặt & Cập nhật" : "Settings & Updates")}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-pp-dynamic')?.remove()">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button type="button" class="btn ghost" style="justify-content:flex-start;" onclick="document.getElementById('modal-pp-dynamic')?.remove();openMyProfileModal();">👤 ${esc(vi ? "Thông tin & Ảnh tài khoản" : "My Profile & Photo")}</button>
          <button type="button" class="btn ghost" style="justify-content:flex-start;" onclick="document.getElementById('modal-pp-dynamic')?.remove();openPasswordForm();">🔑 ${esc(t("acc_change_pw"))}</button>
          <button type="button" class="btn ghost" style="justify-content:flex-start;" onclick="document.getElementById('modal-pp-dynamic')?.remove();checkSoftwareUpdate();">🔄 ${esc(vi ? "Kiểm tra & Cập nhật phần mềm" : "Check for Software Updates")}</button>
          <button type="button" class="btn ghost" style="justify-content:flex-start;" onclick="document.getElementById('modal-pp-dynamic')?.remove();window.openFixCenter && openFixCenter();">💡 ${esc(vi ? "Góp ý & Báo lỗi" : "Feedback & Report")}</button>
          <button type="button" class="btn ghost" style="justify-content:flex-start;" onclick="document.getElementById('modal-pp-dynamic')?.remove();forceRefreshWebApp();">⚡ ${esc(vi ? "Làm mới giao diện & dữ liệu mới nhất" : "Refresh Latest UI & Data")}</button>
          ${can("manage_users") ? `<button type="button" class="btn ghost" style="justify-content:flex-start;" onclick="document.getElementById('modal-pp-dynamic')?.remove();openTrashVaultModal();">🛡️ ${esc(vi ? "Kho Khôi phục Dữ liệu đã xóa" : "Deleted Data Recovery Vault")}</button>` : ""}
          ${admin.map(i => `<button type="button" class="btn ghost" style="justify-content:flex-start;" onclick="document.getElementById('modal-pp-dynamic')?.remove();go('${i.id}');">${i.ico} ${esc(t(i.k))}</button>`).join("")}
          ${can("backup") ? `<button type="button" class="btn ghost" style="justify-content:flex-start;" onclick="document.getElementById('modal-pp-dynamic')?.remove();downloadBackup();">💾 ${esc(t("acc_backup"))}</button>` : ""}
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
};

window.openMyProfileModal = function () {
  if (typeof closeRibbonDropdown === "function") closeRibbonDropdown();
  const vi = getLang() === "vi";
  const old = document.getElementById("modal-pp-dynamic");
  if (old) old.remove();
  const avSrc = me.avatar_url ? esc(me.avatar_url) : "";
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:480px;">
        <div class="modal-head">
          <h3>👤 ${esc(vi ? "Thông tin & Ảnh tài khoản" : "My Profile & Photo")}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-pp-dynamic')?.remove()">✕</button>
        </div>
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px;padding:10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;">
          <div id="my-av-preview" style="width:64px;height:64px;border-radius:50%;overflow:hidden;border:2px solid #1B5E20;background:#E2E8F0;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:26px;">
            ${avSrc ? `<img src="${avSrc}" style="width:100%;height:100%;object-fit:cover;">` : "👤"}
          </div>
          <div style="flex:1;min-width:0;">
            <div><b>${esc(me.username)}</b> <span class="badge ok">${esc(nm(me, "role_name"))}</span></div>
            <label class="btn ghost sm" style="margin-top:6px;display:inline-flex;cursor:pointer;">
              📷 ${esc(vi ? "Chọn / Đổi ảnh đại diện" : "Upload Photo")}
              <input type="file" accept="image/*" style="display:none;" onchange="uploadMyAvatar(this)">
            </label>
          </div>
        </div>
        <form onsubmit="submitMyProfileForm(event)">
          <div class="form-grid">
            <div class="full"><label class="fl">${esc(vi ? "Họ và tên *" : "Full Name *")}</label><input id="mp-name" value="${esc(me.full_name || "")}" required></div>
            <div><label class="fl">Email / Gmail</label><input type="email" id="mp-email" value="${esc(me.email || "")}"></div>
            <div><label class="fl">${esc(vi ? "Số điện thoại" : "Phone")}</label><input id="mp-phone" value="${esc(me.phone || "")}"></div>
            <div class="full"><label class="fl">${esc(vi ? "Địa chỉ" : "Address")}</label><input id="mp-address" value="${esc(me.address || "")}" placeholder="${esc(vi ? "Thôn / Xã / Địa chỉ liên hệ" : "Address")}"></div>
          </div>
          <div class="form-actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:12px;">
            <button type="button" class="btn ghost" onclick="document.getElementById('modal-pp-dynamic')?.remove();openPasswordForm();">🔑 ${esc(t("acc_change_pw"))}</button>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn ghost" onclick="document.getElementById('modal-pp-dynamic')?.remove()">${esc(t("common_cancel"))}</button>
              <button type="submit" class="btn">${esc(t("common_save"))}</button>
            </div>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
};

window.uploadMyAvatar = async function (input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  try {
    const res = await fetch("/api/auth/avatar", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Upload failed");
    me.avatar_url = data.avatar_url;
    localStorage.setItem("mcnv_user", JSON.stringify(me));
    const prev = document.getElementById("my-av-preview");
    if (prev) prev.innerHTML = `<img src="${esc(me.avatar_url)}?t=${Date.now()}" style="width:100%;height:100%;object-fit:cover;">`;
    applyI18n();
    toast(t("saved_ok"));
  } catch (e) { toast(e.message, true); }
};

window.submitMyProfileForm = async function (e) {
  e.preventDefault();
  try {
    const res = await api("/api/auth/profile", {
      method: "PUT",
      body: {
        full_name: val("mp-name").trim(),
        email: val("mp-email").trim(),
        phone: val("mp-phone").trim(),
        address: $("mp-address") ? val("mp-address").trim() : "",
      },
    });
    if (res && res.user) {
      me = res.user;
      localStorage.setItem("mcnv_user", JSON.stringify(me));
      applyI18n();
    }
    document.getElementById("modal-pp-dynamic")?.remove();
    toast(t("saved_ok"));
  } catch (err) { toast(err.message, true); }
};

window.toggleMobileAllMenu = function () {
  document.body.classList.remove("sb-open");
  document.body.classList.toggle("mob-menu-open");
  if (typeof syncMobileBottomBar === "function") syncMobileBottomBar();
};

document.addEventListener("click", function (e) {
  if (!document.body.classList.contains("mob-menu-open")) return;
  if (e.target.closest("#pp-tabs-row") || e.target.closest("#mob-btn-all")) return;
  document.body.classList.remove("mob-menu-open");
  if (typeof syncMobileBottomBar === "function") syncMobileBottomBar();
});

window.setApkUpdateFreq = function (val) {
  localStorage.setItem("pp_apk_update_freq", val || "startup");
  toast(getLang() === "vi" ? "Đã lưu lịch kiểm tra cập nhật" : "Update schedule saved");
};

const APP_WEB_VERSION = 188;
window.APP_WEB_VERSION = APP_WEB_VERSION;
window.PP_ICO_FILTER = `<svg class="pp-ico-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`;
window.PP_ICO_EXCEL = `<svg class="pp-ico-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="2" width="18" height="20" rx="3" fill="#107C41"/><path d="M8 8l8 8M16 8l-8 8" stroke="#FFFFFF" stroke-width="2.3" stroke-linecap="round"/></svg>`;

function compareSemver(a, b) {
  const pa = String(a || "").replace(/^v/i, "").split(".").map(x => parseInt(x, 10) || 0);
  const pb = String(b || "").replace(/^v/i, "").split(".").map(x => parseInt(x, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function showUpdateAvailableBanner(serverWebVer) {
  const vi = getLang() === "vi";
  const old = document.getElementById("pp-ota-update-banner");
  if (old) old.remove();
  const bar = document.createElement("div");
  bar.id = "pp-ota-update-banner";
  bar.style.cssText = "position:fixed;right:14px;bottom:70px;z-index:9997;background:#14532D;color:#FFFFFF;border:1px solid #86EFAC;border-radius:10px;padding:9px 12px;box-shadow:0 8px 24px rgba(0,0,0,0.22);display:flex;align-items:center;gap:10px;font-size:13px;max-width:min(420px,calc(100vw - 28px));";
  bar.innerHTML = `
    <span style="flex:1;">🔄 ${esc(vi ? "Có bản cập nhật mới" : "New update available")}</span>
    <button type="button" class="btn sm" style="background:#22C55E;color:#052E16;font-weight:700;" onclick="forceRefreshWebApp()">${esc(vi ? "Cập nhật ngay" : "Update now")}</button>
    <button type="button" style="background:transparent;color:#BBF7D0;border:none;font-size:14px;cursor:pointer;" onclick="this.parentElement.remove()">✕</button>
  `;
  document.body.appendChild(bar);
}

window.checkSoftwareUpdate = async function (silent) {
  if (typeof closeRibbonDropdown === "function") closeRibbonDropdown();
  const vi = getLang() === "vi";
  const inApk = isAndroidApk();
  const curApkMatch = (navigator.userAgent || "").match(/ProPoorAndroidAPK\/([\d.]+)/i);
  const curApkVer = curApkMatch ? curApkMatch[1] : "";
  let info = { versionCode: 136, versionName: "1.3.6", webVersion: APP_WEB_VERSION, apkUrl: "/downloads/propoor-latest.apk", changelog: "", available: true };
  try {
    const r = await fetch("/api/app/version.json?t=" + Date.now(), { cache: "no-store" });
    if (r.ok) info = await r.json();
    localStorage.setItem("pp_apk_last_check", String(Date.now()));
  } catch (_) {
    if (silent) return;
  }
  const serverWebVer = Number(info.webVersion || APP_WEB_VERSION);
  const hasNewerApk = inApk && info.available && curApkVer && info.versionName && compareSemver(info.versionName, curApkVer) > 0;
  const hasNewerWeb = serverWebVer > APP_WEB_VERSION;
  if (silent && !hasNewerApk && !hasNewerWeb) return;
  if (silent && hasNewerWeb) {
    const hasOpenModal = !!document.querySelector(".modal.open, .modal-backdrop.on");
    if (hasOpenModal) {
      showUpdateAvailableBanner(serverWebVer);
      return;
    }
    toast(vi ? "🔄 Có bản cập nhật mới" : "🔄 New update available");
    setTimeout(() => { if (typeof forceRefreshWebApp === "function") forceRefreshWebApp(); }, 1200);
    return;
  }

  const freq = localStorage.getItem("pp_apk_update_freq") || "startup";
  const old = document.getElementById("modal-pp-dynamic");
  if (old) old.remove();
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:480px;">
        <div class="modal-head">
          <h3>🔄 ${esc(vi ? "Kiểm tra & Cập nhật phần mềm" : "Check for Software Updates")}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-pp-dynamic')?.remove()">✕</button>
        </div>
        <div style="font-size:13.5px;line-height:1.6;color:#334155;">
          ${inApk
            ? `<div><b>${esc(vi ? "App Android (APK) hiện tại:" : "Current Android App:")}</b> <span class="badge ok">${esc(curApkVer ? "v" + curApkVer : "APK")}</span> ${!hasNewerApk ? `<span style="color:#107C41;font-weight:700;font-size:12px;">✅ ${esc(vi ? "Bản APK mới nhất" : "Latest APK")}</span>` : ""}</div>`
            : ""}
          <div><b>${esc(vi ? "Giao diện & tính năng Web:" : "Web UI Version:")}</b> <span class="badge ok">v${APP_WEB_VERSION}</span> ${hasNewerWeb ? `<span class="badge warn">→ v${serverWebVer}</span>` : `<span style="color:#107C41;font-weight:700;font-size:12px;">✅ ${esc(vi ? "Đã mới nhất" : "Up to date")}</span>`}</div>
          <div><b>${esc(vi ? "Bản APK trên máy chủ:" : "Server APK Version:")}</b> <span class="badge">v${esc(info.versionName || "1.3.6")} (Build ${info.versionCode || 136})</span></div>
          ${(hasNewerWeb || hasNewerApk) ? `<div style="margin-top:6px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:8px 10px;font-size:12.5px;font-weight:600;color:#166534;">🔄 ${esc(vi ? "Có bản cập nhật mới" : "New update available")}</div>` : ""}
          ${inApk ? `<div style="margin-top:6px;background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:8px 10px;font-size:12px;color:#166534;">💡 ${esc(vi ? "Các tính năng & giao diện mới cập nhật trực tuyến ngay trong App (bấm «Cập nhật giao diện mới nhất» bên dưới, không cần cài lại APK). Nếu cài lại APK và Android báo chặn, vào Cài đặt → bật «Cho phép cài từ nguồn này»." : "New UI & features update online directly inside the App. Tap Refresh Latest UI below without reinstalling APK.")}</div>` : ""}
          <div style="margin-top:10px;">
            <label class="fl">${esc(vi ? "Tần suất tự động kiểm tra cập nhật:" : "Auto-check schedule:")}</label>
            <select id="pp-upd-freq" onchange="setApkUpdateFreq(this.value)" style="width:100%;padding:7px 9px;border:1px solid #CBD5E1;border-radius:8px;">
              <option value="startup" ${freq === "startup" ? "selected" : ""}>${esc(vi ? "Tự động kiểm tra mỗi khi khởi động" : "Auto-check on every startup")}</option>
              <option value="daily" ${freq === "daily" ? "selected" : ""}>${esc(vi ? "Kiểm tra hằng ngày (24 giờ)" : "Check daily (24h)")}</option>
              <option value="weekly" ${freq === "weekly" ? "selected" : ""}>${esc(vi ? "Kiểm tra hằng tuần (7 ngày)" : "Check weekly (7 days)")}</option>
              <option value="manual" ${freq === "manual" ? "selected" : ""}>${esc(vi ? "Chỉ kiểm tra thủ công" : "Manual only")}</option>
            </select>
          </div>
        </div>
        <div class="form-actions" style="margin-top:14px;flex-wrap:wrap;gap:8px;justify-content:flex-end;">
          ${inApk && info.available && info.apkUrl
            ? `<a class="btn ${hasNewerApk ? "" : "ghost "}sm" href="${esc(info.apkUrl)}">⬇️ ${esc(vi ? (hasNewerApk ? `Cài bản APK v${info.versionName}` : `Tải lại APK v${info.versionName || "1.3.6"}`) : "Download APK")}</a>`
            : ""}
          <button type="button" class="btn sm" onclick="forceRefreshWebApp()">🔄 ${esc(vi ? "Cập nhật giao diện mới nhất" : "Update Latest UI Now")}</button>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
};

window.autoCheckSoftwareUpdate = function () {
  if (isAndroidApk()) {
    const btnRef = document.getElementById("btn-refresh-app");
    if (btnRef) btnRef.style.display = "none";
  }
  const freq = localStorage.getItem("pp_apk_update_freq") || "startup";
  if (freq === "manual") return;
  const last = Number(localStorage.getItem("pp_apk_last_check") || 0);
  const now = Date.now();
  if (freq === "daily" && (now - last) < 86400000) return;
  if (freq === "weekly" && (now - last) < 7 * 86400000) return;
  checkSoftwareUpdate(true);
};

window.openTrashVaultModal = async function () {
  if (typeof closeRibbonDropdown === "function") closeRibbonDropdown();
  const vi = getLang() === "vi";
  let items = [];
  try {
    const res = await api("/api/admin/trash");
    items = res.items || [];
  } catch (e) { toast(e.message, true); return; }
  const old = document.getElementById("modal-pp-dynamic");
  if (old) old.remove();
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)this.remove()">
      <div class="modal-box" style="max-width:860px;width:95vw;max-height:90vh;overflow-y:auto;">
        <div class="modal-head">
          <h3>🛡️ ${esc(vi ? "Kho An toàn & Khôi phục Dữ liệu đã xóa" : "Immutable Deleted Data Recovery Vault")} (${items.length})</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-pp-dynamic')?.remove()">✕</button>
        </div>
        <p class="muted" style="font-size:12.5px;margin-bottom:10px;">${esc(vi ? "Mọi bản ghi bị xóa bởi bất kỳ tài khoản nào (kể cả Admin) đều được lưu bản sao bất biến tại đây để khôi phục bất cứ lúc nào." : "Every deleted record is preserved here for 1-click restoration.")}</p>
        <div class="tbl-wrap"><table>
          <thead><tr><th>#</th><th>${vi ? "Bảng dữ liệu" : "Table"}</th><th>${vi ? "Thông tin bản ghi" : "Summary"}</th><th>${vi ? "Thời gian xóa" : "Deleted At"}</th><th>${vi ? "Trạng thái" : "Status"}</th><th></th></tr></thead>
          <tbody>
            ${items.map((r, i) => `<tr>
              <td>${i + 1}</td>
              <td><code>${esc(r.table_name)}</code></td>
              <td><b>${esc(r.summary_label)}</b></td>
              <td>${esc(r.deleted_at)}</td>
              <td>${r.restored_at ? `<span class="badge ok">${vi ? "Đã khôi phục" : "Restored"} (${esc(r.restored_at)})</span>` : `<span class="badge warn">${vi ? "Có thể khôi phục" : "Recoverable"}</span>`}</td>
              <td>${!r.restored_at ? `<button type="button" class="btn sm" onclick="restoreVaultRecord(${r.id})">♻️ ${vi ? "Khôi phục" : "Restore"}</button>` : ""}</td>
            </tr>`).join("") || `<tr><td colspan="6" class="empty">${vi ? "Chưa có dữ liệu nào bị xóa" : "No deleted records"}</td></tr>`}
          </tbody>
        </table></div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
};

window.restoreVaultRecord = async function (vaultId) {
  try {
    await api(`/api/admin/trash/${vaultId}/restore`, { method: "POST" });
    toast(getLang() === "vi" ? "Đã khôi phục dữ liệu thành công!" : "Restored successfully!");
    await openTrashVaultModal();
    if (typeof reloadData === "function") await reloadData();
  } catch (e) { toast(e.message, true); }
};

window.forceRefreshWebApp = async function () {
  const vi = getLang() === "vi";
  try {
    const probe = await fetch("/api/app/version.json?probe=" + Date.now(), { cache: "no-store" });
    if (!probe.ok) throw new Error("offline");
  } catch (_) {
    toast(vi ? "Không có kết nối máy chủ — giữ nguyên bộ nhớ ngoại tuyến hiện tại." : "Server unreachable — keeping current offline cache.", true);
    return;
  }
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.update().catch(() => {})));
    }
  } catch (_) {}
  window.location.replace(location.pathname + "?r=" + Date.now());
};

// Expose shared top-level const/let helpers & state on window for IIFE modules
// (map-pro.js, fix-center.js, photo-logs.js, validation-alerts.js, etc.).
Object.assign(window, {
  S, M, BASEMAPS, can, canView,
  $, val, chk, esc, escJs, nm, num, today, fold,
  modelChip, progBar, yesNo, issueBadges,
  pathLen, fmtLen, fmtArea,
  putHousehold, putHH: putHousehold,
});
Object.defineProperties(window, {
  me: { get: () => me, configurable: true },
  token: { get: () => token, configurable: true },
});

// after every script on the page has loaded
document.addEventListener("DOMContentLoaded", () => {
  boot().then(() => {
    setTimeout(initSmartInstallBanner, 1200);
    setTimeout(autoCheckSoftwareUpdate, 1800);
  });
});
