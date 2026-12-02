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

function ppIsVi() { return getLang() === "vi"; }
function ppFmt(n) { return Number(n || 0).toLocaleString(ppIsVi() ? "vi-VN" : "en-US"); }

async function loadBlocksBar() {
  try {
    const data = await api("/api/propoor/blocks");
    PP.blocks = data.blocks || [];
  } catch (e) {
    PP.blocks = [];
  }
  renderPortal();
  renderSidebar();
}

function renderBlocksBar() {
  renderPortal();
  renderSidebar();
}

function renderPortal() {
  const host = $("v-portal");
  if (!host) return;
  const vi = ppIsVi();
  const cards = PP.blocks.map(b => {
    const title = vi ? b.name_vi : b.name_en;
    const desc = vi ? b.description_vi : b.description_en;
    const unit = vi ? b.unit_vi : b.unit_en;
    return `
      <div class="pp-portal-card">
        <div class="pp-portal-cover">
          <img src="${esc(b.image_url)}" alt="${esc(b.code)}" loading="lazy">
          <span class="pp-portal-badge">${esc(b.code)}</span>
        </div>
        <div class="pp-portal-body">
          <div class="pp-portal-title">${esc(title)}</div>
          <div class="pp-portal-desc">${esc(desc)}</div>
          <div class="pp-portal-stats">
            <div><b>${ppFmt(b.entity_count)}</b><span>${esc(unit)}</span></div>
            <div><b>${ppFmt(Math.round((b.budget_vnd || 0) / 1000000))}M</b><span>${vi ? "VNĐ" : "VND"}</span></div>
          </div>
          <button class="pp-portal-btn" onclick="selectPropoorBlock('${esc(b.code)}')">${vi ? "Truy cập" : "Open"} &rsaquo;</button>
        </div>
      </div>`;
  }).join("");

  const settingsCard = `
    <div class="pp-portal-card pp-portal-settings">
      <div class="pp-portal-cover" style="display:flex;align-items:center;justify-content:center;background:#E2E8F0;font-size:42px;">⚙️</div>
      <div class="pp-portal-body">
        <div class="pp-portal-title">${esc(t("blk_settings"))}</div>
        <div class="pp-portal-desc">${vi ? "Tài khoản, mật khẩu & phân quyền" : "Account, password & permissions"}</div>
        <button class="pp-portal-btn" style="background:#334155;" onclick="openMobileSettings()">${esc(t("blk_settings"))} &rsaquo;</button>
      </div>
    </div>`;

  host.innerHTML = `
    <div class="pp-portal-bg">
      <div class="pp-portal-hero">
        <h1>${esc(t("brand_title"))}</h1>
        <div class="pp-full-name">${esc(t("project_full_name"))}</div>
      </div>
      <div class="pp-portal-grid">${cards}${settingsCard}</div>
      <div class="pp-portal-actions">
        <button class="btn" onclick="openProjectWide('propoor_indicators')">📊 ${esc(t("blk_consolidated_btn"))}</button>
        <button class="btn" onclick="openProjectWide('propoor_plan')">🗓️ ${esc(t("nav_propoor_plan"))}</button>
        <button class="btn" onclick="openProjectWide('propoor_budget')">💰 ${esc(t("nav_propoor_budget"))}</button>
        <button class="btn" onclick="openProjectWide('propoor_coord')">👥 ${esc(t("nav_propoor_coord"))}</button>
        <button class="btn" onclick="openProjectWide('propoor_leaders')">🏡 ${esc(t("nav_propoor_leaders"))}</button>
      </div>
    </div>
  `;
}

function renderSidebar() {
  const sb = $("pp-sidebar");
  if (!sb) return;
  const vi = ppIsVi();
  const blk = PP.blocks.find(b => b.code === PP.activeBlock);
  const blkLabel = blk ? `${blk.code} — ${vi ? blk.name_vi : blk.name_en}` : t("blk_all");
  const item = (id, ico, label) =>
    `<button class="pp-sb-item${S.view === id ? " active" : ""}" onclick="go('${id}')"><span>${ico}</span><span>${esc(label)}</span></button>`;

  sb.innerHTML = `
    <div class="pp-sb-head">
      <div class="sb-title">${esc(t("brand_title"))}</div>
      <div class="sb-sub">${esc(blkLabel)}</div>
    </div>
    <div class="pp-sb-nav">
      <div class="pp-sb-sec">${vi ? "CHÍNH" : "MAIN"}</div>
      ${item("dashboard", "📊", t("nav_dashboard"))}
      ${item("propoor_leaders", "🏡", t("nav_propoor_leaders"))}
      ${can("view") ? item("map", "🗺️", t("nav_map")) : ""}

      <div class="pp-sb-sec">${vi ? "QUẢN LÝ KHỐI" : "BLOCK MANAGEMENT"}</div>
      ${can("view") ? item("households", "👨‍👩‍👧", vi ? "Nhân sự / Đối tượng khối" : "Block Members / Farmers") : ""}
      ${can("view") ? item("forms", "📝", t("nav_forms")) : ""}
      ${item("propoor_indicators", "📈", t("nav_propoor_indicators"))}
      ${can("view") ? item("me", "📋", t("nav_me")) : ""}
      ${can("view") ? item("quality", "🔎", t("nav_quality")) : ""}

      <div class="pp-sb-sec">${vi ? "DỰ ÁN CHUNG" : "PROJECT-WIDE"}</div>
      ${item("propoor_plan", "🗓️", t("nav_propoor_plan"))}
      ${item("propoor_budget", "💰", t("nav_propoor_budget"))}
      ${item("propoor_coord", "👥", t("nav_propoor_coord"))}
      ${item("reports", "📥", t("nav_reports"))}
      ${can("manage_users") ? item("users", "🔐", t("nav_users")) : ""}
    </div>
    <div class="pp-sb-foot">
      <button class="pp-sb-switch" onclick="openPortal()">← ${vi ? "Đổi khối (5 Khối)" : "Switch Block (5 Blocks)"}</button>
    </div>
  `;
}

function openMobileSettings() {
  if (typeof toggleRibbonDropdown === "function") toggleRibbonDropdown("settings");
}

async function openPortal() {
  PP.activeBlock = "ALL";
  await go("portal");
}

async function openProjectWide(viewId) {
  PP.activeBlock = "ALL";
  await go(viewId);
}

async function selectPropoorBlock(code) {
  PP.activeBlock = code || "ALL";
  const sel = $("f-block");
  if (sel) sel.value = PP.activeBlock === "ALL" ? "" : PP.activeBlock;
  await go(PP.activeBlock !== "ALL" ? "households" : "dashboard");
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

  host.innerHTML = `
    <div class="page-head">
      <h2>📊 ${vi ? "Báo cáo Hợp nhất 05 Khối & Hệ thống Chỉ số Chuẩn hóa" : "Consolidated 5-Block Report & M&E Indicators"}</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a class="btn" href="/api/propoor/export-consolidated" onclick="downloadConsolidatedExcel(event)">📥 ${vi ? "Xuất Excel Hợp nhất (5 Khối)" : "Export Consolidated Excel"}</a>
      </div>
    </div>

    <div class="kpi-grid" style="margin-bottom:14px;">
      <div class="kpi"><div class="lbl">${vi ? "Tổng đối tượng (Bảng Cha)" : "Total Entities"}</div><div class="val">${ppFmt(tot.entities)}</div></div>
      <div class="kpi"><div class="lbl">${vi ? "Thôn chuẩn sau sáp nhập" : "Merged Villages"}</div><div class="val">${ppFmt(tot.villages)}</div></div>
      <div class="kpi"><div class="lbl">${vi ? "Ngân sách MCNV (VNĐ)" : "MCNV Budget (VND)"}</div><div class="val">${ppFmt(tot.budget_mcnv_vnd)}</div></div>
      <div class="kpi"><div class="lbl">${vi ? "Vốn đối ứng (VNĐ)" : "Counterpart (VND)"}</div><div class="val">${ppFmt(tot.budget_counterpart_vnd)}</div></div>
      <div class="kpi"><div class="lbl">${vi ? "Hoạt động / Chỉ số" : "Activities / Indicators"}</div><div class="val">${tot.activities || 0} / ${tot.indicators || 0}</div></div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <h3 style="margin-bottom:8px;">1. ${vi ? "Tổng hợp 05 Khối đối tượng toàn Dự án Pro Poor" : "Summary of All 5 Target Blocks"}</h3>
      <div class="tbl-wrap"><table>
        <thead><tr>
          <th>${vi ? "Mã Khối" : "Code"}</th>
          <th>${vi ? "Tên Khối" : "Block Name"}</th>
          <th>${vi ? "Tổng đối tượng" : "Total"}</th>
          <th>${vi ? "Hướng Phùng" : "Huong Phung"}</th>
          <th>${vi ? "Hướng Lập" : "Huong Lap"}</th>
          <th>${vi ? "Kinh phí MCNV (VNĐ)" : "MCNV Budget (VND)"}</th>
          <th>${vi ? "Thao tác" : "Action"}</th>
        </tr></thead>
        <tbody>
          ${(rep.blocks || []).map(b => `<tr>
            <td><b>${esc(b.code)}</b></td>
            <td>${esc(vi ? b.name_vi : b.name_en)}</td>
            <td style="text-align:right"><b>${ppFmt(b.total_entities)}</b></td>
            <td style="text-align:right">${ppFmt(b.hp_count)}</td>
            <td style="text-align:right">${ppFmt(b.hl_count)}</td>
            <td style="text-align:right">${ppFmt(b.mcnv_vnd)}</td>
            <td><button class="btn ghost sm" onclick="selectPropoorBlock('${esc(b.code)}')">${vi ? "Mở khối" : "Open Block"}</button></td>
          </tr>`).join("")}
        </tbody>
      </table></div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <h3>2. ${vi ? "Danh mục Chỉ số Chuẩn hóa (Chung / Riêng & 1 lần / Theo giai đoạn)" : "Standardized Indicators (Common/Specific & Frequency)"}</h3>
        <div style="display:flex;gap:6px;">
          <select id="pp-ind-scope" onchange="filterPropoorIndicators()">
            <option value="">${vi ? "Tất cả phạm vi" : "All scopes"}</option>
            <option value="Chung">${vi ? "Chỉ số Chung" : "Common"}</option>
            <option value="Riêng">${vi ? "Chỉ số Riêng" : "Specific"}</option>
          </select>
          <select id="pp-ind-grp" onchange="filterPropoorIndicators()">
            <option value="">${vi ? "Tất cả 05 khối" : "All 5 blocks"}</option>
            <option value="THT">THT</option><option value="HO">HO</option><option value="NT">NT</option><option value="MN">MN</option><option value="TYT">TYT</option>
          </select>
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
          <th>Chat_ID</th><th>Cha_ID</th><th>${vi ? "Mã Chỉ Số" : "Indicator"}</th><th>${vi ? "Kỳ báo cáo" : "Period"}</th>
          <th>${vi ? "Ngày" : "Date"}</th><th>${vi ? "Giá trị" : "Value"}</th><th>${vi ? "Ghi chú" : "Note"}</th>
        </tr></thead>
        <tbody>
          ${PP.periodic.map(p => `<tr>
            <td><b>${esc(p.chat_id)}</b></td>
            <td>${esc(p.cha_id)}</td>
            <td><b>${esc(p.indicator_code)}</b></td>
            <td>${esc(p.period_code)}</td>
            <td>${esc(p.collected_date)}</td>
            <td>${p.value_num !== null && p.value_num !== undefined ? ppFmt(p.value_num) : ""} ${esc(p.unit)} ${p.value_text ? `(${esc(p.value_text)})` : ""}</td>
            <td>${esc(p.note)}</td>
          </tr>`).join("") || `<tr><td colspan="7" class="empty">${esc(t("common_none"))}</td></tr>`}
        </tbody>
      </table></div>
    </div>
  `;
  filterPropoorIndicators();
}

function filterPropoorIndicators() {
  const sc = val("pp-ind-scope");
  const gr = val("pp-ind-grp");
  const vi = ppIsVi();
  const rows = PP.indicators.filter(i =>
    (!sc || i.scope === sc) &&
    (!gr || (i.applicable_groups || "").includes(gr) || i.applicable_groups === "ALL")
  );
  const el = $("pp-ind-table");
  if (!el) return;
  el.innerHTML = `<table>
    <thead><tr>
      <th>${vi ? "Mã" : "Code"}</th><th>${vi ? "Phạm vi" : "Scope"}</th><th>${vi ? "Nhóm" : "Groups"}</th>
      <th>${vi ? "Chu kỳ" : "Frequency"}</th><th>${vi ? "Tên chỉ số" : "Indicator"}</th>
      <th>${vi ? "ĐVT" : "Unit"}</th><th>Baseline</th><th>${vi ? "Mục tiêu" : "Target"}</th>
    </tr></thead>
    <tbody>${rows.map(r => `<tr>
      <td><b>${esc(r.code)}</b></td>
      <td><span class="badge ${r.scope === "Chung" ? "ok" : "warn"}">${esc(r.scope)}</span></td>
      <td>${esc(r.applicable_groups)}</td>
      <td>${esc(r.frequency)}</td>
      <td>${esc(vi ? r.name_vi : (r.name_en || r.name_vi))}</td>
      <td>${esc(r.unit)}</td>
      <td>${esc(r.baseline_value)}</td>
      <td>${esc(r.target_value)}</td>
    </tr>`).join("")}</tbody>
  </table>`;
}

async function downloadConsolidatedExcel(e) {
  e.preventDefault();
  try {
    const res = await fetch("/api/propoor/export-consolidated", { headers: { "Authorization": "Bearer " + token } });
    if (!res.ok) throw new Error(t("err_generic"));
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "PROPOOR_BaoCao_HopNhat_05Khoi.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    toast(err.message, true);
  }
}

function openPeriodicForm() {
  const vi = ppIsVi();
  const indOpts = PP.indicators.map(i => `<option value="${esc(i.code)}">${esc(i.code)} — ${esc(vi ? i.name_vi : i.name_en)}</option>`).join("");
  const chaOpts = S.hh.map(h => `<option value="${esc(h.cha_id || h.smart_id)}">${esc(h.cha_id || h.smart_id)} — ${esc(h.head_name)}</option>`).join("");
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:520px">
        <div class="modal-head"><h3>${vi ? "Ghi nhận Chỉ số Định kỳ" : "Add Periodic Measurement"}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitPeriodic(event)">
          <div class="form-grid">
            <div class="full"><label class="fl">${vi ? "Chỉ số M&E" : "Indicator"}</label><select id="dp-ind" required>${indOpts}</select></div>
            <div class="full"><label class="fl">${vi ? "Đối tượng (Cha_ID)" : "Entity (Cha_ID)"}</label><select id="dp-cha">${chaOpts}</select></div>
            <div><label class="fl">${vi ? "Kỳ báo cáo" : "Period"}</label><input id="dp-period" value="2026-Q4" required></div>
            <div><label class="fl">${vi ? "Ngày thu thập" : "Date"}</label><input type="date" id="dp-date" value="${today()}"></div>
            <div><label class="fl">${vi ? "Giá trị số" : "Numeric Value"}</label><input type="number" step="any" id="dp-vnum"></div>
            <div><label class="fl">${vi ? "Giá trị chữ / Mô tả" : "Text Value"}</label><input id="dp-vtxt"></div>
            <div class="full"><label class="fl">${vi ? "Ghi chú" : "Note"}</label><textarea id="dp-note"></textarea></div>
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

async function submitPeriodic(e) {
  e.preventDefault();
  try {
    await api("/api/propoor/periodic-records", {
      method: "POST",
      body: {
        indicator_code: val("dp-ind"),
        cha_id: val("dp-cha"),
        period_code: val("dp-period"),
        collected_date: val("dp-date"),
        value_num: val("dp-vnum") ? Number(val("dp-vnum")) : null,
        value_text: val("dp-vtxt"),
        note: val("dp-note"),
      }
    });
    closeDynModal();
    toast(t("saved_ok"));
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
  const [actRes, indRes] = await Promise.all([
    api("/api/propoor/activities"),
    PP.indicators.length ? Promise.resolve({ indicators: PP.indicators }) : api("/api/propoor/indicators"),
  ]);
  PP.activities = actRes.activities || [];
  if (indRes.indicators) PP.indicators = indRes.indicators;
  const vi = ppIsVi();

  host.innerHTML = `
    <div class="page-head">
      <h2>🗓️ ${vi ? "Xây dựng Kế hoạch & Quản lý Hoạt động" : "Workplan & Activity Management"}</h2>
      ${can("create", "edit") ? `<button class="btn" onclick="openActivityForm()">+ ${vi ? "Thêm hoạt động / kế hoạch" : "Add Activity"}</button>` : ""}
    </div>
    <div class="card">
      <div class="tbl-wrap"><table>
        <thead><tr>
          <th>${vi ? "Mã HĐ" : "Code"}</th><th>${vi ? "Hoạt động" : "Activity"}</th><th>${vi ? "Khối" : "Block"}</th>
          <th>${vi ? "Thời gian" : "Timeframe"}</th><th>${vi ? "Địa điểm" : "Location"}</th>
          <th>${vi ? "Nhân sự tham gia" : "Participants"}</th><th>${vi ? "Chỉ số áp dụng" : "Indicators"}</th>
          <th>${vi ? "Ngân sách (VNĐ)" : "Budget (VND)"}</th><th>${vi ? "Trạng thái" : "Status"}</th>
          ${can("edit") ? `<th>${esc(t("common_actions"))}</th>` : ""}
        </tr></thead>
        <tbody>
          ${PP.activities.map(a => `<tr>
            <td><b>${esc(a.code)}</b></td>
            <td><b>${esc(vi ? a.title_vi : (a.title_en || a.title_vi))}</b><div class="muted" style="font-size:12px">${esc(a.notes)}</div></td>
            <td><span class="badge">${esc(a.target_group_code)}</span></td>
            <td>${esc(a.start_date)} → ${esc(a.end_date)}</td>
            <td>${esc(a.commune_code)} ${a.village_code ? `(${esc(a.village_code)})` : ""}<div class="muted" style="font-size:12px">${esc(a.location_detail)}</div></td>
            <td>${esc(a.participants)}</td>
            <td><code>${esc(a.indicator_codes)}</code></td>
            <td style="text-align:right"><b>${ppFmt(a.budget_planned)}</b><div class="muted" style="font-size:11px">${esc(a.budget_source)}</div></td>
            <td><span class="badge ${a.status === "completed" ? "ok" : a.status === "in_progress" ? "warn" : ""}">${esc(a.status)}</span></td>
            ${can("edit") ? `<td>
              <button class="btn ghost sm" onclick="openActivityForm(${a.id})">✏️</button>
              ${can("delete") ? `<button class="btn ghost sm" onclick="deleteActivity(${a.id})">🗑️</button>` : ""}
            </td>` : ""}
          </tr>`).join("") || `<tr><td colspan="10" class="empty">${esc(t("common_none"))}</td></tr>`}
        </tbody>
      </table></div>
    </div>
  `;
}

function openActivityForm(editId) {
  const vi = ppIsVi();
  const a = editId ? PP.activities.find(x => x.id === editId) : {};
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:680px">
        <div class="modal-head"><h3>${editId ? (vi ? "Sửa Hoạt động" : "Edit Activity") : (vi ? "Xây dựng Kế hoạch / Hoạt động Mới" : "New Planned Activity")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitActivity(event, ${editId || "null"})">
          <div class="form-grid">
            <div class="full"><label class="fl">${vi ? "Tên hoạt động (Tiếng Việt)" : "Activity Title (VI)"}</label><input id="da-tvi" value="${esc(a.title_vi || "")}" required></div>
            <div class="full"><label class="fl">${vi ? "Tên hoạt động (Tiếng Anh)" : "Activity Title (EN)"}</label><input id="da-ten" value="${esc(a.title_en || "")}"></div>
            <div><label class="fl">${vi ? "Khối đối tượng" : "Target Block"}</label>
              <select id="da-tg">
                ${["ALL", "THT", "HO", "NT", "MN", "TYT"].map(c => `<option value="${c}" ${a.target_group_code === c ? "selected" : ""}>${c}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Xã" : "Commune"}</label>
              <select id="da-com">
                ${["ALL", "HP", "HL"].map(c => `<option value="${c}" ${a.commune_code === c ? "selected" : ""}>${c}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Từ ngày" : "Start Date"}</label><input type="date" id="da-sd" value="${esc(a.start_date || today())}"></div>
            <div><label class="fl">${vi ? "Đến ngày" : "End Date"}</label><input type="date" id="da-ed" value="${esc(a.end_date || today())}"></div>
            <div class="full"><label class="fl">${vi ? "Địa điểm chi tiết (Thôn/Điểm)" : "Location Detail"}</label><input id="da-loc" value="${esc(a.location_detail || "")}"></div>
            <div class="full"><label class="fl">${vi ? "Nhân sự tham gia" : "Participants"}</label><input id="da-part" value="${esc(a.participants || "")}"></div>
            <div class="full"><label class="fl">${vi ? "Chỉ số áp dụng (VD: CS-C03,CS-HO01)" : "Applied Indicators"}</label><input id="da-inds" value="${esc(a.indicator_codes || "")}"></div>
            <div><label class="fl">${vi ? "Nguồn ngân sách" : "Budget Source"}</label><input id="da-bsrc" value="${esc(a.budget_source || "MCNV")}"></div>
            <div><label class="fl">${vi ? "Dự toán (VNĐ)" : "Planned Budget (VND)"}</label><input type="number" id="da-bplan" value="${a.budget_planned || 0}"></div>
            <div><label class="fl">${vi ? "Thực chi (VNĐ)" : "Actual (VND)"}</label><input type="number" id="da-bact" value="${a.budget_actual || 0}"></div>
            <div><label class="fl">${vi ? "Trạng thái" : "Status"}</label>
              <select id="da-st">
                ${["planned", "in_progress", "completed"].map(s => `<option value="${s}" ${a.status === s ? "selected" : ""}>${s}</option>`).join("")}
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
    budget_source: val("da-bsrc"), budget_planned: Number(val("da-bplan") || 0),
    budget_actual: Number(val("da-bact") || 0), status: val("da-st"), notes: val("da-note"),
  };
  try {
    if (editId) await api(`/api/propoor/activities/${editId}`, { method: "PUT", body });
    else await api("/api/propoor/activities", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderPropoorPlan();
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
  const s = PP.budget.summary || {};
  const vi = ppIsVi();
  host.innerHTML = `
    <div class="page-head">
      <h2>💰 ${vi ? "Bảng Ngân sách Dự án Pro Poor" : "Pro Poor Project Budget Ledger"}</h2>
      ${can("create", "edit") ? `<button class="btn" onclick="openBudgetForm()">+ ${vi ? "Thêm khoản ngân sách" : "Add Budget Item"}</button>` : ""}
    </div>
    <div class="kpi-grid" style="margin-bottom:14px;">
      <div class="kpi"><div class="lbl">${vi ? "Tổng dự toán (VNĐ)" : "Total Planned (VND)"}</div><div class="val">${ppFmt(s.total_planned)}</div></div>
      <div class="kpi"><div class="lbl">${vi ? "Đã giải ngân / Phân bổ" : "Disbursed"}</div><div class="val">${ppFmt(s.total_disbursed)}</div></div>
      <div class="kpi"><div class="lbl">${vi ? "Còn lại" : "Remaining"}</div><div class="val">${ppFmt(s.remaining)}</div></div>
    </div>
    <div class="card"><div class="tbl-wrap"><table>
      <thead><tr>
        <th>${vi ? "Đợt / Mã" : "Batch"}</th><th>${vi ? "Khối" : "Block"}</th><th>${vi ? "Hạng mục" : "Category"}</th>
        <th>${vi ? "Nguồn vốn" : "Source"}</th><th>${vi ? "Dự toán (VNĐ)" : "Planned"}</th>
        <th>${vi ? "Giải ngân (VNĐ)" : "Disbursed"}</th><th>${vi ? "Ghi chú" : "Note"}</th>
        ${can("delete") ? `<th>${esc(t("common_actions"))}</th>` : ""}
      </tr></thead>
      <tbody>
        ${(PP.budget.items || []).map(b => `<tr>
          <td><b>${esc(b.dot_ho_tro)}</b></td>
          <td><span class="badge">${esc(b.target_group_code)}</span></td>
          <td>${esc(b.category)}</td>
          <td>${esc(b.source)}</td>
          <td style="text-align:right">${ppFmt(b.planned_vnd)}</td>
          <td style="text-align:right"><b>${ppFmt(b.disbursed_vnd)}</b></td>
          <td>${esc(b.notes)}</td>
          ${can("delete") ? `<td><button class="btn ghost sm" onclick="deleteBudget(${b.id})">🗑️</button></td>` : ""}
        </tr>`).join("")}
      </tbody>
    </table></div></div>
  `;
}

function openBudgetForm() {
  const vi = ppIsVi();
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:520px">
        <div class="modal-head"><h3>${vi ? "Thêm khoản Ngân sách" : "Add Budget Item"}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitBudget(event)">
          <div class="form-grid">
            <div class="full"><label class="fl">${vi ? "Hạng mục chi" : "Category"}</label><input id="db-cat" required></div>
            <div><label class="fl">${vi ? "Khối" : "Block"}</label><select id="db-tg">${["ALL", "THT", "HO", "NT", "MN", "TYT"].map(c => `<option>${c}</option>`).join("")}</select></div>
            <div><label class="fl">${vi ? "Nguồn vốn" : "Source"}</label><select id="db-src"><option>MCNV</option><option>Hộ/THT đối ứng</option><option>Khác</option></select></div>
            <div><label class="fl">${vi ? "Dự toán (VNĐ)" : "Planned (VND)"}</label><input type="number" id="db-plan" value="0" required></div>
            <div><label class="fl">${vi ? "Đã giải ngân (VNĐ)" : "Disbursed (VND)"}</label><input type="number" id="db-disb" value="0"></div>
            <div class="full"><label class="fl">${vi ? "Đợt / Ghi chú" : "Notes"}</label><input id="db-note"></div>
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

async function submitBudget(e) {
  e.preventDefault();
  try {
    await api("/api/propoor/budget", {
      method: "POST",
      body: {
        category: val("db-cat"), target_group_code: val("db-tg"), source: val("db-src"),
        planned_vnd: Number(val("db-plan") || 0), disbursed_vnd: Number(val("db-disb") || 0),
        notes: val("db-note"),
      }
    });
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
    <div class="page-head">
      <h2>👥 ${vi ? "Tổ Điều phối Dự án Pro Poor & Phân quyền" : "Project Coordination Board & Permissions"}</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${PP.canManageCoord ? `<button class="btn" onclick="openCoordForm()">+ ${vi ? "Thêm thành viên Tổ điều phối" : "Add Member"}</button>` : ""}
        ${can("manage_users") ? `<button class="btn ghost" onclick="go('users')">🔐 ${vi ? "Quản lý Tài khoản & Phân quyền" : "Manage User Accounts"}</button>` : ""}
      </div>
    </div>
    <p class="muted" style="margin-bottom:10px;">
      ${vi
        ? "Danh sách nhân sự quản lý từ MCNV, UBND xã Hướng Lập, UBND xã Hướng Phùng và Sở Ngoại vụ tỉnh Quảng Trị. Mr Tùng & Lộc Vũ Trung phụ trách phân quyền hệ thống; người dân/khách xem thông tin công khai (ẩn CCCD & số tài khoản)."
        : "Coordination Board across MCNV, Huong Lap & Huong Phung PC, and Quang Tri DoFA. Mr Tung & Loc Vu Trung manage permissions; community viewers see public fields only."}
    </p>
    <div class="card"><div class="tbl-wrap"><table>
      <thead><tr>
        <th>#</th><th>${vi ? "Họ tên" : "Full Name"}</th><th>${vi ? "Đơn vị" : "Organization"}</th>
        <th>${vi ? "Vai trò" : "Role"}</th><th>${vi ? "SĐT" : "Phone"}</th>
        <th>${vi ? "Quyền phân quyền" : "Permission Admin"}</th>
        ${PP.canManageCoord ? `<th>CCCD / Ngân hàng</th><th>${esc(t("common_actions"))}</th>` : ""}
      </tr></thead>
      <tbody>
        ${PP.coord.map((m, i) => `<tr>
          <td>${i + 1}</td>
          <td><b>${esc(m.full_name)}</b></td>
          <td>${esc(m.organization)}</td>
          <td>${esc(m.role_title)}</td>
          <td>${esc(m.phone)}</td>
          <td>${m.can_assign_permissions ? `<span class="badge ok">🔑 ${vi ? "Người phân quyền" : "Permission Admin"}</span>` : `<span class="badge">${vi ? "Thành viên" : "Member"}</span>`}</td>
          ${PP.canManageCoord ? `<td>${m.cccd ? `CCCD: ${esc(m.cccd)}<br>` : ""}${m.bank_account ? `${esc(m.bank_name)}: ${esc(m.bank_account)}` : ""}</td>
          <td>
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
            <div><label class="fl">CCCD</label><input id="dc-cccd" value="${esc(m.cccd || "")}"></div>
            <div><label class="fl">${vi ? "Ngân hàng" : "Bank"}</label><input id="dc-bank" value="${esc(m.bank_name || "")}"></div>
            <div class="full"><label class="fl">${vi ? "Số tài khoản" : "Bank Account"}</label><input id="dc-acc" value="${esc(m.bank_account || "")}"></div>
            <div class="full"><label><input type="checkbox" id="dc-perm" ${m.can_assign_permissions ? "checked" : ""}> ${vi ? "Là người phân quyền hệ thống (Mr Tùng / Lộc Vũ Trung)" : "Can assign permissions"}</label></div>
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
  const body = {
    full_name: val("dc-name"), organization: val("dc-org"), role_title: val("dc-role"),
    phone: val("dc-phone"), cccd: val("dc-cccd"), bank_name: val("dc-bank"),
    bank_account: val("dc-acc"), can_assign_permissions: chk("dc-perm"),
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
async function renderPropoorLeaders() {
  const host = $("v-propoor_leaders");
  if (!host) return;
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  const res = await api("/api/propoor/village-leaders");
  PP.leaders = res.leaders || [];
  const vi = ppIsVi();

  host.innerHTML = `
    <div class="page-head">
      <h2>🏡 ${vi ? "Danh sách Trưởng thôn (15 Thôn sau sáp nhập)" : "Village Leaders Directory (15 Merged Villages)"}</h2>
    </div>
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
          ${can("edit") ? `
            <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
              <button class="btn ghost sm" onclick="openLeaderForm(${v.id})">✏️ ${vi ? "Sửa thông tin" : "Edit"}</button>
              <label class="btn ghost sm" style="cursor:pointer;">
                📷 ${vi ? "Cập nhật ảnh" : "Upload Photo"}
                <input type="file" accept="image/*" style="display:none" onchange="uploadLeaderPhoto(${v.id}, this)">
              </label>
            </div>` : ""}
        </div>
      `).join("")}
    </div>
  `;
}

function openLeaderForm(vid) {
  const v = PP.leaders.find(x => x.id === vid);
  if (!v) return;
  const vi = ppIsVi();
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:460px">
        <div class="modal-head"><h3>${vi ? "Cập nhật Trưởng thôn" : "Update Village Leader"} — ${esc(v.name_vi)}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitLeader(event, ${vid})">
          <div class="form-grid">
            <div class="full"><label class="fl">${vi ? "Tên Trưởng thôn" : "Leader Name"}</label><input id="dl-name" value="${esc(v.leader_name)}" required></div>
            <div class="full"><label class="fl">${vi ? "Số điện thoại" : "Phone"}</label><input id="dl-phone" value="${esc(v.leader_phone)}"></div>
            <div class="full"><label class="fl">${vi ? "Địa chỉ" : "Address"}</label><input id="dl-addr" value="${esc(v.leader_address)}"></div>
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
  try {
    await api(`/api/propoor/village-leaders/${vid}`, {
      method: "PUT",
      body: { leader_name: val("dl-name"), leader_phone: val("dl-phone"), leader_address: val("dl-addr") }
    });
    closeDynModal();
    toast(t("saved_ok"));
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
