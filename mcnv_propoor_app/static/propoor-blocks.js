/* Pro Poor 5-Block Architecture, Consolidated Report, Workplan, Budget, Coordination Board,
   Village Leaders (with photo upload), and Standardized M&E Indicators. */
'use strict';

const PP = {
  blocks: [],
  activeBlock: "ALL",
  indicators: [],
  periodic: [],
  coord: [],
  canManageCoord: false,
  activities: [],
  budget: { summary: {}, items: [] },
  leaders: [],
};
window.PP = PP;

const VND_PER_USD = 25000;  // Standard conversion rate: 1 USD = 25,000 VND

function ppGroupLabel(code) {
  const vi = ppIsVi();
  const mapVi = { ALL: "Tất cả (04 Chuyên đề)", THT: "Tổ hợp tác", HO: "Hộ cá thể (SXNN & phi NN)", NT: "SX&KD Nông Trại", MN: "Trường Mầm non" };
  const mapEn = { ALL: "All (4 Thematic Groups)", THT: "Cooperative Groups", HO: "Individual Households", NT: "Smallholder Farms", MN: "Kindergartens" };
  return (vi ? mapVi[code] : mapEn[code]) || code;
}
function ppGroupShortLabel(code) {
  const vi = ppIsVi();
  const mapVi = { ALL: "Toàn dự án", THT: "Tổ hợp tác", HO: "Hộ cá thể", NT: "Nông trại", MN: "Trường Mầm non" };
  const mapEn = { ALL: "All Groups", THT: "Cooperatives", HO: "Individual Households", NT: "Smallholder Farms", MN: "Kindergartens" };
  return (vi ? mapVi[code] : mapEn[code]) || code;
}
function ppCommuneLabel(code) {
  const map = { ALL: "Tất cả (2 xã)", HP: "Xã Hướng Phùng", HL: "Xã Hướng Lập" };
  return map[code] || code;
}
function ppActStatusLabel(code) {
  const map = { planned: "Kế hoạch (Chưa triển khai)", in_progress: "Đang triển khai", completed: "Hoàn thành" };
  return map[code] || code;
}

function ppIsVi() { return getLang() === "vi"; }
function ppFmt(n) { return Number(n || 0).toLocaleString(ppIsVi() ? "vi-VN" : "en-US"); }
function ppMoney(vnd) {
  const val = Number(vnd || 0);
  if (ppIsVi()) return `${ppFmt(Math.round(val))} ₫`;
  const usd = val / VND_PER_USD;
  return `$${usd.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}
function ppMoneyCompact(vnd) {
  const val = Number(vnd || 0);
  if (ppIsVi()) {
    const m = Math.round(val / 1000000);
    return { num: `${ppFmt(m)}M`, unit: "VNĐ" };
  }
  const usd = val / VND_PER_USD;
  if (usd >= 1000) return { num: `$${(usd / 1000).toFixed(1)}k`, unit: "USD" };
  return { num: `$${Math.round(usd)}`, unit: "USD" };
}
function ppCurUnit() { return ppIsVi() ? "VNĐ" : "USD"; }

async function loadBlocksBar() {
  try {
    const [data, actRes, phRes] = await Promise.all([
      api("/api/propoor/blocks"),
      api("/api/propoor/activities").catch(() => ({ activities: [] })),
      api("/api/propoor/photo-logs").catch(() => ({ photos: [] })),
    ]);
    PP.blocks = data.blocks || [];
    PP.activities = actRes.activities || [];
    PP.photos = phRes.photos || [];
  } catch (e) {
    PP.blocks = [];
  }
  renderPortal();
  renderSidebar();
  if (typeof refreshScheduleAlertsUI === "function") refreshScheduleAlertsUI();
  const allowed = new Set(allowedBlockCodes());
  ["f-block", "mf-block"].forEach(id => {
    const sel = $(id);
    if (!sel) return;
    [...sel.options].forEach(opt => {
      if (opt.value && !allowed.has(opt.value)) opt.style.display = "none";
    });
  });
}

function renderBlocksBar() {
  renderPortal();
  renderSidebar();
  if (typeof renderBlockTabs === "function") renderBlockTabs();
  const allowed = new Set(allowedBlockCodes());
  ["f-block", "mf-block"].forEach(id => {
    const sel = $(id);
    if (!sel) return;
    [...sel.options].forEach(opt => {
      if (!opt.value) {
        opt.textContent = ppGroupLabel("ALL");
      } else {
        opt.textContent = ppGroupLabel(opt.value);
        opt.style.display = allowed.has(opt.value) ? "" : "none";
      }
    });
  });
}

function renderPortal() {
  const host = $("v-portal");
  if (!host) return;
  const vi = ppIsVi();
  const cards = PP.blocks.map(b => {
    const title = vi ? b.name_vi : b.name_en;
    const unit = vi ? b.unit_vi : b.unit_en;
    const mc = ppMoneyCompact(b.budget_vnd);
    return `
      <div class="pp-portal-card" role="button" tabindex="0" onclick="selectPropoorBlock('${esc(b.code)}')" onkeydown="if(event.key==='Enter')selectPropoorBlock('${esc(b.code)}')">
        <div class="pp-portal-cover">
          <img src="${esc(b.image_url)}" alt="${esc(b.code)}" loading="lazy">
        </div>
        <div class="pp-portal-body">
          <div class="pp-portal-title">${esc(title)}</div>
          <div class="pp-portal-stats pp-portal-stats-single">
            <div><b>${ppFmt(b.entity_count)}</b><span>${esc(unit)}</span></div>
            <div class="clickable pp-funding-only" title="${vi ? "Bấm để xem Bảng Ngân sách chuyên đề" : "Click to open Budget Ledger"}" onclick="event.stopPropagation();openBudgetFiltered('${esc(b.code)}','')"><b>${esc(mc.num)}</b><span>${esc(mc.unit)}</span></div>
          </div>
        </div>
      </div>`;
  }).join("");

  const settingsCard = `
    <div class="pp-portal-card pp-portal-settings" role="button" tabindex="0" onclick="toggleMobileDashboardMenu()">
      <div class="pp-portal-cover" style="display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#1B5E20,#2E7D32);color:#FFFFFF;">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>
      </div>
      <div class="pp-portal-body">
        <div class="pp-portal-title">${vi ? "Bảng điều khiển" : "Dashboard"}</div>
        <div class="pp-portal-desc">${vi ? "Mở 7 chức năng tổng hợp dự án" : "Open 7 project functions"}</div>
      </div>
    </div>`;

  const canV = id => (typeof canView === "function" ? canView(id) : true);
  const colCls = `pp-cols-${Math.min(4, Math.max(1, PP.blocks.length))}`;
  const photoCnt = (PP.photos || []).length;
  const actionBtns = [
    canV("dashboard") ? `<button class="btn" onclick="openProjectWide('dashboard')">${esc(t("nav_dashboard"))}</button>` : "",
    canV("map") ? `<button class="btn" onclick="openMapForBlock(PP.blocks.length===1 ? PP.blocks[0].code : 'ALL')">${esc(t("nav_map"))}</button>` : "",
    canV("propoor_indicators") ? `<button class="btn" onclick="openProjectWide('propoor_indicators')">${esc(t("blk_consolidated_btn"))}</button>` : "",
    canV("propoor_plan") ? `<button class="btn" onclick="openProjectWide('propoor_plan')">${esc(t("nav_propoor_plan"))}</button>` : "",
    canV("propoor_budget") ? `<button class="btn" onclick="openProjectWide('propoor_budget')">${esc(t("nav_propoor_budget"))}</button>` : "",
    canV("propoor_coord") ? `<button class="btn" onclick="openProjectWide('propoor_coord')">${esc(t("nav_propoor_coord"))}</button>` : "",
    canV("propoor_leaders") ? `<button class="btn" onclick="openProjectWide('propoor_leaders')">${esc(t("nav_propoor_leaders"))}</button>` : "",
    canV("propoor_photos") ? `<button class="btn" onclick="openProjectWide('propoor_photos')">📷 ${vi ? "Thư viện ảnh" : "Photo Gallery"} (${photoCnt})</button>` : "",
  ].filter(Boolean).join("");

  const clk = $("pp-live-clock");
  const tabsRow = $("pp-tabs-row");
  if (clk && tabsRow && clk.parentElement !== tabsRow) tabsRow.appendChild(clk);

  host.innerHTML = `
    <div class="pp-portal-bg">
      <div id="pp-portal-clock-slot" class="pp-portal-clock-slot"></div>
      <div class="pp-portal-grid ${colCls}">${cards}${settingsCard}</div>
      <div class="pp-portal-actions" id="pp-portal-actions">${actionBtns}</div>
    </div>
  `;
  if (typeof syncLiveClockPosition === "function") syncLiveClockPosition(true);
}

window.syncLiveClockPosition = function (isPortal) {
  const clk = $("pp-live-clock");
  if (!clk) return;
  if (isPortal) {
    const slot = $("pp-portal-clock-slot");
    if (slot && clk.parentElement !== slot) slot.appendChild(clk);
  } else {
    const tabsRow = $("pp-tabs-row");
    if (tabsRow && clk.parentElement !== tabsRow) tabsRow.appendChild(clk);
  }
};

function toggleMobileDashboardMenu() {
  const el = $("pp-portal-actions");
  if (!el) return;
  el.classList.toggle("mob-open");
  if (el.classList.contains("mob-open")) {
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

const SB_ICONS = {
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
  dash: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>',
  map: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><polygon points="1 6 8 3 16 6 23 3 23 18 16 21 8 18 1 21"/><line x1="8" y1="3" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="21"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
  dl: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
};

function ppPhotoCount() {
  const all = (window.PP && Array.isArray(PP.photos)) ? PP.photos : [];
  return PP.activeBlock && PP.activeBlock !== "ALL"
    ? all.filter(p => p.target_group_code === PP.activeBlock).length
    : all.length;
}

function ppActiveSubLabel() {
  if (PP.activeBlock === "MN" && typeof MN !== "undefined" && MN.filterSchool) {
    const schools = (MN.summary && MN.summary.schools) || [];
    const sc = schools.find(x => String(x.id) === String(MN.filterSchool));
    const nm = (sc && sc.name) || MN.activeSchoolName || "";
    if (nm) return nm;
  }
  if (PP.activeBlock === "THT" && typeof OPS !== "undefined" && OPS.selectedTeamId) {
    const tm = (OPS.teams || []).find(x => Number(x.id) === Number(OPS.selectedTeamId));
    if (tm) return (typeof getLang === "function" && getLang() === "en" && typeof window.thtName === "function") ? window.thtName(tm) : (tm.name_vi || "");
  }
  return "";
}

function ppIsNavActive(it) {
  if (!it) return false;
  if (it.mnTab) {
    if (S.view !== "mn_milk" || typeof MN === "undefined") return false;
    if (it.mnTab === "allergy") return MN.tab === "allergy" || MN.tab === "incident";
    return MN.tab === it.mnTab;
  }
  if (it.opsTab) {
    if (S.view !== "propoor_ops" || typeof OPS === "undefined") return false;
    if (OPS.tab !== it.opsTab) return false;
    if (it.opsTab === "tht" && it.thtSection !== undefined) {
      if (it.thtSection === null) return !OPS.thtSection;
      if (it.thtSection === "prod") return OPS.thtSection === "prod" || OPS.thtSection === "asset";
      return OPS.thtSection === it.thtSection;
    }
    return true;
  }
  return S.view === it.id;
}

window.ppNavTo = async function (viewId, opts) {
  document.body.classList.remove("mob-menu-open", "sb-open");
  opts = opts || {};
  if (opts.mnTab && typeof MN !== "undefined") {
    MN.tab = opts.mnTab;
    if (S.view === "mn_milk" && typeof renderMnTabContent === "function") {
      renderMnTabContent();
      return;
    }
    await go("mn_milk");
    return;
  }
  if (opts.opsTab && typeof OPS !== "undefined") {
    OPS.tab = opts.opsTab;
    OPS.singleTeamMode = Boolean(opts.singleTeam);
    OPS.thtSection = opts.thtSection !== undefined ? opts.thtSection : null;
    if (S.view === "propoor_ops" && typeof renderPropoorOps === "function") {
      await renderPropoorOps();
      if (typeof renderSidebar === "function") renderSidebar();
      if (typeof renderBlockTabs === "function") renderBlockTabs();
      return;
    }
    await go("propoor_ops");
    return;
  }
  await go(viewId);
};

function ppNavOnclick(it) {
  const opts = {};
  if (it.mnTab) opts.mnTab = it.mnTab;
  if (it.opsTab) opts.opsTab = it.opsTab;
  if (it.singleTeam) opts.singleTeam = true;
  if (it.thtSection !== undefined) opts.thtSection = it.thtSection;
  if (Object.keys(opts).length) {
    return `ppNavTo('${escJs(it.id)}',${JSON.stringify(opts).replace(/"/g, "'")})`;
  }
  return `ppNavTo('${escJs(it.id)}')`;
}

function getPillarMenuConfig(blk) {
  const vi = ppIsVi();
  const photosLbl = vi ? `Thư viện ảnh (${ppPhotoCount()})` : `Photos (${ppPhotoCount()})`;
  const photosTabLbl = vi ? `Ảnh (${ppPhotoCount()})` : `Photos (${ppPhotoCount()})`;
  const hasView = typeof can === "function" ? can("view") : true;
  const hasUsers = typeof can === "function" ? can("manage_users") : false;

  if (blk === "MN") {
    return {
      pillarIcon: "🍼",
      secTitle: vi ? "CHƯƠNG TRÌNH MẦM NON" : "KINDERGARTEN PROGRAM",
      mobPrimary: { id: "mn_milk", mnTab: "milk", ico: "🥛", label: vi ? "Sữa hạt" : "Nut Milk" },
      mainItems: [
        { id: "dashboard", icoKey: "dash", mobIco: "📊", label: vi ? "Tổng quan Mầm non" : "MN Overview" },
        { id: "mn_portal", icoKey: "home", mobIco: "🏫", label: vi ? "Chọn 2 Trường MN" : "2 Kindergartens" },
        { id: "map", icoKey: "map", mobIco: "🗺️", label: vi ? "Bản đồ Điểm trường" : "School Map" },
      ],
      blockItems: [
        { id: "mn_milk", mnTab: "milk", icoKey: "doc", mobIco: "🥛", label: vi ? "Sữa hạt học đường (Mẫu 01)" : "Nut Milk Log (Form 01)" },
        { id: "mn_milk", mnTab: "garden", icoKey: "doc", mobIco: "🥬", label: vi ? "Vườn rau sạch trường học" : "School Clean Garden" },
        { id: "mn_milk", mnTab: "allergy", icoKey: "check", mobIco: "⚠️", label: vi ? "Trẻ dị ứng & Sự cố (Mẫu 02)" : "Allergies & Incidents" },
        { id: "mn_milk", mnTab: "teacher", icoKey: "users", mobIco: "👩‍🏫", label: vi ? "Hồ sơ Giáo viên & Điểm trường" : "Teachers & Sites" },
        { id: "propoor_ops", opsTab: "mn_ops", icoKey: "doc", mobIco: "📦", label: vi ? "Vật tư, Nguyên liệu & Hỗ trợ KT" : "Supplies & Tech Support" },
        { id: "propoor_indicators", icoKey: "chart", mobIco: "📈", label: vi ? "Chỉ số Mầm non (CS-MN)" : "MN Indicators (CS-MN)" },
        { id: "propoor_photos", icoKey: "cam", mobIco: "📷", label: photosLbl },
      ],
      planItems: [
        { id: "propoor_plan", icoKey: "cal", mobIco: "📅", label: vi ? "Kế hoạch Mầm non" : "MN Workplan" },
        { id: "propoor_budget", icoKey: "wallet", mobIco: "💰", label: vi ? "Ngân sách Mầm non" : "MN Budget" },
        { id: "reports", icoKey: "dl", mobIco: "📥", label: t("nav_reports") },
        ...(hasUsers ? [{ id: "users", icoKey: "lock", mobIco: "🔐", label: t("nav_users") }] : []),
      ],
      tabs: [
        { id: "dashboard", mobIco: "📊", label: vi ? "Tổng quan" : "MN KPIs", title: vi ? "Tổng quan Trường Mầm non" : "Kindergarten KPIs" },
        { id: "mn_portal", mobIco: "🏫", label: vi ? "2 Trường" : "2 Schools", title: vi ? "Chọn 2 Trường Mầm non" : "Switch Kindergarten" },
        { id: "mn_milk", mnTab: "milk", mobIco: "🥛", label: vi ? "Sữa hạt" : "Nut Milk", title: vi ? "Chương trình Sữa hạt học đường (Mẫu 01)" : "School Nut Milk Log" },
        { id: "mn_milk", mnTab: "garden", mobIco: "🥬", label: vi ? "Vườn rau" : "Garden", title: vi ? "Vườn rau sạch trường học" : "School Clean Garden" },
        { id: "mn_milk", mnTab: "allergy", mobIco: "⚠️", label: vi ? "Dị ứng & SC" : "Allergies", title: vi ? "Trẻ dị ứng & Sự cố (Mẫu 02)" : "Allergies & Incidents" },
        { id: "mn_milk", mnTab: "teacher", mobIco: "👩‍🏫", label: vi ? "Giáo viên" : "Teachers", title: vi ? "Hồ sơ Giáo viên & Điểm trường" : "Teachers & Sites" },
        { id: "propoor_ops", opsTab: "mn_ops", mobIco: "📦", label: vi ? "Vật tư & KT" : "Supplies", title: vi ? "Vật tư, Nguyên liệu & Hỗ trợ kỹ thuật" : "Supplies & Tech Support" },
        { id: "propoor_budget", mobIco: "💰", label: vi ? "Ngân sách" : "Budget", title: vi ? "Ngân sách Mầm non" : "MN Budget" },
        { id: "propoor_indicators", mobIco: "📈", label: vi ? "Chỉ số MN" : "Indicators", title: vi ? "Chỉ số Mầm non (CS-MN)" : "MN Indicators" },
        { id: "propoor_photos", mobIco: "📷", label: photosTabLbl, title: photosLbl },
      ],
    };
  }

  if (blk === "THT") {
    const thtBlkObj = (PP.blocks || []).find(b => b.code === "THT");
    const thtCnt = (typeof OPS !== "undefined" && Array.isArray(OPS.teams) && OPS.teams.length)
      ? OPS.teams.length
      : (thtBlkObj && thtBlkObj.entity_count ? Number(thtBlkObj.entity_count) : 0);
    const thtPortalLbl = thtCnt
      ? (vi ? `Chọn ${thtCnt} Tổ hợp tác` : `${thtCnt} Cooperatives`)
      : (vi ? "Danh sách Tổ hợp tác" : "Cooperatives");
    const thtPortalTab = thtCnt
      ? (vi ? `${thtCnt} Tổ HT` : `${thtCnt} Teams`)
      : (vi ? "Các Tổ HT" : "Teams");
    return {
      pillarIcon: "🏢",
      secTitle: vi ? "VẬN HÀNH TỔ HỢP TÁC" : "COOPERATIVE OPERATIONS",
      mobPrimary: { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: null, ico: "📒", label: vi ? "Sổ tay THT" : "THT Ops" },
      mainItems: [
        { id: "dashboard", icoKey: "dash", mobIco: "📊", label: vi ? "Tổng quan Tổ hợp tác" : "THT Overview" },
        { id: "tht_portal", icoKey: "home", mobIco: "🏢", label: thtPortalLbl },
        { id: "map", icoKey: "map", mobIco: "🗺️", label: vi ? "Bản đồ Tổ hợp tác" : "THT Map" },
      ],
      blockItems: [
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: null, icoKey: "doc", mobIco: "📒", label: vi ? "Sổ tay THT (7 mục)" : "THT Handbook (7)" },
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: "staff", icoKey: "users", mobIco: "👥", label: (typeof window.ppShowFunding === "function" && !window.ppShowFunding()) ? (vi ? "Nhân sự Tổ hợp tác" : "Cooperative Members") : (vi ? "Nhân sự & Vốn góp THT" : "Members & Equity") },
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: "att", icoKey: "cal", mobIco: "⏱️", label: vi ? "Chấm công & Tham gia" : "Attendance" },
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: "prod", icoKey: "doc", mobIco: "🌱", label: vi ? "Sản xuất & Tài sản THT" : "Production & Assets" },
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: "doc", icoKey: "doc", mobIco: "📁", label: vi ? "Hồ sơ & Hợp đồng PDF" : "Legal Docs & Contracts" },
        ...(hasView ? [{ id: "households", icoKey: "users", mobIco: "📋", label: vi ? "Hộ thành viên THT" : "THT Households", mobDup: true }] : []),
        ...(hasView ? [{ id: "me", icoKey: "chart", mobIco: "📈", label: vi ? "Giám sát & Tiến độ THT" : "THT Monitoring" }] : []),
        ...(hasView ? [{ id: "forms", icoKey: "doc", mobIco: "📝", label: vi ? "Phiếu Kế hoạch THT" : "THT Plan Forms" }] : []),
        { id: "propoor_indicators", icoKey: "chart", mobIco: "📊", label: vi ? "Chỉ số THT (CS-THT)" : "THT Indicators" },
        { id: "propoor_photos", icoKey: "cam", mobIco: "📷", label: photosLbl },
      ],
      planItems: [
        { id: "propoor_plan", icoKey: "cal", mobIco: "📅", label: vi ? "Kế hoạch Hoạt động" : "Workplan" },
        { id: "propoor_budget", icoKey: "wallet", mobIco: "💰", label: vi ? "Ngân sách THT" : "THT Budget" },
        { id: "reports", icoKey: "dl", mobIco: "📥", label: t("nav_reports") },
        ...(hasUsers ? [{ id: "users", icoKey: "lock", mobIco: "🔐", label: t("nav_users") }] : []),
      ],
      tabs: [
        { id: "dashboard", mobIco: "📊", label: vi ? "Tổng quan" : "THT KPIs", title: vi ? "Tổng quan Tổ hợp tác" : "Cooperative KPIs" },
        { id: "tht_portal", mobIco: "🏢", label: thtPortalTab, title: thtPortalLbl },
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: null, mobIco: "📒", label: vi ? "Sổ tay THT" : "Handbook", title: vi ? "Sổ tay THT (7 mục)" : "THT Handbook (7)" },
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: "att", mobIco: "⏱️", label: vi ? "Chấm công" : "Attendance", title: vi ? "Chấm công & Tham gia" : "Attendance" },
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: "prod", mobIco: "🌱", label: vi ? "Sản xuất" : "Production", title: vi ? "Sản xuất & Tài sản THT" : "Production & Assets" },
        ...(typeof window.ppShowFunding !== "function" || window.ppShowFunding() ? [{ id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: "fin", mobIco: "💰", label: vi ? "Tài chính" : "Finance", title: vi ? "Tài chính Tổ hợp tác" : "THT Finance" }] : []),
        { id: "propoor_ops", opsTab: "tht", singleTeam: true, thtSection: "doc", mobIco: "📁", label: vi ? "Hồ sơ & HĐ" : "Docs", title: vi ? "Hồ sơ & Hợp đồng PDF" : "Legal Docs & Contracts" },
        { id: "propoor_indicators", mobIco: "📈", label: vi ? "Chỉ số THT" : "Indicators", title: vi ? "Chỉ số THT (CS-THT)" : "THT Indicators" },
        { id: "propoor_photos", mobIco: "📷", label: photosTabLbl, title: photosLbl },
      ],
    };
  }

  if (blk === "HO") {
    return {
      pillarIcon: "👨‍👩‍👧",
      secTitle: vi ? "QUẢN LÝ HỘ CÁ THỂ" : "INDIVIDUAL HOUSEHOLDS",
      mobPrimary: { id: "households", ico: "👨‍👩‍👧", label: vi ? "Hộ cá thể" : "Households" },
      mainItems: [
        { id: "dashboard", icoKey: "dash", mobIco: "📊", label: vi ? "Tổng quan Hộ cá thể" : "HO Overview" },
        { id: "map", icoKey: "map", mobIco: "🗺️", label: vi ? "Bản đồ Hộ hưởng lợi" : "Household Map" },
      ],
      blockItems: [
        ...(hasView ? [{ id: "households", icoKey: "users", mobIco: "👨‍👩‍👧", label: vi ? "Danh sách Hộ cá thể" : "Households List", mobDup: true }] : []),
        { id: "ho_plans", icoKey: "doc", mobIco: "🐄", label: vi ? "Kế hoạch Hộ cá thể (45)" : "Household Plans (45)" },
        ...(hasView ? [{ id: "me", icoKey: "doc", mobIco: "📋", label: vi ? "Thăm hộ & Tiến độ (4 đợt)" : "Field Visits (4 Rounds)" }] : []),
        ...(hasView ? [{ id: "forms", icoKey: "doc", mobIco: "📝", label: vi ? "Phiếu kế hoạch Hộ" : "Planning Forms" }] : []),
        ...(hasView ? [{ id: "propoor_ops", opsTab: "chk", icoKey: "check", mobIco: "🏡", label: vi ? "Kiểm tra Trưởng thôn" : "Village Leader Check" }] : []),
        { id: "propoor_indicators", icoKey: "chart", mobIco: "📈", label: vi ? "Chỉ số Hộ (CS-HO)" : "HO Indicators" },
        { id: "propoor_leaders", icoKey: "home", mobIco: "🧑‍🌾", label: t("nav_propoor_leaders") },
        { id: "propoor_photos", icoKey: "cam", mobIco: "📷", label: photosLbl },
        ...(hasView ? [{ id: "quality", icoKey: "check", mobIco: "🔎", label: t("nav_quality") }] : []),
      ],
      planItems: [
        { id: "propoor_plan", icoKey: "cal", mobIco: "📅", label: vi ? "Kế hoạch Hoạt động" : "Workplan" },
        { id: "propoor_budget", icoKey: "wallet", mobIco: "💰", label: vi ? "Ngân sách Hộ" : "HO Budget" },
        { id: "reports", icoKey: "dl", mobIco: "📥", label: t("nav_reports") },
        ...(hasUsers ? [{ id: "users", icoKey: "lock", mobIco: "🔐", label: t("nav_users") }] : []),
      ],
      tabs: [
        { id: "dashboard", mobIco: "📊", label: vi ? "Tổng quan" : "HO KPIs", title: vi ? "Tổng quan Hộ cá thể" : "Household KPIs" },
        ...(hasView ? [{ id: "households", mobIco: "👨‍👩‍👧", label: vi ? "Hộ cá thể" : "Households", title: vi ? "Danh sách Hộ cá thể" : "Households List" }] : []),
        { id: "ho_plans", mobIco: "🐄", label: vi ? "KH Hộ (45)" : "HH Plans (45)", title: vi ? "Kế hoạch Hộ cá thể (45)" : "Household Plans (45)" },
        ...(hasView ? [{ id: "me", mobIco: "📋", label: vi ? "Thăm hộ" : "Field Visits", title: vi ? "Thăm hộ & Tiến độ (4 đợt)" : "Field Visits (4 Rounds)" }] : []),
        ...(hasView ? [{ id: "forms", mobIco: "📝", label: vi ? "Phiếu KH" : "Forms", title: vi ? "Phiếu kế hoạch Hộ" : "Planning Forms" }] : []),
        { id: "propoor_plan", mobIco: "📅", label: vi ? "Hoạt động" : "Workplan", title: vi ? "Kế hoạch Hoạt động" : "Workplan" },
        { id: "propoor_budget", mobIco: "💰", label: vi ? "Ngân sách" : "Budget", title: vi ? "Ngân sách Hộ" : "HO Budget" },
        { id: "propoor_indicators", mobIco: "📈", label: vi ? "Chỉ số Hộ" : "Indicators", title: vi ? "Chỉ số Hộ (CS-HO)" : "HO Indicators" },
        { id: "propoor_photos", mobIco: "📷", label: photosTabLbl, title: photosLbl },
      ],
    };
  }

  if (blk === "NT") {
    return {
      pillarIcon: "🚜",
      secTitle: vi ? "QUẢN LÝ NÔNG TRẠI" : "SMALLHOLDER FARMS",
      mobPrimary: { id: "households", ico: "🚜", label: vi ? "Nông trại" : "Farms" },
      mainItems: [
        { id: "dashboard", icoKey: "dash", mobIco: "📊", label: vi ? "Tổng quan Nông trại" : "Farm Overview" },
        { id: "map", icoKey: "map", mobIco: "🗺️", label: vi ? "Bản đồ Vùng canh tác" : "Farm Polygon Map" },
      ],
      blockItems: [
        ...(hasView ? [{ id: "households", icoKey: "users", mobIco: "🚜", label: vi ? "Danh sách Nông trại" : "Farms List", mobDup: true }] : []),
        ...(hasView ? [{ id: "me", icoKey: "doc", mobIco: "📋", label: vi ? "Giám sát Nông trại" : "Farm Monitoring" }] : []),
        { id: "propoor_indicators", icoKey: "chart", mobIco: "📈", label: vi ? "Chỉ số Nông trại (CS-NT)" : "Farm Indicators" },
        { id: "propoor_leaders", icoKey: "home", mobIco: "🧑‍🌾", label: t("nav_propoor_leaders") },
        { id: "propoor_photos", icoKey: "cam", mobIco: "📷", label: photosLbl },
        ...(hasView ? [{ id: "quality", icoKey: "check", mobIco: "🔎", label: t("nav_quality") }] : []),
      ],
      planItems: [
        { id: "propoor_plan", icoKey: "cal", mobIco: "📅", label: vi ? "Kế hoạch Nông trại" : "Farm Workplan" },
        { id: "propoor_budget", icoKey: "wallet", mobIco: "💰", label: vi ? "Ngân sách Nông trại" : "Farm Budget" },
        { id: "reports", icoKey: "dl", mobIco: "📥", label: t("nav_reports") },
        ...(hasUsers ? [{ id: "users", icoKey: "lock", mobIco: "🔐", label: t("nav_users") }] : []),
      ],
      tabs: [
        { id: "dashboard", mobIco: "📊", label: vi ? "Tổng quan" : "Farm KPIs", title: vi ? "Tổng quan Nông trại" : "Farm KPIs" },
        ...(hasView ? [{ id: "households", mobIco: "🚜", label: vi ? "Nông trại" : "Farms", title: vi ? "Danh sách Nông trại" : "Farms List" }] : []),
        ...(hasView ? [{ id: "me", mobIco: "📋", label: vi ? "Giám sát" : "Monitoring", title: vi ? "Giám sát Nông trại" : "Farm Monitoring" }] : []),
        { id: "map", mobIco: "🗺️", label: vi ? "Vùng canh tác" : "Farm Map", title: vi ? "Bản đồ Vùng canh tác" : "Farm Polygon Map" },
        { id: "propoor_plan", mobIco: "📅", label: vi ? "Kế hoạch" : "Workplan", title: vi ? "Kế hoạch Nông trại" : "Farm Workplan" },
        { id: "propoor_budget", mobIco: "💰", label: vi ? "Ngân sách" : "Budget", title: vi ? "Ngân sách Nông trại" : "Farm Budget" },
        { id: "propoor_indicators", mobIco: "📈", label: vi ? "Chỉ số NT" : "Indicators", title: vi ? "Chỉ số Nông trại (CS-NT)" : "Farm Indicators" },
        { id: "propoor_photos", mobIco: "📷", label: photosTabLbl, title: photosLbl },
      ],
    };
  }

  // Default: ALL (Toàn dự án — giữ đầy đủ toàn bộ chức năng tổng hợp)
  return {
    pillarIcon: "🌐",
    secTitle: vi ? "QUẢN LÝ TOÀN DỰ ÁN" : "PROJECT MANAGEMENT",
    mobPrimary: { id: "households", ico: "👥", label: vi ? "Thành viên" : "Members" },
    mainItems: [
      { id: "dashboard", icoKey: "dash", mobIco: "📊", label: t("nav_dashboard") },
      { id: "map", icoKey: "map", mobIco: "🗺️", label: t("nav_map") },
    ],
    blockItems: [
      ...(hasView ? [{ id: "households", icoKey: "users", mobIco: "👥", label: vi ? "Thành viên" : "Members", mobDup: true }] : []),
      { id: "ho_plans", icoKey: "doc", mobIco: "🐄", label: vi ? "Kế hoạch Hộ cá thể (45)" : "Household Plans (45)" },
      { id: "mn_milk", icoKey: "doc", mobIco: "🥛", label: t("nav_mn_milk") },
      ...(hasView ? [{ id: "me", icoKey: "doc", mobIco: "📋", label: t("nav_me") }] : []),
      ...(hasView ? [{ id: "forms", icoKey: "doc", mobIco: "📝", label: t("nav_forms") }] : []),
      { id: "propoor_indicators", icoKey: "chart", mobIco: "📈", label: vi ? "Chỉ số & Báo cáo" : "Indicators & Report" },
      { id: "propoor_leaders", icoKey: "home", mobIco: "🧑‍🌾", label: t("nav_propoor_leaders") },
      { id: "propoor_photos", icoKey: "cam", mobIco: "📷", label: photosLbl },
      ...(hasView ? [{ id: "quality", icoKey: "check", mobIco: "🔎", label: t("nav_quality") }] : []),
    ],
    planItems: [
      { id: "propoor_plan", icoKey: "cal", mobIco: "📅", label: t("nav_propoor_plan") },
      { id: "propoor_budget", icoKey: "wallet", mobIco: "💰", label: t("nav_propoor_budget") },
      { id: "propoor_coord", icoKey: "users", mobIco: "🤝", label: t("nav_propoor_coord") },
      { id: "reports", icoKey: "dl", mobIco: "📥", label: t("nav_reports") },
      ...(hasUsers ? [{ id: "users", icoKey: "lock", mobIco: "🔐", label: t("nav_users") }] : []),
    ],
    tabs: [
      { id: "dashboard", mobIco: "📊", label: vi ? "Tổng quan" : "KPIs", title: vi ? "Tổng quan chỉ số" : "KPI Dashboard" },
      ...(hasView ? [{ id: "households", mobIco: "👥", label: vi ? "Thành viên" : "Members", title: vi ? "Danh sách Thành viên" : "Members" }] : []),
      { id: "ho_plans", mobIco: "🐄", label: vi ? "KH Hộ (45)" : "HH Plans", title: vi ? "Kế hoạch Hộ cá thể (45)" : "Household Plans (45)" },
      { id: "mn_milk", mobIco: "🥛", label: vi ? "Sữa hạt MN" : "Nut Milk", title: vi ? "Chương trình Sữa hạt Mầm non" : "School Nut Milk" },
      ...(hasView ? [{ id: "me", mobIco: "📋", label: vi ? "Thăm hộ" : "Visits", title: vi ? "Thăm hộ & Tiến độ" : "Field Visits" }] : []),
      { id: "propoor_plan", mobIco: "📅", label: vi ? "Kế hoạch" : "Workplan", title: vi ? "Kế hoạch Hoạt động" : "Workplan" },
      { id: "propoor_budget", mobIco: "💰", label: vi ? "Ngân sách" : "Budget", title: vi ? "Bảng Ngân sách" : "Budget" },
      { id: "propoor_indicators", mobIco: "📈", label: vi ? "Chỉ số" : "Indicators", title: vi ? "Chỉ số & Báo cáo Hợp nhất" : "Indicators & Report" },
      { id: "propoor_photos", mobIco: "📷", label: photosTabLbl, title: photosLbl },
    ],
  };
}

window.syncMobileBottomBar = function () {
  const nav = $("pp-mob-bottom");
  if (!nav) return;
  const vi = ppIsVi();
  const canV = id => (typeof canView === "function" ? canView(id) : true);
  const cfg = getPillarMenuConfig(PP.activeBlock || "ALL");
  let prim = cfg.mobPrimary;
  if (!canV(prim.id) || (prim.id === "households" && typeof can === "function" && !can("view"))) {
    prim = { id: "propoor_indicators", ico: "📈", label: vi ? "Chỉ số" : "KPIs" };
  }
  const btns = nav.querySelectorAll("button");
  if (btns[0]) { const sp = btns[0].querySelector("span:last-child"); if (sp) sp.textContent = vi ? "Trang chủ" : "Home"; }
  if (btns[1]) {
    const sp = btns[1].querySelector("span:last-child");
    if (sp) sp.textContent = vi ? "Tổng quan" : "Overview";
    btns[1].classList.toggle("active", S.view === "dashboard");
  }
  if (btns[2]) {
    const icoEl = btns[2].querySelector(".ico");
    const lblEl = btns[2].querySelector("span:last-child");
    if (icoEl) icoEl.textContent = prim.ico;
    if (lblEl) lblEl.textContent = prim.label;
    btns[2].setAttribute("data-mob-view", prim.id);
    btns[2].onclick = () => {
      const opts = {};
      if (prim.mnTab) opts.mnTab = prim.mnTab;
      if (prim.opsTab) opts.opsTab = prim.opsTab;
      if (prim.singleTeam) opts.singleTeam = true;
      if (prim.thtSection !== undefined) opts.thtSection = prim.thtSection;
      window.ppNavTo(prim.id, opts);
    };
    const primActive = prim.mnTab ? S.view === "mn_milk"
      : (prim.opsTab ? S.view === "propoor_ops" : S.view === prim.id);
    btns[2].classList.toggle("active", primActive);
  }
  if (btns[3]) {
    const sp = btns[3].querySelector("span:last-child");
    if (sp) sp.textContent = vi ? "Bản đồ" : "Map";
    btns[3].classList.toggle("active", S.view === "map");
  }
  if (btns[4]) {
    const sp = btns[4].querySelector("span:last-child");
    if (sp) sp.textContent = vi ? "Tất cả" : "All";
    btns[4].classList.toggle("active", document.body.classList.contains("mob-menu-open"));
  }
};

function renderSidebar() {
  const sb = $("pp-sidebar");
  const vi = ppIsVi();
  const activeBlk = PP.activeBlock || "ALL";
  const blk = PP.blocks.find(b => b.code === activeBlk);
  const blkLabel = blk ? (vi ? blk.name_vi : blk.name_en) : t("blk_all");
  const subLabel = ppActiveSubLabel();
  const cfg = getPillarMenuConfig(activeBlk);
  const pill = $("pp-active-pillar-pill");
  if (pill) {
    const fullPillTxt = `${blkLabel}${subLabel ? " • " + subLabel : ""}`;
    pill.innerHTML = `<span>${cfg.pillarIcon || "📌"}</span><span>${esc(fullPillTxt)}</span>`;
    pill.title = `${fullPillTxt} — ${vi ? "Bấm để về Trang chủ chọn chuyên đề" : "Click to return to Home"}`;
  }
  if (!sb) return;
  const canV = id => (typeof canView === "function" ? canView(id) : true);
  const renderSbItem = it => {
    if (!canV(it.id)) return "";
    const active = ppIsNavActive(it) ? " active" : "";
    const btn = `<button class="pp-sb-item${active}" onclick="${ppNavOnclick(it)}"><span class="pp-sb-ico pp-ico-${esc(it.id)}">${SB_ICONS[it.icoKey] || ""}</span><span>${esc(it.label)}</span></button>`;
    return it.mobDup ? `<div class="pp-sb-mob-dup">${btn}</div>` : btn;
  };

  const mainHtml = cfg.mainItems.map(renderSbItem).filter(Boolean).join("");
  const blockHtml = cfg.blockItems.map(renderSbItem).filter(Boolean).join("");
  const planHtml = cfg.planItems.map(renderSbItem).filter(Boolean).join("");

  sb.innerHTML = `
    <div class="pp-sb-head">
      <div class="sb-title">${esc(t("brand_title"))}</div>
      <div class="sb-sub" style="font-weight:700;color:#1B5E20;">${cfg.pillarIcon} ${esc(blkLabel)}</div>
      ${subLabel ? `<div style="margin-top:4px;padding:4px 8px;border-radius:4px;background:#DCFCE7;border:1px solid #86EFAC;color:#14532D;font-size:12px;font-weight:800;line-height:1.3;">📌 ${esc(subLabel)}</div>` : ""}
    </div>
    <div class="pp-sb-nav">
      <div class="pp-sb-mob-dup">
        <div class="pp-sb-sec">${vi ? "CHÍNH" : "MAIN"}</div>
        ${mainHtml}
      </div>

      <div class="pp-sb-sec">${esc(cfg.secTitle)}</div>
      ${blockHtml}

      ${planHtml ? `<div class="pp-sb-sec">${(typeof window.ppShowFunding === "function" && !window.ppShowFunding()) ? (vi ? "KẾ HOẠCH & BÁO CÁO" : "PLANNING & REPORTS") : (vi ? "KẾ HOẠCH & TÀI CHÍNH" : "PLANNING & FINANCE")}</div>${planHtml}` : ""}
    </div>
    <div class="pp-sb-foot">
      <div class="pp-sb-mob-actions">
        <button type="button" class="btn ghost sm" style="width:100%;justify-content:flex-start;" onclick="document.body.classList.remove('sb-open');if(typeof openMobileSettingsModal==='function')openMobileSettingsModal();">⚙️ ${vi ? "Cài đặt & Cập nhật" : "Settings & Updates"}</button>
        <button type="button" class="btn sm" style="width:100%;background:#DC2626;border-color:transparent;" onclick="logout();">
          ${esc(t("logout"))}
        </button>
      </div>
    </div>
  `;
}

function renderBlockTabs() {
  const el = $("pp-block-tabs");
  const mobHead = $("pp-mob-tabs-head");
  if (!el) return;
  if (S.view === "users" || S.view === "audit" || S.view === "safety") {
    el.innerHTML = "";
    if (mobHead) mobHead.innerHTML = "";
    syncMobileBottomBar();
    if (typeof renderLiveClock === "function") renderLiveClock();
    return;
  }
  const vi = ppIsVi();
  const activeBlk = PP.activeBlock || "ALL";
  const blk = PP.blocks.find(b => b.code === activeBlk);
  const blkLabel = blk ? (vi ? blk.name_vi : blk.name_en) : t("blk_all");
  const subLabel = ppActiveSubLabel();
  const cfg = getPillarMenuConfig(activeBlk);
  const canV = id => (typeof canView === "function" ? canView(id) : true);
  const tabs = cfg.tabs.filter(it => canV(it.id));

  if (mobHead) {
    mobHead.innerHTML = `
      <span class="pp-mob-th-title">${cfg.pillarIcon} ${esc(blkLabel)}${subLabel ? ` • ${esc(subLabel)}` : ""}</span>
      <button type="button" class="pp-mob-th-close" onclick="document.body.classList.remove('mob-menu-open');syncMobileBottomBar();" aria-label="${vi ? "Đóng" : "Close"}">✕</button>
    `;
  }

  el.innerHTML = tabs.map(it => {
    const active = ppIsNavActive(it) ? " active" : "";
    const ttl = it.title ? ` title="${esc(it.title)}"` : "";
    return `<button type="button" class="pp-tab-btn pp-tab-${esc(it.id)}${active}"${ttl} onclick="${ppNavOnclick(it)}"><span class="pp-tab-ico">${it.mobIco || ""}</span><span>${esc(it.label)}</span></button>`;
  }).join("");

  syncMobileBottomBar();
  if (typeof renderLiveClock === "function") renderLiveClock();
}

function openMobileSettings() {
  if (typeof toggleRibbonDropdown === "function") toggleRibbonDropdown("settings");
}

async function openPortal() {
  PP.activeBlock = "ALL";
  await go("portal");
}

async function openProjectWide(viewId) {
  const blks = allowedBlockCodes();
  PP.activeBlock = blks.length === 1 ? blks[0] : "ALL";
  await go(viewId);
}

async function selectPropoorBlock(code) {
  PP.activeBlock = code || "ALL";
  const sel = $("f-block");
  if (sel) sel.value = PP.activeBlock === "ALL" ? "" : PP.activeBlock;
  if (PP.activeBlock === "THT") {
    await go("tht_portal");
  } else if (PP.activeBlock === "MN") {
    await go("mn_portal");
  } else {
    await go("dashboard");
  }
}

async function openBlockView(code, viewId) {
  PP.activeBlock = code || "ALL";
  const sel = $("f-block");
  if (sel) sel.value = PP.activeBlock === "ALL" ? "" : PP.activeBlock;
  await go(viewId);
}

async function openBudgetFiltered(blockCode, sourceFilter) {
  if (typeof window.ppShowFunding === "function" && !window.ppShowFunding()) return;
  PP.activeBlock = blockCode || "ALL";
  PP.budgetSourceFilter = sourceFilter || "";
  const sel = $("f-block");
  if (sel) sel.value = PP.activeBlock === "ALL" ? "" : PP.activeBlock;
  await go("propoor_budget");
  setTimeout(() => {
    const tbl = document.getElementById("pp-budget-table-card");
    if (tbl) tbl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, 120);
}
window.openBudgetFiltered = openBudgetFiltered;

async function openHoPlansByBatch(batchCode) {
  PP.activeBlock = "HO";
  const sel = $("f-block");
  if (sel) sel.value = "HO";
  if (typeof HO_P !== "undefined") {
    HO_P.category = "ALL";
    HO_P.village = "ALL";
    HO_P.cycle = batchCode === "ACT-2026-02" ? "Đợt 1 - 2026" : (batchCode === "ACT-2026-03" ? "Chu kỳ 1 (2026-2029)" : "ALL");
  }
  await go("ho_plans");
}
window.openHoPlansByBatch = openHoPlansByBatch;

async function openMapForBlock(code) {
  await openBlockView(code, "map");
}

async function openBlockCommune(code, communeCode) {
  PP.activeBlock = code || "ALL";
  await go("households");
  if ($("f-block")) $("f-block").value = PP.activeBlock === "ALL" ? "" : PP.activeBlock;
  if ($("hl-commune")) {
    $("hl-commune").value = communeCode;
    if (typeof hlCommuneChanged === "function") hlCommuneChanged();
  }
  renderHouseholds();
}

function openProfileByChaId(chaId) {
  const h = S.hh.find(x => x.cha_id === chaId || x.smart_id === chaId);
  if (h && typeof openProfile === "function") openProfile(h.id);
}

async function openVillageOnMap(communeCode) {
  await go("map");
  if ($("mf-commune")) {
    $("mf-commune").value = communeCode;
    if (typeof mapFilterChanged === "function") mapFilterChanged("commune");
  }
}

async function openVillageHouseholds(communeCode) {
  if (!can("view")) return;
  await goHouseholds({ "hl-commune": communeCode });
}

// ------------------------------------------------------------------------------
// CONSOLIDATED 5-BLOCK REPORT & STANDARDIZED M&E INDICATORS
// ------------------------------------------------------------------------------
async function renderPropoorIndicators() {
  const host = $("v-propoor_indicators");
  if (!host) return;
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  const [rep, inds, per] = await Promise.all([
    api("/api/propoor/consolidated-report"),
    api("/api/propoor/indicators"),
    api("/api/propoor/periodic-records"),
  ]);
  PP.indicators = inds.indicators || [];
  PP.periodic = per.records || [];
  const vi = ppIsVi();
  const tot = rep.totals || {};

  const blkFilter = PP.activeBlock && PP.activeBlock !== "ALL" ? PP.activeBlock : "";
  const repBlk = blkFilter ? (rep.blocks || []).find(b => b.code === blkFilter) : null;
  const blkHhs = blkFilter ? (S.hh || []).filter(h => (h.target_group_code || "HO") === blkFilter) : [];
  const hoBlk = (rep.blocks || []).find(b => b.code === "HO");
  const dispEntities = blkFilter ? (repBlk ? repBlk.total_entities : blkHhs.length) : (hoBlk ? hoBlk.total_entities : (tot.entities || 0));
  const dispMcnv = blkFilter ? (repBlk ? (repBlk.mcnv_vnd || 0) : blkHhs.reduce((s, h) => s + (Number(h.support_amount_vnd) || 0), 0)) : (tot.budget_mcnv_vnd || 0);
  const dispCounterpart = blkFilter ? (repBlk && repBlk.counterpart_vnd != null ? repBlk.counterpart_vnd : blkHhs.reduce((s, h) => s + (Number(h.counterpart_vnd ?? h.counterpart_total_vnd) || 0), 0)) : (tot.budget_counterpart_vnd || 0);
  const dispTotalBudget = dispMcnv + dispCounterpart;
  const dispActs = blkFilter ? (PP.activities || []).filter(a => a.target_group_code === blkFilter).length : (tot.activities || 0);
  const visPeriodic = (blkFilter
    ? PP.periodic.filter(p => (p.cha_id || "").includes(`-${blkFilter}-`))
    : PP.periodic).filter(p => !(typeof window.ppIsFundingIndicator === "function" && window.ppIsFundingIndicator(p)));
  const visIndCount = (PP.indicators || []).filter(i => !(typeof window.ppIsFundingIndicator === "function" && window.ppIsFundingIndicator(i))).length;
  const cur = ppCurUnit();
  const targetBudgetBlk = blkFilter || "ALL";

  host.innerHTML = `
    <div class="page-head pp-one-row">
      <h2>${vi ? "Báo cáo Hợp nhất & Hệ thống Chỉ số Chuẩn hóa" : "Consolidated Report & M&E Indicators"}${blkFilter ? ` — ${esc(ppGroupShortLabel(blkFilter))}` : ""}</h2>
      <div class="pp-head-actions">
        <a class="btn ghost sm pp-mob-btn pp-excel-btn" href="/api/propoor/export-consolidated" onclick="downloadConsolidatedExcel(event)" title="${vi ? "Xuất Excel Hợp nhất (04 Chuyên đề)" : "Export Consolidated Excel (4 Groups)"}">${window.PP_ICO_EXCEL || "📥"}<span class="mob-lbl">${vi ? "Xuất Excel Hợp nhất (04 Chuyên đề)" : "Export Consolidated Excel (4 Groups)"}</span></a>
      </div>
    </div>

    <div class="kpi-grid" style="margin-bottom:14px;">
      <div class="kpi clickable" onclick="go('${can("view") ? "households" : "propoor_indicators"}')"><div class="lbl">${vi ? "Tổng thành viên" : "Total Members"}</div><div class="val">${ppFmt(dispEntities)}</div></div>
      <div class="kpi clickable pp-funding-only" onclick="openBudgetFiltered('${esc(targetBudgetBlk)}','')"><div class="lbl">${vi ? `Tổng kinh phí (${cur})` : `Total Budget (${cur})`}</div><div class="val">${ppMoney(dispTotalBudget)}</div></div>
      <div class="kpi clickable pp-funding-only" onclick="openBudgetFiltered('${esc(targetBudgetBlk)}','MCNV')"><div class="lbl">${vi ? `Ngân sách MCNV (${cur})` : `MCNV Budget (${cur})`}</div><div class="val" style="color:#107C41;">${ppMoney(dispMcnv)}</div></div>
      <div class="kpi clickable pp-funding-only" onclick="openBudgetFiltered('${esc(targetBudgetBlk)}','Hộ/THT đối ứng')"><div class="lbl">${vi ? `Vốn đối ứng (${cur})` : `Counterpart (${cur})`}</div><div class="val" style="color:#B45309;">${ppMoney(dispCounterpart)}</div></div>
      <div class="kpi clickable" onclick="go('propoor_plan')"><div class="lbl">${vi ? "Hoạt động / Chỉ số" : "Activities / Indicators"}</div><div class="val">${dispActs} / ${visIndCount || tot.indicators || 0}</div></div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <h3 style="margin-bottom:8px;">1. ${vi ? "Tổng hợp 04 Chuyên đề toàn Dự án PRO-POOR" : "Summary of All 4 Thematic Groups (PRO-POOR)"}</h3>
      <div class="tbl-wrap"><table>
        <thead><tr>
          <th>${vi ? "Mã Chuyên đề" : "Code"}</th>
          <th>${vi ? "Tên Chuyên đề" : "Group Name"}</th>
          <th>${vi ? "Tổng đối tượng" : "Total"}</th>
          <th>${vi ? "Hướng Phùng" : "Huong Phung"}</th>
          <th>${vi ? "Hướng Lập" : "Huong Lap"}</th>
          <th class="pp-funding-only">${vi ? `Kinh phí MCNV (${cur})` : `MCNV Budget (${cur})`}</th>
          <th class="pp-funding-only">${vi ? `Vốn đối ứng (${cur})` : `Counterpart (${cur})`}</th>
          <th class="pp-funding-only">${vi ? `Tổng kinh phí (${cur})` : `Total (${cur})`}</th>
          <th>${vi ? "Thao tác" : "Action"}</th>
        </tr></thead>
        <tbody>
          ${(rep.blocks || []).filter(b => !blkFilter || b.code === blkFilter).map(b => `<tr class="clickable" onclick="selectPropoorBlock('${esc(b.code)}')"${blkFilter === b.code ? ' style="background:#F0FDF4;font-weight:700;"' : ""}>
            <td><b style="color:#1B5E20;text-decoration:underline;">${esc(ppGroupShortLabel(b.code))}</b></td>
            <td>${esc(vi ? b.name_vi : b.name_en)}</td>
            <td style="text-align:right"><b>${ppFmt(b.total_entities)}</b> ${b.unit_label ? `<span class="muted" style="font-size:11.5px;">${esc(b.unit_label)}</span>` : ""}</td>
            <td style="text-align:right" class="clickable" onclick="event.stopPropagation();openBlockCommune('${esc(b.code)}','HP')">${ppFmt(b.hp_count)}</td>
            <td style="text-align:right" class="clickable" onclick="event.stopPropagation();openBlockCommune('${esc(b.code)}','HL')">${ppFmt(b.hl_count)}</td>
            <td style="text-align:right;color:#107C41;font-weight:700;" class="clickable pp-funding-only" onclick="event.stopPropagation();openBudgetFiltered('${esc(b.code)}','MCNV')">${ppMoney(b.mcnv_vnd)}</td>
            <td style="text-align:right;color:#B45309;" class="clickable pp-funding-only" onclick="event.stopPropagation();openBudgetFiltered('${esc(b.code)}','Hộ/THT đối ứng')">${ppMoney(b.counterpart_vnd || 0)}</td>
            <td style="text-align:right;font-weight:700;" class="clickable pp-funding-only" onclick="event.stopPropagation();openBudgetFiltered('${esc(b.code)}','')">${ppMoney(b.total_invest_vnd ?? ((b.mcnv_vnd || 0) + (b.counterpart_vnd || 0)))}</td>
            <td style="white-space:nowrap;" onclick="event.stopPropagation()">
              <button class="btn ghost sm" onclick="selectPropoorBlock('${esc(b.code)}')">${vi ? "Danh sách" : "List"}</button>
              <button class="btn ghost sm" onclick="openMapForBlock('${esc(b.code)}')">${vi ? "Bản đồ" : "Map"}</button>
            </td>
          </tr>`).join("")}
        </tbody>
      </table></div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <h3>2. ${vi ? "Danh mục Chỉ số Chuẩn hóa (Dùng chung nhiều chuyên đề / Đặc thù từng chuyên đề)" : "Standardized Indicators (Shared / Group-specific & Frequency)"}</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select id="pp-ind-scope" onchange="filterPropoorIndicators()">
            <option value="">${vi ? "Tất cả loại chỉ số" : "All indicator types"}</option>
            <option value="Chung">${vi ? "Dùng chung (nhiều chuyên đề)" : "Shared (Cross-group)"}</option>
            <option value="Riêng">${vi ? "Đặc thù chuyên đề" : "Group-specific"}</option>
          </select>
          <select id="pp-ind-grp" onchange="filterPropoorIndicators()" ${blkFilter ? 'style="display:none;"' : ""}>
            <option value="">${vi ? "Tất cả 04 Chuyên đề" : "All 4 Groups"}</option>
            ${allowedBlockCodes().map(c => `<option value="${c}" ${blkFilter === c ? "selected" : ""}>${esc(ppGroupLabel(c))}</option>`).join("")}
          </select>
          ${(me.role_code === "admin" || me.role_code === "project_manager" || can("manage_users")) ? `<button class="btn sm" onclick="openIndicatorForm()">+ ${vi ? "Thêm chỉ số" : "Add Indicator"}</button>` : ""}
        </div>
      </div>
      <div class="tbl-wrap" id="pp-ind-table"></div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <h3>3. ${vi ? "Bảng Chắt — Theo dõi Chỉ số Định kỳ theo Giai đoạn" : "Periodic M&E Measurements"}</h3>
        ${can("create", "edit") ? `<button class="btn sm" onclick="openPeriodicForm()">+ ${vi ? "Ghi nhận chỉ số định kỳ" : "Add Measurement"}</button>` : ""}
      </div>
      <div class="tbl-wrap"><table>
        <thead><tr>
          <th>${vi ? "Mã bản ghi" : "Record ID"}</th><th>${vi ? "Mã đối tượng" : "Entity ID"}</th><th>${vi ? "Mã Chỉ Số" : "Indicator"}</th><th>${vi ? "Kỳ báo cáo" : "Period"}</th>
          <th>${vi ? "Ngày" : "Date"}</th><th>${vi ? "Giá trị" : "Value"}</th><th>GPS</th><th>${vi ? "Ghi chú" : "Note"}</th>
          ${can("edit") ? `<th>${esc(t("common_actions"))}</th>` : ""}
        </tr></thead>
        <tbody>
          ${visPeriodic.map(p => `<tr>
            <td><b>${esc(p.chat_id)}</b></td>
            <td>
              ${p.cha_id && can("view") ? `<b class="clickable" style="color:#1B5E20;text-decoration:underline;" onclick="openProfileByChaId('${escJs(p.cha_id)}')">${esc(p.cha_id)}</b><a class="row-detail-only" href="javascript:void(0)" onclick="openProfileByChaId('${escJs(p.cha_id)}')">👤 ${vi ? "Mở Hồ sơ thành viên →" : "Open Member Profile →"}</a>` : esc(p.cha_id)}
            </td>
            <td><b class="clickable" style="color:#1B5E20;" onclick="go('propoor_plan')">${esc(p.indicator_code)}</b></td>
            <td>${esc(p.period_code)}</td>
            <td>${esc(p.collected_date)}</td>
            <td>${p.value_num !== null && p.value_num !== undefined ? ppFmt(p.value_num) : ""} ${esc(p.unit)} ${p.value_text ? `(${esc(p.value_text)})` : ""}</td>
            <td>${p.lat != null && p.lng != null ? `${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}` : "—"}</td>
            <td>${esc(p.note)}</td>
            ${can("edit") ? `<td style="white-space:nowrap;">
              <button class="btn ghost sm" onclick="openPeriodicForm(${p.id})">${vi ? "Sửa" : "Edit"}</button>
              ${can("delete") ? `<button class="btn ghost sm" onclick="deletePeriodic(${p.id})">${vi ? "Xóa" : "Del"}</button>` : ""}
            </td>` : ""}
          </tr>`).join("") || `<tr><td colspan="9" class="empty">${esc(t("common_none"))}</td></tr>`}
        </tbody>
      </table></div>
    </div>
  `;
  filterPropoorIndicators();
}

function ppScopeLabel(scope, vi) {
  if (scope === "Chung") return vi ? "Dùng chung (nhiều chuyên đề)" : "Shared (Cross-group)";
  if (scope === "Riêng") return vi ? "Đặc thù chuyên đề" : "Group-specific";
  return scope || "";
}

function filterPropoorIndicators() {
  const sc = val("pp-ind-scope");
  const gr = val("pp-ind-grp") || ((PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "");
  const vi = ppIsVi();
  const isPriv = me && (me.role_code === "admin" || me.role_code === "project_manager" || can("manage_users"));
  const rows = PP.indicators.filter(i =>
    !(typeof window.ppIsFundingIndicator === "function" && window.ppIsFundingIndicator(i)) &&
    (!sc || i.scope === sc) &&
    (!gr || (i.applicable_groups || "").includes(gr) || i.applicable_groups === "ALL")
  );
  const el = $("pp-ind-table");
  if (!el) return;
  el.innerHTML = `<table>
    <thead><tr>
      <th>${vi ? "Mã" : "Code"}</th><th>${vi ? "Loại chỉ số" : "Type"}</th><th>${vi ? "Chuyên đề" : "Groups"}</th>
      <th>${vi ? "Chu kỳ" : "Frequency"}</th><th>${vi ? "Tên chỉ số" : "Indicator"}</th>
      <th>${vi ? "ĐVT" : "Unit"}</th><th>${vi ? "Đầu kỳ" : "Baseline"}</th><th>${vi ? "Mục tiêu" : "Target"}</th>
      ${isPriv ? `<th>${esc(t("common_actions"))}</th>` : ""}
    </tr></thead>
    <tbody>${rows.map(r => {
      const grpBadges = (r.applicable_groups || "").split(",").map(g => g.trim()).filter(Boolean)
        .map(g => `<span class="badge clickable" onclick="selectPropoorBlock('${esc(g)}')">${esc(ppGroupLabel(g))}</span>`).join(" ");
      return `<tr>
        <td><b class="clickable" style="color:#1B5E20;text-decoration:underline;" onclick="go('propoor_plan')">${esc(r.code)}</b></td>
        <td><span class="badge ${r.scope === "Chung" ? "ok" : "warn"}">${esc(ppScopeLabel(r.scope, vi))}</span></td>
        <td>${grpBadges}</td>
        <td>${esc(r.frequency)}</td>
        <td>${esc(vi ? r.name_vi : (r.name_en || r.name_vi))}</td>
        <td>${esc(r.unit)}</td>
        <td>${esc(r.baseline_value)}</td>
        <td>${esc(r.target_value)}</td>
        ${isPriv ? `<td style="white-space:nowrap">
          <button class="btn ghost sm" onclick="openIndicatorForm(${r.id})">✏️</button>
          <button class="btn danger sm" onclick="deleteIndicator(${r.id}, '${escJs(r.code)}')">🗑️</button>
        </td>` : ""}
      </tr>`;
    }).join("")}</tbody>
  </table>`;
}

function openIndicatorForm(editId) {
  const vi = ppIsVi();
  const ind = editId ? PP.indicators.find(x => x.id === editId) : {};
  const grps = new Set((ind.applicable_groups || "ALL").split(",").map(s => s.trim()).filter(Boolean));
  const freqOpts = ["1 lần (Đầu kỳ)", "1 lần (Thành lập)", "1 lần (Đăng ký)", "1 lần (Thiết lập)", "1 lần (Theo đợt)", "Theo giai đoạn (Quý/6T)", "Theo giai đoạn (BL/ML/EL)", "Theo giai đoạn (Học kỳ)", "Theo giai đoạn (Năm)"];
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:680px">
        <div class="modal-head"><h3>${editId ? (vi ? "Cập nhật Chỉ số Báo cáo" : "Edit Indicator") : (vi ? "Thêm Chỉ số Báo cáo Mới" : "Add New Indicator")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitIndicator(event, ${editId || "null"})">
          <div class="form-grid">
            <div><label class="fl">${vi ? "Mã chỉ số (VD: CS-HO06)" : "Code"}</label><input id="di-code" value="${esc(ind.code || "")}" ${editId ? "readonly" : ""} required></div>
            <div><label class="fl">${vi ? "Loại chỉ số" : "Indicator Type"}</label>
              <select id="di-scope">
                <option value="Chung" ${ind.scope === "Chung" ? "selected" : ""}>${vi ? "Dùng chung (nhiều chuyên đề)" : "Shared (Cross-group)"}</option>
                <option value="Riêng" ${ind.scope === "Riêng" ? "selected" : ""}>${vi ? "Đặc thù chuyên đề" : "Group-specific"}</option>
              </select>
            </div>
            <div class="full"><label class="fl">${vi ? "Chuyên đề áp dụng" : "Applicable Groups"}</label>
              <div style="display:flex;gap:12px;flex-wrap:wrap;padding:6px 0">
                <label><input type="checkbox" id="di-grp-all" ${grps.has("ALL") ? "checked" : ""} onchange="document.querySelectorAll('.di-grp-cb').forEach(c=>c.checked=this.checked)"> ${esc(ppGroupLabel("ALL"))}</label>
                ${["THT", "HO", "NT", "MN"].map(c => `<label><input type="checkbox" class="di-grp-cb" value="${c}" ${(grps.has("ALL") || grps.has(c)) ? "checked" : ""}> ${esc(ppGroupLabel(c))}</label>`).join("")}
              </div>
            </div>
            <div><label class="fl">${vi ? "Chu kỳ theo dõi" : "Frequency"}</label>
              <select id="di-freq">
                ${freqOpts.map(f => `<option value="${esc(f)}" ${ind.frequency === f ? "selected" : ""}>${esc(f)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Đơn vị tính" : "Unit"}</label><input id="di-unit" value="${esc(ind.unit || "")}" required></div>
            <div class="full"><label class="fl">${vi ? "Tên chỉ số (Tiếng Việt)" : "Name (VI)"}</label><input id="di-nvi" value="${esc(ind.name_vi || "")}" required></div>
            <div class="full"><label class="fl">${vi ? "Tên chỉ số (Tiếng Anh)" : "Name (EN)"}</label><input id="di-nen" value="${esc(ind.name_en || "")}"></div>
            <div><label class="fl">${vi ? "Giá trị đầu kỳ" : "Baseline"}</label><input id="di-bl" value="${esc(ind.baseline_value || "0")}"></div>
            <div><label class="fl">${vi ? "Mục tiêu" : "Target"}</label><input id="di-tgt" value="${esc(ind.target_value || "")}"></div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${esc(t("common_save"))}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
}

async function submitIndicator(e, editId) {
  e.preventDefault();
  const checked = [...document.querySelectorAll(".di-grp-cb:checked")].map(c => c.value);
  const applicable_groups = (chk("di-grp-all") || checked.length === 4 || checked.length === 0) ? "ALL" : checked.join(",");
  const body = {
    code: val("di-code").trim().toUpperCase(),
    scope: val("di-scope"),
    applicable_groups,
    frequency: val("di-freq"),
    name_vi: val("di-nvi").trim(),
    name_en: val("di-nen").trim(),
    unit: val("di-unit").trim(),
    baseline_value: val("di-bl").trim(),
    target_value: val("di-tgt").trim(),
  };
  try {
    if (editId) await api(`/api/propoor/indicators/${editId}`, { method: "PUT", body });
    else await api("/api/propoor/indicators", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderPropoorIndicators();
  } catch (err) { toast(err.message, true); }
}

async function deleteIndicator(id, code) {
  if (!confirm(ppIsVi() ? `Xóa chỉ số "${code}"?` : `Delete indicator "${code}"?`)) return;
  try {
    await api(`/api/propoor/indicators/${id}`, { method: "DELETE" });
    toast(t("saved_ok"));
    await renderPropoorIndicators();
  } catch (err) { toast(err.message, true); }
}

async function downloadConsolidatedExcel(e) {
  if (e) e.preventDefault();
  return downloadFile("/api/propoor/export-consolidated", `PROPOOR_BaoCao_HopNhat_04ChuyenDe_${today()}.xlsx`);
}

function openPeriodicForm(editId) {
  const vi = ppIsVi();
  const p = editId ? PP.periodic.find(x => x.id === editId) : {};
  const indOpts = PP.indicators
    .filter(i => !(typeof window.ppIsFundingIndicator === "function" && window.ppIsFundingIndicator(i)))
    .map(i => `<option value="${esc(i.code)}" ${p.indicator_code === i.code ? "selected" : ""}>${esc(i.code)} — ${esc(vi ? i.name_vi : i.name_en)}</option>`).join("");
  const chaOpts = S.hh.map(h => `<option value="${esc(h.cha_id || h.smart_id)}" ${p.cha_id === (h.cha_id || h.smart_id) ? "selected" : ""}>${esc(h.cha_id || h.smart_id)} — ${esc(h.head_name)}</option>`).join("");
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:540px">
        <div class="modal-head"><h3>${editId ? (vi ? "Cập nhật Chỉ số Định kỳ" : "Edit Measurement") : (vi ? "Ghi nhận Chỉ số Định kỳ" : "Add Periodic Measurement")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitPeriodic(event, ${editId || "null"})">
          <div class="form-grid">
            <div class="full"><label class="fl">${vi ? "Chỉ số M&E" : "Indicator"}</label><select id="dp-ind" required>${indOpts}</select></div>
            <div class="full"><label class="fl">${vi ? "Đối tượng hưởng lợi" : "Beneficiary Entity"}</label><select id="dp-cha">${chaOpts}</select></div>
            <div><label class="fl">${vi ? "Kỳ báo cáo" : "Period"}</label><input id="dp-period" value="${esc(p.period_code || "2026-Q4")}" required></div>
            <div><label class="fl">${vi ? "Ngày thu thập" : "Date"}</label><input type="date" id="dp-date" value="${esc(p.collected_date || today())}"></div>
            <div><label class="fl">${vi ? "Giá trị số" : "Numeric Value"}</label><input type="number" step="any" id="dp-vnum" value="${p.value_num != null ? p.value_num : ""}"></div>
            <div><label class="fl">${vi ? "Giá trị chữ / Mô tả" : "Text Value"}</label><input id="dp-vtxt" value="${esc(p.value_text || "")}"></div>
            <div><label class="fl">${vi ? "Vĩ độ GPS" : "GPS Latitude"}</label><input type="number" step="any" id="dp-lat" value="${p.lat != null ? p.lat : ""}"></div>
            <div><label class="fl">${vi ? "Kinh độ GPS" : "GPS Longitude"}</label><input type="number" step="any" id="dp-lng" value="${p.lng != null ? p.lng : ""}"></div>
            <div class="full"><button type="button" class="btn ghost sm" onclick="periodicUseGps()">📍 ${vi ? "Lấy GPS hiện tại" : "Use Current GPS"}</button></div>
            <div class="full"><label class="fl">${vi ? "Ghi chú" : "Note"}</label><textarea id="dp-note">${esc(p.note || "")}</textarea></div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${esc(t("common_save"))}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
}

function periodicUseGps() {
  navigator.geolocation.getCurrentPosition(
    pos => {
      if ($("dp-lat")) $("dp-lat").value = pos.coords.latitude.toFixed(6);
      if ($("dp-lng")) $("dp-lng").value = pos.coords.longitude.toFixed(6);
    },
    () => toast(t("gps_unavailable"), true), { enableHighAccuracy: true, timeout: 15000 }
  );
}

async function submitPeriodic(e, editId) {
  e.preventDefault();
  const chaVal = val("dp-cha");
  const matchedHh = (typeof S !== "undefined" && Array.isArray(S.households))
    ? S.households.find(h => (h.cha_id && h.cha_id === chaVal) || (h.smart_id && h.smart_id === chaVal))
    : null;
  const body = {
    household_id: matchedHh ? matchedHh.id : null,
    indicator_code: val("dp-ind"),
    cha_id: chaVal,
    period_code: val("dp-period"),
    collected_date: val("dp-date"),
    value_num: val("dp-vnum") ? Number(val("dp-vnum")) : null,
    value_text: val("dp-vtxt"),
    lat: val("dp-lat") !== "" ? Number(val("dp-lat")) : null,
    lng: val("dp-lng") !== "" ? Number(val("dp-lng")) : null,
    note: val("dp-note"),
  };
  try {
    if (editId) await api(`/api/propoor/periodic-records/${editId}`, { method: "PUT", body });
    else await api("/api/propoor/periodic-records", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderPropoorIndicators();
  } catch (err) { toast(err.message, true); }
}

async function deletePeriodic(id) {
  if (!confirm(ppIsVi() ? "Xóa bản ghi chỉ số này?" : "Delete this measurement?")) return;
  try {
    await api(`/api/propoor/periodic-records/${id}`, { method: "DELETE" });
    await renderPropoorIndicators();
  } catch (err) { toast(err.message, true); }
}

// ------------------------------------------------------------------------------
// WORKPLAN & ACTIVITIES BUILDER
// ------------------------------------------------------------------------------
async function renderPropoorPlan() {
  const host = $("v-propoor_plan");
  if (!host) return;
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  const [actRes, indRes, evalRes] = await Promise.all([
    api("/api/propoor/activities"),
    PP.indicators.length ? Promise.resolve({ indicators: PP.indicators }) : api("/api/propoor/indicators"),
    api("/api/propoor/activity-evaluations").catch(() => ({ items: [] })),
  ]);
  PP.activities = actRes.activities || [];
  PP.activityEvals = evalRes.items || [];
  if (indRes.indicators) PP.indicators = indRes.indicators;
  const vi = ppIsVi();
  const blkFilter = PP.activeBlock && PP.activeBlock !== "ALL" ? PP.activeBlock : "";
  const visActs = blkFilter
    ? PP.activities.filter(a => a.target_group_code === blkFilter)
    : PP.activities;
  const visEvals = blkFilter
    ? PP.activityEvals.filter(ev => ev.target_group_code === blkFilter)
    : PP.activityEvals;
  const cur = ppCurUnit();
  const canEval = can("create", "edit");
  const alertFn = typeof ppComputeActivityAlert === "function" ? ppComputeActivityAlert : (() => ({ level: "ok", label: "", cls: "" }));
  const actAlerts = visActs.map(a => ({ a, al: alertFn(a) }));
  const cntOver = actAlerts.filter(x => x.al.level === "overdue").length;
  const cntSoon = actAlerts.filter(x => x.al.level === "due_soon").length;
  const cntUp = actAlerts.filter(x => x.al.level === "upcoming").length;
  const cntOk = actAlerts.filter(x => x.al.level === "ok").length;

  host.innerHTML = `
    <div class="page-head pp-one-row">
      <h2>${vi ? "Xây dựng Kế hoạch & Quản lý Hoạt động" : "Workplan & Activity Management"}${blkFilter ? ` — ${esc(ppGroupShortLabel(blkFilter))}` : (vi ? " (04 Chuyên đề)" : " (4 Thematic Groups)")}</h2>
      <div id="pp-plan-filter-slot" class="excel-inline-slot" data-hide-count="1" style="margin-left:0;flex:1 1 200px;max-width:340px;justify-content:flex-start;"></div>
      <div class="pp-head-actions">
        ${canEval && visActs.length ? `<button class="btn ghost sm pp-mob-btn" onclick="openActivityEvalForm(${visActs[0].id})" title="${vi ? "+ Đánh giá Hoạt động & Chỉ số" : "+ Evaluate Activity & KPIs"}"><span aria-hidden="true">⭐</span><span class="mob-lbl">${vi ? "Đánh giá Hoạt động & Chỉ số" : "Evaluate Activity & KPIs"}</span></button>` : ""}
        ${can("create", "edit") ? `<button class="btn sm pp-mob-btn" onclick="openActivityForm()" title="${vi ? "+ Thêm hoạt động / kế hoạch" : "+ Add Activity"}"><span aria-hidden="true">＋</span><span class="mob-lbl">${vi ? "Thêm hoạt động / kế hoạch" : "Add Activity"}</span></button>` : ""}
      </div>
    </div>
    <div class="pp-toolbar-row">
      <div class="pp-alert-summary pp-mob-scroll-row" style="margin:0;">
        <b>⏱️ ${vi ? "Tiến độ:" : "Alerts:"}</b>
        <span class="pp-alt-badge pp-alt-red">🔴 ${vi ? "Quá hạn" : "Overdue"}: ${cntOver}</span>
        <span class="pp-alt-badge pp-alt-orange">🟠 ${vi ? "Sắp đến hạn" : "Due Soon"}: ${cntSoon}</span>
        <span class="pp-alt-badge pp-alt-yellow">🟡 ${vi ? "Sắp tới" : "Upcoming"}: ${cntUp}</span>
        <span class="pp-alt-badge pp-alt-ok">🟢 ${vi ? "Đúng tiến độ" : "On Track"}: ${cntOk}</span>
      </div>
    </div>
    <div class="card">
      <div class="tbl-wrap"><table data-excel-slot="pp-plan-filter-slot">
        <thead><tr>
          <th>${vi ? "Mã HĐ" : "Code"}</th><th>${vi ? "Hoạt động" : "Activity"}</th><th>${vi ? "Chuyên đề" : "Group"}</th>
          <th>${vi ? "Thời gian & Cảnh báo" : "Timeframe & Alert"}</th><th>${vi ? "Địa điểm" : "Location"}</th>
          <th>${vi ? "Nhân sự tham gia" : "Participants"}</th><th>${vi ? "Chỉ số áp dụng" : "Indicators"}</th>
          <th class="pp-funding-only">${vi ? `Ngân sách (${cur})` : `Budget (${cur})`}</th><th>${vi ? "Trạng thái" : "Status"}</th>
          ${canEval ? `<th>${esc(t("common_actions"))}</th>` : ""}
        </tr></thead>
        <tbody>
          ${actAlerts.map(({ a, al }) => `<tr class="clickable" onclick="if(typeof openPlanDetailModal==='function')openPlanDetailModal(${a.id})" style="${al.level === "overdue" ? "background:#FEF2F2;" : al.level === "due_soon" ? "background:#FFF7ED;" : ""}">
            <td><b style="color:#107C41;text-decoration:underline;">${esc(a.code)}</b></td>
            <td><b>${esc(vi ? a.title_vi : (a.title_en || a.title_vi))}</b>${(() => { const nt = typeof window.ppSanitizeFundingText === "function" ? window.ppSanitizeFundingText(a.notes) : a.notes; return nt ? `<div class="muted" style="font-size:12px">${esc(nt)}</div>` : ""; })()}</td>
            <td><span class="badge clickable" onclick="event.stopPropagation();selectPropoorBlock('${esc(a.target_group_code)}')">${esc(ppGroupShortLabel(a.target_group_code))}</span></td>
            <td>
              <div>${esc(a.start_date)} → ${esc(a.end_date)}</div>
              ${al.label ? `<div style="margin-top:3px"><span class="pp-alt-badge ${al.cls}">${esc(al.label)}</span></div>` : ""}
            </td>
            <td>${esc(a.commune_code)} ${a.village_code ? `(${esc(a.village_code)})` : ""}<div class="muted" style="font-size:12px">${esc(a.location_detail)}</div></td>
            <td>${esc(a.participants)}</td>
            <td><code class="clickable" style="color:#1B5E20;text-decoration:underline;" onclick="event.stopPropagation();openBlockView('${esc(a.target_group_code)}','propoor_indicators')">${esc(typeof window.ppSanitizeIndicatorCodes === "function" ? window.ppSanitizeIndicatorCodes(a.indicator_codes) : a.indicator_codes)}</code></td>
            <td style="text-align:right" class="clickable pp-funding-only" onclick="event.stopPropagation();openBudgetFiltered('${esc(a.target_group_code)}','')"><b>${ppMoney(a.budget_planned)}</b><div class="muted" style="font-size:11px">${esc(a.budget_source)}</div></td>
            <td><span class="badge ${a.status === "completed" ? "ok" : a.status === "in_progress" ? "warn" : ""}">${esc(ppActStatusLabel(a.status))}</span></td>
            ${canEval ? `<td style="white-space:nowrap" onclick="event.stopPropagation()">
              <button class="btn ghost sm" title="${vi ? "Đánh giá hoạt động" : "Evaluate activity"}" onclick="openActivityEvalForm(${a.id})">+ ${vi ? "Đánh giá" : "Eval"}</button>
              ${can("edit") ? `<button class="btn ghost sm" onclick="openActivityForm(${a.id})">✏️</button>` : ""}
              ${can("delete") ? `<button class="btn ghost sm" onclick="deleteActivity(${a.id})">🗑️</button>` : ""}
            </td>` : ""}
          </tr>`).join("") || `<tr><td colspan="10" class="empty">${esc(t("common_none"))}</td></tr>`}
        </tbody>
      </table></div>
    </div>

    <div class="card" style="margin-top:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
        <h3 style="margin:0;color:#1B5E20">${vi ? "📊 Lịch sử Đánh giá Hoạt động & Bộ Chỉ số" : "Activity & Indicator Evaluation Log"}</h3>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-left:auto;">
          <div id="pp-eval-filter-slot" class="excel-inline-slot"></div>
          ${canEval && visActs.length ? `<button class="btn sm" onclick="openActivityEvalForm(${visActs[0].id})">+ ${vi ? "Đánh giá Hoạt động & Chỉ số" : "New Activity Evaluation"}</button>` : ""}
        </div>
      </div>
      <div class="tbl-wrap"><table data-excel-slot="pp-eval-filter-slot">
        <thead><tr>
          <th>${vi ? "Ngày ĐG" : "Date"}</th><th>${vi ? "Giai đoạn" : "Phase"}</th><th>${vi ? "Hoạt động" : "Activity"}</th><th>${vi ? "Chuyên đề" : "Group"}</th>
          <th>${vi ? "Người đánh giá" : "Evaluator"}</th><th>${vi ? "Tiến độ" : "Progress"}</th>
          <th>${vi ? "Chỉ số đã ghi nhận" : "Indicators Recorded"}</th><th>${vi ? "Kết quả / Ghi nhận" : "Result Summary"}</th>
          <th>GPS</th><th>${vi ? "Trạng thái" : "Status"}</th>
          ${can("edit") ? `<th>${esc(t("common_actions"))}</th>` : ""}
        </tr></thead>
        <tbody>
          ${visEvals.map(ev => {
            const ivs = Array.isArray(ev.indicator_values) ? ev.indicator_values : [];
            const ivPreview = ivs.slice(0, 3).map(x => `<div><b>${esc(x.code)}</b>: ${esc(x.value)}</div>`).join("");
            const ivMore = ivs.length > 3 ? `<div class="muted">+${ivs.length - 3} chỉ số khác</div>` : "";
            return `<tr class="clickable" onclick="openActivityEvalDetailModal(${ev.id})" title="${vi ? "Bấm để xem chi tiết đầy đủ bộ chỉ số & kết quả" : "Click for full evaluation details"}">
            <td>${esc(ev.eval_date)}</td>
            <td><span class="badge ok">${esc(ev.eval_phase || "Theo hoạt động kế hoạch")}</span></td>
            <td><b>${esc(ev.activity_code)}</b><div class="muted" style="font-size:12px">${esc(ev.activity_title)}</div></td>
            <td><span class="badge">${esc(ppGroupShortLabel(ev.target_group_code))}</span></td>
            <td>${esc(ev.evaluator_name)}</td>
            <td><b>${ev.progress_pct}%</b></td>
            <td style="font-size:12px">${ivs.length ? `${ivPreview}${ivMore}` : `<span class="muted">–</span>`}</td>
            <td>${esc(ev.result_summary)}${ev.issues ? `<div class="muted" style="font-size:11px">⚠️ ${esc(ev.issues)}</div>` : ""}</td>
            <td>${ev.lat != null && ev.lng != null ? `<code>${Number(ev.lat).toFixed(5)}, ${Number(ev.lng).toFixed(5)}</code>` : `<span class="muted">–</span>`}</td>
            <td><span class="badge">${esc(ev.status)}</span></td>
            ${can("edit") ? `<td style="white-space:nowrap" onclick="event.stopPropagation()">
              <button class="btn ghost sm" onclick="openActivityEvalForm(${ev.activity_id}, ${ev.id})">✏️</button>
              ${can("delete") ? `<button class="btn ghost sm" onclick="deleteActivityEval(${ev.id})">🗑️</button>` : ""}
            </td>` : ""}
          </tr>`;
          }).join("") || `<tr><td colspan="11" class="empty">${vi ? "Chưa có bản ghi đánh giá nào. Bấm '+ Đánh giá' ở hoạt động phía trên để ghi nhận." : "No evaluations recorded yet."}</td></tr>`}
        </tbody>
      </table></div>
    </div>
  `;
}

function openActivityEvalDetailModal(evalId) {
  const ev = (PP.activityEvals || []).find(x => x.id === evalId);
  if (!ev) return;
  const vi = ppIsVi();
  const ivs = Array.isArray(ev.indicator_values) ? ev.indicator_values : [];
  closeDynModal();
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)closeDynModal()">
      <div class="modal-box" style="max-width:760px;max-height:90vh;overflow-y:auto;">
        <div class="modal-head">
          <h3>📊 ${vi ? "Chi tiết Đánh giá Hoạt động" : "Activity Evaluation Detail"} — ${esc(ev.activity_code)}</h3>
          <button type="button" class="x-btn" onclick="closeDynModal()">✕</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin-bottom:12px;">
          <div class="card" style="margin:0;padding:8px 10px;background:#F8FAFC;"><div class="muted" style="font-size:11.5px;">${vi ? "Hoạt động" : "Activity"}</div><b>${esc(ev.activity_title || ev.activity_code)}</b></div>
          <div class="card" style="margin:0;padding:8px 10px;background:#F8FAFC;"><div class="muted" style="font-size:11.5px;">${vi ? "Chuyên đề / Giai đoạn" : "Group / Phase"}</div><b>${esc(ppGroupShortLabel(ev.target_group_code))} • ${esc(ev.eval_phase || "")}</b></div>
          <div class="card" style="margin:0;padding:8px 10px;background:#F8FAFC;"><div class="muted" style="font-size:11.5px;">${vi ? "Người đánh giá / Ngày" : "Evaluator / Date"}</div><b>${esc(ev.evaluator_name)} (${esc(ev.eval_date)})</b></div>
          <div class="card" style="margin:0;padding:8px 10px;background:#F0FDF4;"><div class="muted" style="font-size:11.5px;">${vi ? "Tiến độ & Trạng thái" : "Progress & Status"}</div><b style="color:#107C41;font-size:15px;">${ev.progress_pct}%</b> <span class="badge">${esc(ev.status)}</span></div>
        </div>
        ${ev.result_summary ? `<div class="card" style="margin-bottom:10px;background:#F8FAFC;font-size:13px;"><b>${vi ? "Kết quả ghi nhận:" : "Result Summary:"}</b><div style="margin-top:4px;white-space:pre-wrap;">${esc(ev.result_summary)}</div></div>` : ""}
        ${ev.issues ? `<div class="card" style="margin-bottom:10px;background:#FFFBEB;font-size:13px;border-color:#FCD34D;"><b style="color:#B45309;">⚠️ ${vi ? "Khó khăn / Khuyến nghị:" : "Issues / Recommendations:"}</b><div style="margin-top:4px;white-space:pre-wrap;">${esc(ev.issues)}</div></div>` : ""}
        ${ev.lat != null && ev.lng != null ? `<div style="font-size:12.5px;margin-bottom:10px;">📍 <b>GPS:</b> <code>${Number(ev.lat).toFixed(6)}, ${Number(ev.lng).toFixed(6)}</code></div>` : ""}
        <div class="card" style="margin-bottom:12px;">
          <b style="color:#1B5E20;">📋 ${vi ? `Bộ chỉ số đã ghi nhận (${ivs.length})` : `Recorded Indicators (${ivs.length})`}</b>
          ${ivs.length ? `<div class="tbl-wrap" style="margin-top:6px;"><table>
            <thead><tr><th>${vi ? "Mã" : "Code"}</th><th>${vi ? "Tên chỉ số" : "Indicator"}</th><th>${vi ? "Giá trị" : "Value"}</th><th>${vi ? "Ghi chú" : "Note"}</th></tr></thead>
            <tbody>${ivs.map(x => `<tr><td><b>${esc(x.code)}</b></td><td>${esc(x.name || "")}</td><td><b style="color:#107C41;">${esc(x.value)}</b></td><td>${esc(x.note || "—")}</td></tr>`).join("")}</tbody>
          </table></div>` : `<div class="muted" style="margin-top:6px;">${vi ? "Chưa có chỉ số cụ thể nào được chấm." : "No indicator values recorded."}</div>`}
        </div>
        <div class="form-actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <button type="button" class="btn ghost sm" onclick="closeDynModal();if(typeof openPlanDetailModal==='function')openPlanDetailModal(${ev.activity_id})">🔍 ${vi ? "Xem Hoạt động gốc" : "View Parent Activity"}</button>
          <div style="display:flex;gap:6px;">
            ${can("edit") ? `<button type="button" class="btn sm" onclick="closeDynModal();openActivityEvalForm(${ev.activity_id}, ${ev.id})">✏️ ${vi ? "Sửa đánh giá" : "Edit Evaluation"}</button>` : ""}
            <button type="button" class="btn ghost" onclick="closeDynModal()">${vi ? "Đóng" : "Close"}</button>
          </div>
        </div>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
}
window.openActivityEvalDetailModal = openActivityEvalDetailModal;

function allowedBlockCodes() {
  const all = ["THT", "HO", "NT", "MN"];
  const raw = (typeof me !== "undefined" && me && me.allowed_blocks) ? me.allowed_blocks : "ALL";
  if (!raw || raw.toUpperCase() === "ALL") return all;
  const set = new Set(raw.split(",").map(s => s.trim().toUpperCase()).filter(Boolean));
  const res = all.filter(c => set.has(c));
  return res.length ? res : all;
}

function renderEvalIndicatorsBox(tgCode, savedValues) {
  const box = $("de-ind-box");
  if (!box) return;
  const vi = ppIsVi();
  const savedMap = {};
  (savedValues || []).forEach(v => { if (v && v.code) savedMap[v.code] = v; });
  const inds = (PP.indicators || []).filter(i => {
    if (typeof window.ppIsFundingIndicator === "function" && window.ppIsFundingIndicator(i)) return false;
    if (!tgCode || tgCode === "ALL") return true;
    const grps = (i.applicable_groups || "").split(",").map(s => s.trim());
    return grps.includes("ALL") || grps.includes(tgCode);
  });
  if (!inds.length) {
    box.innerHTML = `<div class="muted">${vi ? "Không có chỉ số nào cho chuyên đề này." : "No indicators for this group."}</div>`;
    return;
  }
  box.innerHTML = `
    <datalist id="de-ind-presets">
      <option value="Đạt"></option><option value="Chưa đạt"></option><option value="Có"></option><option value="Không"></option>
      <option value="80%"></option><option value="85%"></option><option value="90%"></option><option value="95%"></option><option value="100%"></option>
      <option value="4/5 điểm"></option><option value="5/5 điểm"></option><option value="Tăng >= 20%"></option><option value="Ổn định"></option>
    </datalist>
    <div style="font-weight:700;color:#1B5E20;margin-bottom:6px">${vi ? `Bộ chỉ số Giám sát & Đánh giá chuyên đề ${esc(ppGroupShortLabel(tgCode))} (${inds.length} chỉ số — chọn đáp án gợi ý hoặc nhập số)` : `Indicators for ${esc(ppGroupShortLabel(tgCode))} (${inds.length})`}</div>
    <div class="de-ind-scroll" style="max-height:340px;overflow:auto;border:1px solid #d1d5db;border-radius:8px;background:#fff">
      <table id="de-ind-tbl" style="width:100%;font-size:13px;border-collapse:collapse">
        <thead style="position:sticky;top:0;background:#1B5E20;color:#fff;z-index:2">
          <tr>
            <th style="text-align:left;padding:7px 8px;width:36%">${vi ? "Mã / Chỉ số" : "Code / Indicator"}</th>
            <th style="text-align:left;padding:7px 8px;width:20%">${vi ? "ĐVT & Mục tiêu" : "Unit & Target"}</th>
            <th style="text-align:left;padding:7px 8px;width:22%">${vi ? "Giá trị (Droplist / Nhập)" : "Value"}</th>
            <th style="text-align:left;padding:7px 8px;width:22%">${vi ? "Ghi chú" : "Note"}</th>
          </tr>
        </thead>
        <tbody>
          ${inds.map(i => {
            const sv = savedMap[i.code] || {};
            return `<tr class="de-ind-row" data-code="${esc(i.code)}" data-name="${esc(i.name_vi)}" data-unit="${esc(i.unit)}">
              <td data-lbl="${vi ? "Chỉ số" : "Indicator"}" style="padding:6px 8px;border-bottom:1px solid #f1f5f9"><b>${esc(i.code)}</b> — ${esc(vi ? i.name_vi : (i.name_en || i.name_vi))}<div class="muted" style="font-size:11px">${esc(i.frequency)}</div></td>
              <td data-lbl="${vi ? "ĐVT & Mục tiêu" : "Unit & Target"}" style="padding:6px 8px;border-bottom:1px solid #f1f5f9">${esc(i.unit)}<div class="muted" style="font-size:11px">MT: ${esc(i.target_value)}</div></td>
              <td data-lbl="${vi ? "Giá trị" : "Value"}" style="padding:5px 8px;border-bottom:1px solid #f1f5f9"><input class="de-ind-val" list="de-ind-presets" value="${esc(sv.value || "")}" placeholder="${esc(i.unit)}" style="width:100%;padding:6px 8px;font-size:13.5px;border:1px solid #CBD5E1;border-radius:4px"></td>
              <td data-lbl="${vi ? "Ghi chú" : "Note"}" style="padding:5px 8px;border-bottom:1px solid #f1f5f9"><input class="de-ind-note" value="${esc(sv.note || "")}" placeholder="${vi ? "Nhập ghi chú..." : "Note..."}" style="width:100%;padding:6px 8px;font-size:13.5px;border:1px solid #CBD5E1;border-radius:4px"></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function onEvalActOrGroupChange(savedValues) {
  const actSel = $("de-act");
  const tgSel = $("de-tg");
  if (actSel && tgSel && event && event.target === actSel) {
    const chosen = (PP.activities || []).find(a => a.id === Number(actSel.value));
    if (chosen && chosen.target_group_code && [...tgSel.options].some(o => o.value === chosen.target_group_code)) {
      tgSel.value = chosen.target_group_code;
    }
  } else if (actSel && tgSel && event && event.target === tgSel) {
    const selTg = tgSel.value;
    const filteredActs = selTg === "ALL"
      ? (PP.activities || [])
      : (PP.activities || []).filter(a => a.target_group_code === selTg || a.target_group_code === "ALL");
    actSel.innerHTML = filteredActs.map(a => `<option value="${a.id}">${esc(ppGroupShortLabel(a.target_group_code))} • ${esc(a.code)} — ${esc(a.title_vi)}</option>`).join("");
  }
  renderEvalIndicatorsBox(tgSel ? tgSel.value : "ALL", savedValues || []);
}

function openActivityEvalForm(activityId, editId) {
  const vi = ppIsVi();
  const ev = editId ? (PP.activityEvals || []).find(x => x.id === editId) : null;
  const act = (PP.activities || []).find(x => x.id === (ev ? ev.activity_id : activityId)) || {};
  const blkOpts = allowedBlockCodes();
  const activeBlk = (PP.activeBlock && PP.activeBlock !== "ALL" && blkOpts.includes(PP.activeBlock)) ? PP.activeBlock : "";
  const tgChoices = activeBlk ? [activeBlk] : (blkOpts.length === 4 ? ["ALL", ...blkOpts] : blkOpts);
  const initTg = activeBlk || (ev ? ev.target_group_code : (act.target_group_code && tgChoices.includes(act.target_group_code) ? act.target_group_code : tgChoices[0]));
  const actList = activeBlk
    ? (PP.activities || []).filter(a => a.target_group_code === activeBlk || a.target_group_code === "ALL")
    : (PP.activities || []);
  // Always store canonical DB phase codes regardless of active UI language
  const phases = [
    { val: "Theo hoạt động kế hoạch", vi: "Theo hoạt động kế hoạch", en: "By Workplan Activity" },
    { val: "Đầu kỳ (Baseline)", vi: "Đầu kỳ (Baseline)", en: "Baseline" },
    { val: "Giữa kỳ (Midline)", vi: "Giữa kỳ (Midline)", en: "Midline" },
    { val: "Cuối kỳ (Endline)", vi: "Cuối kỳ (Endline)", en: "Endline" },
  ];
  const curPhase = ev ? (ev.eval_phase || "") : "";
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box pp-eval-modal" style="width:min(1140px, 96vw);max-width:1140px;max-height:92vh;overflow-y:auto">
        <div class="modal-head"><h3>${editId ? (vi ? "✏️ Sửa Đánh giá Hoạt động & Bộ Chỉ số" : "Edit Activity Evaluation") : (vi ? "📊 Đánh giá Hoạt động & Chấm Bộ Chỉ số" : "Activity & Indicator Evaluation")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitActivityEval(event, ${editId || "null"})">
          <div class="form-grid">
            <div class="full"><label class="fl">${vi ? `1. Hoạt động theo kế hoạch (${esc(ppGroupLabel(initTg))})` : "Planned Activity"}</label>
              <select id="de-act" required onchange="onEvalActOrGroupChange()">
                ${actList.map(a => `<option value="${a.id}" ${(ev ? ev.activity_id : activityId) === a.id ? "selected" : ""}>${esc(ppGroupShortLabel(a.target_group_code))} • ${esc(a.code)} — ${esc(a.title_vi)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Chuyên đề" : "Group"}</label>
              <select id="de-tg" onchange="onEvalActOrGroupChange()">
                ${tgChoices.map(c => `<option value="${c}" ${initTg === c ? "selected" : ""}>${esc(ppGroupLabel(c))}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "2. Giai đoạn đánh giá" : "Evaluation Phase"}</label>
              <select id="de-phase">
                ${phases.map(ph => `<option value="${esc(ph.val)}" ${(curPhase === ph.val || curPhase === ph.vi || curPhase === ph.en) ? "selected" : ""}>${esc(vi ? ph.vi : ph.en)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Ngày đánh giá" : "Evaluation Date"}</label><input type="date" id="de-date" value="${esc(ev ? ev.eval_date : today())}" required></div>
            <div><label class="fl">${vi ? "Người đánh giá" : "Evaluator"}</label><input id="de-name" value="${esc(ev ? ev.evaluator_name : (S.user ? S.user.full_name : ""))}" required></div>
            <div><label class="fl">${vi ? "Tiến độ (%)" : "Progress (%)"}</label>
              <input type="number" min="0" max="100" id="de-pct" value="${ev ? ev.progress_pct : 50}" required>
              <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">
                <button type="button" class="btn ghost sm" onclick="$('de-pct').value=25">25%</button>
                <button type="button" class="btn ghost sm" onclick="$('de-pct').value=50">50%</button>
                <button type="button" class="btn ghost sm" onclick="$('de-pct').value=75">75%</button>
                <button type="button" class="btn ghost sm" onclick="$('de-pct').value=90">90%</button>
                <button type="button" class="btn ghost sm" onclick="$('de-pct').value=100">100%</button>
              </div>
            </div>
            <div><label class="fl">${vi ? "Trạng thái" : "Status"}</label>
              <select id="de-st">
                ${["Đang triển khai", "Đạt yêu cầu", "Cần hỗ trợ", "Hoàn thành"].map(s => `<option value="${s}" ${ev && ev.status === s ? "selected" : ""}>${s}</option>`).join("")}
              </select>
            </div>
            <div class="full"><label class="fl">${vi ? "Tọa độ GPS (Vĩ độ / Kinh độ)" : "GPS (Lat / Lng)"}</label>
              <div style="display:flex;gap:6px">
                <input id="de-lat" placeholder="Lat" value="${ev && ev.lat != null ? ev.lat : ""}">
                <input id="de-lng" placeholder="Lng" value="${ev && ev.lng != null ? ev.lng : ""}">
                <button type="button" class="btn ghost sm" onclick="captureEvalGps()">📍 GPS</button>
              </div>
            </div>
            <div class="full" id="de-ind-box" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px"></div>
            <div class="full"><label class="fl">${vi ? "Kết quả đánh giá tổng hợp / Ghi nhận thực tế" : "Result Summary"}</label>
              <textarea id="de-res" rows="2" required>${esc(ev ? ev.result_summary : "")}</textarea>
              <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">
                <button type="button" class="btn ghost sm" onclick="$('de-res').value='Đạt tiến độ theo kế hoạch'">+ Đạt tiến độ</button>
                <button type="button" class="btn ghost sm" onclick="$('de-res').value='Hoàn thành 100% mục tiêu đề ra'">+ Hoàn thành 100%</button>
                <button type="button" class="btn ghost sm" onclick="$('de-res').value='Đang triển khai đúng hướng, hộ dân tích cực'">+ Đúng hướng</button>
                <button type="button" class="btn ghost sm" onclick="$('de-res').value='Cần đôn đốc và hỗ trợ kỹ thuật thêm'">+ Cần đôn đốc</button>
              </div>
            </div>
            <div class="full"><label class="fl">${vi ? "Khó khăn / Đề xuất" : "Issues / Recommendations"}</label>
              <textarea id="de-iss" rows="2">${esc(ev ? ev.issues : "")}</textarea>
              <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">
                <button type="button" class="btn ghost sm" onclick="$('de-iss').value='Không có khó khăn'">+ Không có</button>
                <button type="button" class="btn ghost sm" onclick="$('de-iss').value='Thời tiết bất lợi ảnh hưởng tiến độ'">+ Thời tiết</button>
                <button type="button" class="btn ghost sm" onclick="$('de-iss').value='Cần tập huấn kỹ thuật bổ sung'">+ Tập huấn</button>
                <button type="button" class="btn ghost sm pp-funding-only" onclick="$('de-iss').value='Đẩy nhanh giải ngân vật tư/giống'">+ Giải ngân</button>
              </div>
            </div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${esc(t("common_save"))}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
  renderEvalIndicatorsBox(initTg, ev ? (ev.indicator_values || []) : []);
}

function captureEvalGps() {
  if (!navigator.geolocation) { toast("Trình duyệt không hỗ trợ GPS", true); return; }
  navigator.geolocation.getCurrentPosition(
    pos => {
      if ($("de-lat")) $("de-lat").value = pos.coords.latitude.toFixed(6);
      if ($("de-lng")) $("de-lng").value = pos.coords.longitude.toFixed(6);
      toast("Đã lấy tọa độ GPS");
    },
    err => toast("Không lấy được GPS: " + err.message, true),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

async function submitActivityEval(e, editId) {
  e.preventDefault();
  const latV = val("de-lat").trim();
  const lngV = val("de-lng").trim();
  const indicator_values = [];
  document.querySelectorAll(".de-ind-row").forEach(tr => {
    const v = tr.querySelector(".de-ind-val")?.value?.trim() || "";
    const n = tr.querySelector(".de-ind-note")?.value?.trim() || "";
    if (v || n) {
      indicator_values.push({
        code: tr.dataset.code,
        name: tr.dataset.name,
        unit: tr.dataset.unit,
        value: v,
        note: n,
      });
    }
  });
  const body = {
    activity_id: Number(val("de-act")),
    target_group_code: val("de-tg"),
    eval_phase: val("de-phase"),
    eval_date: val("de-date"),
    evaluator_name: val("de-name"),
    progress_pct: Number(val("de-pct") || 0),
    indicator_values,
    status: val("de-st"),
    lat: latV ? Number(latV) : null,
    lng: lngV ? Number(lngV) : null,
    result_summary: val("de-res"),
    issues: val("de-iss"),
  };
  try {
    if (editId) await api(`/api/propoor/activity-evaluations/${editId}`, { method: "PUT", body });
    else await api("/api/propoor/activity-evaluations", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderPropoorPlan();
    if (typeof refreshScheduleAlertsUI === "function") refreshScheduleAlertsUI();
  } catch (err) { toast(err.message, true); }
}

async function deleteActivityEval(id) {
  if (!confirm(ppIsVi() ? "Xóa bản ghi đánh giá này?" : "Delete this evaluation?")) return;
  try {
    await api(`/api/propoor/activity-evaluations/${id}`, { method: "DELETE" });
    await renderPropoorPlan();
  } catch (err) { toast(err.message, true); }
}

function openActivityForm(editId) {
  const vi = ppIsVi();
  const a = editId ? PP.activities.find(x => x.id === editId) : {};
  const activeBlk = (PP.activeBlock && PP.activeBlock !== "ALL" && allowedBlockCodes().includes(PP.activeBlock)) ? PP.activeBlock : "";
  const actTgOpts = activeBlk ? [activeBlk] : (allowedBlockCodes().length === 4 ? ["ALL", ...allowedBlockCodes()] : allowedBlockCodes());
  const defTg = a.target_group_code || activeBlk || actTgOpts[0];
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:680px">
        <div class="modal-head"><h3>${editId ? (vi ? "Sửa Hoạt động" : "Edit Activity") : (vi ? "Xây dựng Kế hoạch / Hoạt động Mới" : "New Planned Activity")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitActivity(event, ${editId || "null"})">
          <div class="form-grid">
            <div class="full"><label class="fl">${vi ? "Tên hoạt động (Tiếng Việt)" : "Activity Title (VI)"}</label><input id="da-tvi" value="${esc(a.title_vi || "")}" required></div>
            <div class="full"><label class="fl">${vi ? "Tên hoạt động (Tiếng Anh)" : "Activity Title (EN)"}</label><input id="da-ten" value="${esc(a.title_en || "")}"></div>
            <div><label class="fl">${vi ? "Chuyên đề" : "Target Group"}</label>
              <select id="da-tg">
                ${actTgOpts.map(c => `<option value="${c}" ${defTg === c ? "selected" : ""}>${esc(ppGroupLabel(c))}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Xã" : "Commune"}</label>
              <select id="da-com">
                ${["ALL", "HP", "HL"].map(c => `<option value="${c}" ${a.commune_code === c ? "selected" : ""}>${esc(ppCommuneLabel(c))}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Từ ngày" : "Start Date"}</label><input type="date" id="da-sd" value="${esc(a.start_date || today())}" required></div>
            <div><label class="fl">${vi ? "Đến ngày" : "End Date"}</label><input type="date" id="da-ed" value="${esc(a.end_date || today())}" required></div>
            <div class="full"><label class="fl">${vi ? "Địa điểm chi tiết (Thôn/Điểm)" : "Location Detail"}</label><input id="da-loc" value="${esc(a.location_detail || "")}"></div>
            <div class="full"><label class="fl">${vi ? "Nhân sự tham gia" : "Participants"}</label><input id="da-part" value="${esc(a.participants || "")}"></div>
            <div class="full"><label class="fl">${vi ? "Chỉ số áp dụng (VD: CS-C03,CS-HO01)" : "Applied Indicators"}</label><input id="da-inds" value="${esc(a.indicator_codes || "")}"></div>
            <div class="pp-funding-only"><label class="fl">${vi ? "Nguồn ngân sách" : "Budget Source"}</label><input id="da-bsrc" value="${esc(a.budget_source || "MCNV")}"></div>
            <div class="pp-funding-only"><label class="fl">${vi ? "Dự toán (VNĐ)" : "Planned Budget (VND)"}</label><input type="number" id="da-bplan" min="0" max="50000000000" step="1" data-num="int" value="${a.budget_planned || 0}" required></div>
            <div class="pp-funding-only"><label class="fl">${vi ? "Thực chi (VNĐ)" : "Actual (VND)"}</label><input type="number" id="da-bact" min="0" max="50000000000" step="1" data-num="int" value="${a.budget_actual || 0}"></div>
            <div><label class="fl">${vi ? "Trạng thái" : "Status"}</label>
              <select id="da-st">
                ${["planned", "in_progress", "completed"].map(s => `<option value="${s}" ${a.status === s ? "selected" : ""}>${esc(ppActStatusLabel(s))}</option>`).join("")}
              </select>
            </div>
            <div class="full"><label class="fl">${vi ? "Ghi chú" : "Notes"}</label><textarea id="da-note">${esc(a.notes || "")}</textarea></div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${esc(t("common_save"))}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
}

async function submitActivity(e, editId) {
  e.preventDefault();
  const body = {
    title_vi: val("da-tvi"), title_en: val("da-ten"), target_group_code: val("da-tg"),
    commune_code: val("da-com"), location_detail: val("da-loc"), start_date: val("da-sd"),
    end_date: val("da-ed"), participants: val("da-part"), indicator_codes: val("da-inds"),
    budget_source: val("da-bsrc"), budget_planned: typeof ppRawMoney === "function" ? ppRawMoney(val("da-bplan")) : Number(val("da-bplan") || 0),
    budget_actual: typeof ppRawMoney === "function" ? ppRawMoney(val("da-bact")) : Number(val("da-bact") || 0), status: val("da-st"), notes: val("da-note"),
  };
  try {
    if (editId) await api(`/api/propoor/activities/${editId}`, { method: "PUT", body });
    else await api("/api/propoor/activities", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderPropoorPlan();
    if (typeof refreshScheduleAlertsUI === "function") refreshScheduleAlertsUI();
  } catch (err) { toast(err.message, true); }
}

async function deleteActivity(id) {
  if (!confirm(ppIsVi() ? "Xóa hoạt động này?" : "Delete this activity?")) return;
  try {
    await api(`/api/propoor/activities/${id}`, { method: "DELETE" });
    await renderPropoorPlan();
  } catch (err) { toast(err.message, true); }
}

// ------------------------------------------------------------------------------
// BUDGET LEDGER
// ------------------------------------------------------------------------------
async function renderPropoorBudget() {
  const host = $("v-propoor_budget");
  if (!host) return;
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  PP.budget = await api("/api/propoor/budget");
  const vi = ppIsVi();
  const blkFilter = PP.activeBlock && PP.activeBlock !== "ALL" ? PP.activeBlock : "";
  const srcFilter = PP.budgetSourceFilter || "";
  const activeThtTeam = (blkFilter === "THT" && typeof OPS !== "undefined" && OPS.selectedTeamId && Array.isArray(OPS.teams))
    ? OPS.teams.find(x => Number(x.id) === Number(OPS.selectedTeamId))
    : null;
  const isEmptyTht = !!(activeThtTeam && !(activeThtTeam.member_households || []).length);
  let rawItems = blkFilter
    ? (PP.budget.items || []).filter(b => b.target_group_code === blkFilter)
    : (PP.budget.items || []);
  if (isEmptyTht) rawItems = [];
  const contribVnd = isEmptyTht ? 0 : (blkFilter === "THT" || !blkFilter ? 309000000 : 0);
  const cashContribVnd = isEmptyTht ? 0 : (blkFilter === "THT" || !blkFilter ? 9000000 : 0);
  const sources = [...new Set(rawItems.map(b => b.source).filter(Boolean))];
  const items = srcFilter ? rawItems.filter(b => b.source === srcFilter) : rawItems;
  const rawTotalPlan = rawItems.reduce((acc, b) => acc + (b.planned_vnd || 0), 0);
  const rawMcnvPlan = rawItems.filter(b => b.source === "MCNV").reduce((acc, b) => acc + (b.planned_vnd || 0), 0);
  const rawCpPlan = rawItems.filter(b => b.source !== "MCNV").reduce((acc, b) => acc + (b.planned_vnd || 0), 0);
  const totPlan = items.reduce((acc, b) => acc + (b.planned_vnd || 0), 0);
  const totDisb = items.reduce((acc, b) => acc + (b.disbursed_vnd || 0), 0);
  const cur = ppCurUnit();
  const activeStyle = "border:2px solid #1B5E20;background:#F0FDF4;";
  host.innerHTML = `
    <div class="page-head pp-one-row" style="gap:8px;">
      <h2 style="margin:0;white-space:nowrap;">${vi ? "Bảng Ngân sách Dự án Pro Poor" : "Pro Poor Project Budget Ledger"}${blkFilter ? ` — ${esc(ppGroupShortLabel(blkFilter))}` : ""}</h2>
      <div id="pp-budget-filter-slot" class="excel-inline-slot" data-hide-count="1" style="margin-left:0;flex:1 1 200px;max-width:340px;justify-content:flex-start;"></div>
      <div class="pp-head-actions">
        ${can("create", "edit") ? `<button class="btn sm pp-mob-btn" onclick="openBudgetForm()" title="${vi ? "+ Thêm khoản ngân sách" : "+ Add Budget Item"}"><span aria-hidden="true">＋</span><span class="mob-lbl">${vi ? "Thêm khoản ngân sách" : "Add Budget Item"}</span></button>` : ""}
      </div>
    </div>
    <div class="kpi-grid" style="margin-bottom:10px;">
      <div class="kpi clickable" style="${!srcFilter ? activeStyle : ""}" title="${vi ? "Bấm để hiển thị tất cả nguồn vốn" : "Show all sources"}" onclick="PP.budgetSourceFilter='';renderPropoorBudget()"><div class="lbl">${vi ? `Tổng kinh phí (${cur})` : `Total Budget (${cur})`}</div><div class="val">${ppMoney(rawTotalPlan)}</div></div>
      <div class="kpi clickable" style="${srcFilter === "MCNV" ? activeStyle : ""}" title="${vi ? "Bấm để lọc nguồn MCNV" : "Filter MCNV"}" onclick="PP.budgetSourceFilter='MCNV';renderPropoorBudget()"><div class="lbl">${vi ? `Ngân sách MCNV hỗ trợ (${cur})` : `MCNV Support (${cur})`}</div><div class="val" style="color:#107C41;">${ppMoney(rawMcnvPlan)}</div></div>
      <div class="kpi clickable" style="${srcFilter === "Hộ/THT đối ứng" ? activeStyle : ""}" title="${vi ? "Bấm để lọc vốn đối ứng Hộ/THT" : "Filter Counterpart"}" onclick="PP.budgetSourceFilter='Hộ/THT đối ứng';renderPropoorBudget()"><div class="lbl">${vi ? `Vốn đối ứng Hộ/THT (${cur})` : `Counterpart (${cur})`}</div><div class="val" style="color:#B45309;">${ppMoney(rawCpPlan)}</div></div>
      <div class="kpi clickable" onclick="document.getElementById('pp-budget-table-card')?.scrollIntoView({behavior:'smooth'})"><div class="lbl">${vi ? `Đã giải ngân / Phân bổ (${cur})` : `Disbursed (${cur})`}</div><div class="val">${ppMoney(totDisb)}</div></div>
      <div class="kpi clickable" onclick="document.getElementById('pp-budget-table-card')?.scrollIntoView({behavior:'smooth'})"><div class="lbl">${vi ? `Còn lại (${cur})` : `Remaining (${cur})`}</div><div class="val">${ppMoney(totPlan - totDisb)}</div></div>
      ${(blkFilter === "THT" && !isEmptyTht) ? `<div class="kpi clickable" onclick="OPS.thtSection='staff';go('propoor_ops')"><div class="lbl">${vi ? `Vốn góp TV THT (${cur})` : `THT Equity (${cur})`}</div><div class="val" style="color:#107C41;">${ppMoney(contribVnd)}</div></div>` : ""}
    </div>
    <div class="card" id="pp-budget-table-card"><div class="tbl-wrap"><table data-excel-slot="pp-budget-filter-slot">
      <thead><tr>
        <th>${vi ? "Đợt / Mã" : "Batch"}</th><th>${vi ? "Chuyên đề" : "Group"}</th><th>${vi ? "Hạng mục" : "Category"}</th>
        <th>${vi ? "Nguồn vốn" : "Source"}</th><th>${vi ? `Dự toán (${cur})` : `Planned (${cur})`}</th>
        <th>${vi ? `Giải ngân (${cur})` : `Disbursed (${cur})`}</th><th>${vi ? "Ghi chú" : "Note"}</th>
        ${can("edit") ? `<th>${esc(t("common_actions"))}</th>` : ""}
      </tr></thead>
      <tbody>
        ${items.map(b => {
          const isHoBatch = b.target_group_code === "HO" && (b.dot_ho_tro === "ACT-2026-02" || b.dot_ho_tro === "ACT-2026-03");
          const srcColor = b.source === "MCNV" ? "#107C41" : "#B45309";
          let detailLink = "";
          if (isHoBatch) {
            const lbl = vi ? (b.dot_ho_tro === "ACT-2026-02" ? "Xem chi tiết 3 hộ Đợt 1 →" : "Xem chi tiết 42 hộ Đợt 2 →") : "View household breakdown →";
            detailLink = `<div class="row-detail-ignore"><a href="javascript:void(0)" style="font-size:11.5px;color:#1B5E20;font-weight:700;" onclick="openHoPlansByBatch('${escJs(b.dot_ho_tro)}')">👥 ${lbl}</a></div>`;
          } else if (b.target_group_code === "THT") {
            detailLink = `<div class="row-detail-ignore"><a href="javascript:void(0)" style="font-size:11.5px;color:#1B5E20;font-weight:700;" onclick="openBlockView('THT','tht_portal')">🏢 ${vi ? "Xem chi tiết Tổ hợp tác →" : "View Cooperatives →"}</a></div>`;
          } else if (b.target_group_code === "NT") {
            detailLink = `<div class="row-detail-ignore"><a href="javascript:void(0)" style="font-size:11.5px;color:#1B5E20;font-weight:700;" onclick="openBlockView('NT','households')">🚜 ${vi ? "Xem chi tiết Nông trại →" : "View Smallholder Farms →"}</a></div>`;
          } else if (b.activity_id) {
            detailLink = `<div class="row-detail-ignore"><a href="javascript:void(0)" style="font-size:11.5px;color:#1B5E20;font-weight:700;" onclick="if(typeof openPlanDetailModal==='function')openPlanDetailModal(${b.activity_id});else openBlockView('${esc(b.target_group_code)}','propoor_plan')">🔍 ${vi ? "Xem chi tiết Hoạt động →" : "View Activity Detail →"}</a></div>`;
          }
          return `<tr>
          <td><b class="clickable" style="color:#1B5E20;text-decoration:underline;" onclick="${isHoBatch ? `openHoPlansByBatch('${esc(b.dot_ho_tro)}')` : (b.activity_id ? `if(typeof openPlanDetailModal==='function')openPlanDetailModal(${b.activity_id});else openBlockView('${esc(b.target_group_code)}','propoor_plan')` : `openBlockView('${esc(b.target_group_code)}','propoor_plan')`)}">${esc(b.dot_ho_tro || "—")}</b></td>
          <td><span class="badge clickable" onclick="selectPropoorBlock('${esc(b.target_group_code)}')">${esc(ppGroupShortLabel(b.target_group_code))}</span></td>
          <td>
            ${esc(b.category)}
            ${detailLink}
          </td>
          <td><span class="badge" style="color:${srcColor};">${esc(b.source)}</span></td>
          <td style="text-align:right;font-weight:700;color:${srcColor};">${ppMoney(b.planned_vnd)}</td>
          <td style="text-align:right"><b>${ppMoney(b.disbursed_vnd)}</b></td>
          <td>${esc(b.notes)}</td>
          ${can("edit") ? `<td style="white-space:nowrap;">
            <button class="btn ghost sm" onclick="openBudgetForm(${b.id})">${vi ? "Sửa" : "Edit"}</button>
            ${can("delete") ? `<button class="btn ghost sm" onclick="deleteBudget(${b.id})">${vi ? "Xóa" : "Del"}</button>` : ""}
          </td>` : ""}
        </tr>`;
        }).join("")}
      </tbody>
      <tfoot>
        <tr style="background:#F8FAFC;font-weight:800;" data-no-detail="1">
          <td colspan="4" style="text-align:right;">${vi ? "TỔNG CỘNG (theo bộ lọc):" : "TOTAL (filtered):"}</td>
          <td style="text-align:right;color:#1B5E20;">${ppMoney(totPlan)}</td>
          <td style="text-align:right;color:#1B5E20;">${ppMoney(totDisb)}</td>
          <td colspan="${can("edit") ? 2 : 1}"></td>
        </tr>
      </tfoot>
    </table></div></div>
  `;
}

function openBudgetForm(editId) {
  const vi = ppIsVi();
  const b = editId ? (PP.budget.items || []).find(x => x.id === editId) : {};
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:520px">
        <div class="modal-head"><h3>${editId ? (vi ? "Sửa khoản Ngân sách" : "Edit Budget Item") : (vi ? "Thêm khoản Ngân sách" : "Add Budget Item")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitBudget(event, ${editId || "null"})">
          <div class="form-grid">
            <div class="full"><label class="fl">${vi ? "Hạng mục chi" : "Category"}</label><input id="db-cat" value="${esc(b.category || "")}" required></div>
            <div><label class="fl">${vi ? "Chuyên đề" : "Group"}</label><select id="db-tg">${(allowedBlockCodes().length === 4 ? ["ALL", ...allowedBlockCodes()] : allowedBlockCodes()).map(c => `<option value="${c}" ${b.target_group_code === c ? "selected" : ""}>${esc(ppGroupLabel(c))}</option>`).join("")}</select></div>
            <div><label class="fl">${vi ? "Nguồn vốn" : "Source"}</label><select id="db-src">${["MCNV", "Hộ/THT đối ứng", "Khác"].map(s => `<option value="${s}" ${b.source === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>
            <div><label class="fl">${vi ? "Dự toán (VNĐ)" : "Planned (VND)"}</label><input type="number" id="db-plan" value="${b.planned_vnd || 0}" required></div>
            <div><label class="fl">${vi ? "Đã giải ngân (VNĐ)" : "Disbursed (VND)"}</label><input type="number" id="db-disb" value="${b.disbursed_vnd || 0}"></div>
            <div class="full"><label class="fl">${vi ? "Đợt / Ghi chú" : "Notes"}</label><input id="db-note" value="${esc(b.notes || "")}"></div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${esc(t("common_save"))}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
}

async function submitBudget(e, editId) {
  e.preventDefault();
  const body = {
    category: val("db-cat"), target_group_code: val("db-tg"), source: val("db-src"),
    planned_vnd: typeof ppRawMoney === "function" ? ppRawMoney(val("db-plan")) : Number(val("db-plan") || 0),
    disbursed_vnd: typeof ppRawMoney === "function" ? ppRawMoney(val("db-disb")) : Number(val("db-disb") || 0),
    notes: val("db-note"),
  };
  try {
    if (editId) await api(`/api/propoor/budget/${editId}`, { method: "PUT", body });
    else await api("/api/propoor/budget", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderPropoorBudget();
  } catch (err) { toast(err.message, true); }
}

async function deleteBudget(id) {
  if (!confirm(ppIsVi() ? "Xóa khoản ngân sách này?" : "Delete this budget item?")) return;
  await api(`/api/propoor/budget/${id}`, { method: "DELETE" });
  await renderPropoorBudget();
}

// ------------------------------------------------------------------------------
// COORDINATION BOARD & PERMISSIONS
// ------------------------------------------------------------------------------
async function renderPropoorCoord() {
  const host = $("v-propoor_coord");
  if (!host) return;
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  const res = await api("/api/propoor/coordination");
  PP.coord = res.members || [];
  PP.canManageCoord = !!res.can_manage;
  const vi = ppIsVi();

  host.innerHTML = `
    <div class="page-head pp-one-row">
      <h2>👥 ${vi ? "Tổ Điều phối Dự án Pro Poor & Phân quyền" : "Project Coordination Board & Permissions"}</h2>
      <div class="pp-head-actions">
        ${PP.canManageCoord ? `<button class="btn sm pp-mob-btn" onclick="openCoordForm()" title="${vi ? "+ Thêm thành viên Tổ điều phối" : "+ Add Member"}"><span aria-hidden="true">＋</span><span class="mob-lbl">${vi ? "Thêm thành viên Tổ điều phối" : "Add Member"}</span></button>` : ""}
        ${can("manage_users") ? `<button class="btn ghost sm pp-mob-btn" onclick="go('users')" title="${vi ? "Quản lý Tài khoản & Phân quyền" : "Manage User Accounts"}"><span aria-hidden="true">🔐</span><span class="mob-lbl">${vi ? "Quản lý Tài khoản & Phân quyền" : "Manage User Accounts"}</span></button>` : ""}
      </div>
    </div>
    <p class="muted" style="margin-bottom:10px;">
      ${vi
        ? "Danh sách nhân sự quản lý từ MCNV, UBND xã Hướng Lập, UBND xã Hướng Phùng và Sở Ngoại vụ tỉnh Quảng Trị. Thông tin CCCD và tài khoản ngân hàng được ẩn trên giao diện với mọi tài khoản để bảo mật."
        : "Coordination Board across MCNV, Huong Lap & Huong Phung PC, and Quang Tri DoFA. National ID and bank details are hidden on the UI for all accounts."}
    </p>
    <div class="card"><div class="tbl-wrap"><table>
      <thead><tr>
        <th>#</th><th>${vi ? "Họ tên" : "Full Name"}</th><th>${vi ? "Đơn vị" : "Organization"}</th>
        <th>${vi ? "Vai trò" : "Role"}</th><th>${vi ? "SĐT" : "Phone"}</th>
        <th>${vi ? "Quyền phân quyền" : "Permission Admin"}</th>
        ${PP.canManageCoord ? `<th>${esc(t("common_actions"))}</th>` : ""}
      </tr></thead>
      <tbody>
        ${PP.coord.map((m, i) => `<tr>
          <td>${i + 1}</td>
          <td><b>${esc(m.full_name)}</b></td>
          <td>${esc(m.organization)}</td>
          <td>${esc(m.role_title)}</td>
          <td>${esc(m.phone)}</td>
          <td>${m.can_assign_permissions ? `<span class="badge ok">🔑 ${vi ? "Người phân quyền" : "Permission Admin"}</span>` : `<span class="badge">${vi ? "Thành viên" : "Member"}</span>`}</td>
          ${PP.canManageCoord ? `<td>
            <button class="btn ghost sm" onclick="openCoordForm(${m.id})">✏️</button>
            <button class="btn ghost sm" onclick="deleteCoord(${m.id})">🗑️</button>
          </td>` : ""}
        </tr>`).join("")}
      </tbody>
    </table></div></div>
  `;
}

function openCoordForm(editId) {
  const vi = ppIsVi();
  const m = editId ? PP.coord.find(x => x.id === editId) : {};
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:560px">
        <div class="modal-head"><h3>${editId ? (vi ? "Cập nhật Thành viên Tổ điều phối" : "Edit Member") : (vi ? "Thêm Thành viên Tổ điều phối" : "Add Coordination Member")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitCoord(event, ${editId || "null"})">
          <div class="form-grid">
            <div><label class="fl">${vi ? "Họ tên" : "Full Name"}</label><input id="dc-name" value="${esc(m.full_name || "")}" required></div>
            <div><label class="fl">${vi ? "Đơn vị (MCNV / UBND xã / Sở Ngoại vụ)" : "Organization"}</label><input id="dc-org" value="${esc(m.organization || "")}" required></div>
            <div><label class="fl">${vi ? "Chức danh / Vai trò" : "Role"}</label><input id="dc-role" value="${esc(m.role_title || "Thành viên Tổ điều phối")}"></div>
            <div><label class="fl">${vi ? "Số điện thoại" : "Phone"}</label><input id="dc-phone" value="${esc(m.phone || "")}"></div>
            <div class="full"><label><input type="checkbox" id="dc-perm" ${m.can_assign_permissions ? "checked" : ""}> ${vi ? "Là người phân quyền hệ thống (locvutrung / nguyenthanhtung)" : "Can assign permissions"}</label></div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${esc(t("common_save"))}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
}

async function submitCoord(e, editId) {
  e.preventDefault();
  const prev = editId ? (PP.coord.find(x => x.id === editId) || {}) : {};
  const body = {
    full_name: val("dc-name"), organization: val("dc-org"), role_title: val("dc-role"),
    phone: val("dc-phone"),
    cccd: prev.cccd || "",
    bank_name: prev.bank_name || "",
    bank_account: prev.bank_account || "",
    can_assign_permissions: chk("dc-perm"),
  };
  try {
    if (editId) await api(`/api/propoor/coordination/${editId}`, { method: "PUT", body });
    else await api("/api/propoor/coordination", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderPropoorCoord();
  } catch (err) { toast(err.message, true); }
}

async function deleteCoord(id) {
  if (!confirm(ppIsVi() ? "Xóa thành viên này khỏi Tổ điều phối?" : "Remove this member?")) return;
  await api(`/api/propoor/coordination/${id}`, { method: "DELETE" });
  await renderPropoorCoord();
}

// ------------------------------------------------------------------------------
// VILLAGE LEADERS (TRƯỞNG THÔN) + PHOTO UPLOAD
// ------------------------------------------------------------------------------
function setLeaderViewMode(mode) {
  PP.leaderViewMode = mode === "list" ? "list" : "grid";
  try { localStorage.setItem("pp_leader_view", PP.leaderViewMode); } catch (_) {}
  drawPropoorLeaders();
}

function drawPropoorLeaders() {
  const host = $("v-propoor_leaders");
  if (!host) return;
  const vi = ppIsVi();
  const mode = PP.leaderViewMode || localStorage.getItem("pp_leader_view") || "grid";
  PP.leaderViewMode = mode;

  const canAdminLeader = can("manage_users") || can("edit") || can("delete");
  const canCreateLeader = can("manage_users") || can("create");
  const canDeleteLeader = can("manage_users") || can("delete");

  const gridHtml = `
    <div class="pp-leaders-grid">
      ${PP.leaders.map(v => `
        <div class="card pp-leader-card">
          <div class="pp-leader-top">
            <div class="pp-leader-avatar">
              ${v.leader_photo_url
                ? `<img src="${esc(v.leader_photo_url)}" alt="${esc(v.leader_name)}">`
                : `<div class="pp-avatar-placeholder">👤</div>`}
            </div>
            <div>
              <span class="badge">${esc(v.code)}</span> <b>${esc(v.name_vi)}</b>
              <div class="muted" style="font-size:12px;">${esc(v.commune_name)}</div>
              <div style="margin-top:4px;font-weight:700;color:#1B5E20;">${esc(v.leader_name || (vi ? "Chưa cập nhật" : "Not set"))}</div>
              <div style="font-size:13px;">📞 ${esc(v.leader_phone || "—")}</div>
            </div>
          </div>
          <div class="muted" style="font-size:12px;margin-top:8px;">
            <b>${vi ? "Thôn cũ gộp" : "Merged"}:</b> ${esc(v.old_villages)}<br>
            <b>${vi ? "Địa chỉ" : "Address"}:</b> ${esc(v.leader_address)}<br>
            <b>${vi ? "Quy mô" : "Households"}:</b> ${ppFmt(v.total_households)} ${vi ? "hộ" : "HH"} (${ppFmt(v.poor_households)} ${vi ? "hộ nghèo" : "poor"})
          </div>
          <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
            ${can("view") ? `<button class="btn ghost sm" onclick="openVillageHouseholds('${esc(v.commune_code)}')">${vi ? "Thành viên" : "Members"}</button>` : ""}
            <button class="btn ghost sm" onclick="openVillageOnMap('${esc(v.commune_code)}')">${vi ? "Bản đồ" : "Map"}</button>
            ${canAdminLeader ? `<button class="btn ghost sm" onclick="openLeaderForm(${v.id})">${vi ? "Sửa" : "Edit"}</button>
              <label class="btn ghost sm" style="cursor:pointer;">
                ${vi ? "Cập nhật ảnh" : "Upload Photo"}
                <input type="file" accept="image/*" style="display:none" onchange="uploadLeaderPhoto(${v.id}, this)">
              </label>` : ""}
            ${canDeleteLeader ? `<button class="btn ghost sm" title="${vi ? "Xóa trưởng thôn" : "Delete"}" onclick="deleteLeader(${v.id})">🗑️</button>` : ""}
          </div>
        </div>
      `).join("")}
    </div>`;

  const listHtml = `
    <div class="card">
      <table>
        <thead>
          <tr>
            <th>${vi ? "Mã" : "Code"}</th>
            <th>${vi ? "Thôn bản" : "Village"}</th>
            <th>${vi ? "Xã" : "Commune"}</th>
            <th>${vi ? "Trưởng thôn" : "Leader"}</th>
            <th>${vi ? "Điện thoại" : "Phone"}</th>
            <th>${vi ? "Thôn cũ gộp" : "Merged"}</th>
            <th>${vi ? "Địa chỉ" : "Address"}</th>
            <th class="num">${vi ? "Tổng hộ" : "HH"}</th>
            <th class="num">${vi ? "Hộ nghèo" : "Poor"}</th>
            <th>${vi ? "Thao tác" : "Actions"}</th>
          </tr>
        </thead>
        <tbody>
          ${PP.leaders.map(v => `
            <tr>
              <td><span class="badge">${esc(v.code)}</span></td>
              <td>
                <div style="display:flex;align-items:center;gap:8px;">
                  ${v.leader_photo_url
                    ? `<img src="${esc(v.leader_photo_url)}" alt="" style="width:26px;height:26px;border-radius:50%;object-fit:cover;flex-shrink:0;">`
                    : `<span style="width:26px;height:26px;border-radius:50%;background:#E2E8F0;display:inline-flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;">👤</span>`}
                  <b>${esc(v.name_vi)}</b>
                </div>
              </td>
              <td>${esc(v.commune_name)}</td>
              <td style="font-weight:700;color:#1B5E20;">${esc(v.leader_name || (vi ? "Chưa cập nhật" : "Not set"))}</td>
              <td>${esc(v.leader_phone || "—")}</td>
              <td>${esc(v.old_villages)}</td>
              <td>${esc(v.leader_address)}</td>
              <td class="num">${ppFmt(v.total_households)}</td>
              <td class="num">${ppFmt(v.poor_households)}</td>
              <td>
                <div style="display:flex;gap:4px;">
                  ${can("view") ? `<button class="btn ghost sm" onclick="openVillageHouseholds('${esc(v.commune_code)}')">${vi ? "Thành viên" : "Members"}</button>` : ""}
                  <button class="btn ghost sm" onclick="openVillageOnMap('${esc(v.commune_code)}')">${vi ? "Bản đồ" : "Map"}</button>
                  ${canAdminLeader ? `<button class="btn ghost sm" onclick="openLeaderForm(${v.id})">${vi ? "Sửa" : "Edit"}</button>
                    <label class="btn ghost sm" style="cursor:pointer;">
                      ${vi ? "Ảnh" : "Photo"}
                      <input type="file" accept="image/*" style="display:none" onchange="uploadLeaderPhoto(${v.id}, this)">
                    </label>` : ""}
                  ${canDeleteLeader ? `<button class="btn ghost sm" title="${vi ? "Xóa" : "Delete"}" onclick="deleteLeader(${v.id})">🗑️</button>` : ""}
                </div>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>`;

  host.innerHTML = `
    <div class="page-head pp-one-row" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
      <h2>🏡 ${vi ? `Danh sách Trưởng thôn (${PP.leaders.length} Thôn)` : `Village Leaders Directory (${PP.leaders.length} Villages)`}</h2>
      <div class="pp-head-actions">
        ${canCreateLeader ? `<button type="button" class="btn sm pp-mob-btn" onclick="openLeaderForm(null)" title="${vi ? "+ Thêm Trưởng thôn" : "+ Add Leader"}"><span aria-hidden="true">＋</span><span class="mob-lbl">${vi ? "Thêm Trưởng thôn" : "Add Leader"}</span></button>` : ""}
        <button type="button" class="btn sm pp-mob-btn ${mode === "grid" ? "" : "ghost"}" onclick="setLeaderViewMode('grid')" title="${vi ? "Lưới (Grid)" : "Grid"}"><span aria-hidden="true">⊞</span><span class="mob-lbl">${vi ? "Lưới (Grid)" : "Grid"}</span></button>
        <button type="button" class="btn sm pp-mob-btn ${mode === "list" ? "" : "ghost"}" onclick="setLeaderViewMode('list')" title="${vi ? "Danh sách (List)" : "List"}"><span aria-hidden="true">☰</span><span class="mob-lbl">${vi ? "Danh sách (List)" : "List"}</span></button>
      </div>
    </div>
    ${mode === "list" ? listHtml : gridHtml}
  `;
  if (typeof enhanceExcelTables === "function") enhanceExcelTables();
}

async function renderPropoorLeaders() {
  const host = $("v-propoor_leaders");
  if (!host) return;
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  const res = await api("/api/propoor/village-leaders");
  PP.leaders = res.leaders || [];
  drawPropoorLeaders();
}

function openLeaderForm(vid) {
  const v = vid ? PP.leaders.find(x => x.id === vid) : {};
  if (vid && !v) return;
  const vi = ppIsVi();
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:560px">
        <div class="modal-head"><h3>${vid ? `${vi ? "Cập nhật Trưởng thôn" : "Update Village Leader"} — ${esc(v.name_vi)}` : (vi ? "Thêm Trưởng thôn / Thôn mới" : "Add Village Leader")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitLeader(event, ${vid || "null"})">
          <div class="form-grid">
            <div><label class="fl">${vi ? "Xã" : "Commune"}</label>
              <select id="dl-com">
                <option value="HP" ${(v.commune_code || "HP") === "HP" ? "selected" : ""}>Hướng Phùng</option>
                <option value="HL" ${v.commune_code === "HL" ? "selected" : ""}>Hướng Lập</option>
              </select>
            </div>
            <div><label class="fl">${vi ? "Mã thôn" : "Code"}</label><input id="dl-code" value="${esc(v.code || "")}" placeholder="VD: HS, HL1..."></div>
            <div class="full"><label class="fl">${vi ? "Tên thôn bản" : "Village Name"}</label><input id="dl-vname" value="${esc(v.name_vi || "")}" required></div>
            <div class="full"><label class="fl">${vi ? "Tên Trưởng thôn" : "Leader Name"}</label><input id="dl-name" value="${esc(v.leader_name || "")}" required></div>
            <div><label class="fl">${vi ? "Số điện thoại" : "Phone"}</label><input id="dl-phone" value="${esc(v.leader_phone || "")}"></div>
            <div><label class="fl">${vi ? "Địa chỉ" : "Address"}</label><input id="dl-addr" value="${esc(v.leader_address || "")}"></div>
            <div class="full"><label class="fl">${vi ? "Thôn cũ gộp" : "Merged Villages"}</label><input id="dl-old" value="${esc(v.old_villages || "")}"></div>
            <div><label class="fl">${vi ? "Tổng số hộ" : "Total Households"}</label><input type="number" id="dl-tot" min="0" max="5000" step="1" data-num="int" value="${v.total_households || 0}"></div>
            <div><label class="fl">${vi ? "Số hộ nghèo" : "Poor Households"}</label><input type="number" id="dl-poor" min="0" max="5000" step="1" data-num="int" value="${v.poor_households || 0}"></div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${esc(t("common_save"))}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
}

async function submitLeader(e, vid) {
  e.preventDefault();
  const body = {
    commune_code: val("dl-com"),
    code: val("dl-code"),
    name_vi: val("dl-vname"),
    leader_name: val("dl-name"),
    leader_phone: val("dl-phone"),
    leader_address: val("dl-addr"),
    old_villages: val("dl-old"),
    total_households: Number(val("dl-tot") || 0),
    poor_households: Number(val("dl-poor") || 0),
  };
  try {
    if (vid) await api(`/api/propoor/village-leaders/${vid}`, { method: "PUT", body });
    else await api("/api/propoor/village-leaders", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderPropoorLeaders();
  } catch (err) { toast(err.message, true); }
}

async function deleteLeader(vid) {
  const v = PP.leaders.find(x => x.id === vid);
  const vi = ppIsVi();
  if (!confirm(vi ? `Xóa Trưởng thôn / Thôn "${v ? v.name_vi : vid}"?` : `Delete village leader "${v ? v.name_vi : vid}"?`)) return;
  try {
    await api(`/api/propoor/village-leaders/${vid}`, { method: "DELETE" });
    toast(vi ? "Đã xóa" : "Deleted");
    await renderPropoorLeaders();
  } catch (err) { toast(err.message, true); }
}

async function uploadLeaderPhoto(vid, input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  try {
    const res = await fetch(`/api/propoor/village-leaders/${vid}/photo`, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token },
      body: fd,
    });
    if (!res.ok) throw new Error(t("err_generic"));
    toast(t("saved_ok"));
    await renderPropoorLeaders();
  } catch (err) { toast(err.message, true); }
}

function closeDynModal() {
  const m = $("modal-pp-dynamic");
  if (m) m.remove();
}

// ------------------------------------------------------------------------------
// LIVE BILINGUAL (VI / EN) CLOCK & CALENDAR WIDGET
// ------------------------------------------------------------------------------
let _calState = { y: new Date().getFullYear(), m: new Date().getMonth(), open: false };

function _fmtClockDate(d, vi) {
  const daysVi = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
  const daysEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const monthsEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  if (vi) return `${daysVi[d.getDay()]}, ${dd}/${mm}/${yyyy}`;
  return `${daysEn[d.getDay()]}, ${monthsEn[d.getMonth()]} ${dd}, ${yyyy}`;
}

function renderLiveClock() {
  const host = $("pp-live-clock");
  if (!host) return;
  const now = new Date();
  const vi = ppIsVi();
  const hh = String(now.getHours()).padStart(2, "0");
  const mi = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const dateStr = _fmtClockDate(now, vi);

  if (!host.querySelector(".pp-clock-pill")) {
    host.innerHTML = `
      <div class="pp-clock-pill" onclick="toggleLiveCal(event)" title="${vi ? "Bấm để mở Lịch tháng" : "Click to open Calendar"}">
        <span class="pp-clock-time"><span id="pp-clk-hm">${hh}:${mi}</span>:<span id="pp-clk-s" class="pp-clock-sec">${ss}</span></span>
        <span class="pp-clock-date" id="pp-clk-dt">📅 ${esc(dateStr)}</span>
      </div>
      <div class="pp-cal-pop" id="pp-cal-pop" onclick="event.stopPropagation()"></div>`;
  } else {
    const hmEl = $("pp-clk-hm");
    const sEl = $("pp-clk-s");
    const dtEl = $("pp-clk-dt");
    if (hmEl) hmEl.textContent = `${hh}:${mi}`;
    if (sEl) sEl.textContent = ss;
    if (dtEl) dtEl.textContent = `📅 ${dateStr}`;
  }
  const popClk = $("pp-cal-bigclk");
  if (popClk) popClk.textContent = `${hh}:${mi}:${ss}`;
  if (_calState.open) renderLiveCalBody();
}

function renderLiveCalBody() {
  const pop = $("pp-cal-pop");
  if (!pop) return;
  const vi = ppIsVi();
  const now = new Date();
  const y = _calState.y, m = _calState.m;
  const firstDow = (new Date(y, m, 1).getDay() + 6) % 7; // Mon=0 .. Sun=6
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const monthsVi = ["Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6", "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"];
  const monthsEn = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const dows = vi ? ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const hh = String(now.getHours()).padStart(2, "0");
  const mi = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");

  let cells = "";
  for (let i = 0; i < firstDow; i++) cells += `<div></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = d === now.getDate() && m === now.getMonth() && y === now.getFullYear();
    const dow = (firstDow + d - 1) % 7;
    const cls = `pp-cal-day${isToday ? " today" : ""}${dow === 6 ? " wknd" : ""}`;
    cells += `<div class="${cls}">${d}</div>`;
  }

  pop.innerHTML = `
    <div style="text-align:center;padding:4px 0 8px;border-bottom:1px solid #E2E8F0;margin-bottom:8px;">
      <div id="pp-cal-bigclk" style="font-size:24px;font-weight:900;color:#1B5E20;font-variant-numeric:tabular-nums;letter-spacing:1px;">${hh}:${mi}:${ss}</div>
      <div style="font-size:12px;color:#475569;font-weight:600;">${esc(_fmtClockDate(now, vi))}</div>
    </div>
    <div class="pp-cal-head">
      <button type="button" class="btn ghost sm" onclick="shiftLiveCal(-1)">◀</button>
      <b style="font-size:13px;color:#0F172A;">${vi ? `${monthsVi[m]} / ${y}` : `${monthsEn[m]} ${y}`}</b>
      <button type="button" class="btn ghost sm" onclick="shiftLiveCal(1)">▶</button>
    </div>
    <div class="pp-cal-grid">
      ${dows.map(w => `<div class="pp-cal-dow">${w}</div>`).join("")}
      ${cells}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;padding-top:6px;border-top:1px solid #E2E8F0;">
      <button type="button" class="btn ghost sm" onclick="resetLiveCal()">${vi ? "Hôm nay" : "Today"}</button>
      <button type="button" class="btn ghost sm" onclick="if(typeof changeLang==='function')changeLang(getLang()==='vi'?'en':'vi')">${vi ? "Switch to EN" : "Chuyển Tiếng Việt"}</button>
    </div>`;
}

function toggleLiveCal(e) {
  if (e) e.stopPropagation();
  const pop = $("pp-cal-pop");
  if (!pop) return;
  _calState.open = !_calState.open;
  pop.classList.toggle("on", _calState.open);
  if (_calState.open) {
    const now = new Date();
    _calState.y = now.getFullYear();
    _calState.m = now.getMonth();
    renderLiveCalBody();
  }
}

function shiftLiveCal(delta) {
  let m = _calState.m + delta, y = _calState.y;
  if (m < 0) { m = 11; y--; }
  else if (m > 11) { m = 0; y++; }
  _calState.m = m;
  _calState.y = y;
  renderLiveCalBody();
}

function resetLiveCal() {
  const now = new Date();
  _calState.y = now.getFullYear();
  _calState.m = now.getMonth();
  renderLiveCalBody();
}

document.addEventListener("click", () => {
  if (_calState.open) {
    _calState.open = false;
    $("pp-cal-pop")?.classList.remove("on");
  }
});

if (!window._ppClockTimer) {
  window._ppClockTimer = setInterval(renderLiveClock, 1000);
}
document.addEventListener("DOMContentLoaded", renderLiveClock);
