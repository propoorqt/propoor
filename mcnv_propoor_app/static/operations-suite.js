/* ============================================================================
   PRO-POOR Phase 2 Operations Suite
   - Live Market & Weather Widget (Huong Hoa Weather, VCB Rate, EVN, Petrolimex)
   - 5 Specialized Cooperative Teams (THT) with 6 Pillars & Document Vault
   - Individual Household 4-part Logbook + Family Members + Quick Simple Edit
   - Half-day (0.5d) Attendance Logbook
   - Investment Comparison Chart (Project vs Family vs THT)
   - Village Leader Inspection (Household + Livestock / Chăn nuôi)
   - Kindergarten Materials / Raw Ingredients / Tech Support
   ============================================================================ */
"use strict";

(function () {
  const OPS = {
    tab: "tht",
    selectedTeamId: null,
    thtSection: null,
    selectedHhId: null,
    teams: [],
    market: null,
    invChart: null,
  };
  window.OPS = OPS;
  window.setThtSection = function (sec) {
    OPS.thtSection = sec || null;
    renderPropoorOps();
    if (typeof renderSidebar === "function") renderSidebar();
    if (typeof renderBlockTabs === "function") renderBlockTabs();
  };

  const DOC_CATS = [
    "Tập huấn",
    "Phương án sản xuất",
    "Đề án, quy chế tổ hợp tác",
    "Hợp đồng hợp tác",
    "Tài liệu liên quan thành lập tổ hợp tác",
    "Kế hoạch phát triển sản xuất (scan)",
    "Phiếu thẩm định xác minh",
    "Danh sách thành viên tổ hợp tác",
  ];

  function isEn() {
    return typeof getLang === "function" && getLang() === "en";
  }

  function thtName(tm) {
    if (!tm) return "";
    if (!isEn()) return tm.name_vi || "";
    const k = (tm.code || "") + " " + (tm.name_vi || "");
    if (/keo|THT-01/i.test(k)) return "Acacia Seedling Nursery Cooperative";
    if (/lạc|THT-02/i.test(k)) return "Peanut Oil Production Cooperative";
    if (/măng|THT-03/i.test(k)) return "Bamboo Shoot Production Cooperative";
    if (/phân|cà phê|THT-04/i.test(k)) return "Coffee Byproduct Organic Compost Cooperative";
    if (/du lịch|THT-05/i.test(k)) return "Community Ecotourism Cooperative";
    return tm.name_vi || "";
  }

  function thtType(tm) {
    if (!tm) return "";
    if (!isEn()) return tm.team_type || "";
    const k = (tm.code || "") + " " + (tm.team_type || "") + " " + (tm.name_vi || "");
    if (/keo|THT-01/i.test(k)) return "Acacia Seedling";
    if (/lạc|THT-02/i.test(k)) return "Peanut Oil Production";
    if (/măng|THT-03/i.test(k)) return "Bamboo Shoot Production";
    if (/phân|cà phê|THT-04/i.test(k)) return "Organic Compost Production";
    if (/du lịch|THT-05/i.test(k)) return "Community Ecotourism";
    return tm.team_type || "";
  }

  function moneyVal(n) {
    return Number(n || 0).toLocaleString(isEn() ? "en-US" : "vi-VN") + (isEn() ? " VND" : " đ");
  }

  // ---------------------------------------------------------------------------
  // 1. LIVE MARKET & WEATHER BOTTOM TICKER (ON/OFF in Settings)
  // ---------------------------------------------------------------------------
  window.isTickerEnabled = function () {
    try { return localStorage.getItem("pp_ticker_on") !== "0"; } catch (_) { return true; }
  };

  window.toggleBottomTicker = function () {
    const next = !window.isTickerEnabled();
    try { localStorage.setItem("pp_ticker_on", next ? "1" : "0"); } catch (_) {}
    window.renderMarketWidget(false);
    if (typeof renderSettingsMenu === "function") renderSettingsMenu();
    if (typeof renderSidebar === "function") renderSidebar();
    if (typeof toast === "function") toast(next ? "Đã bật dòng thông tin Thời tiết & Giá" : "Đã tắt dòng thông tin đáy màn hình");
  };

  let _tickerTimer = null;
  let _tickerIdx = 0;

  window.renderMarketWidget = async function (force = false) {
    const bar = document.getElementById("pp-bottom-ticker");
    const track = document.getElementById("pp-ticker-track");
    if (!bar || !track) return;
    if (_tickerTimer) { clearInterval(_tickerTimer); _tickerTimer = null; }
    if (!window.isTickerEnabled()) {
      bar.classList.remove("on");
      return;
    }
    try {
      if (!OPS.market || force) {
        OPS.market = await api("/api/ops/market-info" + (force ? "?force=true" : ""));
      }
    } catch (_) {
      return;
    }
    const m = OPS.market;
    if (!m) return;
    const w = m.weather || {};
    const v = m.vcb || {};
    const e = m.electricity || {};
    const f = m.fuel || {};
    const en = isEn();
    const items = en ? [
      `🌤️ Huong Hoa Weather: ${w.temp_c != null ? w.temp_c + "°C" : "—"} (${w.wind_kmh != null ? "Wind " + w.wind_kmh + " km/h" : "Clear"})`,
      `💱 VCB Rate: USD Buy ${esc(v.usd_buy)} / Sell ${esc(v.usd_sell)} VND • EUR ${esc(v.eur_sell)} VND`,
      `⚡ EVN Tariff: T1 ${esc(e.tier1)} • T3 ${esc(e.tier3)} • T6 ${esc(e.tier6)}`,
      `⛽ Petrolimex V2: RON95 ${esc(f.ron95)} • E5 ${esc(f.e5)} • DO ${esc(f.do)}`,
    ] : [
      `🌤️ Thời tiết Hướng Hóa: ${w.temp_c != null ? w.temp_c + "°C" : "—"} (${esc(w.desc || "")}${w.wind_kmh != null ? " • Gió " + w.wind_kmh + " km/h" : ""})`,
      `💱 Tỷ giá VCB: USD Mua ${esc(v.usd_buy)} / Bán ${esc(v.usd_sell)} đ • EUR ${esc(v.eur_sell)} đ`,
      `⚡ Giá điện EVN: B1 ${esc(e.tier1)} • B3 ${esc(e.tier3)} • B6 ${esc(e.tier6)}`,
      `⛽ Petrolimex V2: RON95 ${esc(f.ron95)} • E5 ${esc(f.e5)} • DO ${esc(f.do)}`,
    ];
    const showOne = () => {
      track.innerHTML = items[_tickerIdx % items.length];
      track.title = track.textContent || "";
    };
    showOne();
    track.onclick = () => {
      _tickerIdx = (_tickerIdx + 1) % items.length;
      showOne();
    };
    _tickerTimer = setInterval(() => {
      _tickerIdx = (_tickerIdx + 1) % items.length;
      showOne();
    }, 4000);
    bar.classList.add("on");
  };

  // ---------------------------------------------------------------------------
  // 2. PLAN DETAIL NAVIGATION DRAWER
  // ---------------------------------------------------------------------------
  window.openPlanDetailModal = function (actId) {
    const acts = (typeof PP !== "undefined" && Array.isArray(PP.activities)) ? PP.activities : [];
    const a = acts.find(x => x.id === actId);
    if (!a) return;
    const al = typeof ppComputeActivityAlert === "function" ? ppComputeActivityAlert(a) : { label: "", cls: "" };
    const disbPct = a.budget_planned > 0 ? Math.round((a.budget_actual || 0) * 100 / a.budget_planned) : 0;
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)closeDynModal()">
        <div class="modal-box" style="max-width:680px;max-height:90vh;overflow-y:auto;">
          <div class="modal-head">
            <h3>📅 Chi tiết Kế hoạch: ${esc(a.code)}</h3>
            <button class="x-btn" onclick="closeDynModal()">✕</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;font-size:14px;">
            <div style="font-size:17px;font-weight:800;color:#1B5E20;">${esc(a.title_vi)}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <span class="badge">${esc(a.target_group_code)}</span>
              <span class="badge">${esc(a.commune_code)} ${a.village_code ? `(${esc(a.village_code)})` : ""}</span>
              ${al.label ? `<span class="pp-alt-badge ${al.cls}">${esc(al.label)}</span>` : ""}
            </div>
            <div class="card" style="background:#F8FAFC;padding:10px 12px;">
              <div><b>Thời gian thực hiện:</b> ${esc(a.start_date)} → ${esc(a.end_date)}</div>
              <div><b>Địa điểm chi tiết:</b> ${esc(a.location_detail || "Theo địa bàn 2 xã")}</div>
              <div><b>Nhân sự tham gia:</b> ${esc(a.participants || "Cán bộ dự án, Trưởng thôn, Hộ dân")}</div>
              <div><b>Chỉ số áp dụng:</b> <code>${esc((typeof window.ppSanitizeIndicatorCodes === "function" ? window.ppSanitizeIndicatorCodes(a.indicator_codes) : a.indicator_codes) || "—")}</code></div>
            </div>
            <div class="card pp-funding-only" style="background:#F0FDF4;padding:10px 12px;border-color:#C6D6CC;">
              <div><b>Ngân sách dự toán (${esc(a.budget_source)}):</b> <b style="color:#107C41;">${moneyVal(a.budget_planned)}</b></div>
              <div><b>Thực chi / Giải ngân:</b> <b>${moneyVal(a.budget_actual)}</b> (${disbPct}%)</div>
            </div>
            ${(() => { const cleanNotes = typeof window.ppSanitizeFundingText === "function" ? window.ppSanitizeFundingText(a.notes) : a.notes; return cleanNotes ? `<div><b>Nội dung chi tiết / Đầu mục:</b><div style="margin-top:4px;white-space:pre-wrap;">${esc(cleanNotes)}</div></div>` : ""; })()}
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">Đóng</button>
            ${can("edit") ? `<button type="button" class="btn" onclick="closeDynModal();openActivityForm(${a.id})">✏️ Cập nhật tiến độ / sửa</button>` : ""}
          </div>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };

  // ---------------------------------------------------------------------------
  // 3. MAIN OPERATIONS HUB (#v-propoor_ops)
  // ---------------------------------------------------------------------------
  window.setOpsTab = function (tab) {
    OPS.tab = tab;
    renderPropoorOps();
  };

  // ---------------------------------------------------------------------------
  // 2B. THT PORTAL DOCKS (Home-style cards for Cooperative Teams)
  // ---------------------------------------------------------------------------
  function thtCoverFor(tm, idx) {
    if (tm && tm.photo_url) return tm.photo_url;
    const key = ((tm && tm.code) || "") + " " + ((tm && tm.name_vi) || "");
    if (/keo|THT-01/i.test(key)) return "/static/images/tht/tht1_keo.jpg";
    if (/lạc|THT-02/i.test(key)) return "/static/images/tht/tht2_daulac.jpg";
    if (/măng|THT-03/i.test(key)) return "/static/images/tht/tht3_mang.jpg";
    if (/phân|cà phê|THT-04/i.test(key)) return "/static/images/tht/tht4_phanbon.jpg";
    if (/du lịch|THT-05/i.test(key)) return "/static/images/tht/tht5_dulich.jpg";
    const list = [
      "/static/images/tht/tht1_keo.jpg",
      "/static/images/tht/tht2_daulac.jpg",
      "/static/images/tht/tht3_mang.jpg",
      "/static/images/tht/tht4_phanbon.jpg",
      "/static/images/tht/tht5_dulich.jpg",
    ];
    return list[Math.max(0, idx || 0) % list.length];
  }

  window.renderThtPortal = async function () {
    OPS.singleTeamMode = false;
    if (typeof renderSidebar === "function") renderSidebar();
    const host = document.getElementById("v-tht_portal");
    if (!host) return;
    host.innerHTML = `<div class="empty">Đang tải danh sách Tổ hợp tác...</div>`;
    const [tRes, finRes, attRes] = await Promise.all([
      api("/api/ops/tht-teams"),
      api("/api/ops/finances?scope_type=THT").catch(() => ({ items: [] })),
      api("/api/ops/attendance").catch(() => ({ items: [] })),
    ]);
    OPS.teams = tRes.teams || [];
    const finItems = finRes.items || [];
    const attItems = attRes.items || [];
    const en = isEn();
    const hhsAll = (typeof S !== "undefined" && Array.isArray(S.hh)) ? S.hh : [];
    const thtHhs = hhsAll.filter(h => h.target_group_code === "THT");
    const cards = OPS.teams.map((tm, idx) => {
      let memberIds = tm.member_households || [];
      let linkedHhs = hhsAll.filter(h => memberIds.includes(h.id));
      if (!linkedHhs.length && /keo|THT-01/i.test((tm.code || "") + " " + (tm.name_vi || ""))) {
        linkedHhs = thtHhs;
      }
      const hhCnt = (tm.household_count != null) ? tm.household_count : linkedHhs.length;
      const hhBudget = linkedHhs.reduce((s, h) => s + (Number(h.budget_approved) || 0), 0);
      const totFin = finItems.filter(x => x.team_id === tm.id).reduce((s, x) => s + (x.amount_vnd || 0), 0) + hhBudget;
      const totDays = Math.round(attItems.filter(x => x.team_id === tm.id).reduce((s, x) => s + (Number(x.work_days) || 0.5), 0) * 100) / 100;
      const cover = thtCoverFor(tm, idx);
      const showFundCard = typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true;
      return `
        <div class="pp-portal-card" role="button" tabindex="0" onclick="OPS.selectedTeamId=${tm.id};OPS.singleTeamMode=true;OPS.thtSection=null;OPS.tab='tht';go('dashboard');">
          <div class="pp-portal-cover">
            <img src="${esc(cover)}" alt="${esc(tm.code)}" loading="lazy">
          </div>
          <div class="pp-portal-body">
            <div class="pp-portal-title">${esc(thtName(tm))}</div>
            <div class="pp-portal-stats">
              <div><b>${hhCnt}</b><span>${en ? "Members" : "Hộ tham gia"}</span></div>
              <div><b>${tm.can_view_private === false ? (en ? "Private" : "Nội bộ") : (showFundCard && totFin > 0 ? Math.round(totFin / 1e6) + "M" : totDays + (en ? "d" : "c"))}</b><span>${tm.can_view_private === false ? (en ? "Team Only" : "Riêng tư tổ") : (showFundCard && totFin > 0 ? (en ? "Finance (VND)" : "Tài chính (VNĐ)") : (en ? "Workdays" : "Ngày công"))}</span></div>
            </div>
          </div>
        </div>`;
    }).join("");

    host.innerHTML = `
      <div class="pp-portal-bg" style="min-height:calc(100vh - 150px);border-radius:6px;">
        <div class="pp-portal-grid pp-cols-${Math.min(5, Math.max(1, OPS.teams.length))}">${cards}</div>
      </div>
    `;
  };

  window.renderPropoorOps = async function () {
    const host = document.getElementById("v-propoor_ops");
    if (!host) return;
    host.innerHTML = `<div class="empty">Đang tải dữ liệu...</div>`;

    if (OPS.singleTeamMode && OPS.tab === "tht") {
      host.innerHTML = `<div id="ops-tab-body"></div>`;
      await renderOpsTht();
      return;
    }

    const en = isEn();
    const activeBlk = (typeof PP !== "undefined" && PP.activeBlock) ? PP.activeBlock : "ALL";
    if (activeBlk === "MN" && OPS.tab === "mn_ops") {
      host.innerHTML = `
        <div class="page-head pp-one-row" style="flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="btn ghost sm pp-mob-btn" onclick="go('mn_portal')" title="${en ? "Switch school" : "Chọn trường khác"}"><span aria-hidden="true">←</span><span class="mob-lbl">${en ? "2 Schools" : "2 Trường"}</span></button>
            <h2 style="margin:0;font-size:18px;">📦 ${en ? "Kindergarten Supplies, Ingredients & Tech Support" : "Vật tư, Nguyên liệu & Hỗ trợ Kỹ thuật Mầm non"}</h2>
          </div>
          <div class="pp-head-actions">
            <button type="button" class="btn ghost sm pp-mob-btn" onclick="openMoneyCalculator(null)" title="${en ? "Calculator" : "Máy tính"}"><span aria-hidden="true">🧮</span><span class="mob-lbl">${en ? "Calculator" : "Máy tính"}</span></button>
          </div>
        </div>
        <div id="ops-tab-body"></div>
      `;
      await renderOpsMnExtras();
      return;
    }

    if (activeBlk === "HO" && OPS.tab === "chk") {
      host.innerHTML = `
        <div class="page-head pp-one-row" style="flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <h2 style="margin:0;font-size:18px;">🏡 ${en ? "Village Leader Field Checks — Individual Households" : "Kiểm tra của Trưởng thôn — Hộ cá thể"}</h2>
        </div>
        <div id="ops-tab-body"></div>
      `;
      await renderOpsLeaderChecks();
      return;
    }
    const tCnt = Array.isArray(OPS.teams) && OPS.teams.length
      ? OPS.teams.length
      : (((typeof PP !== "undefined" && Array.isArray(PP.blocks)) ? (PP.blocks.find(b => b.code === "THT")?.entity_count || 0) : 0));
    const tabs = en ? [
      ["tht", tCnt ? `🏢 Cooperatives (${tCnt} Teams)` : "🏢 Cooperatives"],
      ["ho", "👨‍👩‍👧 Individual HH & Members"],
      ["att", "⏱️ Attendance"],
      ["chk", "🏡 Village Leader Check"],
      ["mn_ops", "🍼 Kindergarten (Supplies/Tech)"],
      ["plan3y", "📅 3-Year Plan & Disbursement"],
    ] : [
      ["tht", tCnt ? `🏢 Tổ hợp tác (${tCnt} Tổ)` : "🏢 Tổ hợp tác"],
      ["ho", "👨‍👩‍👧 Hộ cá thể & Thành viên"],
      ["att", "⏱️ Chấm công & Tham gia"],
      ["chk", "🏡 Kiểm tra Trưởng thôn"],
      ["mn_ops", "🍼 Mầm non (Vật tư/NL/KT)"],
      ["plan3y", (typeof window.ppShowFunding === "function" && !window.ppShowFunding()) ? "📅 Kế hoạch 3 năm" : "📅 Kế hoạch 3 năm & Giải ngân"],
    ];

    const navHtml = `
      <div class="page-head pp-one-row" style="flex-wrap:wrap;gap:8px;">
        <h2>📒 ${en ? "Cooperative Operations, Finance & Documents" : "Sổ tay Vận hành, Tài chính, Chấm công & Tài liệu"}</h2>
        <div class="pp-head-actions">
          <button type="button" class="btn ghost sm pp-mob-btn" onclick="openMoneyCalculator(null)" title="${en ? "Calculator" : "Máy tính cầm tay"}"><span aria-hidden="true">🧮</span><span class="mob-lbl">${en ? "Calculator" : "Máy tính cầm tay"}</span></button>
        </div>
      </div>
      <div class="pp-mob-scroll-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
        ${tabs.map(([id, lbl]) => `<button type="button" class="pp-tab-btn${OPS.tab === id ? " active" : ""}" onclick="setOpsTab('${id}')">${lbl}</button>`).join("")}
      </div>
      <div id="ops-tab-body"></div>
    `;
    host.innerHTML = navHtml;

    if (OPS.tab === "tht") await renderOpsTht();
    else if (OPS.tab === "ho") await renderOpsHo();
    else if (OPS.tab === "att") await renderOpsAttendance();
    else if (OPS.tab === "chk") await renderOpsLeaderChecks();
    else if (OPS.tab === "mn_ops") await renderOpsMnExtras();
    else if (OPS.tab === "plan3y") await renderOpsPlan3Y();
  };

  // --- TAB 1: 5 THT TEAMS — LEFT INFO PANEL + RIGHT 6 STACKED ROWS ---
  async function renderOpsTht() {
    const body = document.getElementById("ops-tab-body");
    if (!body) return;
    const tRes = await api("/api/ops/tht-teams");
    OPS.teams = tRes.teams || [];
    if (!OPS.selectedTeamId && OPS.teams.length) OPS.selectedTeamId = OPS.teams[0].id;
    if (typeof renderSidebar === "function") renderSidebar();
    const team = OPS.teams.find(x => x.id === OPS.selectedTeamId) || OPS.teams[0];
    if (!team) { body.innerHTML = `<div class="card">Chưa có Tổ hợp tác</div>`; return; }

    const [finRes, attRes, prodRes, docRes, actRes] = await Promise.all([
      api(`/api/ops/finances?scope_type=THT&team_id=${team.id}`),
      api(`/api/ops/attendance?team_id=${team.id}`),
      api(`/api/ops/production?scope_type=THT&team_id=${team.id}`),
      api(`/api/ops/documents?scope_type=THT&team_id=${team.id}`),
      api("/api/propoor/activities").catch(() => ({ activities: [] })),
    ]);

    const hhs = (typeof S !== "undefined" && Array.isArray(S.hh)) ? S.hh : [];
    let memberHhs = hhs.filter(h => (team.member_households || []).includes(h.id));
    if (!memberHhs.length && /keo|THT-01/i.test((team.code || "") + " " + (team.name_vi || ""))) {
      memberHhs = hhs.filter(h => h.target_group_code === "THT");
    }
    const memberBudgetApproved = memberHhs.reduce((s, h) => s + (Number(h.budget_approved) || 0), 0);
    const memLists = await Promise.all(
      memberHhs.map(h => api(`/api/ops/members?household_id=${h.id}`).catch(() => ({ members: [] })))
    );
    const contractMembers = memLists.flatMap(r => r.members || []);
    const parseContrib = (txt) => {
      const m = String(txt || "").match(/Tiền mặt:\s*([\d\.]+)\s*đ/i) || String(txt || "").match(/([\d\.]+)\s*đ/);
      return m ? Number(m[1].replace(/\./g, "")) : 0;
    };
    const parseAssetNote = (txt) => {
      return /quyền\s*SD\s*đất|đất đai/i.test(String(txt || "")) ? "Quyền SD đất 1.000 m² (10/2026–12/2028)" : "Lao động";
    };
    const parseCccd = (txt) => {
      const m = String(txt || "").match(/CCCD:\s*([0-9]+)/i);
      return m ? m[1] : "";
    };
    const parseDob = (txt) => {
      const m = String(txt || "").match(/(\d{1,2}\/\d{1,2}\/\d{4})/);
      return m ? m[1] : "";
    };
    const fs = finRes.summary || { total_in: 0, total_out: 0, balance: 0, by_source: {} };
    const hhMatches = contractMembers.map((m, i) => {
      const mt = String(m.relation || "").match(/(Hộ\s*\d+)/i);
      return mt ? mt[1] : `mem_${m.id || i}`;
    });
    const hhGroupCount = contractMembers.length ? new Set(hhMatches).size : memberHhs.length;
    const isMultiPerHh = contractMembers.some(m => /(Hộ\s*\d+)/i.test(String(m.relation || "")));
    const totalMemberContrib = contractMembers.reduce((s, m) => s + parseContrib(m.role_in_model), 0);
    OPS._thtContext = {
      team, contractMembers, memberHhs, hhGroupCount, isMultiPerHh, finItems: finRes.items || [], attItems: attRes.items || [],
      totalMemberContrib, fs,
    };
    const prodItems = (prodRes.items || []).filter(x => x.log_kind !== "fixed_asset");
    const assetItems = (prodRes.items || []).filter(x => x.log_kind === "fixed_asset");
    const thtActs = (actRes.activities || []).filter(a => {
      if (a.target_group_code !== "THT" && a.target_group_code !== "ALL") return false;
      if (memberHhs.length > 0 || /keo|THT-01/i.test((team.code || "") + " " + (team.name_vi || ""))) {
        return true;
      }
      const key = (team.name_vi || "").toLowerCase();
      return key && ((a.title_vi || "").toLowerCase().includes(key) || (a.location || "").toLowerCase().includes(key));
    });
    const tIdx = OPS.teams.findIndex(x => x.id === team.id);
    const coverUrl = thtCoverFor(team, tIdx);
    const pdfDoc = (docRes.documents || []).find(d => (d.file_url || "").toLowerCase().endsWith(".pdf"));

    const en = isEn();
    const showFundOps = typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true;
    if (!showFundOps && OPS.thtSection === "fin") OPS.thtSection = null;
    const bySrc = fs.by_source || {};
    const hasChartData = ((bySrc.project || 0) + (bySrc.family || 0) + (bySrc.tht || 0)) > 0;
    const attSum = attRes.summary || {};
    const secMenus = (en ? [
      { id: "staff", icon: "👥", title: "1. Members", sub: `${contractMembers.length} members (${hhGroupCount} HH)` },
      { id: "att", icon: "⏱️", title: "2. Attendance", sub: `${attSum.total_hours || 0}h (${attSum.total_days || 0}d)` },
      { id: "prod", icon: "🌱", title: "3. Production", sub: `${prodItems.length} logs` },
      { id: "fin", icon: "💰", title: "4. Finance", sub: `Bal: ${moneyVal(fs.balance)}` },
      { id: "plan", icon: "📅", title: "5. Workplan", sub: `${thtActs.length} activities` },
      { id: "asset", icon: "🚜", title: "6. Assets", sub: `${assetItems.length} items` },
      { id: "doc", icon: "📁", title: "7. Documents", sub: `${(docRes.documents || []).length} files` },
    ] : [
      { id: "staff", icon: "👥", title: "1. Nhân sự", sub: `${contractMembers.length} thành viên (${hhGroupCount} hộ)` },
      { id: "att", icon: "⏱️", title: "2. Chấm công", sub: `${attSum.total_hours || 0} giờ (${attSum.total_days || 0} công)` },
      { id: "prod", icon: "🌱", title: "3. Nhật ký SX", sub: `${prodItems.length} bản ghi` },
      { id: "fin", icon: "💰", title: "4. Tài chính", sub: `Tồn: ${moneyVal(fs.balance)}` },
      { id: "plan", icon: "📅", title: "5. Kế hoạch", sub: `${thtActs.length} hoạt động` },
      { id: "asset", icon: "🚜", title: "6. Tài sản", sub: `${assetItems.length} tài sản` },
      { id: "doc", icon: "📁", title: "7. Tài liệu", sub: `${(docRes.documents || []).length} hồ sơ` },
    ]).filter(m => showFundOps || m.id !== "fin");

    const secHeaderNav = OPS.thtSection ? `
      <div class="card pp-tht-secnav" style="padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn ghost sm" onclick="setThtSection(null)">← ${en ? "7 Cooperative Sections" : "7 mục Tổ hợp tác"}</button>
        <div class="pp-tht-secnav-pills">
          ${secMenus.map(m => `<button type="button" class="pp-tab-btn${OPS.thtSection === m.id ? " active" : ""}" onclick="setThtSection('${m.id}')">${m.icon} ${esc(m.title)}</button>`).join("")}
        </div>
      </div>` : "";

    const secMenuGrid = !OPS.thtSection ? `
      <div class="pp-tht-menugrid">
        ${secMenus.map(m => `
          <div class="card pp-tht-menucard" role="button" tabindex="0" onclick="setThtSection('${m.id}')">
            <div class="pp-tht-menuico">${m.icon}</div>
            <div style="min-width:0;">
              <div class="pp-tht-menutitle">${esc(m.title)}</div>
              <div class="pp-tht-menusub">${esc(m.sub)}</div>
            </div>
          </div>`).join("")}
      </div>` : "";

    const secAttHtml = OPS.thtSection === "att" ? `
          <!-- 2. CHẤM CÔNG & THAM GIA -->
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <h3 style="margin:0;color:#1B5E20;">⏱️ ${en ? "Flexible Attendance & Participation" : "2. Chấm công Linh hoạt & Quản lý Tham gia"}</h3>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openBatchAttendanceModal(${team.id})">⚡ ${en ? "Quick Check-in" : "Chấm công nhanh"}</button>
                <button type="button" class="btn ghost sm" onclick="openAttendanceModal(${team.id})">+ ${en ? "Add Attendance" : "Chấm công lẻ"}</button>` : ""}
              </div>
            </div>
            ${(() => {
              const asm = attRes.summary || {};
              const bm = attRes.by_member || [];
              window._opsAttCache = Object.fromEntries((attRes.items || []).map(x => [x.id, x]));
              return `
                <div class="kpi-grid" style="margin:8px 0;">
                  <div class="kpi"><div class="kpi-val" style="color:#107C41;">${asm.total_hours || 0}h</div><div class="kpi-lbl">Giờ công đóng góp</div></div>
                  <div class="kpi"><div class="kpi-val">${asm.total_days || 0} công</div><div class="kpi-lbl">Quy đổi (8h/công)</div></div>
                  <div class="kpi"><div class="kpi-val">${asm.present_count || 0}/${asm.late_count || 0}/${asm.absent_count || 0}</div><div class="kpi-lbl">Đủ / Muộn / Vắng</div></div>
                  <div class="kpi"><div class="kpi-val" style="color:#B45309;">${asm.total_deducted_hours || 0}h</div><div class="kpi-lbl">Giờ trừ muộn</div></div>
                </div>
                ${bm.length ? `<div style="margin-bottom:10px;">
                  <b style="color:#1B5E20;font-size:13px;display:block;margin-bottom:4px;">📊 Tổng hợp Công &amp; Tham gia theo Thành viên</b>
                  <div class="tbl-wrap"><table class="pp-mob-cards">
                    <thead><tr><th>Nhân sự</th><th class="num">Số buổi</th><th class="num">Có mặt</th><th class="num">Muộn</th><th class="num">Vắng</th><th class="num">Tham gia</th><th class="num">Giờ thực tế</th><th class="num">Trừ muộn</th><th class="num">Ngày công (8h)</th></tr></thead>
                    <tbody>
                      ${bm.map(m => `<tr>
                        <td><b>${esc(m.member_name)}</b></td>
                        <td class="num" data-lbl="Số buổi">${m.sessions_count}</td>
                        <td class="num" data-lbl="Có mặt" style="color:#107C41;">${m.present_count}</td>
                        <td class="num" data-lbl="Đến muộn" style="color:#B45309;">${m.late_count}</td>
                        <td class="num" data-lbl="Vắng" style="color:#DC2626;">${m.absent_count}</td>
                        <td class="num" data-lbl="Tỷ lệ tham gia"><b>${m.participation_rate}%</b></td>
                        <td class="num" data-lbl="Giờ thực tế"><b>${m.total_hours} h</b></td>
                        <td class="num" data-lbl="Trừ muộn">${m.total_deducted_hours ? `-${m.total_deducted_hours} h` : "0"}</td>
                        <td class="num" data-lbl="Ngày công"><b style="color:#107C41;">${m.total_days}</b></td>
                      </tr>`).join("")}
                    </tbody>
                  </table></div>
                </div>` : ""}`;
            })()}
            ${attRes.restricted ? `<div class="notice" style="margin-bottom:10px;">🔒 Thông tin công cán chi tiết chỉ hiển thị cho thành viên của Tổ hợp tác này và Ban Quản lý dự án.</div>` : ""}
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              <select id="tht-att-mem" onchange="filterThtSubTable('tht-att-tbody', {mem:this.value, st:val('tht-att-st')})">
                <option value="">Tất cả nhân sự</option>
                ${[...new Set((attRes.items || []).map(a => a.member_name))].map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("")}
              </select>
              <select id="tht-att-st" onchange="filterThtSubTable('tht-att-tbody', {mem:val('tht-att-mem'), st:this.value})">
                <option value="">Tất cả trạng thái</option>
                <option value="Có mặt">Có mặt</option>
                <option value="Đến muộn">Đến muộn</option>
                <option value="Vắng mặt">Vắng mặt</option>
              </select>
            </div>
            <div class="tbl-wrap"><table class="pp-mob-cards">
              <thead><tr><th>Nhân sự</th><th>Ngày</th><th>Buổi</th><th>Trạng thái</th><th class="num">Thực tế (Công)</th><th>Công việc</th><th class="num">Tiền công</th><th></th></tr></thead>
              <tbody id="tht-att-tbody">
                ${(attRes.items || []).map(a => {
                  const stCls = a.attendance_status === "Vắng mặt" ? "bad" : (a.attendance_status === "Đến muộn" || a.deducted_hours > 0 ? "warn" : "ok");
                  const stTxt = a.deducted_hours > 0 && a.attendance_status !== "Vắng mặt" ? `${a.attendance_status} (-${a.deducted_hours}h)` : (a.attendance_status || "Có mặt");
                  return `<tr data-mem="${esc(a.member_name)}" data-st="${esc(a.attendance_status || "Có mặt")}">
                    <td><b>${esc(a.member_name)}</b></td>
                    <td data-lbl="Ngày">${esc(a.work_date)}</td>
                    <td data-lbl="Buổi"><span class="badge ${a.session === "Sáng" ? "ok" : "warn"}">${esc(a.session)}</span></td>
                    <td data-lbl="Trạng thái"><span class="badge ${stCls}">${esc(stTxt)}</span></td>
                    <td class="num" data-lbl="Thời lượng"><b>${a.actual_hours ?? 4}h</b> <span class="muted">(${a.work_days ?? 0.5} công)</span></td>
                    <td data-lbl="Công việc">${esc(a.task_note || "—")}</td>
                    <td class="num" data-lbl="Tiền công">${moneyVal(a.wage_vnd)}</td>
                    <td class="pp-mob-act" style="white-space:nowrap;">
                      ${can("edit", "create") ? `<button class="btn ghost sm" onclick="openAttendanceModal(${team.id}, window._opsAttCache[${a.id}])">✏️ Sửa</button>` : ""}
                      ${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/attendance/${a.id}')">🗑️</button>` : ""}
                    </td>
                  </tr>`;
                }).join("") || `<tr><td colspan="8" class="empty">Chưa có dữ liệu chấm công cho tổ này</td></tr>`}
              </tbody>
            </table></div>
          </div>` : "";

    const secStaffHtml = OPS.thtSection === "staff" ? `
          <!-- 1. DANH SÁCH NHÂN SỰ -->
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <h3 style="margin:0;color:#1B5E20;">1. ${showFundOps ? (en ? "Members & Capital" : "Danh sách Nhân sự & Vốn góp") : (en ? "Members" : "Danh sách Nhân sự")} (${contractMembers.length} ${en ? "members" : "thành viên"} • ${hhGroupCount} ${en ? (isMultiPerHh ? "HH (2/family)" : "HH (1/family)") : (isMultiPerHh ? "hộ, 2 người/hộ" : "hộ, 1 người/hộ")})</h3>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn ghost sm" onclick="setThtSection('att')">⏱️ ${en ? "Open Attendance" : "Mở Chấm công & Tham gia"}</button>
                <button type="button" class="btn ghost sm pp-funding-only" onclick="setThtSection('fin')">💰 ${en ? "Open Financial Ledger" : "Xem Nhật ký Tài chính"}</button>
                ${can("edit", "create") ? `<button type="button" class="btn ghost sm" onclick="openTeamEditModal(${team.id})">+ ${en ? "Select Households" : "Chọn hộ tham gia"}</button>` : ""}
              </div>
            </div>
            ${memberHhs.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">${memberHhs.map(h => `<span class="badge">${esc(h.smart_id)} — ${esc(h.head_name)}</span>`).join("")}</div>` : ""}
            ${contractMembers.length ? `
              <div style="font-weight:700;color:#1B5E20;margin-bottom:6px;font-size:13px;">📋 ${showFundOps ? (en ? "Click any member to view KPI, capital contribution & activities" : "Bảng Nhân sự & Ngân sách đóng góp (Bấm vào từng người để xem chi tiết & KPI)") : (en ? "Click any member to view profile & activities" : "Bảng Nhân sự Tổ hợp tác (Bấm vào từng người để xem chi tiết)")}</div>
              <table style="margin-bottom:14px;">
                <thead><tr><th>#</th><th>${en ? "Full Name" : "Họ và tên"}</th><th>${en ? "Birth" : "Ngày sinh"}</th><th>${en ? "Gender" : "Giới tính"}</th><th>${en ? "Position / Household" : "Chức danh / Hộ"}</th><th class="num pp-funding-only">${en ? "Cash Contrib (VND)" : "Tiền mặt góp (VNĐ)"}</th><th>${en ? "In-kind / Labor" : "Hiện vật / Lao động"}</th><th class="num pp-funding-only">%</th><th></th></tr></thead>
                <tbody>
                  ${contractMembers.map((m, idx) => {
                    const contrib = parseContrib(m.role_in_model);
                    const pct = totalMemberContrib > 0 ? Math.round(contrib * 1000 / totalMemberContrib) / 10 : 0;
                    const dob = parseDob(m.role_in_model) || (m.birth_year || "");
                    const inKind = parseAssetNote(m.role_in_model);
                    return `<tr class="clickable" data-search="${esc([parseCccd(m.role_in_model), m.role_in_model].filter(Boolean).join(" "))}" onclick="openThtMemberModal(${idx})" title="${en ? "View member details" : "Xem chi tiết nhân sự"}">
                      <td>${idx + 1}</td>
                      <td><b style="color:#1B5E20;text-decoration:underline;">${esc(m.full_name)}</b></td>
                      <td>${esc(dob)}</td>
                      <td>${esc(m.gender || "")}</td>
                      <td><span class="badge ${m.relation && !/^Thành viên/i.test(m.relation) ? "ok" : ""}">${esc(m.relation)}</span></td>
                      <td class="num pp-funding-only"><b style="color:#107C41;">${moneyVal(contrib)}</b></td>
                      <td style="font-size:12px;">${esc(inKind)}</td>
                      <td class="num pp-funding-only">${pct}%</td>
                      <td><button type="button" class="btn ghost sm" onclick="event.stopPropagation();openThtMemberModal(${idx})">🔍 ${en ? "Detail" : "Chi tiết"}</button></td>
                    </tr>`;
                  }).join("")}
                </tbody>
              </table>` : ""}
          </div>` : "";

    const secProdHtml = OPS.thtSection === "prod" ? `
          <!-- 2. NHẬT KÝ SẢN XUẤT -->
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <h3 style="margin:0;color:#1B5E20;">2. Nhật ký Sản xuất & Sổ Vật tư (${prodItems.length})</h3>
              ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openProdModal('THT', null, ${team.id})">+ Ghi nhật ký SX / Vật tư</button>` : ""}
            </div>
            <table>
              <thead><tr><th>Ngày</th><th>Phân loại</th><th>Nội dung / Vật tư</th><th class="num">SL</th><th>ĐVT</th><th class="num">Giá trị</th><th></th></tr></thead>
              <tbody>
                ${prodItems.map(x => `<tr>
                  <td>${esc(x.log_date)}</td>
                  <td><span class="badge">${x.log_kind === "nursery_supply" ? "Vật tư vườn ươm" : "Nhật ký SX"}</span></td>
                  <td><b>${esc(x.item_name)}</b><div class="muted" style="font-size:11.5px">${esc(x.notes)}</div></td>
                  <td class="num">${x.quantity}</td><td>${esc(x.unit)}</td><td class="num">${moneyVal(x.value_vnd)}</td>
                  <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/production/${x.id}')">🗑️</button>` : ""}</td>
                </tr>`).join("") || `<tr><td colspan="7" class="empty">Chưa có nhật ký sản xuất</td></tr>`}
              </tbody>
            </table>
          </div>` : "";

    const secFinHtml = OPS.thtSection === "fin" ? `
          <!-- 3. NHẬT KÝ TÀI CHÍNH -->
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <h3 style="margin:0;color:#1B5E20;">3. Nhật ký Tài chính — Thu: ${moneyVal(fs.total_in)} | Chi: ${moneyVal(fs.total_out)}</h3>
              ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openFinModal('THT', null, ${team.id})">+ Ghi thu/chi</button>` : ""}
            </div>
            ${finRes.restricted ? `<div class="notice" style="margin-bottom:10px;">🔒 Sổ Nhật ký Tài chính chi tiết chỉ hiển thị cho thành viên của Tổ hợp tác này và Ban Quản lý dự án.</div>` : ""}
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              <select id="tht-fin-dir" onchange="filterThtSubTable('tht-fin-tbody', {dir:this.value, src:val('tht-fin-src')})">
                <option value="">Tất cả Thu / Chi</option>
                <option value="in">🟢 Thu</option>
                <option value="out">🔴 Chi</option>
              </select>
              <select id="tht-fin-src" onchange="filterThtSubTable('tht-fin-tbody', {dir:val('tht-fin-dir'), src:this.value})">
                <option value="">Tất cả nguồn vốn</option>
                <option value="project">Dự án MCNV</option>
                <option value="family">Gia đình</option>
                <option value="tht">Quỹ THT</option>
              </select>
            </div>
            ${hasChartData ? `<div style="max-width:460px;margin-bottom:10px;"><canvas id="ops-inv-chart" height="140"></canvas></div>` : `<div class="muted" style="font-size:12.5px;margin-bottom:10px;">Chưa có số liệu biểu đồ đầu tư theo nguồn vốn.</div>`}
            <table>
              <thead><tr><th>Ngày</th><th>Loại</th><th>Nguồn vốn</th><th>Hạng mục</th><th class="num">Số tiền</th><th>Ghi chú</th><th></th></tr></thead>
              <tbody id="tht-fin-tbody">
                ${(finRes.items || []).map(x => `<tr data-dir="${esc(x.direction)}" data-src="${esc(x.source_type)}">
                  <td>${esc(x.entry_date)}</td>
                  <td>${x.direction === "in" ? "🟢 Thu" : "🔴 Chi"}</td>
                  <td>${x.source_type === "project" ? "Dự án MCNV" : x.source_type === "family" ? "Gia đình" : "Quỹ THT"}</td>
                  <td>${esc(x.category)}</td>
                  <td class="num"><b>${moneyVal(x.amount_vnd)}</b></td>
                  <td>${esc(x.note)}</td>
                  <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/finances/${x.id}')">🗑️</button>` : ""}</td>
                </tr>`).join("") || `<tr><td colspan="7" class="empty">Chưa có giao dịch tài chính</td></tr>`}
              </tbody>
            </table>
          </div>` : "";

    const secPlanHtml = OPS.thtSection === "plan" ? `
          <!-- 4. KẾ HOẠCH TIẾN ĐỘ -->
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <h3 style="margin:0;color:#1B5E20;">4. Kế hoạch Tiến độ (${thtActs.length})</h3>
              <button type="button" class="btn ghost sm" onclick="go('propoor_plan')">Mở trang Kế hoạch</button>
            </div>
            <table>
              <thead><tr><th>Mã</th><th>Hoạt động</th><th>Thời gian</th><th class="num pp-funding-only">Dự toán</th><th>Trạng thái</th><th></th></tr></thead>
              <tbody>
                ${thtActs.map(a => `<tr class="clickable" onclick="openPlanDetailModal(${a.id})">
                  <td><b>${esc(a.code)}</b></td>
                  <td><b>${esc(a.title_vi)}</b></td>
                  <td>${esc(a.start_date)} → ${esc(a.end_date)}</td>
                  <td class="num pp-funding-only">${moneyVal(a.budget_planned)}</td>
                  <td><span class="badge">${esc(a.status)}</span></td>
                  <td onclick="event.stopPropagation()"><button type="button" class="btn ghost sm" onclick="openPlanDetailModal(${a.id})">🔍 Chi tiết</button></td>
                </tr>`).join("") || `<tr><td colspan="6" class="empty">Chưa có kế hoạch riêng</td></tr>`}
              </tbody>
            </table>
          </div>` : "";

    const secAssetHtml = OPS.thtSection === "asset" ? `
          <!-- 5. TÀI SẢN CỐ ĐỊNH -->
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <h3 style="margin:0;color:#1B5E20;">5. Tài sản Cố định (${assetItems.length})</h3>
              ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openProdModal('THT', null, ${team.id}, 'fixed_asset')">+ Thêm tài sản cố định</button>` : ""}
            </div>
            ${prodRes.restricted ? `<div class="notice" style="margin-bottom:10px;">🔒 Danh sách Tài sản Cố định chi tiết chỉ hiển thị cho thành viên của Tổ hợp tác này và Ban Quản lý dự án.</div>` : ""}
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              <select id="tht-ast-st" onchange="filterThtSubTable('tht-ast-tbody', {st:this.value})">
                <option value="">Tất cả tình trạng tài sản</option>
                ${[...new Set(assetItems.map(x => x.status).filter(Boolean))].map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join("")}
              </select>
            </div>
            <table>
              <thead><tr><th>Ngày ghi</th><th>Tên tài sản / Máy móc / Nhà xưởng</th><th class="num">SL</th><th>ĐVT</th><th class="num">Nguyên giá</th><th>Tình trạng</th><th></th></tr></thead>
              <tbody id="tht-ast-tbody">
                ${assetItems.map(x => `<tr data-st="${esc(x.status)}">
                  <td>${esc(x.log_date)}</td>
                  <td><b>${esc(x.item_name)}</b><div class="muted" style="font-size:11.5px">${esc(x.notes)}</div></td>
                  <td class="num">${x.quantity}</td><td>${esc(x.unit)}</td><td class="num">${moneyVal(x.value_vnd)}</td><td>${esc(x.status)}</td>
                  <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/production/${x.id}')">🗑️</button>` : ""}</td>
                </tr>`).join("") || `<tr><td colspan="7" class="empty">Chưa có tài sản cố định</td></tr>`}
              </tbody>
            </table>
          </div>` : "";

    const secDocHtml = OPS.thtSection === "doc" ? `
          <!-- 6. TÀI LIỆU -->
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <h3 style="margin:0;color:#1B5E20;">6. Tài liệu (Tập huấn, Phương án SX, Quy chế, Hợp đồng, Thành lập...)</h3>
              ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openDocUploadModal('THT', null, ${team.id})">+ Tải tài liệu lên</button>` : ""}
            </div>
            <table>
              <thead><tr><th>Loại tài liệu</th><th>Tiêu đề</th><th>Người tải</th><th>Ngày</th><th>Tệp</th><th></th></tr></thead>
              <tbody>
                ${(docRes.documents || []).map(d => `<tr>
                  <td><span class="badge">${esc(d.doc_category)}</span></td>
                  <td><b>${esc(d.title)}</b></td>
                  <td>${esc(d.uploaded_by)}</td>
                  <td>${esc(d.created_at)}</td>
                  <td style="white-space:nowrap;">
                    ${(d.file_url || "").toLowerCase().endsWith(".pdf") && typeof openPdfViewerModal === "function"
                      ? `<button type="button" class="btn ghost sm" onclick="openPdfViewerModal('${escJs(encodeURI(d.file_url))}','${escJs(d.title || d.file_name || "PDF")}')">📖 ${en ? "Read PDF" : "Đọc PDF"}</button> `
                      : ""}
                    <a class="btn ghost sm" href="${esc(encodeURI(d.file_url || ""))}" target="_blank" rel="noopener">⬇️ ${en ? "Download" : "Tải"}</a>
                  </td>
                  <td>${can("delete") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/documents/${d.id}')">🗑️</button>` : ""}</td>
                </tr>`).join("") || `<tr><td colspan="6" class="empty">${en ? "No documents yet" : "Chưa có tài liệu nào"}</td></tr>`}
              </tbody>
            </table>
          </div>` : "";

    body.innerHTML = `
      <div class="page-head" style="flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="btn ghost sm" onclick="go('tht_portal')">← ${en ? (OPS.teams.length ? `${OPS.teams.length} Cooperatives` : "Cooperatives") : (OPS.teams.length ? `${OPS.teams.length} Tổ hợp tác` : "Tổ hợp tác")}</button>
          <h2 style="margin:0;">🏢 ${esc(thtName(team))}</h2>
          <span class="badge">${esc(team.code)}</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn ghost sm" onclick="go('dashboard')">📊 ${en ? "Model Intro & KPI" : "Giới thiệu & KPI"}</button>
          ${pdfDoc ? `<button type="button" class="btn ghost sm" onclick="if(typeof openPdfViewerModal==='function'){openPdfViewerModal('${escJs(encodeURI(pdfDoc.file_url))}','${escJs(pdfDoc.title || "Contract PDF")}');}else{window.open('${escJs(encodeURI(pdfDoc.file_url))}','_blank');}">📄 ${en ? "Contract PDF" : "Hợp đồng PDF"}</button>` : ""}
          <button type="button" class="btn ghost sm" onclick="openMoneyCalculator(null)">🧮 ${en ? "Calculator" : "Máy tính"}</button>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;min-width:0;">
        <div class="kpi-grid" style="margin-bottom:0;">
          <div class="kpi clickable" onclick="setThtSection('staff')">
            <div class="kpi-val">${contractMembers.length || memberHhs.length} (${hhGroupCount} hộ)</div>
            <div class="kpi-lbl">${en ? "Members" : "Thành viên THT"}</div>
          </div>
          <div class="kpi clickable" onclick="setThtSection('att')">
            <div class="kpi-val" style="color:#107C41;">${attSum.total_hours || 0}h (${attSum.total_days || 0})</div>
            <div class="kpi-lbl">${en ? "Hours / Days" : "Giờ / Ngày công"}</div>
          </div>
          <div class="kpi clickable pp-funding-only" onclick="setThtSection('staff')">
            <div class="kpi-val">${moneyVal(totalMemberContrib)}</div>
            <div class="kpi-lbl">${en ? "Cash Capital" : "Vốn góp TV"}</div>
          </div>
          <div class="kpi clickable pp-funding-only" onclick="setThtSection('fin')">
            <div class="kpi-val">${moneyVal(fs.balance)}</div>
            <div class="kpi-lbl">${en ? "Fund Balance" : "Tồn quỹ TC"}</div>
          </div>
        </div>
        ${secHeaderNav}
        ${secMenuGrid}
        ${secStaffHtml}
        ${secAttHtml}
        ${secProdHtml}
        ${secFinHtml}
        ${secPlanHtml}
        ${secAssetHtml}
        ${secDocHtml}
      </div>
    `;

    if (OPS.thtSection === "fin" && hasChartData) {
      drawOpsInvChart(bySrc);
    }
  }

  window.filterThtSubTable = function (tbodyId, criteria) {
    const tb = document.getElementById(tbodyId);
    if (!tb) return;
    [...tb.querySelectorAll("tr")].forEach(tr => {
      let ok = true;
      Object.entries(criteria || {}).forEach(([k, v]) => {
        if (v && (tr.getAttribute("data-" + k) || "") !== v) ok = false;
      });
      tr.style.display = ok ? "" : "none";
    });
  };

  window.openThtMemberModal = function (idx) {
    const ctx = OPS._thtContext || {};
    const m = (ctx.contractMembers || [])[idx];
    if (!m) return;
    const en = isEn();
    const parseContrib = (txt) => {
      const mt = String(txt || "").match(/Tiền mặt:\s*([\d\.]+)\s*đ/i) || String(txt || "").match(/([\d\.]+)\s*đ/);
      return mt ? Number(mt[1].replace(/\./g, "")) : 0;
    };
    const parseCccd = (txt) => {
      const mt = String(txt || "").match(/CCCD:\s*([0-9]+)/i);
      return mt ? mt[1] : "—";
    };
    const parseDob = (txt) => {
      const mt = String(txt || "").match(/(\d{1,2}\/\d{1,2}\/\d{4})/);
      return mt ? mt[1] : String(m.birth_year || "—");
    };
    const contrib = parseContrib(m.role_in_model);
    const pct = ctx.totalMemberContrib > 0 ? Math.round(contrib * 1000 / ctx.totalMemberContrib) / 10 : 0;
    const myAtt = (ctx.attItems || []).filter(a => (a.member_name || "").toLowerCase().includes((m.full_name || "").toLowerCase()));
    const myDays = myAtt.length * 0.5;
    const myFin = (ctx.finItems || []).filter(f => ((f.category || "") + " " + (f.note || "")).toLowerCase().includes((m.full_name || "").toLowerCase()));
    const dutiesMap = {
      "Tổ trưởng": "Đại diện THT giao dịch dân sự; chủ trì điều hành; phụ trách chính kỹ thuật vườn ươm, kế hoạch sản xuất, tiêu thụ cây giống và quản lý tài sản chung (Điều 10, 11 Hợp đồng hợp tác).",
      "Tổ phó": "Hỗ trợ Tổ trưởng điều hành; thay mặt Tổ trưởng khi vắng mặt; đôn đốc sản xuất, chăm sóc cây giống, theo dõi số lượng xuất bán và tồn kho (Điều 12 Hợp đồng hợp tác).",
      "Thư ký kiêm Thủ quỹ": "Mở và quản lý sổ sách tài sản, tiền mặt, thu – chi, nhập/xuất vật tư (hạt giống, túi bầu, phân bón), đối chiếu doanh thu bán cây và ghi biên bản họp THT (Điều 12 Hợp đồng hợp tác).",
      "Thành viên": "Tham gia góp vốn, góp ngày công trực tiếp ươm và chăm sóc cây giống; tham gia biểu quyết, giám sát tài chính và được chia lợi nhuận theo mức đóng góp (Điều 5 Hợp đồng hợp tác).",
    };
    const baseRel = String(m.relation || "").replace(/\s*\(Hộ \d+\)/i, "").trim();
    const duty = dutiesMap[baseRel] || dutiesMap["Thành viên"];
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)closeDynModal()">
        <div class="modal-box" style="max-width:680px;max-height:92vh;overflow-y:auto;">
          <div class="modal-head">
            <h3>👤 ${en ? "Member Profile:" : "Chi tiết Nhân sự THT:"} ${esc(m.full_name)}</h3>
            <button class="x-btn" onclick="closeDynModal()">✕</button>
          </div>
          <div class="kpi-grid" style="margin-bottom:12px;">
            <div class="kpi pp-funding-only"><div class="kpi-val" style="color:#107C41;">${moneyVal(contrib)}</div><div class="kpi-lbl">${en ? "Capital Contribution KPI" : "KPI Ngân sách đóng góp"}</div></div>
            <div class="kpi pp-funding-only"><div class="kpi-val">${pct}%</div><div class="kpi-lbl">${en ? "Share of Member Capital" : "Tỷ trọng vốn góp"}</div></div>
            <div class="kpi"><div class="kpi-val">${myDays}</div><div class="kpi-lbl">${en ? "Workdays Logged" : "Ngày công tham gia"}</div></div>
          </div>
          <div class="card" style="background:#F8FAFC;margin-bottom:10px;font-size:13.5px;line-height:1.6;">
            <div><b>${en ? "Full Name:" : "Họ và tên:"}</b> ${esc(m.full_name)} <span class="badge ok">${esc(m.relation)}</span></div>
            <div><b>${en ? "Date of Birth:" : "Ngày sinh:"}</b> ${esc(parseDob(m.role_in_model))} • <b>${en ? "Gender:" : "Giới tính:"}</b> ${esc(m.gender || "")} • <b>Dân tộc:</b> Vân Kiều</div>
            <div><b>${en ? "National ID (CCCD):" : "Số định danh cá nhân (CCCD):"}</b> <code>${esc(parseCccd(m.role_in_model))}</code></div>
            <div><b>${en ? "Residence:" : "Nơi thường trú / hiện tại:"}</b> Hồ - thôn Hồ Mới, Xã Hướng Phùng, Quảng Trị</div>
            <div><b>${en ? "Phone:" : "Số điện thoại:"}</b> ${esc(m.phone || "Đang cập nhật")}<span class="pp-funding-only"> • <b>Cam kết góp vốn:</b> 25/09/2026</span></div>
            <div style="margin-top:6px;padding-top:6px;border-top:1px solid #E2E8F0;"><b>${en ? "Role & Activities (Contract):" : "Nội dung hoạt động & Nhiệm vụ theo Hợp đồng:"}</b><br>${esc(duty)}</div>
          </div>
          <div class="card pp-funding-only" style="margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <b style="color:#1B5E20;">💰 ${en ? "Linked Financial Entries" : "Bút toán kết nối trong Nhật ký Tài chính"} (${myFin.length})</b>
              <button type="button" class="btn ghost sm" onclick="closeDynModal();setThtSection('fin')">${en ? "Open Financial Logbook" : "Mở Nhật ký Tài chính"}</button>
            </div>
            <table>
              <thead><tr><th>Ngày</th><th>Nguồn vốn</th><th>Hạng mục</th><th class="num">Số tiền</th></tr></thead>
              <tbody>
                ${myFin.map(f => `<tr><td>${esc(f.entry_date)}</td><td>${f.source_type === "family" ? "Gia đình (Đất)" : f.source_type === "tht" ? "Quỹ THT" : "MCNV"}</td><td>${esc(f.category)}</td><td class="num"><b>${moneyVal(f.amount_vnd)}</b></td></tr>`).join("") || `<tr><td colspan="4" class="empty">Chưa có bút toán riêng</td></tr>`}
              </tbody>
            </table>
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="closeDynModal()">${en ? "Close" : "Đóng"}</button>
          </div>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };

  function drawOpsInvChart(bySrc) {
    const cv = document.getElementById("ops-inv-chart");
    if (!cv || typeof Chart === "undefined") return;
    if (OPS.invChart) { try { OPS.invChart.destroy(); } catch (_) {} }
    OPS.invChart = new Chart(cv.getContext("2d"), {
      type: "bar",
      data: {
        labels: ["Dự án MCNV", "Gia đình đối ứng", "Quỹ Tổ hợp tác"],
        datasets: [{
          label: "Vốn đầu tư (VNĐ)",
          data: [bySrc.project || 0, bySrc.family || 0, bySrc.tht || 0],
          backgroundColor: ["#107C41", "#F59E0B", "#0284C7"],
        }],
      },
      options: { responsive: true, plugins: { legend: { display: false } } },
    });
  }

  // --- TAB 2: INDIVIDUAL HOUSEHOLD 4 PARTS + FAMILY MEMBERS + QUICK SIMPLE EDIT ---
  async function renderOpsHo() {
    const body = document.getElementById("ops-tab-body");
    if (!body) return;
    const hhs = (typeof S !== "undefined" && Array.isArray(S.hh)) ? S.hh : [];
    if (!OPS.selectedHhId && hhs.length) OPS.selectedHhId = hhs[0].id;
    const hh = hhs.find(h => h.id === OPS.selectedHhId) || hhs[0];
    if (!hh) { body.innerHTML = `<div class="card">Chưa có hộ gia đình nào</div>`; return; }

    const [memRes, finRes, prodRes, docRes] = await Promise.all([
      api(`/api/ops/members?household_id=${hh.id}`),
      api(`/api/ops/finances?scope_type=HO&household_id=${hh.id}`),
      api(`/api/ops/production?scope_type=HO&household_id=${hh.id}`),
      api(`/api/ops/documents?scope_type=HO&household_id=${hh.id}`),
    ]);
    const fs = finRes.summary || { total_in: 0, total_out: 0, balance: 0, by_source: {} };

    body.innerHTML = `
      <div class="card" style="margin-bottom:12px;">
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:space-between;">
          <div style="flex:1;min-width:240px;">
            <label class="fl" style="font-size:14px;">Chọn Hộ cá thể:</label>
            <select style="font-size:15px;font-weight:700;padding:8px;" onchange="OPS.selectedHhId=Number(this.value);renderPropoorOps();">
              ${hhs.map(h => `<option value="${h.id}" ${h.id === hh.id ? "selected" : ""}>${esc(h.smart_id)} — ${esc(h.head_name)} (${esc(h.village_vi || "")})</option>`).join("")}
            </select>
          </div>
          ${can("edit", "create") ? `<button type="button" class="btn" style="font-size:14px;padding:10px 14px;" onclick="openQuickHhModal(${hh.id})">✏️ Sửa nhanh Tên hộ / Địa chỉ</button>` : ""}
        </div>
        <div style="margin-top:8px;font-size:14px;display:flex;gap:16px;flex-wrap:wrap;">
          <span><b>Chủ hộ:</b> ${esc(hh.head_name)}</span>
          <span><b>Phụ nữ hưởng lợi:</b> ${esc(hh.beneficiary_woman_name)}</span>
          <span><b>Mô hình:</b> ${esc(hh.model_type)}</span>
          <span><b>Địa chỉ / Thôn:</b> ${esc(hh.key_person_name || hh.village_vi || "")}</span>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:12px;margin-bottom:12px;">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <h3 style="margin:0;">👨‍👩‍👧 Thành viên gia đình (${(memRes.members || []).length})</h3>
            ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openMemberModal(${hh.id})">+ Thêm thành viên</button>` : ""}
          </div>
          <table>
            <thead><tr><th>Họ tên</th><th>Quan hệ</th><th>Năm sinh</th><th>Vai trò</th><th></th></tr></thead>
            <tbody>
              ${(memRes.members || []).map(m => `<tr>
                <td><b>${esc(m.full_name)}</b></td><td>${esc(m.relation)}</td><td>${m.birth_year || "—"}</td><td>${esc(m.role_in_model)}</td>
                <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/members/${m.id}')">🗑️</button>` : ""}</td>
              </tr>`).join("") || `<tr><td colspan="5" class="empty">Chưa nhập thành viên gia đình</td></tr>`}
            </tbody>
          </table>
        </div>

        <div class="card pp-funding-only">
          <h3 style="margin-top:0;">📊 Biểu đồ Đầu tư Dự án vs Gia đình</h3>
          <canvas id="ops-inv-chart" height="180"></canvas>
        </div>
      </div>

      <div class="card pp-funding-only" style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
          <h3 style="margin:0;">3. Nhật ký Tài chính Hộ (Financial Logbook) — Thu: ${moneyVal(fs.total_in)} | Chi: ${moneyVal(fs.total_out)}</h3>
          ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openFinModal('HO', ${hh.id}, null)">+ Ghi thu/chi hộ</button>` : ""}
        </div>
        <table>
          <thead><tr><th>Ngày</th><th>Loại</th><th>Nguồn</th><th>Nội dung</th><th class="num">Số tiền</th><th></th></tr></thead>
          <tbody>
            ${(finRes.items || []).map(x => `<tr>
              <td>${esc(x.entry_date)}</td>
              <td>${x.direction === "in" ? "🟢 Thu" : "🔴 Chi"}</td>
              <td>${x.source_type === "project" ? "Dự án" : "Gia đình"}</td>
              <td>${esc(x.category)}</td>
              <td class="num"><b>${moneyVal(x.amount_vnd)}</b></td>
              <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/finances/${x.id}')">🗑️</button>` : ""}</td>
            </tr>`).join("") || `<tr><td colspan="6" class="empty">Chưa có ghi chép tài chính hộ</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="card" style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
          <h3 style="margin:0;">4. Danh mục Vật tư & Hồ sơ Plan Scan / Thẩm định</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openProdModal('HO', ${hh.id}, null)">+ Thêm vật tư</button>` : ""}
            ${can("create", "edit") ? `<button type="button" class="btn ghost sm" onclick="openDocUploadModal('HO', ${hh.id}, null)">+ Tải scan Kế hoạch / Thẩm định</button>` : ""}
            <button type="button" class="btn ghost sm" onclick="go('propoor_photos')">📷 Ảnh hoạt động hộ</button>
          </div>
        </div>
        <table>
          <thead><tr><th>Ngày</th><th>Tên vật tư / Tài liệu</th><th class="num">SL</th><th>ĐVT</th><th class="num">Giá trị</th><th></th></tr></thead>
          <tbody>
            ${(prodRes.items || []).map(x => `<tr>
              <td>${esc(x.log_date)}</td><td><b>${esc(x.item_name)}</b></td><td class="num">${x.quantity}</td><td>${esc(x.unit)}</td><td class="num">${moneyVal(x.value_vnd)}</td>
              <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/production/${x.id}')">🗑️</button>` : ""}</td>
            </tr>`).join("")}
            ${(docRes.documents || []).map(d => `<tr>
              <td>${esc(d.created_at)}</td><td><span class="badge">${esc(d.doc_category)}</span> <b>${esc(d.title)}</b></td><td colspan="2"><a href="${esc(d.file_url)}" target="_blank">📄 Mở file</a></td><td></td>
              <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/documents/${d.id}')">🗑️</button>` : ""}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    `;
    drawOpsInvChart(fs.by_source || {});
  }

  // --- TAB 3: FLEXIBLE ATTENDANCE & PARTICIPATION ---
  async function renderOpsAttendance() {
    const body = document.getElementById("ops-tab-body");
    if (!body) return;
    const [attRes, tRes] = await Promise.all([api("/api/ops/attendance"), api("/api/ops/tht-teams")]);
    OPS.teams = tRes.teams || [];
    const sm = attRes.summary || { total_sessions: 0, total_hours: 0, total_deducted_hours: 0, total_days: 0, total_wage_vnd: 0, present_count: 0, late_count: 0, absent_count: 0 };
    const bm = attRes.by_member || [];
    window._opsAttCache = Object.fromEntries((attRes.items || []).map(x => [x.id, x]));
    body.innerHTML = `
      <div class="kpi-grid" style="margin-bottom:10px;">
        <div class="kpi"><div class="kpi-val" style="color:#107C41;">${sm.total_hours || 0}h</div><div class="kpi-lbl">Giờ công đóng góp</div></div>
        <div class="kpi"><div class="kpi-val">${sm.total_days || 0} công</div><div class="kpi-lbl">Quy đổi (8h/công)</div></div>
        <div class="kpi"><div class="kpi-val">${sm.present_count || 0}/${sm.late_count || 0}/${sm.absent_count || 0}</div><div class="kpi-lbl">Đủ / Muộn / Vắng</div></div>
        <div class="kpi"><div class="kpi-val" style="color:#B45309;">${sm.total_deducted_hours || 0}h</div><div class="kpi-lbl">Giờ trừ muộn</div></div>
        <div class="kpi"><div class="kpi-val">${moneyVal(sm.total_wage_vnd)}</div><div class="kpi-lbl">Tiền công</div></div>
      </div>
      ${bm.length ? `<div class="card" style="margin-bottom:10px;">
        <h3 style="margin:0 0 8px;">📊 Tổng hợp Công &amp; Tham gia theo Thành viên</h3>
        <div class="tbl-wrap"><table class="pp-mob-cards">
          <thead><tr><th>Nhân sự</th><th class="num">Số buổi</th><th class="num">Có mặt</th><th class="num">Muộn</th><th class="num">Vắng</th><th class="num">Tỷ lệ tham gia</th><th class="num">Giờ thực tế</th><th class="num">Trừ muộn</th><th class="num">Ngày công (8h)</th><th class="num">Tiền công</th></tr></thead>
          <tbody>
            ${bm.map(m => `<tr>
              <td><b>${esc(m.member_name)}</b></td>
              <td class="num" data-lbl="Số buổi">${m.sessions_count}</td>
              <td class="num" data-lbl="Có mặt" style="color:#107C41;">${m.present_count}</td>
              <td class="num" data-lbl="Đến muộn" style="color:#B45309;">${m.late_count}</td>
              <td class="num" data-lbl="Vắng" style="color:#DC2626;">${m.absent_count}</td>
              <td class="num" data-lbl="Tham gia"><b>${m.participation_rate}%</b></td>
              <td class="num" data-lbl="Giờ thực tế"><b>${m.total_hours} h</b></td>
              <td class="num" data-lbl="Trừ muộn">${m.total_deducted_hours ? `-${m.total_deducted_hours} h` : "0"}</td>
              <td class="num" data-lbl="Ngày công"><b style="color:#107C41;">${m.total_days}</b></td>
              <td class="num" data-lbl="Tiền công">${moneyVal(m.total_wage_vnd)}</td>
            </tr>`).join("")}
          </tbody>
        </table></div>
      </div>` : ""}
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
          <h3 style="margin:0;">⏱️ Nhật ký Chấm công Linh hoạt</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${can("create", "edit") ? `<button type="button" class="btn" onclick="openBatchAttendanceModal()">⚡ Chấm công nhanh</button>
            <button type="button" class="btn ghost" onclick="openAttendanceModal()">+ Chấm công lẻ</button>` : ""}
          </div>
        </div>
        <div class="tbl-wrap"><table class="pp-mob-cards">
          <thead><tr><th>Nhân sự</th><th>Ngày</th><th>Buổi</th><th>Trạng thái</th><th class="num">Thực tế (Công)</th><th>Công việc</th><th class="num">Tiền công</th><th></th></tr></thead>
          <tbody>
            ${(attRes.items || []).map(a => {
              const stCls = a.attendance_status === "Vắng mặt" ? "bad" : (a.attendance_status === "Đến muộn" || a.deducted_hours > 0 ? "warn" : "ok");
              const stTxt = a.deducted_hours > 0 && a.attendance_status !== "Vắng mặt" ? `${a.attendance_status} (-${a.deducted_hours}h)` : (a.attendance_status || "Có mặt");
              return `<tr>
                <td><b>${esc(a.member_name)}</b></td>
                <td data-lbl="Ngày">${esc(a.work_date)}</td>
                <td data-lbl="Buổi"><span class="badge ${a.session === "Sáng" ? "ok" : "warn"}">${esc(a.session)}</span></td>
                <td data-lbl="Trạng thái"><span class="badge ${stCls}">${esc(stTxt)}</span></td>
                <td class="num" data-lbl="Thời lượng"><b>${a.actual_hours ?? 4}h</b> <span class="muted">(${a.work_days ?? 0.5} công)</span></td>
                <td data-lbl="Công việc">${esc(a.task_note || "—")}</td>
                <td class="num" data-lbl="Tiền công">${moneyVal(a.wage_vnd)}</td>
                <td class="pp-mob-act" style="white-space:nowrap;">
                  ${can("edit", "create") ? `<button class="btn ghost sm" onclick="openAttendanceModal(${a.team_id || "null"}, window._opsAttCache[${a.id}])">✏️ Sửa</button>` : ""}
                  ${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/attendance/${a.id}')">🗑️</button>` : ""}
                </td>
              </tr>`;
            }).join("") || `<tr><td colspan="8" class="empty">Chưa có dữ liệu chấm công</td></tr>`}
          </tbody>
        </table></div>
      </div>
    `;
  }

  // --- TAB 4: VILLAGE LEADER CHECKS (HỘ & CHĂN NUÔI) ---
  async function renderOpsLeaderChecks() {
    const body = document.getElementById("ops-tab-body");
    if (!body) return;
    const res = await api("/api/ops/leader-checks");
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
          <h3 style="margin:0;">🏡 Kiểm tra của Trưởng thôn / Điểm chốt (Kiểm tra Hộ & Chăn nuôi)</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openLeaderCheckModal('ho')">+ Kiểm tra Hộ</button>` : ""}
            ${can("create", "edit") ? `<button type="button" class="btn ghost sm" onclick="openLeaderCheckModal('chan_nuoi')">+ Kiểm tra Chăn nuôi</button>` : ""}
          </div>
        </div>
        <table>
          <thead><tr><th>Ngày</th><th>Loại</th><th>Mã / Chủ hộ</th><th>Con giống</th><th>Vật tư</th><th class="pp-funding-only">Đối ứng</th><th>Tập huấn</th><th>Lập KH</th><th class="num">Tiến độ</th><th>Ghi chú</th><th></th></tr></thead>
          <tbody>
            ${(res.items || []).map(c => `<tr>
              <td>${esc(c.check_date)}</td>
              <td><span class="badge">${c.check_type === "chan_nuoi" ? "🐄 Chăn nuôi" : "🏡 Kiểm tra hộ"}</span></td>
              <td><b>${esc(c.smart_id)}</b> — ${esc(c.head_name)}</td>
              <td class="ctr">${c.breed_support_ok ? "✅" : "—"}</td>
              <td class="ctr">${c.material_support_ok ? "✅" : "—"}</td>
              <td class="ctr pp-funding-only">${c.counterpart_ok ? "✅" : "—"}</td>
              <td>${esc(c.training_round || "—")}</td>
              <td class="ctr">${c.plan_support_ok ? "✅" : "—"}</td>
              <td class="num"><b>${c.progress_pct}%</b></td>
              <td>${esc(c.notes)}</td>
              <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/leader-checks/${c.id}')">🗑️</button>` : ""}</td>
            </tr>`).join("") || `<tr><td colspan="11" class="empty">Chưa có phiếu kiểm tra của Trưởng thôn</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  // --- TAB 5: KINDERGARTEN 4 ITEMS ---
  async function renderOpsMnExtras() {
    const body = document.getElementById("ops-tab-body");
    if (!body) return;
    const res = await api("/api/ops/production?scope_type=MN");
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
          <h3 style="margin:0;">🍼 Mầm non: 1. Vật tư • 2. Nguyên liệu • 3. Hỗ trợ kỹ thuật • 4. Theo dõi dinh dưỡng</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${can("create", "edit") ? `<button type="button" class="btn sm" onclick="openProdModal('MN', null, null)">+ Thêm Vật tư / Nguyên liệu / Kỹ thuật</button>` : ""}
            <button type="button" class="btn ghost sm" onclick="go('mn_milk')">🥛 Mở Theo dõi Dinh dưỡng (Sữa hạt)</button>
          </div>
        </div>
        <table>
          <thead><tr><th>Ngày</th><th>Hạng mục</th><th>Tên vật tư / Nguyên liệu / Nội dung KT</th><th class="num">SL</th><th>ĐVT</th><th class="num">Giá trị</th><th>Ghi chú</th><th></th></tr></thead>
          <tbody>
            ${(res.items || []).map(x => `<tr>
              <td>${esc(x.log_date)}</td>
              <td><span class="badge">${x.log_kind === "mn_raw" ? "Nguyên liệu" : x.log_kind === "mn_tech" ? "Hỗ trợ KT" : "Vật tư MN"}</span></td>
              <td><b>${esc(x.item_name)}</b></td>
              <td class="num">${x.quantity}</td>
              <td>${esc(x.unit)}</td>
              <td class="num">${moneyVal(x.value_vnd)}</td>
              <td>${esc(x.notes)}</td>
              <td>${can("delete", "edit") ? `<button class="btn ghost sm" onclick="delOpsItem('/api/ops/production/${x.id}')">🗑️</button>` : ""}</td>
            </tr>`).join("") || `<tr><td colspan="8" class="empty">Chưa có dữ liệu Vật tư / Nguyên liệu / Hỗ trợ kỹ thuật Mầm non</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  // --- TAB 6: 3-YEAR MASTER PLAN & DISBURSEMENT ---
  async function renderOpsPlan3Y() {
    const body = document.getElementById("ops-tab-body");
    if (!body) return;
    const actRes = await api("/api/propoor/activities");
    if (typeof PP !== "undefined") PP.activities = actRes.activities || [];
    const acts = actRes.activities || [];
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
          <h3 style="margin:0;">📅 Kế hoạch Tổng thể 3 năm, Từng năm & Tiến độ Giải ngân (Bấm từng dòng để xem chi tiết)</h3>
          <button type="button" class="btn ghost sm" onclick="go('propoor_plan')">Mở trang Kế hoạch đầy đủ</button>
        </div>
        <table>
          <thead><tr><th>Mã</th><th>Tên hoạt động / Đầu mục</th><th>Thời gian</th><th class="num pp-funding-only">Dự toán</th><th class="num pp-funding-only">Giải ngân</th><th class="num pp-funding-only">% GN</th><th>Chi tiết</th></tr></thead>
          <tbody>
            ${acts.map(a => {
              const pct = a.budget_planned > 0 ? Math.round((a.budget_actual || 0) * 100 / a.budget_planned) : 0;
              return `<tr class="clickable" onclick="openPlanDetailModal(${a.id})">
                <td><b>${esc(a.code)}</b></td>
                <td><b>${esc(a.title_vi)}</b></td>
                <td>${esc(a.start_date)} → ${esc(a.end_date)}</td>
                <td class="num pp-funding-only">${moneyVal(a.budget_planned)}</td>
                <td class="num pp-funding-only">${moneyVal(a.budget_actual)}</td>
                <td class="num pp-funding-only"><b>${pct}%</b></td>
                <td onclick="event.stopPropagation()"><button type="button" class="btn ghost sm" onclick="openPlanDetailModal(${a.id})">🔍 Xem chi tiết</button></td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  // --- MODALS ---
  window.delOpsItem = async function (url) {
    if (!confirm("Xóa mục này?")) return;
    await api(url, { method: "DELETE" });
    toast("Đã xóa");
    renderPropoorOps();
  };

  window.openQuickHhModal = function (hhId) {
    const h = (S.hh || []).find(x => x.id === hhId);
    if (!h) return;
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:460px;">
          <div class="modal-head"><h3>✏️ Cập nhật nhanh Hồ sơ (Chữ to)</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitQuickHh(event, ${hhId})">
            <div class="form-grid">
              <div class="full"><label class="fl" style="font-size:15px;">Tên chủ hộ *</label><input id="qh-name" style="font-size:16px;padding:10px;" value="${esc(h.head_name)}" required></div>
              <div class="full"><label class="fl" style="font-size:15px;">Địa chỉ / Điểm ở</label><input id="qh-addr" style="font-size:16px;padding:10px;" value="${esc(h.key_person_name || h.village_vi || "")}"></div>
              <div class="full"><label class="fl" style="font-size:15px;">Trạng thái</label>
                <select id="qh-st" style="font-size:16px;padding:10px;">
                  ${["Đang triển khai", "Chờ giải ngân", "Hoàn thành"].map(s => `<option value="${s}" ${h.status === s ? "selected" : ""}>${s}</option>`).join("")}
                </select>
              </div>
            </div>
            <div class="form-actions"><button type="button" class="btn ghost" onclick="closeDynModal()">Hủy</button><button type="submit" class="btn">Lưu</button></div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };
  window.submitQuickHh = async function (e, hhId) {
    e.preventDefault();
    await api(`/api/ops/quick-hh/${hhId}`, { method: "PUT", body: { head_name: val("qh-name"), address: val("qh-addr"), status: val("qh-st") } });
    closeDynModal();
    if (typeof reloadData === "function") await reloadData();
    toast(t("saved_ok"));
    renderPropoorOps();
  };

  window.openTeamEditModal = function (teamId) {
    const tObj = OPS.teams.find(x => x.id === teamId);
    if (!tObj) return;
    const hhs = (S.hh || []);
    const selSet = new Set(tObj.member_households || []);
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:600px;max-height:90vh;overflow-y:auto;">
          <div class="modal-head"><h3>Sửa Tổ THT: ${esc(tObj.name_vi)}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitTeamEdit(event, ${teamId})">
            <div class="form-grid">
              <div class="full"><label class="fl">Tên Tổ hợp tác *</label><input id="ot-name" value="${esc(tObj.name_vi)}" required></div>
              <div><label class="fl">Loại hình Tổ</label><input id="ot-type" value="${esc(tObj.team_type)}" required></div>
              <div><label class="fl">Tổ trưởng</label><input id="ot-ldr" value="${esc(tObj.leader_name)}"></div>
              <div><label class="fl">Vĩ độ (Lat)</label><input id="ot-lat" data-num="coord" value="${tObj.lat || ""}"></div>
              <div><label class="fl">Kinh độ (Lng)</label><input id="ot-lng" data-num="coord" value="${tObj.lng || ""}"></div>
              <div class="full"><label class="fl">Chọn các hộ tham gia (VD: 4 hộ Vườn ươm)</label>
                <div style="max-height:150px;overflow-y:auto;border:1px solid #CBD5E1;padding:6px;border-radius:4px;">
                  ${hhs.map(h => `<label style="display:block;font-size:13px;padding:2px 0;"><input type="checkbox" class="ot-hh-chk" value="${h.id}" ${selSet.has(h.id) ? "checked" : ""}> <b>${esc(h.smart_id)}</b> — ${esc(h.head_name)}</label>`).join("")}
                </div>
              </div>
              <div class="full"><label class="fl">Ghi chú</label><textarea id="ot-note" rows="2">${esc(tObj.notes)}</textarea></div>
            </div>
            <div class="form-actions"><button type="button" class="btn ghost" onclick="closeDynModal()">Hủy</button><button type="submit" class="btn">Lưu</button></div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };
  window.submitTeamEdit = async function (e, teamId) {
    e.preventDefault();
    const ids = [...document.querySelectorAll(".ot-hh-chk:checked")].map(x => Number(x.value));
    const tObj = OPS.teams.find(x => x.id === teamId) || {};
    await api(`/api/ops/tht-teams/${teamId}`, {
      method: "PUT",
      body: {
        code: tObj.code || "", name_vi: val("ot-name"), team_type: val("ot-type"),
        commune_code: tObj.commune_code || "HP", village_code: tObj.village_code || "", village_name: tObj.village_name || "",
        lat: val("ot-lat") ? Number(val("ot-lat")) : null, lng: val("ot-lng") ? Number(val("ot-lng")) : null,
        leader_name: val("ot-ldr"), member_households_json: JSON.stringify(ids), status: tObj.status || "Đang hoạt động", notes: val("ot-note"),
      }
    });
    closeDynModal(); toast(t("saved_ok")); renderPropoorOps();
  };

  window.openFinModal = function (scope, hhId, teamId) {
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:480px;">
          <div class="modal-head"><h3>Ghi Nhật ký Tài chính (${scope})</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitFin(event, '${scope}', ${hhId || "null"}, ${teamId || "null"})">
            <div class="form-grid">
              <div><label class="fl">Ngày *</label><input type="date" id="op-fin-dt" value="${today()}" required></div>
              <div><label class="fl">Loại giao dịch</label><select id="op-fin-dir"><option value="out">🔴 Tiền ra (Chi)</option><option value="in">🟢 Tiền vào (Thu/Cấp)</option></select></div>
              <div><label class="fl">Nguồn vốn</label><select id="op-fin-src"><option value="project">Dự án MCNV</option><option value="family">Gia đình đối ứng</option><option value="tht">Quỹ Tổ hợp tác</option></select></div>
              <div><label class="fl">Số tiền (VNĐ) *</label><input id="op-fin-amt" data-money="1" required></div>
              <div class="full"><label class="fl">Hạng mục / Nội dung *</label><input id="op-fin-cat" required></div>
              <div class="full"><label class="fl">Ghi chú</label><input id="op-fin-note"></div>
            </div>
            <div class="form-actions"><button type="button" class="btn ghost" onclick="closeDynModal()">Hủy</button><button type="submit" class="btn">Lưu</button></div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };
  window.submitFin = async function (e, scope, hhId, teamId) {
    e.preventDefault();
    await api("/api/ops/finances", {
      method: "POST",
      body: {
        scope_type: scope, household_id: hhId, team_id: teamId, entry_date: val("op-fin-dt"),
        direction: val("op-fin-dir"), source_type: val("op-fin-src"), category: val("op-fin-cat"),
        amount_vnd: typeof ppRawMoney === "function" ? ppRawMoney(val("op-fin-amt")) : Number(val("op-fin-amt")), note: val("op-fin-note"),
      }
    });
    closeDynModal(); toast(t("saved_ok")); renderPropoorOps();
  };

  window.openMemberModal = function (hhId) {
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:460px;">
          <div class="modal-head"><h3>Thêm Thành viên gia đình</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitMember(event, ${hhId})">
            <div class="form-grid">
              <div class="full"><label class="fl">Họ và tên *</label><input id="om-name" required></div>
              <div><label class="fl">Quan hệ</label><select id="om-rel"><option>Chủ hộ</option><option>Vợ / Chồng</option><option>Con</option><option>Thành viên</option></select></div>
              <div><label class="fl">Năm sinh</label><input type="number" id="om-yr" min="1920" max="2026"></div>
              <div class="full"><label class="fl">Vai trò trong mô hình</label><input id="om-role" placeholder="VD: Chăm sóc lợn, làm cỏ..."></div>
            </div>
            <div class="form-actions"><button type="button" class="btn ghost" onclick="closeDynModal()">Hủy</button><button type="submit" class="btn">Lưu</button></div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };
  window.submitMember = async function (e, hhId) {
    e.preventDefault();
    await api("/api/ops/members", {
      method: "POST",
      body: { household_id: hhId, full_name: val("om-name"), relation: val("om-rel"), birth_year: val("om-yr") ? Number(val("om-yr")) : null, role_in_model: val("om-role") }
    });
    closeDynModal(); toast(t("saved_ok")); renderPropoorOps();
  };

  window.recalcSingleAtt = function () {
    const ses = val("oa-ses");
    const st = val("oa-st");
    const base = ses === "Cả ngày" ? 8 : 4;
    const dedEl = document.getElementById("oa-ded");
    if (st === "Có mặt" && dedEl && Number(dedEl.value) === 0) dedEl.value = 0;
    const ded = st === "Vắng mặt" ? base : Math.min(base, Math.max(0, Number(val("oa-ded") || 0)));
    const act = st === "Vắng mặt" ? 0 : Math.max(0, Math.round((base - ded) * 100) / 100);
    const prevEl = document.getElementById("oa-preview");
    if (prevEl) prevEl.innerHTML = `Thực tế ghi nhận: <b style="color:#107C41;">${act} giờ</b> (${Math.round((act / 8) * 100) / 100} ngày công)`;
  };

  window.openAttendanceModal = function (preTeamId, editItem) {
    const it = editItem || {};
    const teamId = it.team_id || preTeamId || "";
    const memList = (OPS.currentThtContext && OPS.currentThtContext.contractMembers) || [];
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:540px;">
          <div class="modal-head"><h3>${it.id ? "✏️ Sửa / Bổ sung Trừ giờ muộn" : "⏱️ Chấm công linh hoạt"}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitAttendance(event, ${it.id || "null"})">
            <div class="form-grid">
              <div><label class="fl">Ngày công *</label><input type="date" id="oa-dt" value="${esc(it.work_date || today())}" required></div>
              <div><label class="fl">Buổi / Ca làm việc</label><select id="oa-ses" onchange="recalcSingleAtt()">
                <option value="Sáng" ${!it.session || it.session === "Sáng" ? "selected" : ""}>Sáng (4 giờ)</option>
                <option value="Chiều" ${it.session === "Chiều" ? "selected" : ""}>Chiều (4 giờ)</option>
                <option value="Cả ngày" ${it.session === "Cả ngày" ? "selected" : ""}>Cả ngày (8 giờ)</option>
              </select></div>
              <div class="full"><label class="fl">Tổ hợp tác</label><select id="oa-team"><option value="">-- Hộ cá thể --</option>${OPS.teams.map(t => `<option value="${t.id}" ${Number(teamId) === Number(t.id) ? "selected" : ""}>${esc(t.name_vi)}</option>`).join("")}</select></div>
              <div class="full"><label class="fl">Họ tên nhân sự *</label>
                <input id="oa-mem" list="oa-mem-dl" value="${esc(it.member_name || "")}" required>
                <datalist id="oa-mem-dl">${memList.map(m => `<option value="${esc(m.full_name)}">`).join("")}</datalist>
              </div>
              <div><label class="fl">Trạng thái tham gia</label><select id="oa-st" onchange="recalcSingleAtt()">
                <option value="Có mặt" ${!it.attendance_status || it.attendance_status === "Có mặt" ? "selected" : ""}>Có mặt đúng giờ</option>
                <option value="Đến muộn" ${it.attendance_status === "Đến muộn" ? "selected" : ""}>Đến muộn (trừ giờ)</option>
                <option value="Vắng mặt" ${it.attendance_status === "Vắng mặt" ? "selected" : ""}>Vắng mặt (0 giờ)</option>
              </select></div>
              <div><label class="fl">Thời lượng trừ đi (giờ)</label><input type="number" step="0.5" min="0" max="8" id="oa-ded" value="${it.deducted_hours ?? 0}" oninput="if(Number(this.value)>0)document.getElementById('oa-st').value='Đến muộn';recalcSingleAtt()"></div>
              <div class="full" id="oa-preview" style="font-size:12.5px;background:#F0FDF4;padding:6px 10px;border-radius:4px;"></div>
              <div><label class="fl">Công việc</label><input id="oa-task" value="${esc(it.task_note || "")}"></div>
              <div><label class="fl">Tiền công (VNĐ)</label><input id="op-att-wage" data-money="1" value="${Number(it.wage_vnd || 0).toLocaleString("vi-VN")}"></div>
            </div>
            <div class="form-actions"><button type="button" class="btn ghost" onclick="closeDynModal()">Hủy</button><button type="submit" class="btn">Lưu chấm công</button></div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
    recalcSingleAtt();
    if (typeof window.initMoneyInputs === "function") window.initMoneyInputs();
  };

  window.submitAttendance = async function (e, editId) {
    e.preventDefault();
    const ses = val("oa-ses");
    const st = val("oa-st");
    const base = ses === "Cả ngày" ? 8 : 4;
    const ded = Number(val("oa-ded") || 0);
    const body = {
      team_id: val("oa-team") ? Number(val("oa-team")) : null,
      work_date: val("oa-dt"),
      session: ses,
      member_name: val("oa-mem").trim(),
      task_note: val("oa-task").trim(),
      wage_vnd: typeof ppRawMoney === "function" ? ppRawMoney(val("op-att-wage")) : 0,
      base_hours: base,
      deducted_hours: st === "Vắng mặt" ? base : ded,
      attendance_status: st,
    };
    if (editId) await api(`/api/ops/attendance/${editId}`, { method: "PUT", body });
    else await api("/api/ops/attendance", { method: "POST", body });
    closeDynModal(); toast(t("saved_ok")); renderPropoorOps();
  };

  window.recalcBatchRow = function (tr) {
    const ses = val("ba-ses");
    const base = ses === "Cả ngày" ? 8 : 4;
    const chk = tr.querySelector(".ba-chk")?.checked;
    const st = tr.querySelector(".ba-st")?.value || "Có mặt";
    const dedEl = tr.querySelector(".ba-ded");
    if (st === "Đến muộn" && dedEl && Number(dedEl.value) === 0) dedEl.value = 1;
    if (st === "Có mặt" && dedEl) dedEl.value = 0;
    const ded = st === "Vắng mặt" ? base : Math.min(base, Math.max(0, Number(dedEl?.value || 0)));
    const act = (!chk || st === "Vắng mặt") ? 0 : Math.max(0, Math.round((base - ded) * 100) / 100);
    const out = tr.querySelector(".ba-act");
    if (out) out.innerHTML = chk ? `<b>${act}h</b> (${Math.round((act / 8) * 100) / 100} công)` : `<span class="muted">Bỏ qua</span>`;
  };

  async function _loadTeamMembers(teamId) {
    const team = (OPS.teams || []).find(t => Number(t.id) === Number(teamId));
    const hhIds = (team && Array.isArray(team.member_household_ids)) ? team.member_household_ids : [];
    const out = [];
    for (const hid of hhIds) {
      try {
        const res = await api(`/api/ops/members?household_id=${encodeURIComponent(hid)}`);
        if (res && Array.isArray(res.members)) out.push(...res.members);
      } catch (_) {}
    }
    return out;
  }

  function _renderBatchRowsHtml(members) {
    const en = typeof getLang === "function" && getLang() === "en";
    if (!members.length) {
      return `<tr><td colspan="4" class="empty">${en ? "No members linked to this cooperative team yet." : "Chưa có thành viên nào gắn với Tổ hợp tác này."}</td></tr>`;
    }
    return members.map(m => `<tr>
      <td class="ba-head-cell">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin:0;">
          <input type="checkbox" class="ba-chk" checked onchange="recalcBatchRow(this.closest('tr'))" style="width:17px;height:17px;">
          <span><b class="ba-name">${esc(m.full_name)}</b> <span class="muted" style="font-size:11px;">(${esc(m.relation || "")})</span></span>
        </label>
        <span class="ba-act" style="white-space:nowrap;font-size:12px;"><b>4h</b> (0.5 ${en ? "day" : "công"})</span>
      </td>
      <td data-lbl="${en ? "Status" : "Trạng thái"}"><select class="ba-st" onchange="recalcBatchRow(this.closest('tr'))">
        <option value="Có mặt">${en ? "Present" : "Có mặt"}</option>
        <option value="Đến muộn">${en ? "Late" : "Đến muộn"}</option>
        <option value="Vắng mặt">${en ? "Absent" : "Vắng mặt"}</option>
      </select></td>
      <td data-lbl="${en ? "Deduct (h)" : "Trừ muộn (giờ)"}"><input type="number" step="0.5" min="0" max="8" class="ba-ded" value="0" oninput="if(Number(this.value)>0)this.closest('tr').querySelector('.ba-st').value='Đến muộn';recalcBatchRow(this.closest('tr'))" style="width:82px;text-align:right;"></td>
      <td data-lbl="${en ? "Wage (VND)" : "Tiền công (đ)"}"><input type="number" min="0" step="10000" class="ba-wage" value="0" style="width:100px;text-align:right;"></td>
    </tr>`).join("");
  }

  window.reloadBatchTeamMembers = async function (teamId) {
    const tbody = document.getElementById("ba-tbody");
    if (!tbody) return;
    const en = typeof getLang === "function" && getLang() === "en";
    tbody.innerHTML = `<tr><td colspan="4" class="muted">${en ? "Loading team members..." : "Đang tải danh sách thành viên..."}</td></tr>`;
    const members = await _loadTeamMembers(teamId);
    tbody.innerHTML = _renderBatchRowsHtml(members);
    tbody.querySelectorAll("tr").forEach(recalcBatchRow);
  };

  window.openBatchAttendanceModal = async function (preTeamId) {
    const en = typeof getLang === "function" && getLang() === "en";
    const tid = preTeamId || (OPS.teams[0] && OPS.teams[0].id) || 1;
    let members = (OPS.currentThtContext && Number(OPS.currentThtContext.teamId) === Number(tid) && OPS.currentThtContext.contractMembers) || [];
    if (!members.length) {
      members = await _loadTeamMembers(tid);
    }
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:860px;max-height:92vh;overflow-y:auto;">
          <div class="modal-head"><h3>⚡ ${en ? "Quick Batch Attendance (Cooperative Team)" : "Chấm công nhanh (Bấm 1 lần cho cả Tổ hợp tác)"}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitBatchAttendance(event)">
            <div class="form-grid" style="margin-bottom:10px;">
              <div><label class="fl">${en ? "Work Date *" : "Ngày công *"}</label><input type="date" id="ba-dt" value="${today()}" required></div>
              <div><label class="fl">${en ? "Session" : "Buổi làm việc"}</label><select id="ba-ses" onchange="document.querySelectorAll('#ba-tbody tr').forEach(recalcBatchRow)">
                <option value="Sáng">${en ? "Morning (4h)" : "Sáng (4 giờ)"}</option>
                <option value="Chiều">${en ? "Afternoon (4h)" : "Chiều (4 giờ)"}</option>
                <option value="Cả ngày">${en ? "Full day (8h)" : "Cả ngày (8 giờ)"}</option>
              </select></div>
              <div><label class="fl">${en ? "Cooperative Team" : "Tổ hợp tác"}</label><select id="ba-team" onchange="reloadBatchTeamMembers(this.value)">${OPS.teams.map(t => `<option value="${t.id}" ${Number(tid) === Number(t.id) ? "selected" : ""}>${esc(t.name_vi)}</option>`).join("")}</select></div>
              <div><label class="fl">${en ? "Work Description" : "Nội dung công việc chung"}</label><input id="ba-task" placeholder="${en ? "e.g., Nursery care, potting, watering..." : "VD: Chăm sóc vườn ươm, đóng bầu, tưới cây..."}"></div>
            </div>
            <div class="tbl-wrap"><table class="pp-batch-att-tbl">
              <thead><tr><th><label style="display:inline-flex;align-items:center;gap:6px;margin:0;cursor:pointer;"><input type="checkbox" checked onchange="document.querySelectorAll('.ba-chk').forEach(c=>{c.checked=this.checked;recalcBatchRow(c.closest('tr'));})"> ${en ? "Member & Hours" : "Thành viên &amp; Thực tế"}</label></th><th>${en ? "Status" : "Trạng thái"}</th><th style="width:95px;">${en ? "Deduct (h)" : "Trừ muộn (h)"}</th><th style="width:110px;">${en ? "Wage (VND)" : "Tiền công (đ)"}</th></tr></thead>
              <tbody id="ba-tbody">
                ${_renderBatchRowsHtml(members)}
              </tbody>
            </table></div>
            <div class="form-actions">
              <button type="button" class="btn ghost" onclick="closeDynModal()">${en ? "Cancel" : "Hủy"}</button>
              <button type="submit" class="btn">💾 ${en ? "Save Batch Attendance" : "Lưu chấm công nhanh"}</button>
            </div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };

  window.submitBatchAttendance = async function (e) {
    e.preventDefault();
    const dt = val("ba-dt");
    const ses = val("ba-ses");
    const base = ses === "Cả ngày" ? 8 : 4;
    const teamId = val("ba-team") ? Number(val("ba-team")) : null;
    const task = val("ba-task").trim();
    const rows = [...document.querySelectorAll("#ba-tbody tr")].filter(tr => tr.querySelector(".ba-chk")?.checked);
    if (!rows.length) { toast("Vui lòng chọn ít nhất 1 thành viên", true); return; }
    const items = rows.map(tr => {
      const st = tr.querySelector(".ba-st")?.value || "Có mặt";
      const ded = Number(tr.querySelector(".ba-ded")?.value || 0);
      return {
        team_id: teamId,
        work_date: dt,
        session: ses,
        member_name: tr.querySelector(".ba-name")?.textContent.trim() || "",
        task_note: task,
        wage_vnd: Number(tr.querySelector(".ba-wage")?.value || 0),
        base_hours: base,
        deducted_hours: st === "Vắng mặt" ? base : ded,
        attendance_status: st,
      };
    });
    await api("/api/ops/attendance/batch", { method: "POST", body: { items } });
    closeDynModal(); toast(`Đã chấm công cho ${items.length} thành viên`); renderPropoorOps();
  };

  window.openProdModal = function (scope, hhId, teamId, defKind) {
    const kinds = scope === "MN"
      ? [["supply", "Hạng mục vật tư Mầm non"], ["mn_raw", "Nguyên liệu nấu sữa"], ["mn_tech", "Hỗ trợ kỹ thuật"]]
      : scope === "HO"
        ? [["supply", "Danh mục vật tư hộ"]]
        : [["production", "Nhật ký sản xuất"], ["nursery_supply", "Sổ vật tư vườn ươm"], ["fixed_asset", "Tài sản cố định"]];
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:480px;">
          <div class="modal-head"><h3>Ghi nhận Sản xuất / Vật tư / TSCĐ</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitProd(event, '${scope}', ${hhId || "null"}, ${teamId || "null"})">
            <div class="form-grid">
              <div><label class="fl">Ngày *</label><input type="date" id="op-pdt" value="${today()}" required></div>
              <div><label class="fl">Phân loại</label><select id="op-pkind">${kinds.map(([k, l]) => `<option value="${k}" ${defKind === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
              <div class="full"><label class="fl">Tên hạng mục / Vật tư / Tài sản *</label><input id="op-pitem" required></div>
              <div><label class="fl">Số lượng</label><input type="number" step="0.1" id="op-pqty" value="1"></div>
              <div><label class="fl">Đơn vị tính</label><input id="op-punit" placeholder="Cây, kg, cái..."></div>
              <div><label class="fl">Giá trị (VNĐ)</label><input id="op-prod-val" data-money="1" value="0"></div>
              <div><label class="fl">Tình trạng</label><input id="op-pst" value="Tốt"></div>
              <div class="full"><label class="fl">Ghi chú</label><input id="op-pnote"></div>
            </div>
            <div class="form-actions"><button type="button" class="btn ghost" onclick="closeDynModal()">Hủy</button><button type="submit" class="btn">Lưu</button></div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };
  window.submitProd = async function (e, scope, hhId, teamId) {
    e.preventDefault();
    await api("/api/ops/production", {
      method: "POST",
      body: {
        scope_type: scope, household_id: hhId, team_id: teamId, log_date: val("op-pdt"),
        log_kind: val("op-pkind"), item_name: val("op-pitem"), quantity: Number(val("op-pqty") || 0),
        unit: val("op-punit"), value_vnd: typeof ppRawMoney === "function" ? ppRawMoney(val("op-prod-val")) : 0,
        status: val("op-pst"), notes: val("op-pnote"),
      }
    });
    closeDynModal(); toast(t("saved_ok")); renderPropoorOps();
  };

  window.openDocUploadModal = function (scope, hhId, teamId) {
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:480px;">
          <div class="modal-head"><h3>📁 Tải tài liệu hồ sơ</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitDocUpload(event, '${scope}', ${hhId || "null"}, ${teamId || "null"})">
            <div class="form-grid">
              <div class="full"><label class="fl">Loại tài liệu</label><select id="od-cat">${DOC_CATS.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select></div>
              <div class="full"><label class="fl">Tên tài liệu *</label><input id="od-title" required></div>
              <div class="full"><label class="fl">Chọn tệp (PDF, Ảnh scan, Word, Excel) *</label><input type="file" id="od-file" required></div>
            </div>
            <div class="form-actions"><button type="button" class="btn ghost" onclick="closeDynModal()">Hủy</button><button type="submit" class="btn">Tải lên</button></div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };
  window.submitDocUpload = async function (e, scope, hhId, teamId) {
    e.preventDefault();
    const f = $("od-file")?.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f); fd.append("scope_type", scope); fd.append("doc_category", val("od-cat")); fd.append("title", val("od-title"));
    if (hhId) fd.append("household_id", String(hhId));
    if (teamId) fd.append("team_id", String(teamId));
    const res = await fetch("/api/ops/documents", { method: "POST", headers: { "Authorization": "Bearer " + token }, body: fd });
    if (!res.ok) { toast("Lỗi tải tài liệu", true); return; }
    closeDynModal(); toast(t("saved_ok")); renderPropoorOps();
  };

  window.openLeaderCheckModal = function (ctype) {
    const hhs = (typeof S !== "undefined" && Array.isArray(S.hh)) ? S.hh : [];
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:520px;">
          <div class="modal-head"><h3>🏡 ${ctype === "chan_nuoi" ? "Kiểm tra Chăn nuôi" : "Kiểm tra Hộ"}</h3><button class="x-btn" onclick="closeDynModal()">✕</button></div>
          <form onsubmit="submitLeaderCheck(event, '${ctype}')">
            <div class="form-grid">
              <div><label class="fl">Ngày kiểm tra *</label><input type="date" id="olc-dt" value="${today()}" required></div>
              <div><label class="fl">Tiến độ (%)</label><input type="number" id="olc-pct" min="0" max="100" value="50"></div>
              <div class="full"><label class="fl">Hộ kiểm tra *</label>
                <select id="olc-hh" required>${hhs.map(h => `<option value="${h.id}">${esc(h.smart_id)} — ${esc(h.head_name)}</option>`).join("")}</select>
              </div>
              <div class="full" style="display:flex;gap:12px;flex-wrap:wrap;background:#F8FAFC;padding:8px;border-radius:6px;">
                <label><input type="checkbox" id="olc-breed"> 1. Hỗ trợ con giống</label>
                <label><input type="checkbox" id="olc-mat"> 2. Một phần vật tư</label>
                <label class="pp-funding-only"><input type="checkbox" id="olc-cp"> 3. Hộ có đối ứng</label>
                <label><input type="checkbox" id="olc-plan"> 5. Hỗ trợ lập kế hoạch</label>
              </div>
              <div class="full"><label class="fl">4. Tập huấn (VD: Lần 1, Lần 2...)</label><input id="olc-tr" placeholder="VD: Đã tập huấn lần 1"></div>
              <div class="full"><label class="fl">Ghi chú hiện trường</label><textarea id="olc-note" rows="2"></textarea></div>
            </div>
            <div class="form-actions"><button type="button" class="btn ghost" onclick="closeDynModal()">Hủy</button><button type="submit" class="btn">Lưu kiểm tra</button></div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };
  window.submitLeaderCheck = async function (e, ctype) {
    e.preventDefault();
    await api("/api/ops/leader-checks", {
      method: "POST",
      body: {
        household_id: Number(val("olc-hh")), check_type: ctype, check_date: val("olc-dt"),
        progress_pct: Number(val("olc-pct") || 0), breed_support_ok: chk("olc-breed"),
        material_support_ok: chk("olc-mat"), counterpart_ok: chk("olc-cp"),
        plan_support_ok: chk("olc-plan"), training_round: val("olc-tr"), notes: val("olc-note"),
      }
    });
    closeDynModal(); toast(t("saved_ok")); renderPropoorOps();
  };
})();
