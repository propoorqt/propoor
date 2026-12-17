/* ============================================================================
   PRO-POOR Validation, Numeric/Separator Guards & Schedule Alert Engine
   - Required field markers (*) & submit-blocking validation
   - Realistic quantity/range bounds (no absurd numbers)
   - Numeric-only input guard with standardized dot/comma rules
   - Automatic Workplan schedule/progress color alerts + Notification Bell
   ============================================================================ */
"use strict";

(function () {
  const INT_IDS = new Set([
    "f-members", "rnd-number", "rnd-progress", "de-pct",
    "dl-tot", "dl-poor", "dp-year",
    "mn-m-present", "mn-m-full", "mn-i-age"
  ]);
  const FORMATTED_MONEY_IDS = new Set([
    "da-bplan", "da-bact", "db-plan", "db-disb",
    "f-amount", "sup-cash", "sup-inkind-value", "sup-counterpart",
    "op-fin-amt", "op-att-wage", "op-prod-val"
  ]);
  const DEC_IDS = new Set([
    "f-lat", "f-lng", "dp-lat", "dp-lng", "dp-vnum",
    "sup-cash", "sup-inkind-value", "sup-counterpart", "f-amount", "mn-m-liters"
  ]);

  window.ppParseNum = function (val) {
    if (val === null || val === undefined) return NaN;
    let s = String(val).trim().replace(/\s+/g, "");
    if (!s) return NaN;
    // Handle VI thousands (1.234.567,89) vs EN thousands (1,234,567.89) vs single comma decimal (12,5)
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
      s = s.replace(/,/g, "");
    } else if (/^-?\d+,\d+$/.test(s)) {
      s = s.replace(",", ".");
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  };

  function isVi() {
    return typeof getLang === "function" ? getLang() === "vi" : true;
  }

  function fieldLabel(el) {
    if (!el) return "";
    const wrap = el.closest("div, td, label");
    const lbl = wrap ? wrap.querySelector("label, .fl") : null;
    if (lbl) return lbl.textContent.replace(/\*/g, "").trim();
    if (el.placeholder) return el.placeholder.trim();
    return el.id || el.name || (isVi() ? "Trường dữ liệu" : "Field");
  }

  function markInvalid(el, msg) {
    if (!el) return;
    el.classList.add("pp-invalid");
    el.setAttribute("title", msg);
    if (typeof toast === "function") toast(msg, true);
    try { el.focus(); el.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (_) {}
  }

  function clearInvalid(el) {
    if (!el) return;
    el.classList.remove("pp-invalid");
  }

  // Mark required fields with red *
  function markRequiredStars() {
    document.querySelectorAll("form [required]").forEach(el => {
      const wrap = el.closest("div");
      const lbl = wrap ? wrap.querySelector("label, .fl") : null;
      if (lbl && !lbl.querySelector(".pp-req-star")) {
        const star = document.createElement("span");
        star.className = "pp-req-star";
        star.textContent = " *";
        star.title = isVi() ? "Trường bắt buộc nhập" : "Required field";
        lbl.appendChild(star);
      }
    });
  }

  // Live numeric-only & decimal separator guard
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el || el.tagName !== "INPUT") return;
    clearInvalid(el);
    if (el.dataset.calcReady === "1" || el.dataset.money === "1" || FORMATTED_MONEY_IDS.has(el.id)) return;

    const isInt = el.dataset.num === "int" || INT_IDS.has(el.id);
    const isDec = el.dataset.num === "dec" || el.dataset.num === "coord" || DEC_IDS.has(el.id) || el.type === "number";
    if (!isInt && !isDec) return;

    let v = el.value;
    if (!v) return;

    if (isInt) {
      const cleaned = v.replace(/[^\d]/g, "");
      if (cleaned !== v) {
        el.value = cleaned;
        if (typeof toast === "function") {
          toast(isVi() ? "Trường này chỉ được nhập số nguyên (0-9), không nhập chữ hoặc dấu chấm/phẩy." : "Whole numbers only (0-9).", true);
        }
      }
    } else if (isDec) {
      // Allow digits, dot, comma, and leading minus for coordinates
      const allowNeg = el.id.includes("lat") || el.id.includes("lng") || el.dataset.num === "coord";
      let cleaned = v.replace(allowNeg ? /[^\d.,-]/g : /[^\d.,]/g, "");
      if (allowNeg) {
        cleaned = cleaned.replace(/(?!^)-/g, "");
      }
      // Normalize comma to dot for type=number compatibility & keep only 1 decimal separator
      const parts = cleaned.replace(/,/g, ".").split(".");
      if (parts.length > 2) cleaned = parts[0] + "." + parts.slice(1).join("");
      else cleaned = cleaned.replace(/,/g, ".");
      if (cleaned !== v && el.type !== "number") {
        el.value = cleaned;
      }
    }
  }, true);

  // Realistic bounds & required-field validation on ALL form submits (capture phase)
  window.ppValidateForm = function (form) {
    if (!form) return true;
    const vi = isVi();
    form.querySelectorAll(".pp-invalid").forEach(clearInvalid);

    // 1. Required fields check
    const reqs = [...form.querySelectorAll("[required]")];
    for (const el of reqs) {
      if (el.disabled || el.offsetParent === null) continue;
      const val = (el.value || "").trim();
      if (!val) {
        markInvalid(el, vi ? `Bắt buộc nhập: ${fieldLabel(el)}` : `Required: ${fieldLabel(el)}`);
        return false;
      }
    }

    // 2. Numeric format & realistic bounds check
    const checkRange = (id, min, max, labelVi, labelEn, integerOnly) => {
      const el = form.querySelector("#" + CSS.escape(id));
      if (!el || el.disabled) return true;
      const raw = (el.value || "").trim();
      if (!raw) return true;
      const isMoneyField = FORMATTED_MONEY_IDS.has(id) || el.dataset.calcReady === "1" || el.dataset.money === "1";
      let n;
      if (isMoneyField) {
        if (!/^[\d.,\s]+$/.test(raw)) {
          markInvalid(el, vi ? `${labelVi}: chỉ được nhập số nguyên không âm hợp lệ.` : `${labelEn}: must be a valid non-negative integer.`);
          return false;
        }
        const digits = raw.replace(/[.,\s]/g, "");
        n = digits ? Number(digits) : NaN;
        if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
          markInvalid(el, vi ? `${labelVi}: chỉ được nhập số nguyên không âm hợp lệ.` : `${labelEn}: must be a valid non-negative integer.`);
          return false;
        }
      } else {
        if (integerOnly && /[.,]/.test(raw)) {
          markInvalid(el, vi ? `${labelVi}: chỉ nhập số nguyên, không dùng dấu chấm/phẩy.` : `${labelEn}: integer only.`);
          return false;
        }
        n = window.ppParseNum(raw);
        if (Number.isNaN(n)) {
          markInvalid(el, vi ? `${labelVi}: chỉ được nhập số hợp lệ.` : `${labelEn}: must be a valid number.`);
          return false;
        }
      }
      if (n < min || n > max) {
        const loc = vi ? "vi-VN" : "en-US";
        markInvalid(el, vi ? `${labelVi} không hợp lý (phải từ ${min.toLocaleString(loc)} đến ${max.toLocaleString(loc)}).` : `${labelEn} out of realistic range (${min.toLocaleString(loc)} - ${max.toLocaleString(loc)}).`);
        return false;
      }
      return true;
    };

    const rules = [
      ["rnd-progress", 0, 100, "Tiến độ (%)", "Progress (%)", true],
      ["rnd-number", 1, 20, "Đợt giám sát", "Monitoring round", true],
      ["de-pct", 0, 100, "Tiến độ (%)", "Progress (%)", true],
      ["f-members", 1, 30, "Số nhân khẩu", "Household size", true],
      ["f-amount", 0, 50000000000, "Kinh phí hỗ trợ (VNĐ)", "Support amount (VND)", true],
      ["sup-cash", 0, 50000000000, "Tiền mặt (VNĐ)", "Cash (VND)", true],
      ["sup-inkind-value", 0, 50000000000, "Giá trị hiện vật (VNĐ)", "In-kind value (VND)", true],
      ["sup-counterpart", 0, 50000000000, "Đối ứng (VNĐ)", "Counterpart (VND)", true],
      ["da-bplan", 0, 50000000000, "Dự toán (VNĐ)", "Planned budget (VND)", true],
      ["da-bact", 0, 50000000000, "Thực chi (VNĐ)", "Actual budget (VND)", true],
      ["db-plan", 0, 50000000000, "Dự toán (VNĐ)", "Planned budget (VND)", true],
      ["db-disb", 0, 50000000000, "Đã giải ngân (VNĐ)", "Disbursed (VND)", true],
      ["f-lat", 8, 24, "Vĩ độ (Lat)", "Latitude", false],
      ["f-lng", 102, 110, "Kinh độ (Lng)", "Longitude", false],
      ["dp-lat", 8, 24, "Vĩ độ (Lat)", "Latitude", false],
      ["dp-lng", 102, 110, "Kinh độ (Lng)", "Longitude", false],
      ["dl-tot", 1, 5000, "Tổng số hộ", "Total households", true],
      ["dl-poor", 0, 5000, "Số hộ nghèo", "Poor households", true],
      ["dp-year", 2024, 2035, "Năm báo cáo", "Report year", true],
      ["mn-m-present", 0, 500, "Số trẻ có mặt", "Children present", true],
      ["mn-m-full", 0, 500, "Số trẻ uống hết (150ml)", "Children drank full (150ml)", true],
      ["mn-m-liters", 0, 200, "Số lít sữa", "Milk liters", false],
    ];
    for (const r of rules) {
      if (!checkRange(...r)) return false;
    }

    // 2b. Password minimum length check (matching backend MIN_PASSWORD = 8)
    const pwFields = form.querySelectorAll('#pw-new, #pw-confirm, #u-password, #reg-pass, #fp-newpass, input[type="password"][autocomplete="new-password"]');
    for (const pwEl of pwFields) {
      if (pwEl.disabled || pwEl.offsetParent === null) continue;
      if (pwEl.value && pwEl.value.length < 8) {
        markInvalid(pwEl, vi ? `${fieldLabel(pwEl)}: mật khẩu phải có ít nhất 8 ký tự.` : `${fieldLabel(pwEl)}: password must be at least 8 characters.`);
        return false;
      }
    }
    const pwNew = form.querySelector("#pw-new");
    const pwConfirm = form.querySelector("#pw-confirm");
    if (pwNew && pwConfirm && pwNew.offsetParent !== null && pwConfirm.offsetParent !== null && pwNew.value !== pwConfirm.value) {
      markInvalid(pwConfirm, vi ? "Mật khẩu xác nhận không khớp." : "Confirm password does not match.");
      return false;
    }

    // 3. Cross-field logic checks
    const sd = form.querySelector("#da-sd")?.value;
    const ed = form.querySelector("#da-ed")?.value;
    if (sd && ed && ed < sd) {
      markInvalid(form.querySelector("#da-ed"), vi ? "Ngày kết thúc không thể trước ngày bắt đầu!" : "End date cannot be before start date!");
      return false;
    }

    const dlTot = form.querySelector("#dl-tot");
    const dlPoor = form.querySelector("#dl-poor");
    if (dlTot && dlPoor && Number(dlPoor.value || 0) > Number(dlTot.value || 0)) {
      markInvalid(dlPoor, vi ? "Số hộ nghèo không thể lớn hơn tổng số hộ!" : "Poor households cannot exceed total households!");
      return false;
    }

    const mnCh = form.querySelector("#mn-m-present");
    const mnSv = form.querySelector("#mn-m-full");
    if (mnCh && mnSv && Number(mnSv.value || 0) > Number(mnCh.value || 0)) {
      markInvalid(mnSv, vi ? "Số trẻ uống hết không thể vượt quá số trẻ có mặt!" : "Drank-full count cannot exceed children present!");
      return false;
    }

    return true;
  };

  document.addEventListener("submit", (e) => {
    const form = e.target;
    if (!form || form.tagName !== "FORM") return;
    if (form.id === "login-form") return;
    if (!window.ppValidateForm(form)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  new MutationObserver(() => markRequiredStars()).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", markRequiredStars);

  // ============================================================================
  // WORKPLAN SCHEDULE & PROGRESS ALERT ENGINE + NOTIFICATION BELL
  // ============================================================================
  window.ppComputeActivityAlert = function (act) {
    const vi = isVi();
    if (!act) return { level: "ok", label: "", cls: "" };
    if (act.status === "completed") {
      return { level: "ok", label: vi ? "Hoàn thành" : "Completed", cls: "pp-alt-ok", daysLeft: 999 };
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    const endStr = act.end_date || "";
    const startStr = act.start_date || "";
    if (!endStr) {
      return { level: "ok", label: vi ? "Đang theo dõi" : "Active", cls: "pp-alt-info", daysLeft: 999 };
    }
    const msDay = 86400000;
    const tNow = new Date(todayStr + "T00:00:00Z").getTime();
    const tEnd = new Date(endStr + "T00:00:00Z").getTime();
    const daysLeft = Math.round((tEnd - tNow) / msDay);

    if (daysLeft < 0) {
      const over = Math.abs(daysLeft);
      return {
        level: "overdue",
        daysLeft,
        label: vi ? `Quá hạn ${over} ngày` : `Overdue ${over}d`,
        cls: "pp-alt-red",
      };
    }
    if (daysLeft <= 14) {
      return {
        level: "due_soon",
        daysLeft,
        label: daysLeft === 0 ? (vi ? "Hết hạn hôm nay" : "Due today") : (vi ? `Còn ${daysLeft} ngày` : `${daysLeft}d left`),
        cls: "pp-alt-orange",
      };
    }
    // Check slow start if >70% of timeframe elapsed and still 'planned'
    if (startStr && act.status === "planned") {
      const tStart = new Date(startStr + "T00:00:00Z").getTime();
      if (tEnd > tStart && tNow > tStart) {
        const pctElapsed = (tNow - tStart) / (tEnd - tStart);
        if (pctElapsed >= 0.7) {
          return {
            level: "due_soon",
            daysLeft,
            label: vi ? `Chậm triển khai (${daysLeft} ngày)` : `Slow start (${daysLeft}d left)`,
            cls: "pp-alt-orange",
          };
        }
      }
    }
    if (daysLeft <= 30) {
      return {
        level: "upcoming",
        daysLeft,
        label: vi ? `Sắp tới hạn (${daysLeft} ngày)` : `Upcoming (${daysLeft}d)`,
        cls: "pp-alt-yellow",
      };
    }
    return {
      level: "ok",
      daysLeft,
      label: vi ? "Đúng tiến độ" : "On track",
      cls: "pp-alt-ok",
    };
  };

  window.ppCollectAllAlerts = function () {
    const vi = isVi();
    const alerts = [];
    const acts = (window.PP && Array.isArray(PP.activities)) ? PP.activities : [];
    acts.forEach(a => {
      const al = window.ppComputeActivityAlert(a);
      if (al.level === "overdue" || al.level === "due_soon" || al.level === "upcoming") {
        alerts.push({
          severity: al.level === "overdue" ? 1 : al.level === "due_soon" ? 2 : 3,
          cls: al.cls,
          badge: al.label,
          title: vi ? a.title_vi : (a.title_en || a.title_vi),
          sub: `${a.target_group_code} • ${a.start_date || "?"} → ${a.end_date || "?"}`,
          action: `if(typeof go==='function'){go('propoor_plan');}`,
        });
      }
    });

    const hhs = (window.S && Array.isArray(S.households)) ? S.households : [];
    hhs.forEach(h => {
      if (h.risk_flag || (Number(h.progress || 0) > 0 && Number(h.progress) < 50)) {
        alerts.push({
          severity: h.risk_flag ? 1 : 2,
          cls: h.risk_flag ? "pp-alt-red" : "pp-alt-orange",
          badge: h.risk_flag ? (vi ? "Cảnh báo rủi ro" : "Risk flag") : (vi ? `Tiến độ ${h.progress}%` : `Progress ${h.progress}%`),
          title: `${h.smart_id} — ${h.head_name}`,
          sub: `${h.target_group_code || ""} • ${vi ? (h.village_vi || "") : (h.village_en || "")}`,
          action: `if(typeof openProfile==='function'){openProfile(${h.id});}`,
        });
      }
    });

    alerts.sort((a, b) => a.severity - b.severity);
    return alerts;
  };

  let _alertBootToasted = false;
  window.refreshScheduleAlertsUI = function () {
    const btn = document.getElementById("pp-alert-bell");
    const cntEl = document.getElementById("pp-alert-cnt");
    const panel = document.getElementById("pp-alert-panel");
    if (!btn || !cntEl || !panel) return;
    const vi = isVi();
    const alerts = window.ppCollectAllAlerts();
    const urgent = alerts.filter(a => a.severity <= 2).length;
    cntEl.textContent = String(alerts.length);
    cntEl.style.display = alerts.length ? "inline-flex" : "none";
    btn.classList.toggle("has-urgent", urgent > 0);

    if (!alerts.length) {
      panel.innerHTML = `<div style="padding:14px;text-align:center;color:#15803D;font-weight:700;">✅ ${vi ? "Tất cả kế hoạch và hộ hưởng lợi đều đúng tiến độ" : "All plans and households are on track"}</div>`;
    } else {
      panel.innerHTML = `
        <div class="pp-alert-panel-head">
          <span>🔔 ${vi ? "Cảnh báo Thời gian & Tiến độ" : "Schedule & Progress Alerts"} (${alerts.length})</span>
          <button type="button" class="btn ghost sm" onclick="document.getElementById('pp-alert-panel').classList.remove('on')">✕</button>
        </div>
        <div class="pp-alert-panel-list">
          ${alerts.slice(0, 25).map(a => `
            <div class="pp-alert-item" onclick="${a.action};document.getElementById('pp-alert-panel').classList.remove('on')">
              <span class="pp-alt-badge ${a.cls}">${a.badge}</span>
              <div class="pp-alert-txt">
                <b>${typeof esc === "function" ? esc(a.title) : a.title}</b>
                <small>${typeof esc === "function" ? esc(a.sub) : a.sub}</small>
              </div>
            </div>
          `).join("")}
        </div>`;
    }

    if (!_alertBootToasted && urgent > 0 && typeof toast === "function") {
      _alertBootToasted = true;
      setTimeout(() => {
        toast(vi ? `🔔 Có ${urgent} cảnh báo quá hạn / chậm tiến độ — bấm chuông góc phải để xem!` : `🔔 ${urgent} overdue/slow alerts — click the bell icon to view!`);
      }, 900);
    }
  };

  window.toggleAlertPanel = function (ev) {
    if (ev) ev.stopPropagation();
    const panel = document.getElementById("pp-alert-panel");
    if (!panel) return;
    window.refreshScheduleAlertsUI();
    panel.classList.toggle("on");
  };

  document.addEventListener("click", (e) => {
    const wrap = document.getElementById("pp-alert-wrap");
    const panel = document.getElementById("pp-alert-panel");
    if (panel && wrap && !wrap.contains(e.target)) panel.classList.remove("on");
  });
})();
