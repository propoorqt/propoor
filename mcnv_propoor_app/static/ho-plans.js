/* ============================================================================
   Individual Household (HO) Livestock & Business Plans (42 Digitized Plans)
   - Table View with Category, Cycle, Village filters & High-value Statistics
   - View Detail Modal (Full 3-Year Budget, Risks, Print PDF, Edit, Delete, Original PDF/Word)
   - Add / Edit Plan Form (anyone with create/edit permission can add a new record)
   - Export Excel (with formulas) & Print PDF Report by Cycle
   ============================================================================ */
"use strict";

(function () {
  const HO_P = {
    category: "ALL",
    village: "ALL",
    cycle: "ALL",
    items: [],
    summary: {},
  };
  window.HO_P = HO_P;

  function vi() {
    return typeof getLang === "function" ? getLang() !== "en" : true;
  }

  function money(n) {
    return Number(n || 0).toLocaleString(vi() ? "vi-VN" : "en-US") + (vi() ? " đ" : " VND");
  }

  window.renderHoPlans = async function () {
    const host = document.getElementById("v-ho_plans");
    if (!host) return;
    host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;

    const qs = [];
    if (HO_P.category !== "ALL") qs.push("category=" + encodeURIComponent(HO_P.category));
    if (HO_P.village !== "ALL") qs.push("village=" + encodeURIComponent(HO_P.village));
    if (HO_P.cycle !== "ALL") qs.push("cycle=" + encodeURIComponent(HO_P.cycle));
    let res;
    try {
      res = await api("/api/ho-plans" + (qs.length ? "?" + qs.join("&") : ""));
    } catch (e) {
      host.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
      return;
    }

    HO_P.items = res.items || [];
    HO_P.summary = res.summary || {};
    const s = HO_P.summary;
    const byCat = s.by_category || {};
    const isVi = vi();
    const cats = [
      ["ALL", isVi ? "Tất cả" : "All", s.total_all || HO_P.items.length, "📋"],
      ["Chăn nuôi Bò", isVi ? "Nuôi Bò" : "Beef Cattle", (byCat["Chăn nuôi Bò"] || {}).count || 0, "🐄"],
      ["Chăn nuôi Lợn", isVi ? "Nuôi Lợn" : "Pig Farming", (byCat["Chăn nuôi Lợn"] || {}).count || 0, "🐷"],
      ["Chăn nuôi Gia cầm (Ngan & Gà)", isVi ? "Gia cầm (Gà/Ngan)" : "Poultry", (byCat["Chăn nuôi Gia cầm (Ngan & Gà)"] || {}).count || 0, "🐓"],
      ["Nuôi Cá", isVi ? "Nuôi Cá" : "Aquaculture", (byCat["Nuôi Cá"] || {}).count || 0, "🐟"],
    ];

    host.innerHTML = `
      <div class="page-head" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <h2 style="margin:0;font-size:18px;">🐄 ${isVi ? "Kế hoạch Chăn nuôi & Sinh kế Hộ cá thể" : "Individual Household Livestock & Business Plans"} (${s.total_filtered || HO_P.items.length})</h2>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select aria-label="${isVi ? "Chu kỳ" : "Cycle"}" onchange="HO_P.cycle=this.value;renderHoPlans()" style="width:auto;padding:5px 8px;font-size:12.5px;">
            <option value="ALL">${isVi ? "Tất cả chu kỳ" : "All Cycles"}</option>
            ${(s.cycles || []).map(c => `<option value="${esc(c)}" ${HO_P.cycle === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
          </select>
          <select aria-label="${isVi ? "Thôn" : "Village"}" onchange="HO_P.village=this.value;renderHoPlans()" style="width:auto;padding:5px 8px;font-size:12.5px;">
            <option value="ALL">${isVi ? "Tất cả thôn" : "All Villages"}</option>
            ${(s.villages || []).map(v => `<option value="${esc(v)}" ${HO_P.village === v ? "selected" : ""}>${esc(v)}</option>`).join("")}
          </select>
          <button type="button" class="btn ghost sm" onclick="downloadHoPlansExcel()">📥 Excel</button>
          <button type="button" class="btn ghost sm" onclick="printHoPlansSummaryPdf()">🖨️ ${isVi ? "In PDF" : "Print PDF"}</button>
          ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openHoPlanForm(null)">+ ${isVi ? "Thêm Kế hoạch Hộ" : "Add Plan"}</button>` : ""}
        </div>
      </div>

      <div class="kpi-grid" style="margin-bottom:10px;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;">
        <div class="kpi">
          <div class="kpi-val">${s.total_filtered || 0} <span style="font-size:12.5px;color:#475569;font-weight:600;">(${s.total_labor || 0} ${isVi ? "LĐ" : "labor"})</span></div>
          <div class="kpi-lbl">${isVi ? "Tổng mô hình hộ / Lao động" : "Household Plans / Labor"}</div>
        </div>
        <div class="kpi">
          <div class="kpi-val" style="color:#107C41;">${money(s.mcnv_vnd)}</div>
          <div class="kpi-lbl">${isVi ? "Ngân sách MCNV hỗ trợ" : "MCNV Support Budget"}</div>
        </div>
        <div class="kpi">
          <div class="kpi-val" style="color:#B45309;">${money(s.counterpart_vnd)}</div>
          <div class="kpi-lbl">${isVi ? "Vốn đối ứng Hộ gia đình" : "Household Counterpart"}</div>
        </div>
        <div class="kpi">
          <div class="kpi-val">${money(s.total_invest_vnd)}</div>
          <div class="kpi-lbl">${isVi ? "Tổng đầu tư / Hồ sơ gốc" : "Total Investment"} (${s.with_doc || 0} Doc, ${s.with_pdf || 0} PDF)</div>
        </div>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
        ${cats.map(([val, lbl, cnt, ico]) => `
          <button type="button" class="btn sm ${HO_P.category === val ? "" : "ghost"}" onclick="HO_P.category='${val}';renderHoPlans()">${ico} ${esc(lbl)} (${cnt})</button>
        `).join("")}
      </div>

      <div class="card">
        <div class="tbl-wrap"><table>
          <thead><tr>
            <th>#</th>
            <th>${isVi ? "Mã Thành viên" : "Code ID"}</th>
            <th>${isVi ? "Phụ nữ hưởng lợi / Chủ hộ" : "Beneficiary / Head"}</th>
            <th>${isVi ? "Thôn / Xã" : "Village / Commune"}</th>
            <th>${isVi ? "Loại hình" : "Model Type"}</th>
            <th class="num">${isVi ? "MCNV hỗ trợ" : "MCNV Support"}</th>
            <th class="num">${isVi ? "Đối ứng Hộ" : "Counterpart"}</th>
            <th class="num">${isVi ? "Tổng đầu tư" : "Total Invest"}</th>
            <th>${isVi ? "Hồ sơ gốc" : "Files"}</th>
          </tr></thead>
          <tbody>
            ${HO_P.items.map((p, idx) => `
              <tr class="clickable" onclick="openHoPlanDetail(${p.id})" title="${isVi ? "Bấm để xem chi tiết & in PDF" : "Click to view details & print PDF"}">
                <td>${idx + 1}</td>
                <td onclick="if(${p.household_id ? "true" : "false"}){event.stopPropagation();openProfile(${p.household_id});}">
                  ${p.smart_id ? `<b class="badge ok" style="cursor:pointer;">${esc(p.smart_id)}</b>` : "—"}
                </td>
                <td>
                  <b style="color:#1B5E20;text-decoration:underline;">${esc(p.woman_name)}</b>
                  <div class="muted" style="font-size:11.5px;">${p.head_name ? `${isVi ? "Chủ hộ:" : "Head:"} ${esc(p.head_name)}` : ""}${p.phone ? ` • ${esc(p.phone)}` : ""}</div>
                </td>
                <td><b>${esc(p.village_name || "—")}</b><div class="muted" style="font-size:11.5px;">${esc(p.commune_name)}</div></td>
                <td><span class="badge">${esc(p.category)}</span></td>
                <td class="num"><b style="color:#107C41;">${money(p.mcnv_support_vnd)}</b></td>
                <td class="num">${money(p.counterpart_vnd)}</td>
                <td class="num"><b>${money(p.total_invest_vnd)}</b></td>
                <td style="white-space:nowrap;" onclick="event.stopPropagation()">
                  ${p.pdf_url ? `<a class="btn ghost sm" href="${esc(p.pdf_url)}" target="_blank" rel="noopener">📄 PDF</a>` : ""}
                  ${p.doc_url ? `<a class="btn ghost sm" href="${esc(p.doc_url)}" target="_blank" rel="noopener">📝 Word</a>` : ""}
                </td>
              </tr>
            `).join("") || `<tr><td colspan="9" class="empty">${isVi ? "Chưa có kế hoạch nào" : "No plans found"}</td></tr>`}
          </tbody>
        </table></div>
      </div>
    `;
  };

  window.downloadHoPlansExcel = function () {
    const qs = [];
    if (HO_P.category !== "ALL") qs.push("category=" + encodeURIComponent(HO_P.category));
    if (HO_P.cycle !== "ALL") qs.push("cycle=" + encodeURIComponent(HO_P.cycle));
    const url = "/api/ho-plans/export-excel" + (qs.length ? "?" + qs.join("&") : "");
    fetch(url, { headers: { Authorization: "Bearer " + token } })
      .then(r => { if (!r.ok) throw new Error("Export failed"); return r.blob(); })
      .then(blob => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "KeHoach_HoCaThe_ProPoor.xlsx";
        a.click();
      })
      .catch(e => toast(e.message, true));
  };

  window.openHoPlanDetail = function (planId) {
    const p = HO_P.items.find(x => x.id === planId);
    if (!p) return;
    const isVi = vi();
    const bRows = p.budget_rows || [];
    const rRows = p.risk_rows || [];
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)closeDynModal()">
        <div class="modal-box" id="ho-plan-print-area" style="max-width:860px;max-height:92vh;overflow-y:auto;">
          <div class="modal-head">
            <h3>📋 ${p.smart_id ? `[${esc(p.smart_id)}] ` : ""}${isVi ? "Chi tiết Kế hoạch Hộ:" : "Household Plan Detail:"} ${esc(p.woman_name)}</h3>
            <button type="button" class="x-btn" onclick="closeDynModal()">✕</button>
          </div>

          <div class="kpi-grid" style="margin-bottom:12px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">
            <div class="kpi"><div class="kpi-val" style="color:#107C41;">${money(p.mcnv_support_vnd)}</div><div class="kpi-lbl">${isVi ? "MCNV hỗ trợ" : "MCNV Support"}</div></div>
            <div class="kpi"><div class="kpi-val" style="color:#B45309;">${money(p.counterpart_vnd)}</div><div class="kpi-lbl">${isVi ? "Hộ đối ứng" : "Counterpart"}</div></div>
            <div class="kpi"><div class="kpi-val">${money(p.total_invest_vnd)}</div><div class="kpi-lbl">${isVi ? "Tổng đầu tư 3 năm" : "Total Investment"}</div></div>
            <div class="kpi"><div class="kpi-val">${p.members_count || 4} / ${p.labor_count || 2}</div><div class="kpi-lbl">${isVi ? "Nhân khẩu / Lao động" : "Members / Labor"}</div></div>
          </div>

          <div class="card" style="background:#F8FAFC;margin-bottom:10px;font-size:13px;line-height:1.6;">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:6px 14px;">
              <div><b>${isVi ? "Phụ nữ hưởng lợi:" : "Beneficiary Woman:"}</b> ${esc(p.woman_name)} ${p.birth_year_woman ? `(${esc(p.birth_year_woman)})` : ""}</div>
              <div><b>${isVi ? "Chủ hộ:" : "Household Head:"}</b> ${esc(p.head_name || "—")} ${p.birth_year_head ? `(${esc(p.birth_year_head)})` : ""}</div>
              <div><b>${isVi ? "Địa bàn:" : "Location:"}</b> ${esc(p.village_name)}, ${esc(p.commune_name)}</div>
              <div><b>${isVi ? "Điện thoại:" : "Phone:"}</b> ${esc(p.phone || "—")} • <b>${isVi ? "Chu kỳ:" : "Cycle:"}</b> ${esc(p.cycle_label)}</div>
              <div><b>${isVi ? "Loại hình:" : "Category:"}</b> <span class="badge">${esc(p.category)}</span></div>
              <div><b>${isVi ? "Thu nhập hiện tại:" : "Current Income:"}</b> ${esc(p.current_income || "—")}</div>
            </div>
            <div style="margin-top:8px;padding-top:8px;border-top:1px solid #E2E8F0;">
              <div><b>${isVi ? "Mô hình sản xuất:" : "Model:"}</b> ${esc(p.model_title)}</div>
              ${p.reason ? `<div><b>${isVi ? "Lý do lựa chọn:" : "Rationale:"}</b> ${esc(p.reason)}</div>` : ""}
              ${p.objective ? `<div><b>${isVi ? "Mục tiêu:" : "Objective:"}</b> ${esc(p.objective)}</div>` : ""}
              ${p.advantages ? `<div><b>${isVi ? "Thuận lợi:" : "Strengths:"}</b> ${esc(p.advantages)}</div>` : ""}
              ${p.difficulties ? `<div><b>${isVi ? "Khó khăn:" : "Challenges:"}</b> ${esc(p.difficulties)}</div>` : ""}
              ${p.expected_income_text ? `<div><b>${isVi ? "Tăng thu nhập kỳ vọng:" : "Expected Income:"}</b> <b style="color:#107C41;">${esc(p.expected_income_text)}</b> ${p.payback_period ? `(${esc(p.payback_period)})` : ""}</div>` : ""}
            </div>
          </div>

          ${bRows.length ? `
            <div class="card" style="margin-bottom:10px;">
              <b style="color:#1B5E20;display:block;margin-bottom:6px;">💰 ${isVi ? "Bảng Dự toán Chi phí Đầu tư (Số hóa từ hồ sơ gốc)" : "Digitized Investment Budget Breakdown"}</b>
              <div class="tbl-wrap"><table>
                <thead><tr><th>#</th><th>${isVi ? "Hạng mục" : "Item"}</th><th>${isVi ? "ĐVT" : "Unit"}</th><th class="num">${isVi ? "SL" : "Qty"}</th><th>${isVi ? "Nguồn" : "Source"}</th><th class="num">${isVi ? "Thành tiền" : "Total"}</th></tr></thead>
                <tbody>
                  ${bRows.map(b => `<tr>
                    <td>${esc(b.stt)}</td><td><b>${esc(b.item)}</b></td><td>${esc(b.unit)}</td>
                    <td class="num">${esc(b.qty)}</td><td><span class="badge">${esc(b.source)}</span></td><td class="num"><b>${esc(b.total)}</b></td>
                  </tr>`).join("")}
                </tbody>
              </table></div>
            </div>` : ""}

          ${rRows.length ? `
            <div class="card" style="margin-bottom:10px;">
              <b style="color:#B45309;display:block;margin-bottom:6px;">⚠️ ${isVi ? "Phân tích Rủi ro & Biện pháp Phòng ngừa" : "Risk Analysis & Mitigation"}</b>
              <div class="tbl-wrap"><table>
                <thead><tr><th>#</th><th>${isVi ? "Rủi ro" : "Risk"}</th><th>${isVi ? "Mức độ" : "Impact"}</th><th>${isVi ? "Biện pháp xử lý" : "Mitigation"}</th></tr></thead>
                <tbody>
                  ${rRows.map(r => `<tr><td>${esc(r.stt)}</td><td><b>${esc(r.risk)}</b></td><td>${esc(r.impact)}</td><td style="font-size:12px;">${esc(r.mitigation)}</td></tr>`).join("")}
                </tbody>
              </table></div>
            </div>` : ""}

          <div class="form-actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${p.household_id ? `<button type="button" class="btn sm" onclick="closeDynModal();openProfile(${p.household_id})">👤 ${isVi ? "Hồ sơ Thành viên & M&E" : "Member Profile & M&E"}</button>` : ""}
              ${p.pdf_url ? `<a class="btn ghost sm" href="${esc(p.pdf_url)}" target="_blank" rel="noopener">📄 ${isVi ? "Xem Bản Scan PDF" : "View Scan PDF"}</a>` : ""}
              ${p.doc_url ? `<a class="btn ghost sm" href="${esc(p.doc_url)}" target="_blank" rel="noopener">📝 ${isVi ? "Tải File Word" : "Download Word"}</a>` : ""}
              <button type="button" class="btn ghost sm" onclick="printSingleHoPlan(${p.id})">🖨️ ${isVi ? "In PDF" : "Print PDF"}</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${can("edit", "create") ? `<button type="button" class="btn sm" onclick="closeDynModal();openHoPlanForm(${p.id})">✏️ ${isVi ? "Sửa" : "Edit"}</button>` : ""}
              ${can("delete") ? `<button type="button" class="btn danger sm" onclick="deleteHoPlan(${p.id})">🗑️ ${isVi ? "Xóa" : "Delete"}</button>` : ""}
              <button type="button" class="btn ghost" onclick="closeDynModal()">${isVi ? "Đóng" : "Close"}</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };

  window.printSingleHoPlan = function (planId) {
    const p = HO_P.items.find(x => x.id === planId);
    if (!p) return;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.woman_name)}</title>
      <style>body{font-family:Arial,sans-serif;padding:20px;color:#0F172A;font-size:13px;}h2{color:#1B5E20;margin-top:0;}table{width:100%;border-collapse:collapse;margin:10px 0;}th,td{border:1px solid #CBD5E1;padding:6px 8px;text-align:left;}th{background:#F1F5F9;}</style>
      </head><body>
      <h2>KẾ HOẠCH PHÁT TRIỂN SẢN XUẤT HỘ GIA ĐÌNH — DỰ ÁN PRO-POOR</h2>
      <p><b>Phụ nữ hưởng lợi:</b> ${esc(p.woman_name)} (${esc(p.birth_year_woman)}) | <b>Chủ hộ:</b> ${esc(p.head_name)} | <b>Thôn:</b> ${esc(p.village_name)}, ${esc(p.commune_name)} | <b>SĐT:</b> ${esc(p.phone)}</p>
      <p><b>Loại hình:</b> ${esc(p.category)} | <b>Chu kỳ:</b> ${esc(p.cycle_label)} | <b>MCNV hỗ trợ:</b> ${money(p.mcnv_support_vnd)} | <b>Đối ứng hộ:</b> ${money(p.counterpart_vnd)} | <b>Tổng đầu tư:</b> ${money(p.total_invest_vnd)}</p>
      <p><b>Mô hình:</b> ${esc(p.model_title)}</p>
      <p><b>Mục tiêu:</b> ${esc(p.objective)}</p>
      <p><b>Tăng thu nhập kỳ vọng:</b> ${esc(p.expected_income_text)}</p>
      ${(p.budget_rows || []).length ? `<h3>Dự toán chi phí</h3><table><thead><tr><th>#</th><th>Hạng mục</th><th>ĐVT</th><th>SL</th><th>Nguồn</th><th>Thành tiền</th></tr></thead><tbody>${p.budget_rows.map(b => `<tr><td>${esc(b.stt)}</td><td>${esc(b.item)}</td><td>${esc(b.unit)}</td><td>${esc(b.qty)}</td><td>${esc(b.source)}</td><td>${esc(b.total)}</td></tr>`).join("")}</tbody></table>` : ""}
      <script>window.onload=function(){window.print();}</script></body></html>`);
    w.document.close();
  };

  window.printHoPlansSummaryPdf = function () {
    const w = window.open("", "_blank");
    if (!w) return;
    const s = HO_P.summary || {};
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Bao cao Ho ca the</title>
      <style>body{font-family:Arial,sans-serif;padding:20px;color:#0F172A;font-size:12px;}h2{color:#1B5E20;}table{width:100%;border-collapse:collapse;margin-top:10px;}th,td{border:1px solid #CBD5E1;padding:5px 7px;}th{background:#1B5E20;color:#fff;}</style>
      </head><body>
      <h2>BÁO CÁO TỔNG HỢP KẾ HOẠCH HỘ CÁ THỂ (${HO_P.category === "ALL" ? "Tất cả loại hình" : esc(HO_P.category)} • ${HO_P.cycle === "ALL" ? "Tất cả chu kỳ" : esc(HO_P.cycle)})</h2>
      <p><b>Tổng số hộ:</b> ${s.total_filtered || 0} | <b>MCNV hỗ trợ:</b> ${money(s.mcnv_vnd)} | <b>Đối ứng hộ:</b> ${money(s.counterpart_vnd)} | <b>Tổng đầu tư:</b> ${money(s.total_invest_vnd)}</p>
      <table><thead><tr><th>#</th><th>Phụ nữ hưởng lợi</th><th>Chủ hộ</th><th>Thôn / Xã</th><th>Loại hình</th><th>MCNV</th><th>Đối ứng</th><th>Tổng</th></tr></thead>
      <tbody>${HO_P.items.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.woman_name)}</td><td>${esc(p.head_name)}</td><td>${esc(p.village_name)} (${esc(p.commune_name)})</td><td>${esc(p.category)}</td><td>${money(p.mcnv_support_vnd)}</td><td>${money(p.counterpart_vnd)}</td><td>${money(p.total_invest_vnd)}</td></tr>`).join("")}</tbody></table>
      <script>window.onload=function(){window.print();}</script></body></html>`);
    w.document.close();
  };

  window.openHoPlanForm = function (editId) {
    const isVi = vi();
    const p = editId ? HO_P.items.find(x => x.id === editId) : {};
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:680px;max-height:92vh;overflow-y:auto;">
          <div class="modal-head">
            <h3>${editId ? (isVi ? "✏️ Sửa Kế hoạch Hộ cá thể" : "Edit Household Plan") : (isVi ? "+ Thêm Kế hoạch Mô hình Hộ cá thể" : "+ Add Household Model Plan")}</h3>
            <button type="button" class="x-btn" onclick="closeDynModal()">✕</button>
          </div>
          <form onsubmit="submitHoPlanForm(event, ${editId || "null"})">
            <div class="form-grid">
              <div><label class="fl">${isVi ? "Loại hình chăn nuôi *" : "Model Type *"}</label>
                <select id="hp-cat" required>
                  ${["Chăn nuôi Bò", "Chăn nuôi Lợn", "Chăn nuôi Gia cầm (Ngan & Gà)", "Nuôi Cá", "Mô hình khác"].map(c => `<option value="${c}" ${p.category === c ? "selected" : ""}>${c}</option>`).join("")}
                </select>
              </div>
              <div><label class="fl">${isVi ? "Chu kỳ" : "Cycle"}</label><input id="hp-cycle" value="${esc(p.cycle_label || "Chu kỳ 1 (2026-2029)")}"></div>
              <div><label class="fl">${isVi ? "Phụ nữ hưởng lợi *" : "Beneficiary Woman *"}</label><input id="hp-woman" value="${esc(p.woman_name || "")}" required></div>
              <div><label class="fl">${isVi ? "Chủ hộ" : "Household Head"}</label><input id="hp-head" value="${esc(p.head_name || "")}"></div>
              <div><label class="fl">${isVi ? "Thôn" : "Village"}</label><input id="hp-vil" value="${esc(p.village_name || "")}" placeholder="VD: Ka Tiêng, Ra Ly Rào, Xa Bai, Hồ Mới..."></div>
              <div><label class="fl">${isVi ? "Xã" : "Commune"}</label>
                <select id="hp-com">
                  <option value="Hướng Lập" ${p.commune_name === "Hướng Lập" ? "selected" : ""}>Hướng Lập</option>
                  <option value="Hướng Phùng" ${p.commune_name === "Hướng Phùng" ? "selected" : ""}>Hướng Phùng</option>
                </select>
              </div>
              <div><label class="fl">${isVi ? "Điện thoại" : "Phone"}</label><input id="hp-phone" value="${esc(p.phone || "")}"></div>
              <div><label class="fl">${isVi ? "Số lao động" : "Labor Count"}</label><input type="number" id="hp-labor" value="${p.labor_count || 2}"></div>
              <div><label class="fl">${isVi ? "Ngân sách MCNV hỗ trợ (VNĐ)" : "MCNV Support (VND)"}</label><input type="text" data-money="1" id="hp-mcnv" value="${Number(p.mcnv_support_vnd || 0).toLocaleString("vi-VN")}"></div>
              <div><label class="fl">${isVi ? "Vốn đối ứng Hộ (VNĐ)" : "Counterpart (VND)"}</label><input type="text" data-money="1" id="hp-cnt" value="${Number(p.counterpart_vnd || 0).toLocaleString("vi-VN")}"></div>
              <div class="full"><label class="fl">${isVi ? "Tên / Ý tưởng mô hình" : "Model Title"}</label><input id="hp-title" value="${esc(p.model_title || "")}" placeholder="VD: Nuôi bò cỏ sinh sản để cải thiện thu nhập"></div>
              <div class="full"><label class="fl">${isVi ? "Mục tiêu & Kết quả kỳ vọng" : "Objective & Expected Income"}</label><textarea id="hp-obj" rows="2">${esc(p.objective || "")}</textarea></div>
              <div class="full"><label class="fl">${isVi ? "Tăng thu nhập kỳ vọng" : "Expected Income Increase"}</label><input id="hp-inc" value="${esc(p.expected_income_text || "")}" placeholder="VD: Tăng thêm 35% (~4.500.000 đ/năm)"></div>
            </div>
            <div class="form-actions">
              <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
              <button type="submit" class="btn">${esc(t("common_save"))}</button>
            </div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
    if (typeof window.initMoneyInputs === "function") window.initMoneyInputs();
  };

  window.submitHoPlanForm = async function (e, editId) {
    e.preventDefault();
    const rawM = typeof window.ppRawMoney === "function" ? window.ppRawMoney : (v => Number(String(v || "").replace(/\D/g, "")) || 0);
    const mcnv = rawM(val("hp-mcnv"));
    const cnt = rawM(val("hp-cnt"));
    const body = {
      category: val("hp-cat"),
      cycle_label: val("hp-cycle").trim() || "Chu kỳ 1 (2026-2029)",
      woman_name: val("hp-woman").trim(),
      head_name: val("hp-head").trim(),
      village_name: val("hp-vil").trim(),
      commune_name: val("hp-com"),
      phone: val("hp-phone").trim(),
      labor_count: Number(val("hp-labor") || 2),
      mcnv_support_vnd: mcnv,
      counterpart_vnd: cnt,
      total_invest_vnd: mcnv + cnt,
      model_title: val("hp-title").trim() || val("hp-cat"),
      objective: val("hp-obj").trim(),
      expected_income_text: val("hp-inc").trim(),
    };
    try {
      if (editId) await api(`/api/ho-plans/${editId}`, { method: "PUT", body });
      else await api("/api/ho-plans", { method: "POST", body });
      closeDynModal();
      toast(t("saved_ok"));
      await renderHoPlans();
    } catch (err) {
      toast(err.message, true);
    }
  };

  window.deleteHoPlan = async function (id) {
    if (!confirm(vi() ? "Xóa kế hoạch hộ cá thể này?" : "Delete this household plan?")) return;
    try {
      await api(`/api/ho-plans/${id}`, { method: "DELETE" });
      closeDynModal();
      toast(vi() ? "Đã xóa" : "Deleted");
      await renderHoPlans();
    } catch (err) {
      toast(err.message, true);
    }
  };
})();
