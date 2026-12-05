/* Kindergarten (Trường Mầm non - MN) Module: Form 01 (Daily Nut Milk Log) & Form 02 (Allergies & Incidents).
   100% bilingual VI/EN matching getLang(). */
'use strict';

const MN = {
  tab: "milk",
  summary: null,
  logs: [],
  allergies: [],
  incidents: [],
  filterSchool: "",
  filterMonth: "",
};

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
      <div class="pp-portal-card" role="button" tabindex="0" onclick="MN.filterSchool='${s.id}';MN.activeSchoolName='${esc(s.name).replace(/'/g, "\\'")}';MN.tab='milk';go('mn_milk');">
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
  const host = $("v-mn_milk");
  if (!host) return;
  host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
  const vi = mnVi();
  const qs = [];
  if (MN.filterSchool) qs.push("school_id=" + encodeURIComponent(MN.filterSchool));
  if (MN.filterMonth) qs.push("month=" + encodeURIComponent(MN.filterMonth));
  const qStr = qs.length ? "?" + qs.join("&") : "";
  try {
    const [sumRes, logRes, allRes, incRes] = await Promise.all([
      api("/api/mn/summary" + qStr),
      api("/api/mn/milk-logs" + qStr),
      api("/api/mn/allergies" + (MN.filterSchool ? "?school_id=" + encodeURIComponent(MN.filterSchool) : "")),
      api("/api/mn/incidents" + (MN.filterSchool ? "?school_id=" + encodeURIComponent(MN.filterSchool) : "")),
    ]);
    MN.summary = sumRes;
    MN.logs = logRes.items || [];
    MN.allergies = allRes.items || [];
    MN.incidents = incRes.items || [];
  } catch (err) {
    host.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
    return;
  }

  const k = MN.summary.kpis || {};
  const schools = MN.summary.schools || [];
  const curSchool = schools.find(s => String(s.id) === String(MN.filterSchool));
  MN.activeSchoolName = curSchool ? curSchool.name : "";
  if (typeof renderSidebar === "function") renderSidebar();
  const schoolOpts = `<option value="">${vi ? "Tất cả Trường Mầm non" : "All Kindergartens"}</option>` +
    schools.map(s => `<option value="${s.id}" ${String(MN.filterSchool) === String(s.id) ? "selected" : ""}>${esc(s.name)}</option>`).join("");

  host.innerHTML = `
    <div class="page-head" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn ghost sm" onclick="go('mn_portal')">← ${vi ? "2 Trường Mầm non" : "2 Kindergartens"}</button>
        <h2 style="margin:0;">${vi ? "Quản lý Sữa hạt & An toàn Trường Mầm non" : "Kindergarten Nut Milk & Safety Management"}</h2>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <label style="display:inline-flex;align-items:center;gap:6px;font-weight:600;font-size:13px;margin:0;">${vi ? "Trường:" : "School:"}
          <select id="mn-f-school" onchange="MN.filterSchool=this.value;renderMnMilk()" style="width:auto;min-width:190px;">${schoolOpts}</select>
        </label>
        <label style="display:inline-flex;align-items:center;gap:6px;font-weight:600;font-size:13px;margin:0;">${vi ? "Tháng:" : "Month:"}
          <input type="month" id="mn-f-month" value="${esc(MN.filterMonth)}" onchange="MN.filterMonth=this.value;renderMnMilk()" style="width:auto;">
        </label>
        ${MN.filterMonth || MN.filterSchool ? `<button type="button" class="btn ghost sm" onclick="MN.filterSchool='';MN.filterMonth='';renderMnMilk()">↺ ${vi ? "Xem tất cả" : "Reset"}</button>` : ""}
        <a class="btn ghost sm" href="/api/mn/export-excel" onclick="downloadMnExcel(event)">📥 ${vi ? "Xuất Excel" : "Export Excel"}</a>
      </div>
    </div>

    <div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi clickable" onclick="MN.tab='milk';renderMnTabContent()">
        <div class="kpi-val">${num(k.total_sessions)}</div>
        <div class="kpi-lbl">${vi ? "Số buổi uống sữa" : "Milk Sessions"}</div>
      </div>
      <div class="kpi clickable" onclick="MN.tab='milk';renderMnTabContent()">
        <div class="kpi-val">${num(k.total_liters, 1)} L</div>
        <div class="kpi-lbl">${vi ? "Tổng lượng sữa thành phẩm" : "Total Milk Output"}</div>
      </div>
      <div class="kpi clickable" onclick="MN.tab='milk';renderMnTabContent()">
        <div class="kpi-val">${num(k.hygiene_rate, 1)}%</div>
        <div class="kpi-lbl">${vi ? "Tỷ lệ đạt cảm quan & vệ sinh" : "Hygiene Pass Rate"}</div>
      </div>
      <div class="kpi clickable" onclick="MN.tab='milk';renderMnTabContent()">
        <div class="kpi-val">${num(k.full_rate, 1)}%</div>
        <div class="kpi-lbl">${vi ? "Tỷ lệ trẻ uống hết (150ml)" : "Full Serving Rate (150ml)"}</div>
      </div>
      <div class="kpi ${k.active_allergies ? "warn" : ""} clickable" onclick="MN.tab='allergy';renderMnTabContent()">
        <div class="kpi-val">${num(k.active_allergies)}</div>
        <div class="kpi-lbl">${vi ? "Trẻ có nguy cơ dị ứng" : "Children with Allergies"}</div>
      </div>
      <div class="kpi ${k.total_incidents ? "bad" : ""} clickable" onclick="MN.tab='incident';renderMnTabContent()">
        <div class="kpi-val">${num(k.total_incidents)}</div>
        <div class="kpi-lbl">${vi ? "Sự cố phát sinh" : "Incidents Logged"}</div>
      </div>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px" id="mn-subtabs">
      <button class="btn ${MN.tab === "milk" ? "" : "ghost"}" onclick="MN.tab='milk';renderMnTabContent()">🥛 ${vi ? "Nhật ký Chế biến & Cấp phát sữa" : "Daily Nut Milk Log"}</button>
      <button class="btn ${MN.tab === "allergy" ? "" : "ghost"}" onclick="MN.tab='allergy';renderMnTabContent()">⚠️ ${vi ? "Danh sách Trẻ dị ứng" : "Food Allergies"}</button>
      <button class="btn ${MN.tab === "incident" ? "" : "ghost"}" onclick="MN.tab='incident';renderMnTabContent()">📋 ${vi ? "Nhật ký Sự cố" : "Incident Log"}</button>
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
    const keys = ["milk", "allergy", "incident"];
    b.className = "btn " + (MN.tab === keys[idx] ? "" : "ghost");
  });

  if (MN.tab === "milk") {
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <h3 style="margin:0">${vi ? "Theo dõi chế biến & cấp phát sữa hạt hằng ngày (Khẩu phần 150 ml/trẻ)" : "Daily Nut Milk Preparation & Distribution (150 ml/child)"}</h3>
          ${can("create", "edit") ? `<button class="btn sm" onclick="openMnMilkForm()">+ ${vi ? "Thêm buổi uống sữa" : "Add Session"}</button>` : ""}
        </div>
        <div class="tbl-wrap"><table>
          <thead><tr>
            <th>${vi ? "Ngày" : "Date"}</th>
            <th>${vi ? "Trường / Điểm trường" : "School / Site"}</th>
            <th>${vi ? "Công thức sữa" : "Formula"}</th>
            <th>${vi ? "Cân định mức" : "Weighing"}</th>
            <th>${vi ? "Số mẻ" : "Batches"}</th>
            <th>${vi ? "Thành phẩm (Lít)" : "Output (L)"}</th>
            <th>${vi ? "Cảm quan & VS" : "Hygiene"}</th>
            <th>${vi ? "Có mặt" : "Present"}</th>
            <th>${vi ? "Uống hết" : "Full (150ml)"}</th>
            <th>${vi ? "1 phần" : "Partial"}</th>
            <th>${vi ? "Từ chối" : "Refused"}</th>
            <th>${vi ? "Thừa (Lít)" : "Leftover (L)"}</th>
            <th>${vi ? "Người điền" : "Recorded by"}</th>
            ${can("edit") ? `<th>${esc(t("common_actions"))}</th>` : ""}
          </tr></thead>
          <tbody>
            ${MN.logs.map(r => `<tr>
              <td><b>${esc(r.log_date)}</b></td>
              <td>${esc(r.school_name)}<div class="muted" style="font-size:12px">${esc(r.site_name)}</div></td>
              <td><span class="badge">${esc(mnFormulaLabel(r.formula_code))}</span></td>
              <td>${esc(r.weighed_correctly)}</td>
              <td class="num">${num(r.batches)}</td>
              <td class="num"><b>${num(r.output_liters, 1)}</b></td>
              <td><span class="badge ${r.hygiene_ok === "Đạt" ? "ok" : "bad"}">${esc(r.hygiene_ok)}</span></td>
              <td class="num"><b>${num(r.children_present)}</b></td>
              <td class="num">${num(r.drank_full)}</td>
              <td class="num">${num(r.drank_partial)}</td>
              <td class="num">${num(r.refused)}</td>
              <td class="num">${num(r.leftover_liters, 1)}</td>
              <td>${esc(r.recorded_by)}${r.notes ? `<div class="muted" style="font-size:11px">${esc(r.notes)}</div>` : ""}</td>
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
  } else {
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
  }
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
              <select id="mn-m-school" onchange="checkMnAllergyWarning()" required>
                ${schools.map(s => `<option value="${s.id}" ${Number(r.school_id || schools[0]?.id) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Tên điểm trường" : "School Site"}</label><input id="mn-m-site" value="${esc(r.site_name || "")}" placeholder="${vi ? "VD: Điểm trường chính" : "Main site"}"></div>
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
              <select id="mn-a-school" required>
                ${schools.map(s => `<option value="${s.id}" ${Number(r.school_id || schools[0]?.id) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Điểm trường" : "School Site"}</label><input id="mn-a-site" value="${esc(r.site_name || "")}"></div>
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
              <select id="mn-i-school" required>
                ${schools.map(s => `<option value="${s.id}" ${Number(r.school_id || schools[0]?.id) === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
              </select>
            </div>
            <div><label class="fl">${vi ? "Điểm trường" : "School Site"}</label><input id="mn-i-site" value="${esc(r.site_name || "")}"></div>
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
    const res = await fetch("/api/mn/export-excel", { headers: { "Authorization": "Bearer " + token } });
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
