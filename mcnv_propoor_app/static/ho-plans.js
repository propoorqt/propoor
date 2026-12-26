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
    const catMeta = {
      "Chăn nuôi Bò": [isVi ? "Nuôi Bò" : "Beef Cattle", "🐄"],
      "Chăn nuôi Lợn": [isVi ? "Nuôi Lợn" : "Pig Farming", "🐷"],
      "Chăn nuôi Gia cầm (Ngan & Gà)": [isVi ? "Gia cầm (Gà/Ngan)" : "Poultry", "🐓"],
      "Chăn nuôi Dê": [isVi ? "Nuôi Dê" : "Goat Farming", "🐐"],
      "Nuôi Cá": [isVi ? "Nuôi Cá" : "Aquaculture", "🐟"],
      "Trồng trọt": [isVi ? "Trồng trọt" : "Crop Farming", "🌱"],
    };
    const preferredOrder = [
      "Chăn nuôi Bò",
      "Chăn nuôi Lợn",
      "Chăn nuôi Gia cầm (Ngan & Gà)",
      "Chăn nuôi Dê",
      "Nuôi Cá",
      "Trồng trọt",
    ];
    const dynCatKeys = [
      ...preferredOrder.filter(k => (byCat[k] || {}).count > 0),
      ...Object.keys(byCat).filter(k => !preferredOrder.includes(k) && (byCat[k] || {}).count > 0),
    ];
    const cats = [
      ["ALL", isVi ? "Tất cả" : "All", s.total_all || HO_P.items.length, "📋"],
      ...dynCatKeys.map(k => {
        const meta = catMeta[k] || [k, "📌"];
        return [k, meta[0], (byCat[k] || {}).count || 0, meta[1]];
      }),
    ];

    const icoFilter = window.PP_ICO_FILTER || "🔽";
    const icoExcel = window.PP_ICO_EXCEL || "📥";
    const hasHoFilter = (HO_P.cycle && HO_P.cycle !== "ALL") || (HO_P.village && HO_P.village !== "ALL");
    host.innerHTML = `
      <div class="page-head pp-one-row" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <h2 style="margin:0;font-size:18px;">🐄 ${isVi ? "Kế hoạch Chăn nuôi & Sinh kế Hộ cá thể" : "Individual Household Livestock & Business Plans"} (${s.total_filtered || HO_P.items.length})</h2>
        <div id="ho-plans-filter-slot" class="excel-inline-slot" data-hide-count="1" style="margin-left:0;flex:1 1 200px;max-width:340px;justify-content:flex-start;"></div>
        <div class="pp-head-actions">
          <button type="button" class="btn ghost sm pp-mob-only pp-mob-btn pp-filter-btn${hasHoFilter ? " mob-active" : ""}" onclick="const f=document.getElementById('ho-plans-filters');if(f){const o=f.classList.toggle('mob-open');this.classList.toggle('mob-active',o);}" title="${isVi ? "Bộ lọc" : "Filters"}">${icoFilter}<span class="mob-lbl">${isVi ? "Bộ lọc" : "Filters"}</span></button>
          <button type="button" class="btn ghost sm pp-mob-btn pp-excel-btn" onclick="downloadHoPlansExcel()" title="${isVi ? "Xuất Excel" : "Export Excel"}">${icoExcel}<span class="mob-lbl">Excel</span></button>
          <button type="button" class="btn ghost sm pp-mob-btn" onclick="printHoPlansSummaryPdf()" title="${isVi ? "In PDF" : "Print PDF"}"><span aria-hidden="true">🖨️</span><span class="mob-lbl">${isVi ? "In PDF" : "Print PDF"}</span></button>
          ${can("create", "edit") ? `<button type="button" class="btn sm pp-mob-btn" onclick="openHoPlanForm(null)" title="${isVi ? "+ Thêm Kế hoạch Hộ" : "+ Add Plan"}"><span aria-hidden="true">＋</span><span class="mob-lbl">${isVi ? "Thêm Kế hoạch Hộ" : "Add Plan"}</span></button>` : ""}
        </div>
      </div>
      <div id="ho-plans-filters" class="filters pp-mob-collapsible" style="margin:0 0 8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <select aria-label="${isVi ? "Chu kỳ" : "Cycle"}" onchange="HO_P.cycle=this.value;renderHoPlans()" style="width:auto;padding:5px 8px;font-size:12.5px;">
          <option value="ALL">${isVi ? "Tất cả chu kỳ" : "All Cycles"}</option>
          ${(s.cycles || []).map(c => `<option value="${esc(c)}" ${HO_P.cycle === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
        </select>
        <select aria-label="${isVi ? "Thôn" : "Village"}" onchange="HO_P.village=this.value;renderHoPlans()" style="width:auto;padding:5px 8px;font-size:12.5px;">
          <option value="ALL">${isVi ? "Tất cả thôn" : "All Villages"}</option>
          ${(s.villages || []).map(v => `<option value="${esc(v)}" ${HO_P.village === v ? "selected" : ""}>${esc(v)}</option>`).join("")}
        </select>
      </div>

      <div class="kpi-grid" style="margin-bottom:10px;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;">
        <div class="kpi clickable" onclick="HO_P.category='ALL';HO_P.cycle='ALL';HO_P.village='ALL';renderHoPlans()">
          <div class="kpi-val">${s.total_filtered || 0} <span style="font-size:12.5px;color:#475569;font-weight:600;">(${s.total_labor || 0} ${isVi ? "LĐ" : "labor"})</span></div>
          <div class="kpi-lbl">${isVi ? "Tổng mô hình hộ / Lao động" : "Household Plans / Labor"}</div>
        </div>
        <div class="kpi clickable pp-funding-only" onclick="openBudgetFiltered('HO','MCNV')" title="${isVi ? "Bấm để mở Bảng Ngân sách MCNV — Hộ cá thể" : "Open MCNV Budget Ledger"}">
          <div class="kpi-val" style="color:#107C41;">${money(s.mcnv_vnd)}</div>
          <div class="kpi-lbl">${isVi ? "Ngân sách MCNV hỗ trợ →" : "MCNV Support Budget →"}</div>
        </div>
        <div class="kpi clickable pp-funding-only" onclick="openBudgetFiltered('HO','Hộ/THT đối ứng')" title="${isVi ? "Bấm để mở Bảng Ngân sách Đối ứng — Hộ cá thể" : "Open Counterpart Budget Ledger"}">
          <div class="kpi-val" style="color:#B45309;">${money(s.counterpart_vnd)}</div>
          <div class="kpi-lbl">${isVi ? "Vốn đối ứng Hộ gia đình →" : "Household Counterpart →"}</div>
        </div>
        <div class="kpi clickable pp-funding-only" onclick="openBudgetFiltered('HO','')" title="${isVi ? "Bấm để mở Bảng Ngân sách Tổng — Hộ cá thể" : "Open Full Budget Ledger"}">
          <div class="kpi-val">${money(s.total_invest_vnd)}</div>
          <div class="kpi-lbl">${isVi ? "Tổng kinh phí đầu tư →" : "Total Investment →"} (${s.with_doc || 0} Doc, ${s.with_pdf || 0} PDF)</div>
        </div>
      </div>

      <div class="pp-toolbar-row">
        <div class="pp-chip-row">
          ${cats.map(([val, lbl, cnt, ico]) => `
            <button type="button" class="btn sm ${HO_P.category === val ? "" : "ghost"}" onclick="HO_P.category='${escJs(val)}';renderHoPlans()">${ico} ${esc(lbl)} (${cnt})</button>
          `).join("")}
        </div>
      </div>

      <div class="card">
        <div class="tbl-wrap"><table data-excel-slot="ho-plans-filter-slot">
          <thead><tr>
            <th>#</th>
            <th>${isVi ? "Mã Thành viên" : "Code ID"}</th>
            <th>${isVi ? "Phụ nữ hưởng lợi" : "Beneficiary Woman"}</th>
            <th>${isVi ? "Thôn" : "Village"}</th>
            <th>${isVi ? "Loại hình" : "Model Type"}</th>
            <th>${isVi ? "Thu nhập hiện tại" : "Current Income"}</th>
            <th class="num pp-funding-only">${isVi ? "MCNV hỗ trợ" : "MCNV Support"}</th>
            <th class="num pp-funding-only">${isVi ? "Đối ứng Hộ" : "Counterpart"}</th>
            <th class="num pp-funding-only">${isVi ? "Tổng đầu tư" : "Total Invest"}</th>
            <th>${isVi ? "Hồ sơ gốc" : "Files"}</th>
          </tr></thead>
          <tbody>
            ${HO_P.items.map((p, idx) => `
              <tr class="clickable" data-search="${esc([p.head_name, p.phone, p.commune_name, p.cycle_label, p.model_title].filter(Boolean).join(" "))}" onclick="openHoPlanDetail(${p.id})" title="${isVi ? "Bấm để xem chi tiết & in PDF" : "Click to view details & print PDF"}">
                <td>${idx + 1}</td>
                <td onclick="if(${p.household_id ? "true" : "false"}){event.stopPropagation();openProfile(${p.household_id});}">
                  ${p.smart_id ? `<b class="badge ok" style="cursor:pointer;">${esc(p.smart_id)}</b>` : "—"}
                </td>
                <td><b style="color:#1B5E20;text-decoration:underline;">${esc(p.woman_name)}</b></td>
                <td>${esc(p.village_name || "—")}</td>
                <td><span class="badge">${esc(p.category)}</span></td>
                <td><span style="font-size:12px;">${esc(p.current_income || "—")}</span></td>
                <td class="num pp-funding-only"><b style="color:#107C41;">${money(p.mcnv_support_vnd)}</b></td>
                <td class="num pp-funding-only">${money(p.counterpart_vnd)}</td>
                <td class="num pp-funding-only"><b>${money(p.total_invest_vnd)}</b></td>
                <td style="white-space:nowrap;" onclick="event.stopPropagation()">
                  ${p.pdf_url ? `<button type="button" class="btn ghost sm" onclick="if(typeof openPdfViewerModal==='function'){openPdfViewerModal('${escJs(encodeURI(p.pdf_url))}','${escJs(p.woman_name || p.model_title || "Kế hoạch PDF")}');}else{window.open('${escJs(encodeURI(p.pdf_url))}','_blank');}">📄 PDF</button>` : ""}
                  ${p.doc_url ? `<a class="btn ghost sm" href="${esc(p.doc_url)}" target="_blank" rel="noopener">📝 Word</a>` : ""}
                </td>
              </tr>
            `).join("") || `<tr><td colspan="10" class="empty">${isVi ? "Chưa có kế hoạch nào" : "No plans found"}</td></tr>`}
          </tbody>
        </table></div>
      </div>
    `;
  };

  window.downloadHoPlansExcel = function () {
    const qs = [];
    if (HO_P.category !== "ALL") qs.push("category=" + encodeURIComponent(HO_P.category));
    if (HO_P.cycle !== "ALL") qs.push("cycle=" + encodeURIComponent(HO_P.cycle));
    qs.push("lang=" + encodeURIComponent(typeof getLang === "function" ? getLang() : "vi"));
    const url = "/api/ho-plans/export-excel?" + qs.join("&");
    return downloadFile(url, `KeHoach_HoCaThe_ProPoor_${today()}.xlsx`);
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
            <div class="kpi clickable pp-funding-only" onclick="closeDynModal();openBudgetFiltered('HO','')" title="${isVi ? "Xem Bảng Ngân sách Hộ cá thể" : "Open Individual Households Budget Ledger"}"><div class="kpi-val" style="color:#0F172A;">${money(p.total_invest_vnd)}</div><div class="kpi-lbl">${isVi ? "Tổng kinh phí →" : "Total Budget →"}</div></div>
            <div class="kpi clickable pp-funding-only" onclick="closeDynModal();openBudgetFiltered('HO','MCNV')" title="${isVi ? "Xem Bảng Ngân sách MCNV" : "Open MCNV Budget"}"><div class="kpi-val" style="color:#107C41;">${money(p.mcnv_support_vnd)}</div><div class="kpi-lbl">${isVi ? "Tiền MCNV hỗ trợ →" : "MCNV Support →"}</div></div>
            <div class="kpi clickable pp-funding-only" onclick="closeDynModal();openBudgetFiltered('HO','Hộ/THT đối ứng')" title="${isVi ? "Xem Bảng Ngân sách Đối ứng" : "Open Counterpart Budget"}"><div class="kpi-val" style="color:#B45309;">${money(p.counterpart_vnd)}</div><div class="kpi-lbl">${isVi ? "Vốn đối ứng hộ →" : "Counterpart →"}</div></div>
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

          <div class="card pp-funding-only" style="margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
              <b style="color:#1B5E20;">💰 ${isVi ? "Bảng Dự toán Chi phí Đầu tư" : "Investment Budget Breakdown"}</b>
              ${can("edit", "create") ? `<button type="button" class="btn ghost sm" onclick="closeDynModal();openHoPlanForm(${p.id})">✏️ ${isVi ? "Sửa Dự toán" : "Edit Budget"}</button>` : ""}
            </div>
            ${bRows.length ? `
              <div class="tbl-wrap"><table>
                <thead><tr><th>#</th><th>${isVi ? "Hạng mục" : "Item"}</th><th>${isVi ? "ĐVT" : "Unit"}</th><th class="num">${isVi ? "SL" : "Qty"}</th><th>${isVi ? "Nguồn" : "Source"}</th><th class="num">${isVi ? "Thành tiền" : "Total"}</th></tr></thead>
                <tbody>
                  ${bRows.map(b => {
                    const isMcnvRow = (b.source || "").toLowerCase().includes("mcnv");
                    return `<tr>
                    <td>${esc(b.stt)}</td><td><b>${esc(b.item)}</b></td><td>${esc(b.unit)}</td>
                    <td class="num">${esc(b.qty)}</td><td><span class="badge ${isMcnvRow ? "ok" : "warn"}">${esc(b.source)}</span></td><td class="num" style="color:${isMcnvRow ? "#107C41" : "#B45309"};"><b>${esc(b.total)}</b></td>
                  </tr>`;
                  }).join("")}
                </tbody>
                <tfoot>
                  <tr style="background:#F0FDF4;"><td colspan="5" style="text-align:right;font-weight:700;color:#166534;">${isVi ? "Cộng tiền MCNV hỗ trợ:" : "Subtotal MCNV:"}</td><td class="num" style="font-weight:800;color:#107C41;">${money(p.mcnv_support_vnd)}</td></tr>
                  <tr style="background:#FFFBEB;"><td colspan="5" style="text-align:right;font-weight:700;color:#92400E;">${isVi ? "Cộng vốn đối ứng hộ:" : "Subtotal Counterpart:"}</td><td class="num" style="font-weight:800;color:#B45309;">${money(p.counterpart_vnd)}</td></tr>
                  <tr style="background:#F8FAFC;"><td colspan="5" style="text-align:right;font-weight:800;">${isVi ? "Tổng kinh phí đợt:" : "Total Budget:"}</td><td class="num" style="font-weight:800;">${money(p.total_invest_vnd)}</td></tr>
                </tfoot>
              </table></div>` : `<div class="muted" style="font-size:12.5px;">${isVi ? "Chưa có bảng dự toán chi tiết. Bấm «Sửa Dự toán» để nhập hoặc nạp mẫu theo mô hình." : "No budget items yet."}</div>`}
          </div>

          <div class="card" style="margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
              <b style="color:#B45309;">⚠️ ${isVi ? "Phân tích Rủi ro & Biện pháp Phòng ngừa" : "Risk Analysis & Mitigation"}</b>
              ${can("edit", "create") ? `<button type="button" class="btn ghost sm" onclick="closeDynModal();openHoPlanForm(${p.id})">✏️ ${isVi ? "Sửa Rủi ro" : "Edit Risks"}</button>` : ""}
            </div>
            ${rRows.length ? `
              <div class="tbl-wrap"><table>
                <thead><tr><th>#</th><th>${isVi ? "Rủi ro" : "Risk"}</th><th>${isVi ? "Mức độ" : "Impact"}</th><th>${isVi ? "Biện pháp xử lý" : "Mitigation"}</th></tr></thead>
                <tbody>
                  ${rRows.map(r => `<tr><td>${esc(r.stt)}</td><td><b>${esc(r.risk)}</b></td><td>${esc(r.impact)}</td><td style="font-size:12px;">${esc(r.mitigation)}</td></tr>`).join("")}
                </tbody>
              </table></div>` : `<div class="muted" style="font-size:12.5px;">${isVi ? "Chưa có phân tích rủi ro. Bấm «Sửa Rủi ro» để nhập hoặc nạp mẫu theo mô hình." : "No risk analysis yet."}</div>`}
          </div>

          <div class="form-actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${p.household_id ? `<button type="button" class="btn sm" onclick="closeDynModal();openProfile(${p.household_id})">👤 ${isVi ? "Hồ sơ Thành viên & M&E" : "Member Profile & M&E"}</button>` : ""}
              ${p.household_id && can("edit", "create") ? `<button type="button" class="btn ghost sm" onclick="closeDynModal();if(typeof openRoundForm==='function'){openProfile(${p.household_id});setTimeout(()=>openRoundForm(${p.household_id}),350);}">📝 ${isVi ? "Ghi nhận Giám sát (M&E)" : "Add M&E Round"}</button>` : ""}
              ${p.pdf_url ? `<button type="button" class="btn ghost sm" onclick="if(typeof openPdfViewerModal==='function'){openPdfViewerModal('${escJs(encodeURI(p.pdf_url))}','${escJs(p.woman_name || p.model_title || "Kế hoạch PDF")}');}else{window.open('${escJs(encodeURI(p.pdf_url))}','_blank');}">📄 ${isVi ? "Xem Bản Scan PDF" : "View Scan PDF"}</button>` : ""}
              ${p.doc_url ? `<a class="btn ghost sm" href="${esc(p.doc_url)}" target="_blank" rel="noopener">📝 ${isVi ? "Tải File Word" : "Download Word"}</a>` : ""}
              <button type="button" class="btn ghost sm" onclick="printSingleHoPlan(${p.id})">🖨️ ${isVi ? "In PDF" : "Print PDF"}</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${can("edit", "create") ? `<button type="button" class="btn sm" onclick="closeDynModal();openHoPlanForm(${p.id})">✏️ ${(typeof window.ppShowFunding === "function" && !window.ppShowFunding()) ? (isVi ? "Sửa Kế hoạch" : "Edit Plan") : (isVi ? "Sửa Kế hoạch & Dự toán" : "Edit Plan & Budget")}</button>` : ""}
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
    const showFund = typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.woman_name)}</title>
      <style>body{font-family:Arial,sans-serif;padding:20px;color:#0F172A;font-size:13px;}h2{color:#1B5E20;margin-top:0;}table{width:100%;border-collapse:collapse;margin:10px 0;}th,td{border:1px solid #CBD5E1;padding:6px 8px;text-align:left;}th{background:#F1F5F9;}</style>
      </head><body>
      <h2>KẾ HOẠCH PHÁT TRIỂN SẢN XUẤT HỘ GIA ĐÌNH — DỰ ÁN PRO-POOR</h2>
      <p><b>Phụ nữ hưởng lợi:</b> ${esc(p.woman_name)} (${esc(p.birth_year_woman)}) | <b>Chủ hộ:</b> ${esc(p.head_name)} | <b>Thôn:</b> ${esc(p.village_name)}, ${esc(p.commune_name)} | <b>SĐT:</b> ${esc(p.phone)}</p>
      <p><b>Loại hình:</b> ${esc(p.category)} | <b>Chu kỳ:</b> ${esc(p.cycle_label)}${showFund ? ` | <b>MCNV hỗ trợ:</b> ${money(p.mcnv_support_vnd)} | <b>Đối ứng hộ:</b> ${money(p.counterpart_vnd)} | <b>Tổng đầu tư:</b> ${money(p.total_invest_vnd)}` : ""}</p>
      <p><b>Mô hình:</b> ${esc(p.model_title)} | <b>Thu nhập hiện tại:</b> ${esc(p.current_income || "—")}</p>
      <p><b>Mục tiêu:</b> ${esc(p.objective)}</p>
      <p><b>Tăng thu nhập kỳ vọng:</b> ${esc(p.expected_income_text)}</p>
      ${showFund && (p.budget_rows || []).length ? `<h3>Dự toán chi phí</h3><table><thead><tr><th>#</th><th>Hạng mục</th><th>ĐVT</th><th>SL</th><th>Nguồn</th><th>Thành tiền</th></tr></thead><tbody>${p.budget_rows.map(b => `<tr><td>${esc(b.stt)}</td><td>${esc(b.item)}</td><td>${esc(b.unit)}</td><td>${esc(b.qty)}</td><td>${esc(b.source)}</td><td>${esc(b.total)}</td></tr>`).join("")}</tbody></table>` : ""}
      <script>window.onload=function(){window.print();}</script></body></html>`);
    w.document.close();
  };

  window.printHoPlansSummaryPdf = function () {
    const w = window.open("", "_blank");
    if (!w) return;
    const s = HO_P.summary || {};
    const showFund = typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Bao cao Ho ca the</title>
      <style>body{font-family:Arial,sans-serif;padding:20px;color:#0F172A;font-size:12px;}h2{color:#1B5E20;}table{width:100%;border-collapse:collapse;margin-top:10px;}th,td{border:1px solid #CBD5E1;padding:5px 7px;}th{background:#1B5E20;color:#fff;}</style>
      </head><body>
      <h2>BÁO CÁO TỔNG HỢP KẾ HOẠCH HỘ CÁ THỂ (${HO_P.category === "ALL" ? "Tất cả loại hình" : esc(HO_P.category)} • ${HO_P.cycle === "ALL" ? "Tất cả chu kỳ" : esc(HO_P.cycle)})</h2>
      <p><b>Tổng số hộ:</b> ${s.total_filtered || 0}${showFund ? ` | <b>MCNV hỗ trợ:</b> ${money(s.mcnv_vnd)} | <b>Đối ứng hộ:</b> ${money(s.counterpart_vnd)} | <b>Tổng đầu tư:</b> ${money(s.total_invest_vnd)}` : ""}</p>
      ${showFund
        ? `<table><thead><tr><th>#</th><th>Phụ nữ hưởng lợi</th><th>Chủ hộ</th><th>Thôn / Xã</th><th>Loại hình</th><th>MCNV</th><th>Đối ứng</th><th>Tổng</th></tr></thead>
      <tbody>${HO_P.items.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.woman_name)}</td><td>${esc(p.head_name)}</td><td>${esc(p.village_name)} (${esc(p.commune_name)})</td><td>${esc(p.category)}</td><td>${money(p.mcnv_support_vnd)}</td><td>${money(p.counterpart_vnd)}</td><td>${money(p.total_invest_vnd)}</td></tr>`).join("")}</tbody></table>`
        : `<table><thead><tr><th>#</th><th>Phụ nữ hưởng lợi</th><th>Chủ hộ</th><th>Thôn / Xã</th><th>Loại hình</th><th>Chu kỳ</th></tr></thead>
      <tbody>${HO_P.items.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.woman_name)}</td><td>${esc(p.head_name)}</td><td>${esc(p.village_name)} (${esc(p.commune_name)})</td><td>${esc(p.category)}</td><td>${esc(p.cycle_label || "—")}</td></tr>`).join("")}</tbody></table>`}
      <script>window.onload=function(){window.print();}</script></body></html>`);
    w.document.close();
  };

  function mapModelToHoCat(modelType) {
    const m = String(modelType || "").toLowerCase();
    if (m.includes("bò") || m.includes("cow") || m.includes("cattle")) return "Chăn nuôi Bò";
    if (m.includes("lợn") || m.includes("heo") || m.includes("pig")) return "Chăn nuôi Lợn";
    if (m.includes("gà") || m.includes("ngan") || m.includes("vịt") || m.includes("gia cầm") || m.includes("poultry")) return "Chăn nuôi Gia cầm (Ngan & Gà)";
    if (m.includes("cá") || m.includes("fish")) return "Nuôi Cá";
    return "Mô hình khác";
  }

  function parseNum(v) {
    return Number(String(v || "").replace(/[^\d]/g, "")) || 0;
  }

  function fmtNum(n) {
    return (Number(n) || 0).toLocaleString("vi-VN");
  }

  window.addHoBudgetRow = function (row) {
    const tb = document.getElementById("hp-budget-tbody");
    if (!tb) return;
    const idx = tb.children.length + 1;
    const r = row || { stt: String(idx), item: "", unit: "Con", qty: "1", price: "0", source: "MCNV", total: "0" };
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="width:42px;"><input class="hp-b-stt" value="${esc(r.stt || idx)}" style="width:38px;text-align:center;"></td>
      <td style="min-width:190px;"><input class="hp-b-item" value="${esc(r.item || "")}" placeholder="Tên hạng mục chi phí..." required style="width:100%;"></td>
      <td style="width:72px;"><input class="hp-b-unit" value="${esc(r.unit || "")}" placeholder="ĐVT" style="width:66px;"></td>
      <td style="width:64px;"><input class="hp-b-qty" value="${esc(r.qty || "")}" oninput="recalcHoBudgetRow(this)" style="width:58px;text-align:right;"></td>
      <td style="width:105px;"><input class="hp-b-price" value="${esc(r.price || "")}" oninput="recalcHoBudgetRow(this)" style="width:98px;text-align:right;"></td>
      <td style="width:96px;"><select class="hp-b-src" onchange="recalcHoBudgetTotals()" style="width:92px;">
        <option value="MCNV" ${String(r.source || "MCNV").includes("MCNV") ? "selected" : ""}>MCNV</option>
        <option value="Đối ứng" ${String(r.source || "").includes("Đối") ? "selected" : ""}>Đối ứng</option>
        <option value="Khác" ${!String(r.source || "MCNV").includes("MCNV") && !String(r.source || "").includes("Đối") ? "selected" : ""}>Khác</option>
      </select></td>
      <td style="width:118px;"><input class="hp-b-total" value="${esc(r.total || "0")}" oninput="recalcHoBudgetTotals()" style="width:112px;text-align:right;font-weight:700;"></td>
      <td style="width:40px;text-align:center;"><button type="button" class="btn ghost sm" onclick="this.closest('tr').remove();recalcHoBudgetTotals()">✕</button></td>`;
    tb.appendChild(tr);
    recalcHoBudgetTotals();
  };

  window.recalcHoBudgetRow = function (el) {
    const tr = el.closest("tr");
    if (!tr) return;
    const q = parseNum(tr.querySelector(".hp-b-qty")?.value);
    const p = parseNum(tr.querySelector(".hp-b-price")?.value);
    if (q > 0 && p > 0) {
      const totEl = tr.querySelector(".hp-b-total");
      if (totEl) totEl.value = fmtNum(q * p);
    }
    recalcHoBudgetTotals();
  };

  window.recalcHoBudgetTotals = function () {
    const tb = document.getElementById("hp-budget-tbody");
    if (!tb) return;
    let mcnv = 0, cnt = 0, other = 0;
    [...tb.querySelectorAll("tr")].forEach(tr => {
      const src = tr.querySelector(".hp-b-src")?.value || "MCNV";
      const valNum = parseNum(tr.querySelector(".hp-b-total")?.value);
      if (src === "MCNV") mcnv += valNum;
      else if (src === "Đối ứng") cnt += valNum;
      else other += valNum;
    });
    const sumEl = document.getElementById("hp-budget-summary");
    if (sumEl) {
      sumEl.innerHTML = `MCNV: <b style="color:#107C41;">${fmtNum(mcnv)} đ</b> • Đối ứng: <b style="color:#B45309;">${fmtNum(cnt)} đ</b> • Tổng dự toán: <b>${fmtNum(mcnv + cnt + other)} đ</b>`;
    }
    if (mcnv > 0 || cnt > 0) {
      const mEl = document.getElementById("hp-mcnv");
      const cEl = document.getElementById("hp-cnt");
      if (mEl) mEl.value = fmtNum(mcnv);
      if (cEl) cEl.value = fmtNum(cnt);
    }
  };

  window.addHoRiskRow = function (row) {
    const tb = document.getElementById("hp-risk-tbody");
    if (!tb) return;
    const idx = tb.children.length + 1;
    const r = row || { stt: String(idx), risk: "", impact: "Trung bình", mitigation: "" };
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="width:42px;"><input class="hp-r-stt" value="${esc(r.stt || idx)}" style="width:38px;text-align:center;"></td>
      <td style="min-width:190px;"><input class="hp-r-risk" value="${esc(r.risk || "")}" placeholder="Mô tả rủi ro..." required style="width:100%;"></td>
      <td style="width:110px;"><select class="hp-r-impact" style="width:105px;">
        <option value="Cao" ${r.impact === "Cao" ? "selected" : ""}>Cao</option>
        <option value="Trung bình" ${!r.impact || r.impact === "Trung bình" ? "selected" : ""}>Trung bình</option>
        <option value="Thấp" ${r.impact === "Thấp" ? "selected" : ""}>Thấp</option>
      </select></td>
      <td style="min-width:240px;"><input class="hp-r-mit" value="${esc(r.mitigation || "")}" placeholder="Biện pháp phòng ngừa / xử lý..." style="width:100%;"></td>
      <td style="width:40px;text-align:center;"><button type="button" class="btn ghost sm" onclick="this.closest('tr').remove()">✕</button></td>`;
    tb.appendChild(tr);
  };

  window.applyHoPlanTemplate = async function (onlyIfEmpty) {
    const cat = val("hp-cat");
    if (!HO_P.templates) {
      try {
        const res = await api("/api/ho-plans/templates");
        HO_P.templates = res.templates || {};
      } catch (_) {
        HO_P.templates = {};
      }
    }
    const tpl = HO_P.templates[cat];
    if (!tpl) {
      if (!onlyIfEmpty) toast(vi() ? "Chưa có mẫu sẵn cho loại hình này, anh có thể tự thêm dòng." : "No template for this category yet.");
      return;
    }
    const bTb = document.getElementById("hp-budget-tbody");
    const rTb = document.getElementById("hp-risk-tbody");
    if (onlyIfEmpty && ((bTb && bTb.children.length > 0) || (rTb && rTb.children.length > 0))) return;
    if (bTb) {
      bTb.innerHTML = "";
      (tpl.budget_rows || []).forEach(r => addHoBudgetRow(r));
    }
    if (rTb) {
      rTb.innerHTML = "";
      (tpl.risk_rows || []).forEach(r => addHoRiskRow(r));
    }
    if (!val("hp-title").trim() && tpl.model_title) document.getElementById("hp-title").value = tpl.model_title;
    if (!val("hp-obj").trim() && tpl.objective) document.getElementById("hp-obj").value = tpl.objective;
    if (!val("hp-inc").trim() && tpl.expected_income_text) document.getElementById("hp-inc").value = tpl.expected_income_text;
    if (!val("hp-reason").trim() && tpl.reason) document.getElementById("hp-reason").value = tpl.reason;
    if (!onlyIfEmpty) toast(vi() ? ((typeof window.ppShowFunding === "function" && !window.ppShowFunding()) ? `Đã nạp mẫu Kế hoạch & Rủi ro cho "${cat}"` : `Đã nạp mẫu Dự toán & Rủi ro cho "${cat}"`) : "Loaded template");
  };

  function getHoPlanCommunes() {
    const src = (typeof M !== "undefined" && M && Array.isArray(M.communes) && M.communes.length)
      ? M.communes
      : ((typeof S !== "undefined" && S && S.meta && Array.isArray(S.meta.communes) && S.meta.communes.length) ? S.meta.communes : null);
    if (src) {
      return src.map(c => {
        const rawVi = String(c.name_vi || c.name || c.code || "").replace(/^Xã\s+/i, "").trim();
        const rawEn = String(c.name_en || rawVi).replace(/\s+Commune$/i, "").trim();
        return { code: c.code || rawVi, value: rawVi, label: vi() ? (c.name_vi || rawVi) : (c.name_en || rawEn) };
      });
    }
    return [
      { code: "HL", value: "Hướng Lập", label: vi() ? "Xã Hướng Lập" : "Huong Lap Commune" },
      { code: "HP", value: "Hướng Phùng", label: vi() ? "Xã Hướng Phùng" : "Huong Phung Commune" },
    ];
  }

  function getHoPlanVillagesForCommune(communeVal) {
    const communes = getHoPlanCommunes();
    const norm = s => String(s || "").replace(/^Xã\s+/i, "").trim().toLowerCase();
    const matched = communes.find(c => norm(c.value) === norm(communeVal) || norm(c.code) === norm(communeVal) || norm(c.label) === norm(communeVal));
    const comCode = matched ? matched.code : "";
    const metaVillages = (typeof M !== "undefined" && M && Array.isArray(M.villages) && M.villages.length)
      ? M.villages
      : ((typeof S !== "undefined" && S && S.meta && Array.isArray(S.meta.villages)) ? S.meta.villages : []);
    const set = new Set();
    metaVillages.forEach(v => {
      if (!comCode || v.commune_code === comCode) {
        const n = (v.name_vi || v.name || "").replace(/^Thôn\s+/i, "").trim();
        if (n) set.add(n);
      }
    });
    if (typeof S !== "undefined" && Array.isArray(S.hh)) {
      S.hh.forEach(h => {
        if (!comCode || h.commune_code === comCode) {
          const n = (h.village_vi || h.village_name_vi || "").replace(/^Thôn\s+/i, "").trim();
          if (n) set.add(n);
        }
      });
    }
    (HO_P.items || []).forEach(it => {
      if (!communeVal || norm(it.commune_name) === norm(communeVal)) {
        const n = (it.village_name || "").trim();
        if (n) set.add(n);
      }
    });
    return [...set].sort((a, b) => a.localeCompare(b, "vi"));
  }

  window.updateHoPlanVillages = function (keepCurrent) {
    const comEl = document.getElementById("hp-com");
    const dl = document.getElementById("hp-vil-list");
    const vilEl = document.getElementById("hp-vil");
    if (!comEl || !dl) return;
    const vList = getHoPlanVillagesForCommune(comEl.value);
    dl.innerHTML = vList.map(v => `<option value="${esc(v)}"></option>`).join("");
    if (!keepCurrent && vilEl && vilEl.value.trim()) {
      const cur = vilEl.value.trim().toLowerCase();
      const belongs = vList.some(v => v.toLowerCase() === cur || cur.includes(v.toLowerCase()));
      if (!belongs && vList.length) vilEl.value = "";
    }
  };

  window.onHoPlanHhChange = function () {
    const hhId = Number(val("hp-hh-id") || 0);
    if (!hhId || typeof S === "undefined") return;
    const h = (S.hhById && S.hhById[hhId]) || (S.hh || []).find(x => x.id === hhId);
    if (!h) return;
    if (!val("hp-woman").trim()) document.getElementById("hp-woman").value = h.beneficiary_woman_name || h.head_name || "";
    if (!val("hp-head").trim()) document.getElementById("hp-head").value = h.head_name || "";
    const communes = getHoPlanCommunes();
    const matchedCom = communes.find(c => c.code === h.commune_code);
    if (matchedCom && document.getElementById("hp-com")) {
      document.getElementById("hp-com").value = matchedCom.value;
      updateHoPlanVillages(true);
    } else if (h.commune_code === "HL") {
      document.getElementById("hp-com").value = "Hướng Lập";
      updateHoPlanVillages(true);
    } else if (h.commune_code === "HP") {
      document.getElementById("hp-com").value = "Hướng Phùng";
      updateHoPlanVillages(true);
    }
    const hhVil = h.village_vi || h.village_name_vi || "";
    if (!val("hp-vil").trim() && hhVil) document.getElementById("hp-vil").value = hhVil;
    if (!val("hp-phone").trim() && h.phone) document.getElementById("hp-phone").value = h.phone;
    const cat = mapModelToHoCat(h.model_type);
    const catEl = document.getElementById("hp-cat");
    if (catEl) {
      catEl.value = cat;
      applyHoPlanTemplate(true);
    }
  };

  window.openHoPlanFormForHousehold = function (hhId) {
    const h = (typeof S !== "undefined" && ((S.hhById && S.hhById[hhId]) || (S.hh || []).find(x => x.id === hhId))) || null;
    if (!h) { openHoPlanForm(null); return; }
    const communes = getHoPlanCommunes();
    const matchedCom = communes.find(c => c.code === h.commune_code);
    const preset = {
      household_id: h.id,
      category: mapModelToHoCat(h.model_type),
      woman_name: h.beneficiary_woman_name || h.head_name || "",
      head_name: h.head_name || "",
      village_name: h.village_vi || h.village_name_vi || "",
      commune_name: matchedCom ? matchedCom.value : (h.commune_code === "HL" ? "Hướng Lập" : "Hướng Phùng"),
      phone: h.phone || "",
      members_count: h.member_count || 4,
      mcnv_support_vnd: h.support_amount_vnd || 0,
      model_title: h.activity_vi || h.model_type || "",
    };
    openHoPlanForm(null, preset);
    setTimeout(() => applyHoPlanTemplate(true), 60);
  };

  window.openHoPlanForm = function (editId, preset) {
    const isVi = vi();
    const p = editId ? (HO_P.items.find(x => x.id === editId) || (window._profileLinkedPlans || {})[editId] || {}) : (preset || {});
    const allHh = (typeof S !== "undefined" && Array.isArray(S.hh)) ? S.hh : [];
    const hoHh = allHh.filter(x => (x.target_group_code || "HO") === "HO");
    const hhOpts = (hoHh.length ? hoHh : allHh).map(h =>
      `<option value="${h.id}" ${Number(p.household_id) === Number(h.id) ? "selected" : ""}>${esc(h.smart_id)} — ${esc(h.beneficiary_woman_name || h.head_name)} (${esc(h.model_type)})</option>`
    ).join("");
    const baseCats = ["Chăn nuôi Bò", "Chăn nuôi Lợn", "Chăn nuôi Gia cầm (Ngan & Gà)", "Nuôi Cá", "Trồng trọt (Vườn rau)", "Trồng cà phê", "Mô hình kết hợp", "Mô hình khác"];
    if (p.category && !baseCats.includes(p.category)) baseCats.unshift(p.category);
    const communes = getHoPlanCommunes();
    const curComVal = (p.commune_name || "").replace(/^Xã\s+/i, "").trim() || (communes[0] ? communes[0].value : "Hướng Lập");
    if (curComVal && !communes.some(c => c.value === curComVal)) {
      communes.push({ code: curComVal, value: curComVal, label: curComVal });
    }
    const initVillages = getHoPlanVillagesForCommune(curComVal);
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:960px;max-height:92vh;overflow-y:auto;">
          <div class="modal-head">
            <h3>${editId ? ((typeof window.ppShowFunding === "function" && !window.ppShowFunding()) ? (isVi ? "✏️ Sửa Kế hoạch & Rủi ro Hộ cá thể" : "Edit Household Plan") : (isVi ? "✏️ Sửa Kế hoạch, Dự toán & Rủi ro Hộ cá thể" : "Edit Household Plan")) : ((typeof window.ppShowFunding === "function" && !window.ppShowFunding()) ? (isVi ? "+ Thêm Kế hoạch & Rủi ro Hộ cá thể" : "+ Add Household Model Plan") : (isVi ? "+ Thêm Kế hoạch, Dự toán & Rủi ro Hộ cá thể" : "+ Add Household Model Plan"))}</h3>
            <button type="button" class="x-btn" onclick="closeDynModal()">✕</button>
          </div>
          <form onsubmit="submitHoPlanForm(event, ${editId || "null"})">
            <div class="form-grid">
              <div class="full"><label class="fl">${isVi ? "Liên kết Thành viên / Hộ hưởng lợi (Code ID)" : "Linked Member (Smart ID)"}</label>
                <select id="hp-hh-id" onchange="onHoPlanHhChange()">
                  <option value="">${isVi ? "-- Chọn thành viên để liên kết (hoặc nhập mới bên dưới) --" : "-- Select member --"}</option>
                  ${hhOpts}
                </select>
              </div>
              <div><label class="fl">${isVi ? "Loại hình chăn nuôi / Mô hình *" : "Model Type *"}</label>
                <select id="hp-cat" required onchange="if(!${editId ? "true" : "false"})applyHoPlanTemplate(true)">
                  ${baseCats.map(c => `<option value="${esc(c)}" ${p.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
                </select>
              </div>
              <div><label class="fl">${isVi ? "Chu kỳ" : "Cycle"}</label><input id="hp-cycle" value="${esc(p.cycle_label || "Chu kỳ 1 (2026-2029)")}"></div>
              <div><label class="fl">${isVi ? "Phụ nữ hưởng lợi *" : "Beneficiary Woman *"}</label><input id="hp-woman" value="${esc(p.woman_name || "")}" required></div>
              <div><label class="fl">${isVi ? "Chủ hộ" : "Household Head"}</label><input id="hp-head" value="${esc(p.head_name || "")}"></div>
              <div><label class="fl">${isVi ? "Xã" : "Commune"}</label>
                <select id="hp-com" onchange="updateHoPlanVillages(false)">
                  ${communes.map(c => `<option value="${esc(c.value)}" ${curComVal === c.value ? "selected" : ""}>${esc(c.label)}</option>`).join("")}
                </select>
              </div>
              <div><label class="fl">${isVi ? "Thôn" : "Village"}</label>
                <input id="hp-vil" list="hp-vil-list" value="${esc(p.village_name || "")}" placeholder="${isVi ? "Chọn hoặc nhập tên thôn..." : "Select or type village..."}">
                <datalist id="hp-vil-list">
                  ${initVillages.map(v => `<option value="${esc(v)}"></option>`).join("")}
                </datalist>
              </div>
              <div><label class="fl">${isVi ? "Điện thoại" : "Phone"}</label><input id="hp-phone" value="${esc(p.phone || "")}"></div>
              <div><label class="fl">${isVi ? "Nhân khẩu / Lao động" : "Members / Labor"}</label>
                <div style="display:flex;gap:6px;">
                  <input type="number" id="hp-members" value="${p.members_count || 4}" placeholder="Nhân khẩu" style="width:50%;">
                  <input type="number" id="hp-labor" value="${p.labor_count || 2}" placeholder="Lao động" style="width:50%;">
                </div>
              </div>
              <div class="pp-funding-only"><label class="fl">${isVi ? "Ngân sách MCNV hỗ trợ (VNĐ)" : "MCNV Support (VND)"}</label><input type="text" data-money="1" id="hp-mcnv" value="${Number(p.mcnv_support_vnd || 0).toLocaleString("vi-VN")}"></div>
              <div class="pp-funding-only"><label class="fl">${isVi ? "Vốn đối ứng Hộ (VNĐ)" : "Counterpart (VND)"}</label><input type="text" data-money="1" id="hp-cnt" value="${Number(p.counterpart_vnd || 0).toLocaleString("vi-VN")}"></div>
              <div class="full"><label class="fl">${isVi ? "Tên / Ý tưởng mô hình" : "Model Title"}</label><input id="hp-title" value="${esc(p.model_title || "")}" placeholder="VD: Nuôi bò cỏ sinh sản để cải thiện thu nhập"></div>
              <div class="full"><label class="fl">${isVi ? "Lý do lựa chọn mô hình" : "Rationale"}</label><input id="hp-reason" value="${esc(p.reason || "")}"></div>
              <div class="full"><label class="fl">${isVi ? "Mục tiêu & Kết quả kỳ vọng" : "Objective & Expected Income"}</label><textarea id="hp-obj" rows="2">${esc(p.objective || "")}</textarea></div>
              <div><label class="fl">${isVi ? "Thu nhập hiện tại" : "Current Income"}</label><input id="hp-cur-inc" value="${esc(p.current_income || "")}" placeholder="VD: 12.000.000 đ/năm"></div>
              <div><label class="fl">${isVi ? "Tăng thu nhập kỳ vọng" : "Expected Income Increase"}</label><input id="hp-inc" value="${esc(p.expected_income_text || "")}" placeholder="VD: Tăng thêm 35% (~4.500.000 đ/năm)"></div>
            </div>

            <div class="card pp-funding-only" style="margin-top:12px;background:#F8FAFC;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                <b style="color:#1B5E20;">💰 ${isVi ? "Bảng Dự toán Chi phí Đầu tư" : "Investment Budget Table"}</b>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="btn ghost sm" onclick="applyHoPlanTemplate(false)">✨ ${isVi ? "Nạp mẫu theo mô hình" : "Load Model Template"}</button>
                  <button type="button" class="btn sm" onclick="addHoBudgetRow()">+ ${isVi ? "Thêm hạng mục" : "Add Item"}</button>
                </div>
              </div>
              <div id="hp-budget-summary" style="font-size:12px;margin-bottom:6px;color:#334155;"></div>
              <div class="tbl-wrap"><table>
                <thead><tr><th>#</th><th>${isVi ? "Hạng mục *" : "Item *"}</th><th>${isVi ? "ĐVT" : "Unit"}</th><th>${isVi ? "SL" : "Qty"}</th><th>${isVi ? "Đơn giá" : "Price"}</th><th>${isVi ? "Nguồn" : "Source"}</th><th>${isVi ? "Thành tiền (đ)" : "Total"}</th><th></th></tr></thead>
                <tbody id="hp-budget-tbody"></tbody>
              </table></div>
            </div>

            <div class="card" style="margin-top:10px;background:#FFFBEB;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                <b style="color:#B45309;">⚠️ ${isVi ? "Phân tích Rủi ro & Biện pháp Phòng ngừa" : "Risk Analysis & Mitigation"}</b>
                <button type="button" class="btn sm" onclick="addHoRiskRow()">+ ${isVi ? "Thêm rủi ro" : "Add Risk"}</button>
              </div>
              <div class="tbl-wrap"><table>
                <thead><tr><th>#</th><th>${isVi ? "Rủi ro *" : "Risk *"}</th><th>${isVi ? "Mức độ" : "Impact"}</th><th>${isVi ? "Biện pháp xử lý" : "Mitigation"}</th><th></th></tr></thead>
                <tbody id="hp-risk-tbody"></tbody>
              </table></div>
            </div>

            <div class="form-actions">
              <button type="button" class="btn ghost" onclick="closeDynModal()">${esc(t("common_cancel"))}</button>
              <button type="submit" class="btn">${esc(t("common_save"))}</button>
            </div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
    (p.budget_rows || []).forEach(r => addHoBudgetRow(r));
    (p.risk_rows || []).forEach(r => addHoRiskRow(r));
    recalcHoBudgetTotals();
    if (typeof window.initMoneyInputs === "function") window.initMoneyInputs();
  };

  window.submitHoPlanForm = async function (e, editId) {
    e.preventDefault();
    const rawM = typeof window.ppRawMoney === "function" ? window.ppRawMoney : (v => Number(String(v || "").replace(/\D/g, "")) || 0);
    const mcnv = rawM(val("hp-mcnv"));
    const cnt = rawM(val("hp-cnt"));
    const budgetRows = [...document.querySelectorAll("#hp-budget-tbody tr")].map((tr, i) => ({
      stt: tr.querySelector(".hp-b-stt")?.value.trim() || String(i + 1),
      item: tr.querySelector(".hp-b-item")?.value.trim() || "",
      unit: tr.querySelector(".hp-b-unit")?.value.trim() || "",
      qty: tr.querySelector(".hp-b-qty")?.value.trim() || "1",
      price: tr.querySelector(".hp-b-price")?.value.trim() || "",
      source: tr.querySelector(".hp-b-src")?.value || "MCNV",
      total: tr.querySelector(".hp-b-total")?.value.trim() || "0",
    })).filter(r => r.item);
    const riskRows = [...document.querySelectorAll("#hp-risk-tbody tr")].map((tr, i) => ({
      stt: tr.querySelector(".hp-r-stt")?.value.trim() || String(i + 1),
      risk: tr.querySelector(".hp-r-risk")?.value.trim() || "",
      impact: tr.querySelector(".hp-r-impact")?.value || "Trung bình",
      mitigation: tr.querySelector(".hp-r-mit")?.value.trim() || "",
    })).filter(r => r.risk);
    const hhIdVal = Number(val("hp-hh-id") || 0) || null;
    const body = {
      household_id: hhIdVal,
      category: val("hp-cat"),
      cycle_label: val("hp-cycle").trim() || "Chu kỳ 1 (2026-2029)",
      woman_name: val("hp-woman").trim(),
      head_name: val("hp-head").trim(),
      village_name: val("hp-vil").trim(),
      commune_name: val("hp-com"),
      phone: val("hp-phone").trim(),
      members_count: parseInt(val("hp-members"), 10) || 4,
      labor_count: parseInt(val("hp-labor"), 10) || 2,
      current_income: val("hp-cur-inc").trim(),
      mcnv_support_vnd: mcnv,
      counterpart_vnd: cnt,
      total_invest_vnd: mcnv + cnt,
      model_title: val("hp-title").trim() || val("hp-cat"),
      reason: val("hp-reason").trim(),
      objective: val("hp-obj").trim(),
      expected_income_text: val("hp-inc").trim(),
      budget_rows: budgetRows,
      risk_rows: riskRows,
    };
    try {
      if (editId) await api(`/api/ho-plans/${editId}`, { method: "PUT", body });
      else await api("/api/ho-plans", { method: "POST", body });
      closeDynModal();
      toast(t("saved_ok"));
      if (typeof loadHouseholds === "function") await loadHouseholds().catch(() => {});
      if (typeof loadBlocksBar === "function") await loadBlocksBar().catch(() => {});
      if (document.getElementById("v-ho_plans")?.classList.contains("on") || document.getElementById("view-ho_plans")?.classList.contains("on")) {
        await renderHoPlans();
      }
      if (typeof S !== "undefined" && S.profileId && hhIdVal && Number(S.profileId) === Number(hhIdVal) && typeof openProfile === "function") {
        await openProfile(S.profileId);
      }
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
      if (typeof loadHouseholds === "function") await loadHouseholds().catch(() => {});
      if (typeof loadBlocksBar === "function") await loadBlocksBar().catch(() => {});
      await renderHoPlans();
    } catch (err) {
      toast(err.message, true);
    }
  };
})();
