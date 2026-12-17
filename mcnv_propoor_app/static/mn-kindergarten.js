/* Kindergarten (Trường Mầm non - MN) Module: Form 01 (Daily Nut Milk Log) & Form 02 (Allergies & Incidents).
   100% bilingual VI/EN matching getLang(). */
'use strict';

const MN_HL_SITES = [
  "A Xóc – Cha Lỳ",
  "Cù Bai",
  "Tà Păng",
  "Tà Leng",
  "Sê Pu",
  "Cuôi",
  "Tri",
];

const MN_HP_SITES = [
  "Hướng Sơn",
  "Hướng Linh",
  "Hồ Mới",
  "Chênh Vênh",
  "Doa Cũ",
];

const MN = {
  tab: "milk",
  summary: null,
  logs: [],
  gardens: [],
  allergies: [],
  incidents: [],
  teachers: [],
  filterSchool: "",
  filterSite: "",
  filterMonth: "",
};

function mnSitesForSchool(schoolId) {
  const schools = (MN.summary && MN.summary.schools) || [];
  const sch = schoolId ? schools.find(s => String(s.id) === String(schoolId)) : null;
  const key = sch ? ((sch.name || "") + " " + (sch.smart_id || "")) : "";
  const isHP = /hướng phùng|huong phung|MNHP/i.test(key);
  const isHL = /hướng lập|huong lap|MNHL/i.test(key);

  const hpDynamic = new Set(MN_HP_SITES);
  if (typeof S !== "undefined" && S && S.meta && Array.isArray(S.meta.villages)) {
    S.meta.villages
      .filter(v => v.commune_code === "HP")
      .forEach(v => {
        const clean = String(v.name_vi || "").replace(/^Thôn\s+/i, "").trim();
        if (clean) hpDynamic.add(clean);
      });
  }
  const extraFromData = new Set();
  if (sch) {
    [...(MN.teachers || []), ...(MN.logs || []), ...(MN.gardens || [])].forEach(item => {
      if (String(item.school_id) === String(sch.id) && item.site_name) {
        extraFromData.add(String(item.site_name).trim());
      }
    });
  }

  let list;
  if (isHP) {
    list = ["Điểm trường chính", ...hpDynamic, ...extraFromData];
  } else if (isHL) {
    list = ["Điểm trường chính", ...MN_HL_SITES, ...extraFromData];
  } else {
    list = ["Điểm trường chính", ...MN_HL_SITES, ...hpDynamic, ...extraFromData];
  }
  return [...new Set(list.filter(Boolean))];
}

function mnSiteSelectHtml(id, currentVal, schoolId) {
  const vi = mnVi();
  const opts = mnSitesForSchool(schoolId);
  if (currentVal && !opts.includes(currentVal)) opts.push(currentVal);
  return `<select id="${id}">
    <option value="">${vi ? "-- Chọn điểm trường --" : "-- Select site --"}</option>
    ${opts.map(s => `<option value="${esc(s)}" ${currentVal === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
  </select>`;
}

window.mnSyncSiteSelect = function (schoolSelectId, siteSelectId) {
  const schEl = document.getElementById(schoolSelectId);
  const siteEl = document.getElementById(siteSelectId);
  if (!schEl || !siteEl) return;
  const vi = mnVi();
  const prevVal = siteEl.value;
  const opts = mnSitesForSchool(schEl.value);
  const keepPrev = prevVal && opts.includes(prevVal);
  siteEl.innerHTML = `<option value="">${vi ? "-- Chọn điểm trường --" : "-- Select site --"}</option>` +
    opts.map(s => `<option value="${esc(s)}" ${keepPrev && prevVal === s ? "selected" : ""}>${esc(s)}</option>`).join("");
};

function mnCaptureSilentGps() {
  if (!navigator.geolocation) return;
  try {
    navigator.geolocation.getCurrentPosition(
      pos => {
        if (pos && pos.coords) {
          MN._lastGps = {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          };
        }
      },
      () => {},
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
    );
  } catch (_) {}
}

function mnVi() { return getLang() === "vi"; }

function mnFormulaLabel(code) {
  const f = (MN.summary && MN.summary.formulas || []).find(x => x.code === code);
  if (!f) return code;
  return `${f.code} — ${mnVi() ? f.vi : f.en}`;
}

window.renderMnPortal = async function () {
  const host = $("v-mn_portal");
  if (!host) return;
  const vi = mnVi();
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  let schools = [], logs = [], allergies = [];
  try {
    const [sumRes, logRes, allRes] = await Promise.all([
      api("/api/mn/summary"),
      api("/api/mn/milk-logs").catch(() => ({ items: [] })),
      api("/api/mn/allergies").catch(() => ({ items: [] })),
    ]);
    schools = sumRes.schools || [];
    logs = logRes.items || [];
    allergies = allRes.items || [];
  } catch (e) {
    host.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    return;
  }

  const cards = schools.map(s => {
    const isHL = /hướng lập|huong lap|MNHL/i.test((s.name || "") + " " + (s.smart_id || ""));
    const cover = isHL ? "/static/images/mn/mn_huong_lap.jpg" : "/static/images/mn/mn_huong_phung.jpg";
    const sLogs = logs.filter(x => Number(x.school_id) === Number(s.id));
    const sLiters = sLogs.reduce((acc, x) => acc + Number(x.output_liters || 0), 0);
    const sAllergy = allergies.filter(x => Number(x.school_id) === Number(s.id) && x.is_active).length;
    return `
      <div class="pp-portal-card" role="button" tabindex="0" onclick="MN.filterSchool='${escJs(s.id)}';MN.filterSite='';MN.activeSchoolName='${escJs(s.name)}';MN.tab='milk';go('dashboard');">
        <div class="pp-portal-cover" style="height:220px;">
          <img src="${esc(cover)}" alt="${esc(s.name)}" loading="lazy">
        </div>
        <div class="pp-portal-body">
          <div class="pp-portal-title" style="font-size:17px;">${esc(s.name)}</div>
          <div class="pp-portal-stats">
            <div><b>${sLogs.length}</b><span>${vi ? "Buổi sữa hạt" : "Milk Sessions"}</span></div>
            <div><b>${sLiters > 0 ? sLiters.toFixed(1) + "L" : sAllergy}</b><span>${sLiters > 0 ? (vi ? "Thành phẩm" : "Output (L)") : (vi ? "Trẻ dị ứng" : "Allergies")}</span></div>
          </div>
        </div>
      </div>`;
  }).join("");

  host.innerHTML = `
    <div class="pp-portal-bg" style="min-height:calc(100vh - 150px);border-radius:6px;">
      <div class="pp-portal-grid pp-cols-2" style="max-width:860px;margin:0 auto;">${cards}</div>
    </div>
  `;
};

async function renderMnMilk() {
  mnCaptureSilentGps();
  const host = $("v-mn_milk");
  if (!host) return;
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  const vi = mnVi();
  const qs = [];
  if (MN.filterSchool) qs.push("school_id=" + encodeURIComponent(MN.filterSchool));
  if (MN.filterSite) qs.push("site_name=" + encodeURIComponent(MN.filterSite));
  if (MN.filterMonth) qs.push("month=" + encodeURIComponent(MN.filterMonth));
  const qStr = qs.length ? "?" + qs.join("&") : "";
  const schoolOnlyQs = MN.filterSchool ? "?school_id=" + encodeURIComponent(MN.filterSchool) : "";
  try {
    const [sumRes, logRes, grdRes, allRes, incRes, tchRes] = await Promise.all([
      api("/api/mn/summary" + qStr),
      api("/api/mn/milk-logs" + qStr),
      api("/api/mn/garden" + qStr).catch(() => ({ items: [] })),
      api("/api/mn/allergies" + schoolOnlyQs),
      api("/api/mn/incidents" + schoolOnlyQs),
      api("/api/mn/teachers" + (MN.filterSchool ? "?school_id=" + encodeURIComponent(MN.filterSchool) : "")).catch(() => ({ items: [] })),
    ]);
    MN.summary = sumRes;
    MN.logs = logRes.items || [];
    MN.gardens = grdRes.items || [];
    MN.allergies = (allRes.items || []).filter(x => !MN.filterSite || x.site_name === MN.filterSite);
    MN.incidents = (incRes.items || []).filter(x => !MN.filterSite || x.site_name === MN.filterSite);
    MN.teachers = (tchRes.items || []).filter(x => !MN.filterSite || x.site_name === MN.filterSite);
    if (!MN._autoSiteApplied && sumRes.my_teacher_site) {
      MN._autoSiteApplied = true;
      MN.filterSchool = String(sumRes.my_teacher_site.school_id || "");
      const sn = sumRes.my_teacher_site.site_name || "";
      if (sn && !/toàn trường|cụm trường/i.test(sn)) {
        MN.filterSite = sn;
      }
      return renderMnMilk();
    }
  } catch (err) {
    host.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
    return;
  }

  const k = MN.summary.kpis || {};
  const schools = MN.summary.schools || [];
  const curSchool = schools.find(s => String(s.id) === String(MN.filterSchool));
  MN.activeSchoolName = curSchool ? curSchool.name : "";
  if (typeof renderSidebar === "function") renderSidebar();
  const schoolOpts = `<option value="">${vi ? "Tất cả Trường" : "All Schools"}</option>` +
    schools.map(s => `<option value="${s.id}" ${String(MN.filterSchool) === String(s.id) ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  const siteOpts = `<option value="">${vi ? "Tất cả Điểm trường" : "All Sites"}</option>` +
    mnSitesForSchool(MN.filterSchool).map(st => `<option value="${esc(st)}" ${MN.filterSite === st ? "selected" : ""}>${esc(st)}</option>`).join("");

  const icoFilter = window.PP_ICO_FILTER || "🔽";
  const icoExcel = window.PP_ICO_EXCEL || "📥";
  const hasMnFilter = Boolean(MN.filterMonth || MN.filterSchool || MN.filterSite);
  host.innerHTML = `
    <div class="page-head pp-one-row" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:nowrap;">
        <button type="button" class="btn ghost sm pp-mob-btn" onclick="go('mn_portal')" title="${vi ? "Chọn trường khác" : "Switch school"}"><span aria-hidden="true">←</span><span class="mob-lbl">${vi ? "2 Trường" : "Schools"}</span></button>
        <h2 style="margin:0;font-size:18px;">${vi ? "Chương trình sữa hạt học đường" : "School Nut Milk & Garden Program"}</h2>
      </div>
      <div class="pp-head-actions">
        <button type="button" class="btn ghost sm pp-mob-only pp-mob-btn pp-filter-btn${hasMnFilter ? " mob-active" : ""}" onclick="const f=document.getElementById('mn-filters-bar');if(f){const o=f.classList.toggle('mob-open');this.classList.toggle('mob-active',o);}" title="${vi ? "Bộ lọc" : "Filters"}">${icoFilter}<span class="mob-lbl">${vi ? "Bộ lọc" : "Filters"}</span></button>
        ${hasMnFilter ? `<button type="button" class="btn ghost sm pp-mob-btn" onclick="MN.filterSchool='';MN.filterSite='';MN.filterMonth='';renderMnMilk()" title="${vi ? "Xem tất cả" : "Reset"}">↺</button>` : ""}
        <a class="btn ghost sm pp-mob-btn pp-excel-btn" href="/api/mn/export-excel" onclick="downloadMnExcel(event)" title="${vi ? "Xuất Excel" : "Export Excel"}">${icoExcel}<span class="mob-lbl">Excel</span></a>
      </div>
    </div>
    <div id="mn-filters-bar" class="filters pp-mob-collapsible" style="margin:0 0 8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
      <select id="mn-f-school" aria-label="${vi ? "Trường" : "School"}" onchange="MN.filterSchool=this.value;MN.filterSite='';renderMnMilk()" style="width:auto;min-width:155px;padding:5px 8px;font-size:13px;">${schoolOpts}</select>
      <select id="mn-f-site" aria-label="${vi ? "Điểm trường" : "Site"}" onchange="MN.filterSite=this.value;renderMnMilk()" style="width:auto;min-width:140px;padding:5px 8px;font-size:13px;">${siteOpts}</select>
      <input type="month" id="mn-f-month" aria-label="${vi ? "Tháng" : "Month"}" value="${esc(MN.filterMonth)}" onchange="MN.filterMonth=this.value;renderMnMilk()" style="width:auto;padding:5px 8px;font-size:13px;">
    </div>

    <div class="kpi-grid" style="margin-bottom:10px;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;">
      <div class="kpi clickable" onclick="MN.tab='milk';renderMnTabContent()">
        <div class="kpi-val">${num(k.total_sessions)} <span style="font-size:13px;font-weight:600;color:#475569;">(${num(k.total_liters, 1)} L)</span></div>
        <div class="kpi-lbl">${vi ? "Buổi uống sữa / Lít" : "Milk Sessions / Liters"}</div>
      </div>
      <div class="kpi clickable" onclick="MN.tab='milk';renderMnTabContent()">
        <div class="kpi-val">${num(k.hygiene_rate, 0)}% / ${num(k.full_rate, 0)}%</div>
        <div class="kpi-lbl">${vi ? "Đạt VS / Uống hết" : "Hygiene / Full 150ml"}</div>
      </div>
      <div class="kpi clickable" onclick="MN.tab='garden';renderMnTabContent()">
        <div class="kpi-val">${num(k.garden_logs || 0)} <span style="font-size:13px;font-weight:600;color:#15803D;">(${num(k.garden_harvest_kg || 0, 1)} kg)</span></div>
        <div class="kpi-lbl">${vi ? "Vườn rau sạch / Thu hoạch" : "Clean Garden / Harvest"}</div>
      </div>
      <div class="kpi ${k.active_allergies ? "warn" : ""} clickable" onclick="MN.tab='allergy';renderMnTabContent()">
        <div class="kpi-val">${num(k.active_allergies)}</div>
        <div class="kpi-lbl">${vi ? "Trẻ dị ứng" : "Food Allergies"}</div>
      </div>
      <div class="kpi ${k.total_incidents ? "bad" : ""} clickable" onclick="MN.tab='incident';renderMnTabContent()">
        <div class="kpi-val">${num(k.total_incidents)}</div>
        <div class="kpi-lbl">${vi ? "Sự cố phát sinh" : "Incidents"}</div>
      </div>
      <div class="kpi clickable" onclick="MN.tab='teacher';renderMnTabContent()">
        <div class="kpi-val">${num(k.teacher_count ?? MN.teachers.length)}</div>
        <div class="kpi-lbl">${vi ? "Giáo viên phụ trách" : "Campus Teachers"}</div>
      </div>
    </div>

    <div class="pp-mob-scroll-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;align-items:center;" id="mn-subtabs">
      <button class="btn sm ${MN.tab === "milk" ? "" : "ghost"}" onclick="MN.tab='milk';renderMnTabContent()">🥛 ${vi ? "Nhật ký Sữa" : "Milk Log"} (${MN.logs.length})</button>
      <button class="btn sm ${MN.tab === "garden" ? "" : "ghost"}" onclick="MN.tab='garden';renderMnTabContent()">🥬 ${vi ? "Vườn rau sạch" : "Clean Garden"} (${MN.gardens.length})</button>
      <button class="btn sm ${MN.tab === "allergy" ? "" : "ghost"}" onclick="MN.tab='allergy';renderMnTabContent()">⚠️ ${vi ? "Trẻ dị ứng" : "Allergies"} (${MN.allergies.length})</button>
      <button class="btn sm ${MN.tab === "incident" ? "" : "ghost"}" onclick="MN.tab='incident';renderMnTabContent()">📋 ${vi ? "Sự cố" : "Incidents"} (${MN.incidents.length})</button>
      <button class="btn sm ${MN.tab === "teacher" ? "" : "ghost"}" onclick="MN.tab='teacher';renderMnTabContent()">👩‍🏫 ${vi ? "Hồ sơ Giáo viên" : "Teachers"} (${MN.teachers.length})</button>
    </div>

    <div id="mn-tab-body"></div>
  `;
  renderMnTabContent();
}

function renderMnTabContent() {
  const vi = mnVi();
  const body = $("mn-tab-body");
  if (!body) return;
  document.querySelectorAll("#mn-subtabs button").forEach((b, idx) => {
    const keys = ["milk", "garden", "allergy", "incident", "teacher"];
    b.className = "btn sm " + (MN.tab === keys[idx] ? "" : "ghost");
  });

  if (MN.tab === "milk") {
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0;font-size:14.5px;color:#1B5E20;">🥛 ${vi ? "Chế biến & Cấp phát Sữa hạt (150 ml/trẻ)" : "Daily Nut Milk Log (150 ml/child)"}</h3>
          ${can("create", "edit") ? `<button class="btn sm" onclick="openMnMilkForm()">+ ${vi ? "Thêm buổi sữa" : "Add Session"}</button>` : ""}
        </div>
        <div class="tbl-wrap"><table>
          <thead><tr>
            <th>${vi ? "Ngày" : "Date"}</th>
            <th>${vi ? "Trường / Điểm" : "School / Site"}</th>
            <th>${vi ? "Công thức" : "Formula"}</th>
            <th class="num">${vi ? "Lít" : "Liters"}</th>
            <th class="num">${vi ? "Có mặt / Hết" : "Present / Full"}</th>
            <th>${vi ? "VS" : "Hygiene"}</th>
            ${can("edit") ? `<th>${esc(t("common_actions"))}</th>` : ""}
          </tr></thead>
          <tbody>
            ${MN.logs.map(r => `<tr>
              <td><b>${esc(r.log_date)}</b></td>
              <td>${esc(r.school_name)}${r.site_name ? `<div class="muted" style="font-size:12px">${esc(r.site_name)}</div>` : ""}</td>
              <td><span class="badge">${esc(mnFormulaLabel(r.formula_code))}</span></td>
              <td class="num"><b>${num(r.output_liters, 1)}</b></td>
              <td class="num">${num(r.children_present)} / <b>${num(r.drank_full)}</b></td>
              <td><span class="badge ${r.hygiene_ok === "Đạt" ? "ok" : "bad"}">${esc(vi ? r.hygiene_ok : (r.hygiene_ok === "Đạt" ? "Pass" : "Fail"))}</span></td>
              ${can("edit") ? `<td style="white-space:nowrap">
                <button class="btn ghost sm" onclick="openMnMilkForm(${r.id})">✏️</button>
                ${can("delete") ? `<button class="btn danger sm" onclick="deleteMnItem('milk-logs', ${r.id})">🗑️</button>` : ""}
              </td>` : ""}
            </tr>`).join("") || `<tr><td colspan="14" class="empty">${esc(t("common_none"))}</td></tr>`}
          </tbody>
        </table></div>
      </div>
    `;
  } else if (MN.tab === "allergy") {
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0">${vi ? "Danh sách trẻ có tiền sử dị ứng thực phẩm" : "Children with Food Allergies"}</h3>
          ${can("create", "edit") ? `<button class="btn sm" onclick="openMnAllergyForm()">+ ${vi ? "Thêm trẻ dị ứng" : "Add Child Allergy"}</button>` : ""}
        </div>
        <div class="tbl-wrap"><table>
          <thead><tr>
            <th>${vi ? "Họ và tên trẻ" : "Child Name"}</th>
            <th>${vi ? "Trường / Điểm trường" : "School / Site"}</th>
            <th>${vi ? "Năm học" : "School Year"}</th>
            <th>${vi ? "Lớp / Tuổi" : "Class / Age"}</th>
            <th>${vi ? "Thành phần gây dị ứng" : "Allergens"}</th>
            <th>${vi ? "Công thức cần tránh" : "Avoid Formulas"}</th>
            <th>${vi ? "Biện pháp thay thế / Lưu ý" : "Alternative Plan"}</th>
            <th>${vi ? "Giáo viên phụ trách" : "Teacher"}</th>
            ${can("edit") ? `<th>${esc(t("common_actions"))}</th>` : ""}
          </tr></thead>
          <tbody>
            ${MN.allergies.map(r => `<tr>
              <td><b>${esc(r.child_name)}</b></td>
              <td>${esc(r.school_name)}<div class="muted" style="font-size:12px">${esc(r.site_name)}</div></td>
              <td>${esc(r.school_year)}</td>
              <td>${esc(r.class_age)}</td>
              <td><span class="badge warn">${esc(r.allergens)}</span></td>
              <td><span class="badge bad">${esc(r.avoid_formulas)}</span></td>
              <td>${esc(r.alternative_plan)}</td>
              <td>${esc(r.in_charge_teacher)}</td>
              ${can("edit") ? `<td style="white-space:nowrap">
                <button class="btn ghost sm" onclick="openMnAllergyForm(${r.id})">✏️</button>
                ${can("delete") ? `<button class="btn danger sm" onclick="deleteMnItem('allergies', ${r.id})">🗑️</button>` : ""}
              </td>` : ""}
            </tr>`).join("") || `<tr><td colspan="9" class="empty">${esc(t("common_none"))}</td></tr>`}
          </tbody>
        </table></div>
      </div>
    `;
  } else if (MN.tab === "garden") {
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0;font-size:14.5px;color:#1B5E20;">🥬 ${vi ? "Nhật ký Vườn rau sạch bán trú" : "School Clean Vegetable Garden Log"}</h3>
          ${can("create", "edit") ? `<button class="btn sm" onclick="openMnGardenForm()">+ ${vi ? "Ghi nhật ký vườn rau" : "Add Garden Log"}</button>` : ""}
        </div>
        <div class="tbl-wrap"><table>
          <thead><tr>
            <th>${vi ? "Ngày" : "Date"}</th>
            <th>${vi ? "Trường / Điểm trường" : "School / Site"}</th>
            <th>${vi ? "Loại rau" : "Vegetable"}</th>
            <th>${vi ? "Hoạt động" : "Activity"}</th>
            <th class="num">${vi ? "Diện tích (m²)" : "Area (m²)"}</th>
            <th class="num">${vi ? "Thu hoạch (kg)" : "Harvest (kg)"}</th>
            <th class="num">${vi ? "Cấp bếp (kg)" : "Kitchen (kg)"}</th>
            <th>${vi ? "Vệ sinh" : "Hygiene"}</th>
            <th>${vi ? "GV phụ trách / Ghi chú" : "Teacher / Notes"}</th>
            ${can("edit") ? "<th></th>" : ""}
          </tr></thead>
          <tbody>
            ${MN.gardens.map(r => `<tr>
              <td><b>${esc(r.log_date)}</b></td>
              <td>${esc(r.school_name)}${r.site_name ? `<div class="muted" style="font-size:12px">${esc(r.site_name)}</div>` : ""}</td>
              <td><b>${esc(r.crop_type)}</b></td>
              <td><span class="badge">${esc(r.activity_type)}</span></td>
              <td class="num">${num(r.area_m2, 1)}</td>
              <td class="num"><b style="color:#15803D">${num(r.harvest_kg, 1)}</b></td>
              <td class="num">${num(r.used_for_kitchen_kg, 1)}</td>
              <td><span class="badge ${r.hygiene_ok === "Đạt" ? "ok" : "warn"}">${esc(r.hygiene_ok)}</span></td>
              <td>${esc(r.teacher_in_charge)}<div class="muted" style="font-size:12px">${esc(r.notes)}</div></td>
              ${can("edit") ? `<td style="white-space:nowrap">
                <button class="btn ghost sm" onclick="openMnGardenForm(${r.id})">✏️</button>
                ${can("delete") ? `<button class="btn danger sm" onclick="deleteMnItem('garden', ${r.id})">🗑️</button>` : ""}
              </td>` : ""}
            </tr>`).join("") || `<tr><td colspan="10" class="empty">${esc(t("common_none"))}</td></tr>`}
          </tbody>
        </table></div>
      </div>
    `;
  } else if (MN.tab === "incident") {
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0">${vi ? "Nhật ký theo dõi sự cố & xử trí tình huống bất lợi" : "Incident & Adverse Situation Log"}</h3>
          ${can("create", "edit") ? `<button class="btn sm" onclick="openMnIncidentForm()">+ ${vi ? "Ghi nhận sự cố" : "Log Incident"}</button>` : ""}
        </div>
        <div class="tbl-wrap"><table>
          <thead><tr>
            <th>${vi ? "Ngày" : "Date"}</th>
            <th>${vi ? "Giờ" : "Time"}</th>
            <th>${vi ? "Trường / Điểm trường" : "School / Site"}</th>
            <th>${vi ? "Nhóm sự cố" : "Category"}</th>
            <th>${vi ? "Công thức liên quan" : "Formula"}</th>
            <th>${vi ? "Diễn biến cụ thể" : "Description"}</th>
            <th>${vi ? "Biện pháp xử trí tại chỗ" : "Action Taken"}</th>
            <th>${vi ? "Kết quả / Người báo cáo" : "Outcome / Reporter"}</th>
            ${can("edit") ? `<th>${esc(t("common_actions"))}</th>` : ""}
          </tr></thead>
          <tbody>
            ${MN.incidents.map(r => `<tr>
              <td><b>${esc(r.incident_date)}</b></td>
              <td>${esc(r.detected_time)}</td>
              <td>${esc(r.school_name)}<div class="muted" style="font-size:12px">${esc(r.site_name)}</div></td>
              <td><span class="badge bad">${esc(r.incident_group)}</span></td>
              <td>${esc(r.formula_code || "–")}</td>
              <td>${esc(r.description)}</td>
              <td>${esc(r.action_taken)}</td>
              <td>${esc(r.outcome)}<div class="muted" style="font-size:12px">${esc(r.reported_by)}</div></td>
              ${can("edit") ? `<td style="white-space:nowrap">
                <button class="btn ghost sm" onclick="openMnIncidentForm(${r.id})">✏️</button>
                ${can("delete") ? `<button class="btn danger sm" onclick="deleteMnItem('incidents', ${r.id})">🗑️</button>` : ""}
              </td>` : ""}
            </tr>`).join("") || `<tr><td colspan="9" class="empty">${esc(t("common_none"))}</td></tr>`}
          </tbody>
        </table></div>
      </div>
    `;
  } else if (MN.tab === "teacher") {
    const waitBadge = `<span class="badge warn" style="font-size:11px;">${vi ? "Chờ nhập" : "Pending"}</span>`;
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <div>
            <h3 style="margin:0;font-size:14.5px;color:#1B5E20;">👩‍🏫 ${vi ? "Hồ sơ Giáo viên & Điểm trường MN Hướng Lập" : "Kindergarten Campus & Teacher Profiles"}</h3>
            <div class="muted" style="font-size:12px;">${vi ? "Các cô giáo đăng nhập bằng tài khoản được cấp để tự cập nhật thông tin lớp học, sĩ số trẻ, máy sữa hạt và vườn rau sạch." : "Teachers sign in to update class size, machines, and garden area."}</div>
          </div>
          ${can("create", "edit") ? `<button class="btn sm" onclick="openMnTeacherForm()">+ ${vi ? "Thêm giáo viên" : "Add Teacher"}</button>` : ""}
        </div>
        <div class="tbl-wrap"><table>
          <thead><tr>
            <th>ID</th>
            <th>${vi ? "Điểm trường" : "Campus"}</th>
            <th>${vi ? "Giáo viên phụ trách / TK" : "Teacher / Username"}</th>
            <th>${vi ? "SĐT / Gmail" : "Phone / Email"}</th>
            <th>${vi ? "Kết nối công việc" : "Related Work"}</th>
            <th>${vi ? "Lớp / Độ tuổi" : "Class / Age"}</th>
            <th class="num">${vi ? "Số trẻ (DTTS)" : "Children (Ethnic)"}</th>
            <th class="num">${vi ? "Máy sữa / Vườn (m²)" : "Machines / Garden"}</th>
            <th>${vi ? "Điện, nước & Đề xuất" : "Facilities & Needs"}</th>
            ${can("edit") ? "<th></th>" : ""}
          </tr></thead>
          <tbody>
            ${MN.teachers.map((r, i) => {
              const isMe = typeof me !== "undefined" && me && me.username && me.username === r.username;
              const isSuperAdmin = typeof me !== "undefined" && me && ((me.username || "").toLowerCase() === "locvutrung" || (me.username || "").toLowerCase() === "nguyenthanhtung" || me.role_code === "admin");
              const canUpd = isMe || isSuperAdmin || can("edit");
              const av = r.photo_url ? `<img src="${esc(r.photo_url)}" alt="" style="width:34px;height:34px;border-radius:50%;object-fit:cover;border:1.5px solid #BBF7D0;flex-shrink:0;">` : `<div style="width:34px;height:34px;border-radius:50%;background:#E2E8F0;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;">👩‍🏫</div>`;
              return `<tr style="${isMe ? "background:#F0FDF4;" : ""}">
                <td><span class="badge ok">${esc(r.teacher_code || ("MN-" + String(i + 1).padStart(3, "0")))}</span></td>
                <td><b>${esc(r.site_name)}</b><div class="muted" style="font-size:11.5px">${esc(r.school_name)}</div></td>
                <td><div style="display:flex;align-items:center;gap:8px;">${av}<div><b>${esc(r.full_name)}</b>${isMe ? ` <span class="badge ok">Tôi</span>` : ""}<div class="muted" style="font-size:11.5px"><code>${esc(r.username || "—")}</code></div></div></div></td>
                <td>${r.phone ? `<a href="tel:${esc(r.phone)}" style="color:#1B5E20;font-weight:700;text-decoration:none;">📞 ${esc(r.phone)}</a>` : "—"}<div class="muted" style="font-size:11.5px">${esc(r.email || "—")}</div></td>
                <td style="white-space:nowrap">
                  <button type="button" class="btn ghost sm" title="${vi ? "Sổ Sữa hạt điểm trường" : "Milk Log"}" onclick="MN.filterSite='${escJs(r.site_name)}';MN.tab='milk';renderMnMilk()">🥛 ${vi ? "Sữa hạt" : "Milk"}</button>
                  <button type="button" class="btn ghost sm" title="${vi ? "Nhật ký Vườn rau" : "Garden Log"}" onclick="MN.filterSite='${escJs(r.site_name)}';MN.tab='garden';renderMnMilk()">🥬 ${vi ? "Vườn" : "Garden"}</button>
                  <button type="button" class="btn ghost sm" title="${vi ? "Xem trên Bản đồ" : "View on Map"}" onclick="go('map')">📍</button>
                </td>
                <td>${r.class_name ? esc(r.class_name) : waitBadge}</td>
                <td class="num">${r.children_count != null ? `<b>${r.children_count}</b>${r.ethnic_children_count != null ? ` (${r.ethnic_children_count})` : ""}` : waitBadge}</td>
                <td class="num">${r.machine_count != null || r.garden_area_m2 != null ? `${r.machine_count ?? "—"} máy / ${r.garden_area_m2 ?? "—"} m²` : waitBadge}</td>
                <td>${r.water_electric_status ? esc(r.water_electric_status) : waitBadge}${r.support_needs ? `<div class="muted" style="font-size:11.5px">${esc(r.support_needs)}</div>` : ""}</td>
                ${can("edit") ? `<td style="white-space:nowrap">
                  ${canUpd ? `<button class="btn ghost sm" onclick="openMnTeacherForm(${r.id})">✏️ ${vi ? "Sửa / Ảnh / SĐT" : "Edit"}</button>` : ""}
                  ${can("delete") ? `<button class="btn danger sm" onclick="deleteMnItem('teachers', ${r.id})">🗑️</button>` : ""}
                </td>` : ""}
              </tr>`;
            }).join("") || `<tr><td colspan="10" class="empty">${esc(t("common_none"))}</td></tr>`}
          </tbody>
        </table></div>
      </div>
    `;
  }
}

function openMnTeacherForm(editId) {
  const vi = mnVi();
  const r = editId ? MN.teachers.find(x => x.id === editId) : {};
  const schools = (MN.summary && MN.summary.schools) || [];
  const hlSchool = schools.find(s => /hướng lập|MNHL/i.test((s.name || "") + " " + (s.smart_id || ""))) || schools[0];
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:720px;max-height:92vh;overflow-y:auto">
        <div class="modal-head"><h3>👩‍🏫 ${editId ? (vi ? "Cập nhật Hồ sơ Giáo viên & Điểm trường" : "Update Teacher Profile") : (vi ? "Thêm Hồ sơ Giáo viên Điểm trường" : "Add Teacher Profile")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitMnTeacherForm(event, ${editId || "null"})">
          <div class="form-grid">
            <div><label class="fl">${vi ? "Trường Mầm non" : "Kindergarten"}</label>
              <select id="mn-t-school" onchange="mnSyncSiteSelect('mn-t-school','mn-t-site')" required>
                ${schools.map(s => `<option value="${s.id}" ${Number(r.school_id || MN.filterSchool || hlSchool?.id) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Điểm trường *" : "Campus *"}</label>${mnSiteSelectHtml("mn-t-site", r.site_name || MN.filterSite || "", r.school_id || MN.filterSchool || hlSchool?.id)}</div>
            <div><label class="fl">${vi ? "Giáo viên phụ trách *" : "Teacher Full Name *"}</label><input id="mn-t-name" value="${esc(r.full_name || "")}" required></div>
            <div><label class="fl">${vi ? "Mã ID liên kết" : "Link ID"}</label><input id="mn-t-code" value="${esc(r.teacher_code || "")}" placeholder="${vi ? "Tự động (VD: MN-001)" : "Auto"}"></div>
            <div><label class="fl">${vi ? "Tên đăng nhập" : "Username"}</label><input id="mn-t-user" value="${esc(r.username || "")}" placeholder="VD: mn_axoc"></div>
            <div><label class="fl">${vi ? "Số điện thoại" : "Phone"}</label><input id="mn-t-phone" value="${esc(r.phone || "")}"></div>
            <div><label class="fl">Gmail / Email</label><input id="mn-t-email" value="${esc(r.email || "")}"></div>
            <div class="full">
              <label class="fl">${vi ? "Ảnh giáo viên" : "Teacher Photo"}</label>
              <div style="display:flex;align-items:center;gap:10px;">
                <div style="width:46px;height:46px;border-radius:50%;background:#E2E8F0;border:2px solid #BBF7D0;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;font-size:18px;">
                  ${r.photo_url ? `<img src="${esc(r.photo_url)}" style="width:100%;height:100%;object-fit:cover;">` : "👩‍🏫"}
                </div>
                <input type="file" id="mn-t-photo-file" accept="image/*" style="font-size:12px;">
              </div>
            </div>
            <div class="full" style="border-top:1px dashed #CBD5E1;padding-top:8px;margin-top:4px;"><b style="color:#1B5E20;font-size:13px;">📝 ${vi ? "Thông tin điểm trường (Giáo viên tự nhập & cập nhật)" : "Campus Data (Teacher Entry)"}</b></div>
            <div><label class="fl">${vi ? "Lớp / Độ tuổi phụ trách" : "Class / Age Group"}</label><input id="mn-t-cls" value="${esc(r.class_name || "")}" placeholder="VD: Lớp ghép 3-5 tuổi"></div>
            <div><label class="fl">${vi ? "Số trẻ đang theo học" : "Enrolled Children"}</label><input type="number" min="0" id="mn-t-cnt" value="${r.children_count ?? ""}" placeholder="Chờ nhập"></div>
            <div><label class="fl">${vi ? "Số trẻ dân tộc thiểu số" : "Ethnic Minority Children"}</label><input type="number" min="0" id="mn-t-eth" value="${r.ethnic_children_count ?? ""}" placeholder="Chờ nhập"></div>
            <div><label class="fl">${vi ? "Số máy làm sữa hạt tại điểm" : "Nut Milk Machines"}</label><input type="number" min="0" id="mn-t-mach" value="${r.machine_count ?? ""}" placeholder="Chờ nhập"></div>
            <div><label class="fl">${vi ? "Diện tích vườn rau sạch (m²)" : "Clean Garden Area (m²)"}</label><input type="number" step="0.5" min="0" id="mn-t-grd" value="${r.garden_area_m2 ?? ""}" placeholder="Chờ nhập"></div>
            <div><label class="fl">${vi ? "Tình trạng điện, nước sạch, bếp" : "Electricity / Clean Water / Kitchen"}</label><input id="mn-t-fac" value="${esc(r.water_electric_status || "")}" placeholder="VD: Có điện lưới, nước giếng..."></div>
            <div class="full"><label class="fl">${vi ? "Lưu ý trẻ dị ứng / sức khỏe đặc biệt" : "Allergy / Health Notes"}</label><textarea id="mn-t-all" rows="2" placeholder="Nhập nếu có trẻ dị ứng thực phẩm...">${esc(r.allergy_notes || "")}</textarea></div>
            <div class="full"><label class="fl">${vi ? "Đề xuất / Nhu cầu hỗ trợ thêm" : "Support Needs / Proposals"}</label><textarea id="mn-t-need" rows="2" placeholder="Hạt giống rau, dụng cụ làm sữa, bình giữ nhiệt...">${esc(r.support_needs || "")}</textarea></div>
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

async function submitMnTeacherForm(e, editId) {
  e.preventDefault();
  const intOrNull = v => (String(v ?? "").trim() === "" ? null : parseInt(v, 10));
  const fltOrNull = v => (String(v ?? "").trim() === "" ? null : parseFloat(v));
  const body = {
    school_id: Number(val("mn-t-school")),
    site_name: val("mn-t-site").trim(),
    teacher_code: val("mn-t-code").trim(),
    username: val("mn-t-user").trim(),
    full_name: val("mn-t-name").trim(),
    phone: val("mn-t-phone").trim(),
    email: val("mn-t-email").trim(),
    class_name: val("mn-t-cls").trim(),
    children_count: intOrNull(val("mn-t-cnt")),
    ethnic_children_count: intOrNull(val("mn-t-eth")),
    machine_count: intOrNull(val("mn-t-mach")),
    garden_area_m2: fltOrNull(val("mn-t-grd")),
    water_electric_status: val("mn-t-fac").trim(),
    allergy_notes: val("mn-t-all").trim(),
    support_needs: val("mn-t-need").trim(),
    ...(MN._lastGps || {}),
  };
  try {
    let savedId = editId;
    if (editId) {
      await api(`/api/mn/teachers/${editId}`, { method: "PUT", body });
    } else {
      const created = await api("/api/mn/teachers", { method: "POST", body });
      savedId = created && created.id;
    }
    const pInput = document.getElementById("mn-t-photo-file");
    if (savedId && pInput && pInput.files && pInput.files[0]) {
      const fd = new FormData();
      fd.append("file", pInput.files[0]);
      const tok = localStorage.getItem("mcnv_token") || "";
      const up = await fetch(`/api/mn/teachers/${savedId}/photo`, {
        method: "POST",
        headers: tok ? { Authorization: "Bearer " + tok } : {},
        body: fd,
      });
      if (!up.ok) toast("Lưu thông tin xong nhưng lỗi tải ảnh", true);
    }
    closeDynModal();
    toast(t("saved_ok"));
    await renderMnMilk();
  } catch (err) { toast(err.message, true); }
}

function checkMnAllergyWarning() {
  const sid = Number(val("mn-m-school"));
  const fcode = val("mn-m-formula");
  const box = $("mn-allergy-warn");
  if (!box) return;
  const matches = (MN.allergies || []).filter(a =>
    a.is_active && Number(a.school_id) === sid && (a.avoid_formulas || "").includes(fcode)
  );
  if (!matches.length) { box.style.display = "none"; box.innerHTML = ""; return; }
  const vi = mnVi();
  box.style.display = "block";
  box.innerHTML = `<b>⚠️ ${vi ? "Cảnh báo dị ứng tại trường với công thức" : "Allergy Alert for formula"} ${esc(fcode)}:</b> ` +
    matches.map(m => `${esc(m.child_name)} (${esc(m.class_age)} — ${esc(m.allergens)}; ${esc(m.alternative_plan)})`).join(" | ");
}

function openMnMilkForm(editId) {
  const vi = mnVi();
  const r = editId ? MN.logs.find(x => x.id === editId) : {};
  const schools = (MN.summary && MN.summary.schools) || [];
  const formulas = (MN.summary && MN.summary.formulas) || [];
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:740px;max-height:92vh;overflow-y:auto">
        <div class="modal-head"><h3>${editId ? (vi ? "Cập nhật Phiếu Sữa hạt (Mẫu 01)" : "Edit Milk Log (Form 01)") : (vi ? "Ghi nhận Chế biến & Cấp phát Sữa hạt (Mẫu 01)" : "Record Daily Nut Milk Log (Form 01)")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitMnMilkForm(event, ${editId || "null"})">
          <div class="form-grid">
            <div><label class="fl">${vi ? "Trường Mầm non" : "Kindergarten"}</label>
              <select id="mn-m-school" onchange="mnSyncSiteSelect('mn-m-school','mn-m-site');checkMnAllergyWarning()" required>
                ${schools.map(s => `<option value="${s.id}" ${Number(r.school_id || MN.filterSchool || schools[0]?.id) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Tên điểm trường" : "School Site"}</label>${mnSiteSelectHtml("mn-m-site", r.site_name || MN.filterSite || "", r.school_id || MN.filterSchool || schools[0]?.id)}</div>
            <div><label class="fl">${vi ? "Ngày uống sữa" : "Date"}</label><input type="date" id="mn-m-date" value="${esc(r.log_date || today())}" required></div>
            <div><label class="fl">${vi ? "Công thức sữa hạt" : "Nut Milk Formula"}</label>
              <select id="mn-m-formula" onchange="checkMnAllergyWarning()" required>
                ${formulas.map(f => `<option value="${esc(f.code)}" ${(r.formula_code || "CT01") === f.code ? "selected" : ""}>${esc(f.code)} — ${esc(vi ? f.vi : f.en)}</option>`).join("")}
              </select>
            </div>
            <div class="full" id="mn-allergy-warn" style="display:none;background:#FEF3C7;border:1px solid #F59E0B;color:#92400E;padding:8px 12px;border-radius:8px;font-size:13px"></div>
            <div><label class="fl">${vi ? "Cân đúng định mức?" : "Weighed Correctly?"}</label>
              <select id="mn-m-weigh">
                <option value="Đúng" ${(r.weighed_correctly || "Đúng") === "Đúng" ? "selected" : ""}>${vi ? "Đúng định mức" : "Correct"}</option>
                <option value="Điều chỉnh" ${r.weighed_correctly === "Điều chỉnh" ? "selected" : ""}>${vi ? "Điều chỉnh" : "Adjusted"}</option>
              </select>
            </div>
            <div><label class="fl">${vi ? "Cảm quan, lưu mẫu & vệ sinh" : "Sensory, Sample & Hygiene"}</label>
              <select id="mn-m-hyg">
                <option value="Đạt" ${(r.hygiene_ok || "Đạt") === "Đạt" ? "selected" : ""}>${vi ? "Đạt" : "Pass"}</option>
                <option value="Không" ${r.hygiene_ok === "Không" ? "selected" : ""}>${vi ? "Không đạt" : "Fail"}</option>
              </select>
            </div>
            <div><label class="fl">${vi ? "Số mẻ nấu" : "Batches"}</label><input type="number" min="0" id="mn-m-batches" value="${r.batches ?? 1}" required></div>
            <div><label class="fl">${vi ? "Thành phẩm (Lít)" : "Output (Liters)"}</label><input type="number" step="0.1" min="0" id="mn-m-liters" value="${r.output_liters ?? 0}" required></div>
            <div><label class="fl">${vi ? "Số trẻ có mặt" : "Children Present"}</label><input type="number" min="0" id="mn-m-present" value="${r.children_present ?? 0}" required></div>
            <div><label class="fl">${vi ? "Trẻ uống hết (150ml)" : "Drank Full (150ml)"}</label><input type="number" min="0" id="mn-m-full" value="${r.drank_full ?? 0}" required></div>
            <div><label class="fl">${vi ? "Trẻ uống 1 phần" : "Drank Partial"}</label><input type="number" min="0" id="mn-m-part" value="${r.drank_partial ?? 0}" required></div>
            <div><label class="fl">${vi ? "Trẻ từ chối uống" : "Refused"}</label><input type="number" min="0" id="mn-m-ref" value="${r.refused ?? 0}" required></div>
            <div><label class="fl">${vi ? "Sữa thừa (Lít)" : "Leftover (Liters)"}</label><input type="number" step="0.1" min="0" id="mn-m-left" value="${r.leftover_liters ?? 0}"></div>
            <div><label class="fl">${vi ? "Số trẻ đăng ký / Số máy" : "Registered / Machines"}</label>
              <div style="display:flex;gap:6px">
                <input type="number" min="0" id="mn-m-reg" value="${r.registered_children ?? 0}" placeholder="${vi ? "Số trẻ" : "Children"}">
                <input type="number" min="0" id="mn-m-mach" value="${r.active_machines ?? 1}" placeholder="${vi ? "Số máy" : "Machines"}">
              </div>
            </div>
            <div><label class="fl">${vi ? "Người phụ trách chính" : "Main Coordinator"}</label><input id="mn-m-main" value="${esc(r.main_in_charge || "")}"></div>
            <div><label class="fl">${vi ? "Người điền phiếu" : "Recorded by"}</label><input id="mn-m-rec" value="${esc(r.recorded_by || me.full_name || "")}" required></div>
            <div class="full"><label class="fl">${vi ? "Ghi chú / Sự cố (nếu có)" : "Notes"}</label><textarea id="mn-m-notes" rows="2">${esc(r.notes || "")}</textarea></div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
            <button type="submit" class="btn">${esc(t("common_save"))}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("beforeend", html);
  checkMnAllergyWarning();
}

async function submitMnMilkForm(e, editId) {
  e.preventDefault();
  const body = {
    school_id: Number(val("mn-m-school")),
    site_name: val("mn-m-site").trim(),
    log_date: val("mn-m-date"),
    formula_code: val("mn-m-formula"),
    weighed_correctly: val("mn-m-weigh"),
    hygiene_ok: val("mn-m-hyg"),
    batches: Number(val("mn-m-batches") || 0),
    output_liters: Number(val("mn-m-liters") || 0),
    children_present: Number(val("mn-m-present") || 0),
    drank_full: Number(val("mn-m-full") || 0),
    drank_partial: Number(val("mn-m-part") || 0),
    refused: Number(val("mn-m-ref") || 0),
    leftover_liters: Number(val("mn-m-left") || 0),
    registered_children: Number(val("mn-m-reg") || 0),
    active_machines: Number(val("mn-m-mach") || 1),
    main_in_charge: val("mn-m-main").trim(),
    recorded_by: val("mn-m-rec").trim(),
    notes: val("mn-m-notes").trim(),
    ...(MN._lastGps || {}),
  };
  try {
    if (editId) await api(`/api/mn/milk-logs/${editId}`, { method: "PUT", body });
    else await api("/api/mn/milk-logs", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderMnMilk();
  } catch (err) { toast(err.message, true); }
}

function openMnAllergyForm(editId) {
  const vi = mnVi();
  const r = editId ? MN.allergies.find(x => x.id === editId) : {};
  const schools = (MN.summary && MN.summary.schools) || [];
  const formulas = (MN.summary && MN.summary.formulas) || [];
  const avoided = new Set((r.avoid_formulas || "").split(",").map(s => s.trim()).filter(Boolean));
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:660px">
        <div class="modal-head"><h3>${editId ? (vi ? "Cập nhật Trẻ dị ứng (Mẫu 02)" : "Edit Child Allergy") : (vi ? "Thêm Trẻ có nguy cơ dị ứng (Mẫu 02)" : "Add Child Allergy (Form 02)")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitMnAllergyForm(event, ${editId || "null"})">
          <div class="form-grid">
            <div><label class="fl">${vi ? "Trường Mầm non" : "Kindergarten"}</label>
              <select id="mn-a-school" onchange="mnSyncSiteSelect('mn-a-school','mn-a-site')" required>
                ${schools.map(s => `<option value="${s.id}" ${Number(r.school_id || MN.filterSchool || schools[0]?.id) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Điểm trường" : "School Site"}</label>${mnSiteSelectHtml("mn-a-site", r.site_name || MN.filterSite || "", r.school_id || MN.filterSchool || schools[0]?.id)}</div>
            <div><label class="fl">${vi ? "Họ và tên trẻ" : "Child Full Name"}</label><input id="mn-a-name" value="${esc(r.child_name || "")}" required></div>
            <div><label class="fl">${vi ? "Lớp / Tuổi" : "Class / Age"}</label><input id="mn-a-cls" value="${esc(r.class_age || "")}" placeholder="VD: Lớp Chồi (4 tuổi)"></div>
            <div><label class="fl">${vi ? "Năm học" : "School Year"}</label><input id="mn-a-yr" value="${esc(r.school_year || "2026 - 2027")}"></div>
            <div><label class="fl">${vi ? "Giáo viên phụ trách" : "Teacher in Charge"}</label><input id="mn-a-tch" value="${esc(r.in_charge_teacher || me.full_name || "")}"></div>
            <div class="full"><label class="fl">${vi ? "Thành phần gây dị ứng" : "Allergenic Ingredients"}</label><input id="mn-a-ing" value="${esc(r.allergens || "")}" placeholder="VD: Đậu nành, lạc, hạt điều, óc chó..." required></div>
            <div class="full"><label class="fl">${vi ? "Mã công thức cần tránh" : "Formulas to Avoid"}</label>
              <div style="display:flex;gap:10px;flex-wrap:wrap;padding:4px 0">
                ${formulas.map(f => `<label><input type="checkbox" class="mn-a-f" value="${esc(f.code)}" ${avoided.has(f.code) ? "checked" : ""}> ${esc(f.code)} (${esc(vi ? f.vi : f.en)})</label>`).join("")}
              </div>
            </div>
            <div class="full"><label class="fl">${vi ? "Biện pháp thay thế / Lưu ý của phụ huynh" : "Alternative Plan / Parent Notes"}</label><textarea id="mn-a-alt" rows="2">${esc(r.alternative_plan || "")}</textarea></div>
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

async function submitMnAllergyForm(e, editId) {
  e.preventDefault();
  const avoid = [...document.querySelectorAll(".mn-a-f:checked")].map(c => c.value).join(", ");
  const body = {
    school_id: Number(val("mn-a-school")),
    site_name: val("mn-a-site").trim(),
    school_year: val("mn-a-yr").trim(),
    child_name: val("mn-a-name").trim(),
    class_age: val("mn-a-cls").trim(),
    allergens: val("mn-a-ing").trim(),
    avoid_formulas: avoid,
    alternative_plan: val("mn-a-alt").trim(),
    in_charge_teacher: val("mn-a-tch").trim(),
    is_active: true,
  };
  try {
    if (editId) await api(`/api/mn/allergies/${editId}`, { method: "PUT", body });
    else await api("/api/mn/allergies", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderMnMilk();
  } catch (err) { toast(err.message, true); }
}

function openMnIncidentForm(editId) {
  const vi = mnVi();
  const r = editId ? MN.incidents.find(x => x.id === editId) : {};
  const schools = (MN.summary && MN.summary.schools) || [];
  const formulas = (MN.summary && MN.summary.formulas) || [];
  const groups = ["Sức khỏe", "ATTP", "Máy", "Điện", "Thời tiết"];
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:680px">
        <div class="modal-head"><h3>${editId ? (vi ? "Cập nhật Nhật ký Sự cố (Mẫu 02)" : "Edit Incident (Form 02)") : (vi ? "Ghi nhận Sự cố & Tình huống bất lợi (Mẫu 02)" : "Log Incident (Form 02)")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitMnIncidentForm(event, ${editId || "null"})">
          <div class="form-grid">
            <div><label class="fl">${vi ? "Trường Mầm non" : "Kindergarten"}</label>
              <select id="mn-i-school" onchange="mnSyncSiteSelect('mn-i-school','mn-i-site')" required>
                ${schools.map(s => `<option value="${s.id}" ${Number(r.school_id || MN.filterSchool || schools[0]?.id) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Điểm trường" : "School Site"}</label>${mnSiteSelectHtml("mn-i-site", r.site_name || MN.filterSite || "", r.school_id || MN.filterSchool || schools[0]?.id)}</div>
            <div><label class="fl">${vi ? "Ngày phát sinh" : "Incident Date"}</label><input type="date" id="mn-i-date" value="${esc(r.incident_date || today())}" required></div>
            <div><label class="fl">${vi ? "Giờ phát hiện" : "Time Detected"}</label><input type="time" id="mn-i-time" value="${esc(r.detected_time || "09:00")}"></div>
            <div><label class="fl">${vi ? "Nhóm sự cố" : "Incident Category"}</label>
              <select id="mn-i-grp">
                ${groups.map(g => `<option value="${g}" ${r.incident_group === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Mã công thức liên quan" : "Related Formula"}</label>
              <select id="mn-i-formula">
                <option value="">${vi ? "Không liên quan công thức" : "Not formula-related"}</option>
                ${formulas.map(f => `<option value="${esc(f.code)}" ${r.formula_code === f.code ? "selected" : ""}>${esc(f.code)} — ${esc(vi ? f.vi : f.en)}</option>`).join("")}
              </select>
            </div>
            <div class="full"><label class="fl">${vi ? "Mô tả diễn biến cụ thể" : "Detailed Description"}</label><textarea id="mn-i-desc" rows="2" required>${esc(r.description || "")}</textarea></div>
            <div class="full"><label class="fl">${vi ? "Biện pháp đã xử trí tại chỗ" : "Immediate Action Taken"}</label><textarea id="mn-i-act" rows="2" required>${esc(r.action_taken || "")}</textarea></div>
            <div><label class="fl">${vi ? "Kết quả xử lý" : "Outcome"}</label><input id="mn-i-out" value="${esc(r.outcome || "")}"></div>
            <div><label class="fl">${vi ? "Người báo cáo" : "Reported by"}</label><input id="mn-i-rep" value="${esc(r.reported_by || me.full_name || "")}" required></div>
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

async function submitMnIncidentForm(e, editId) {
  e.preventDefault();
  const body = {
    school_id: Number(val("mn-i-school")),
    site_name: val("mn-i-site").trim(),
    incident_date: val("mn-i-date"),
    detected_time: val("mn-i-time"),
    incident_group: val("mn-i-grp"),
    formula_code: val("mn-i-formula"),
    description: val("mn-i-desc").trim(),
    action_taken: val("mn-i-act").trim(),
    outcome: val("mn-i-out").trim(),
    reported_by: val("mn-i-rep").trim(),
  };
  try {
    if (editId) await api(`/api/mn/incidents/${editId}`, { method: "PUT", body });
    else await api("/api/mn/incidents", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderMnMilk();
  } catch (err) { toast(err.message, true); }
}

function openMnGardenForm(editId) {
  const vi = mnVi();
  const r = editId ? MN.gardens.find(x => x.id === editId) : {};
  const schools = (MN.summary && MN.summary.schools) || [];
  const acts = ["Gieo trồng", "Chăm sóc", "Thu hoạch", "Vệ sinh vườn"];
  const html = `
    <div class="modal-backdrop on" id="modal-pp-dynamic">
      <div class="modal-box" style="max-width:680px">
        <div class="modal-head"><h3>${editId ? (vi ? "Cập nhật Nhật ký Vườn rau sạch" : "Edit Garden Log") : (vi ? "Ghi nhận Nhật ký Vườn rau sạch" : "Record Clean Vegetable Garden")}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
        <form onsubmit="submitMnGardenForm(event, ${editId || "null"})">
          <div class="form-grid">
            <div><label class="fl">${vi ? "Trường Mầm non" : "Kindergarten"}</label>
              <select id="mn-g-school" onchange="mnSyncSiteSelect('mn-g-school','mn-g-site')" required>
                ${schools.map(s => `<option value="${s.id}" ${Number(r.school_id || MN.filterSchool || schools[0]?.id) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Điểm trường" : "School Site"}</label>${mnSiteSelectHtml("mn-g-site", r.site_name || MN.filterSite || "", r.school_id || MN.filterSchool || schools[0]?.id)}</div>
            <div><label class="fl">${vi ? "Ngày thực hiện" : "Date"}</label><input type="date" id="mn-g-date" value="${esc(r.log_date || today())}" required></div>
            <div><label class="fl">${vi ? "Loại rau trồng *" : "Vegetable Type *"}</label><input id="mn-g-crop" value="${esc(r.crop_type || "")}" placeholder="VD: Rau cải, mồng tơi, rau dền..." required></div>
            <div><label class="fl">${vi ? "Hoạt động" : "Activity"}</label>
              <select id="mn-g-act">
                ${acts.map(a => `<option value="${a}" ${(r.activity_type || "Chăm sóc") === a ? "selected" : ""}>${esc(a)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Diện tích vườn (m²)" : "Area (m²)"}</label><input type="number" step="0.1" min="0" id="mn-g-area" value="${r.area_m2 ?? 0}"></div>
            <div><label class="fl">${vi ? "Sản lượng thu hoạch (kg)" : "Harvested (kg)"}</label><input type="number" step="0.1" min="0" id="mn-g-harv" value="${r.harvest_kg ?? 0}"></div>
            <div><label class="fl">${vi ? "Cấp cho bếp ăn (kg)" : "Used for Kitchen (kg)"}</label><input type="number" step="0.1" min="0" id="mn-g-kit" value="${r.used_for_kitchen_kg ?? 0}"></div>
            <div><label class="fl">${vi ? "Vệ sinh an toàn" : "Hygiene"}</label>
              <select id="mn-g-hyg">
                <option value="Đạt" ${(r.hygiene_ok || "Đạt") === "Đạt" ? "selected" : ""}>${vi ? "Đạt" : "Pass"}</option>
                <option value="Cần cải thiện" ${r.hygiene_ok === "Cần cải thiện" ? "selected" : ""}>${vi ? "Cần cải thiện" : "Needs improvement"}</option>
              </select>
            </div>
            <div><label class="fl">${vi ? "Giáo viên phụ trách" : "Teacher in Charge"}</label><input id="mn-g-tch" value="${esc(r.teacher_in_charge || me.full_name || "")}"></div>
            <div class="full"><label class="fl">${vi ? "Ghi chú" : "Notes"}</label><textarea id="mn-g-notes" rows="2">${esc(r.notes || "")}</textarea></div>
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

async function submitMnGardenForm(e, editId) {
  e.preventDefault();
  const body = {
    school_id: Number(val("mn-g-school")),
    site_name: val("mn-g-site").trim(),
    log_date: val("mn-g-date"),
    crop_type: val("mn-g-crop").trim(),
    activity_type: val("mn-g-act"),
    area_m2: Number(val("mn-g-area") || 0),
    harvest_kg: Number(val("mn-g-harv") || 0),
    used_for_kitchen_kg: Number(val("mn-g-kit") || 0),
    hygiene_ok: val("mn-g-hyg"),
    teacher_in_charge: val("mn-g-tch").trim(),
    notes: val("mn-g-notes").trim(),
    ...(MN._lastGps || {}),
  };
  try {
    if (editId) await api(`/api/mn/garden/${editId}`, { method: "PUT", body });
    else await api("/api/mn/garden", { method: "POST", body });
    closeDynModal();
    toast(t("saved_ok"));
    await renderMnMilk();
  } catch (err) { toast(err.message, true); }
}

async function deleteMnItem(kind, id) {
  if (!confirm(mnVi() ? "Xóa bản ghi này?" : "Delete this record?")) return;
  try {
    await api(`/api/mn/${kind}/${id}`, { method: "DELETE" });
    toast(t("saved_ok"));
    await renderMnMilk();
  } catch (err) { toast(err.message, true); }
}

async function downloadMnExcel(e) {
  e.preventDefault();
  try {
    const lang = typeof getLang === "function" ? getLang() : "vi";
    const res = await fetch("/api/mn/export-excel?lang=" + encodeURIComponent(lang), { headers: { "Authorization": "Bearer " + token } });
    if (!res.ok) throw new Error(t("err_generic"));
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "PROPOOR_MamNon_Mau01_Mau02.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) { toast(err.message, true); }
}
