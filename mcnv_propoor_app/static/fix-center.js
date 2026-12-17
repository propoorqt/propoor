/* PRO-POOR Fix Center UI — Runtime Error Capture & User Feedback Reporter
   Pure bilingual VI/EN matching getLang(). Never auto-sends without explicit user action. */
(function (global) {
  "use strict";

  const MAX_ERRORS = 15;
  const errBuffer = [];
  let bannerEl = null;
  let bannerTimer = null;

  function isVi() {
    return typeof global.getLang === "function" ? global.getLang() !== "en" : true;
  }

  function escHtml(s) {
    if (typeof global.esc === "function") return global.esc(s);
    return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function detectActiveModule() {
    const view = (typeof global.S !== "undefined" && global.S && global.S.view) ? String(global.S.view) : "general";
    const blk = (typeof global.PP !== "undefined" && global.PP && global.PP.activeBlock && global.PP.activeBlock !== "ALL")
      ? String(global.PP.activeBlock)
      : "";
    if (view === "propoor_ops" || view === "tht_portal") return "propoor_ops";
    if (view === "mn_milk" || view === "mn_portal") return "mn_kindergarten";
    if (view === "ho_plans") return "ho_plans";
    if (view === "map") return "webgis_map";
    if (view === "households") return blk ? `households_${blk.toLowerCase()}` : "households";
    if (view === "me") return "me_monitoring";
    if (view === "propoor_indicators" || view === "propoor_plan" || view === "propoor_budget" || view === "propoor_coord" || view === "propoor_leaders") return view;
    if (view === "propoor_photos") return "photo_logs";
    if (view === "users" || view === "audit" || view === "safety") return "admin_" + view;
    if (view === "offline") return "offline_sync";
    if (view === "forms") return "planning_forms";
    if (view === "reports") return "reports_export";
    if (view === "dashboard" || view === "portal") return view;
    return view || "general";
  }

  function moduleChoices() {
    const vi = isVi();
    return [
      ["portal", vi ? "Trang chủ (Cổng 04 Chuyên đề)" : "Home Portal (4 Blocks)"],
      ["dashboard", vi ? "Bảng điều khiển KPI" : "KPI Dashboard"],
      ["households", vi ? "Danh sách & Hồ sơ Thành viên" : "Member Profiles & List"],
      ["webgis_map", vi ? "Bản đồ WebGIS & GPS" : "WebGIS Map & GPS"],
      ["me_monitoring", vi ? "Giám sát & Đánh giá (M&E)" : "M&E Monitoring Rounds"],
      ["ho_plans", vi ? "Kế hoạch Hộ cá thể (HO)" : "Individual Household Plans (HO)"],
      ["propoor_ops", vi ? "Sổ tay Vận hành & Tổ hợp tác (THT)" : "Operations Suite & Cooperatives (THT)"],
      ["mn_kindergarten", vi ? "Trường Mầm non (Sữa hạt / Vườn rau)" : "Kindergarten (Nut Milk / Garden)"],
      ["propoor_indicators", vi ? "Chỉ số & Báo cáo Tổng hợp" : "Indicators & Consolidated Reports"],
      ["propoor_plan", vi ? "Kế hoạch & Đánh giá Hoạt động" : "Workplan & Activity Evaluation"],
      ["propoor_budget", vi ? "Bảng Ngân sách & Giải ngân" : "Budget & Disbursement Ledger"],
      ["propoor_leaders", vi ? "Danh sách Trưởng thôn" : "Village Leaders"],
      ["propoor_coord", vi ? "Tổ Điều phối" : "Coordination Team"],
      ["photo_logs", vi ? "Nhật ký & Thư viện Ảnh" : "Photo Logs & Gallery"],
      ["planning_forms", vi ? "Phiếu Kế hoạch / Biểu mẫu" : "Planning Forms"],
      ["reports_export", vi ? "Báo cáo & Xuất Excel / CSV" : "Reports & Excel / CSV Export"],
      ["offline_sync", vi ? "Ngoại tuyến & Đồng bộ" : "Offline & Sync"],
      ["admin_users", vi ? "Người dùng & Phân quyền" : "Users & Permissions"],
      ["general", vi ? "Chung / Giao diện hệ thống" : "General / Application UI"],
    ];
  }

  function recordRuntimeError(entry) {
    const msg = String(entry.message || "").trim();
    if (!msg) return;
    // Ignore benign ResizeObserver browser noise
    if (/ResizeObserver loop/i.test(msg)) return;
    const rec = {
      time: new Date().toISOString(),
      module: detectActiveModule(),
      message: msg.slice(0, 1200),
      stack: String(entry.stack || "").slice(0, 8000),
      source: String(entry.source || ""),
    };
    errBuffer.push(rec);
    if (errBuffer.length > MAX_ERRORS) errBuffer.shift();
    showErrorToast(rec);
  }

  function showErrorToast(rec) {
    if (!document.body) return;
    const vi = isVi();
    if (!bannerEl || !document.body.contains(bannerEl)) {
      bannerEl = document.createElement("div");
      bannerEl.id = "pp-fix-center-toast";
      bannerEl.style.cssText = [
        "position:fixed",
        "left:14px",
        "bottom:70px",
        "z-index:9998",
        "background:#7C2D12",
        "color:#FFFBEB",
        "border:1px solid #FDBA74",
        "border-radius:10px",
        "padding:8px 12px",
        "box-shadow:0 8px 24px rgba(0,0,0,0.22)",
        "display:flex",
        "align-items:center",
        "gap:8px",
        "max-width:min(420px,calc(100vw - 28px))",
        "font-size:12.5px",
      ].join(";");
      document.body.appendChild(bannerEl);
    }
    bannerEl.innerHTML = `
      <span style="font-size:15px;flex-shrink:0;">🛠️</span>
      <span style="flex:1;line-height:1.35;">${escHtml(vi ? "Phát hiện lỗi — Bấm để gửi Fix Center" : "Error detected — Send to Fix Center")}</span>
      <button type="button" id="pp-fc-toast-open" style="background:#F59E0B;color:#1E293B;border:none;border-radius:6px;padding:4px 9px;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap;">${escHtml(vi ? "Gửi Fix Center" : "Fix Center")}</button>
      <button type="button" id="pp-fc-toast-dismiss" aria-label="Close" style="background:transparent;color:#FED7AA;border:none;font-size:14px;cursor:pointer;padding:2px 4px;">✕</button>
    `;
    const openBtn = document.getElementById("pp-fc-toast-open");
    const disBtn = document.getElementById("pp-fc-toast-dismiss");
    if (openBtn) {
      openBtn.onclick = function () {
        if (bannerEl) bannerEl.remove();
        openFixCenter({
          report_type: "crash",
          module_name: rec.module,
          error_message: rec.message,
          stack_trace: rec.stack,
        });
      };
    }
    if (disBtn) {
      disBtn.onclick = function () {
        if (bannerEl) bannerEl.remove();
      };
    }
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      if (bannerEl && document.body.contains(bannerEl)) bannerEl.remove();
    }, 15000);
  }

  global.addEventListener("error", function (ev) {
    try {
      const err = ev && ev.error;
      const loc = ev && ev.filename ? `${ev.filename}:${ev.lineno || 0}:${ev.colno || 0}` : "";
      recordRuntimeError({
        message: (ev && ev.message) || (err && err.message) || "Runtime error",
        stack: (err && err.stack) || loc,
        source: loc,
      });
    } catch (_) {}
  });

  global.addEventListener("unhandledrejection", function (ev) {
    try {
      const reason = ev ? ev.reason : null;
      const msg = reason instanceof Error
        ? reason.message
        : (typeof reason === "string" ? reason : JSON.stringify(reason || "Unhandled promise rejection"));
      if (msg === "401") return;
      recordRuntimeError({
        message: "UnhandledRejection: " + msg,
        stack: reason && reason.stack ? reason.stack : "",
        source: "promise",
      });
    } catch (_) {}
  });

  function captureQuickViewportCanvas() {
    return new Promise((resolve) => {
      try {
        // Prefer an existing visible canvas (e.g., Chart.js or map canvas) or draw a diagnostic context card PNG
        const canvases = [...document.querySelectorAll("canvas")].filter(c => {
          const r = c.getBoundingClientRect();
          return r.width > 120 && r.height > 80;
        });
        if (canvases.length) {
          try {
            const dataUrl = canvases[0].toDataURL("image/png");
            if (dataUrl && dataUrl.length < 1_500_000) return resolve(dataUrl);
          } catch (_) {}
        }
        const cv = document.createElement("canvas");
        cv.width = 960;
        cv.height = 540;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#F8FAFC";
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.fillStyle = "#1B5E20";
        ctx.fillRect(0, 0, cv.width, 62);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 22px Arial, sans-serif";
        ctx.fillText("PRO-POOR M&E — Diagnostic Snapshot", 24, 39);
        ctx.fillStyle = "#0F172A";
        ctx.font = "15px monospace";
        const infoLines = [
          "Time: " + new Date().toISOString(),
          "URL: " + location.href,
          "View: " + detectActiveModule(),
          "Viewport: " + window.innerWidth + "x" + window.innerHeight,
          "Online: " + navigator.onLine,
          "WebVer: " + (typeof global.APP_WEB_VERSION !== "undefined" ? global.APP_WEB_VERSION : "175"),
          "Recent errors: " + errBuffer.length,
        ];
        if (errBuffer.length) {
          const last = errBuffer[errBuffer.length - 1];
          infoLines.push("Last error: " + last.message.slice(0, 100));
        }
        infoLines.forEach((ln, idx) => ctx.fillText(ln, 24, 105 + idx * 30));
        resolve(cv.toDataURL("image/png"));
      } catch (_) {
        resolve("");
      }
    });
  }

  function readImageFileAsPngB64(file) {
    return new Promise((resolve) => {
      if (!file) return resolve("");
      const reader = new FileReader();
      reader.onload = function () {
        const res = String(reader.result || "");
        if (res.length <= 1_900_000) return resolve(res);
        // Downscale oversized screenshots to stay below backend 1.6MB decoded limit
        const img = new Image();
        img.onload = function () {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const cv = document.createElement("canvas");
          cv.width = Math.max(1, Math.round(img.width * scale));
          cv.height = Math.max(1, Math.round(img.height * scale));
          cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL("image/png"));
        };
        img.onerror = () => resolve("");
        img.src = res;
      };
      reader.onerror = () => resolve("");
      reader.readAsDataURL(file);
    });
  }

  function openFixCenter(prefill) {
    if (typeof global.closeRibbonDropdown === "function") global.closeRibbonDropdown();
    const existing = document.getElementById("modal-fix-center");
    if (existing) existing.remove();

    const vi = isVi();
    const pf = prefill || {};
    const lastErr = errBuffer.length ? errBuffer[errBuffer.length - 1] : null;
    const initMod = pf.module_name || (pf.report_type === "crash" && lastErr ? lastErr.module : detectActiveModule());
    const initType = pf.report_type || (pf.error_message ? "crash" : "manual");
    const initErrMsg = pf.error_message || "";
    const initStack = pf.stack_trace || "";
    const curUser = (typeof global.me !== "undefined" && global.me) ? global.me : {};
    const curUsername = String(curUser.username || "").trim().toLowerCase();
    const isOwner = curUsername === "locvutrung";
    const initContact = pf.user_contact || curUser.phone || curUser.email || "";

    const choices = moduleChoices();
    if (!choices.some(([code]) => code === initMod)) {
      choices.unshift([initMod, initMod]);
    }

    let screenshotB64 = "";
    const appVer = "web-v" + (typeof global.APP_WEB_VERSION !== "undefined" ? global.APP_WEB_VERSION : 175);
    const devInfo = `${navigator.userAgent || "browser"} (${window.innerWidth}x${window.innerHeight})`;

    const modalHtml = `
      <div class="modal-backdrop on" id="modal-fix-center" style="z-index:10050;" onclick="if(event.target===this)this.remove()">
        <div class="modal-box" style="max-width:640px;width:95vw;max-height:92vh;overflow-y:auto;">
          <div class="modal-head">
            <h3>🛠️ ${escHtml(isOwner
              ? (vi ? "Fix Center — Yêu cầu & Sửa lỗi ngay" : "Fix Center — Direct Request & Auto-Fix")
              : (vi ? "Fix Center — Góp ý & Báo lỗi hệ thống" : "Fix Center — Feedback & Issue Report"))}</h3>
            <button type="button" class="x-btn" id="fc-btn-x">✕</button>
          </div>
          <p class="muted" style="font-size:12.5px;margin-bottom:10px;">
            ${escHtml(isOwner
              ? (vi
                ? "Tài khoản chủ dự án (locvutrung): có quyền gửi yêu cầu và kích hoạt sửa lỗi ngay từ Fix Center."
                : "Project owner account (locvutrung): authorized to submit requests and trigger immediate fix from Fix Center.")
              : (vi
                ? "Góp ý / báo lỗi của bạn sẽ được tạo mã phiếu (PP-XXXX), phân tích nguyên nhân và chuyển chờ quản trị viên duyệt sửa."
                : "Your feedback/report creates a ticket (PP-XXXX), is analyzed automatically, and awaits administrator approval before fixing."))}
          </p>
          <form id="fc-form">
            <div class="form-grid">
              ${isOwner ? `
              <div class="full" style="background:#ECFDF5;border:1px solid #86EFAC;border-radius:8px;padding:8px 10px;">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;font-weight:700;color:#166534;">
                  <input type="checkbox" id="fc-auto-fix" checked>
                  <span>⚡ ${escHtml(vi ? "Gửi yêu cầu & sửa lỗi ngay trên Mac mini (quyền locvutrung)" : "Submit & auto-fix immediately on Mac mini (locvutrung)")}</span>
                </label>
              </div>` : ""}
              <div>
                <label class="fl">${escHtml(vi ? "Phân hệ / Màn hình" : "Module / Screen")}</label>
                <select id="fc-module">
                  ${choices.map(([k, lbl]) => `<option value="${escHtml(k)}" ${k === initMod ? "selected" : ""}>${escHtml(lbl)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label class="fl">${escHtml(vi ? "Liên hệ (SĐT / Email — tùy chọn)" : "Contact (Phone / Email — optional)")}</label>
                <input type="text" id="fc-contact" maxlength="160" value="${escHtml(initContact)}" placeholder="${escHtml(vi ? "SĐT hoặc email liên hệ lại" : "Phone or email")}">
              </div>
              ${errBuffer.length ? `
              <div class="full">
                <label class="fl">${escHtml(vi ? `Lỗi JS vừa ghi nhận (${errBuffer.length} lỗi gần nhất)` : `Captured JS Runtime Errors (last ${errBuffer.length})`)}</label>
                <select id="fc-recent-err">
                  <option value="">${escHtml(vi ? "-- Không đính kèm lỗi tự động --" : "-- Do not attach captured error --")}</option>
                  ${errBuffer.slice().reverse().map((er, idx) => {
                    const realIdx = errBuffer.length - 1 - idx;
                    const sel = (initErrMsg && er.message === initErrMsg) ? "selected" : "";
                    return `<option value="${realIdx}" ${sel}>[${escHtml(er.time.slice(11, 19))}] ${escHtml(er.module)} — ${escHtml(er.message.slice(0, 85))}</option>`;
                  }).join("")}
                </select>
              </div>` : ""}
              <div class="full" id="fc-err-wrap" style="${initErrMsg ? "" : "display:none;"}">
                <label class="fl">${escHtml(vi ? "Tóm tắt lỗi kỹ thuật" : "Technical Error Summary")}</label>
                <input type="text" id="fc-err-msg" maxlength="1500" value="${escHtml(initErrMsg)}" placeholder="${escHtml(vi ? "Thông báo lỗi..." : "Error message...")}">
                <input type="hidden" id="fc-stack" value="${escHtml(initStack)}">
                <input type="hidden" id="fc-type" value="${escHtml(initType)}">
              </div>
              <div class="full">
                <label class="fl">${escHtml(vi ? "Mô tả sự cố / Đề xuất của bạn *" : "Describe the issue / suggestion *")}</label>
                <textarea id="fc-note" rows="3" maxlength="2000" placeholder="${escHtml(vi ? "Bạn đang thao tác ở bước nào, kết quả mong muốn là gì?" : "What step were you performing and what did you expect?")}"></textarea>
              </div>
              <div class="full" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:8px 10px;">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;font-weight:600;">
                  <input type="checkbox" id="fc-attach-shot">
                  <span>📷 ${escHtml(vi ? "Đính kèm ảnh chụp màn hình (tùy chọn)" : "Attach screenshot (optional)")}</span>
                </label>
                <div id="fc-shot-controls" style="display:none;margin-top:8px;">
                  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                    <input type="file" id="fc-shot-file" accept="image/*" style="font-size:12px;">
                    <button type="button" class="btn ghost sm" id="fc-shot-snap">🖼️ ${escHtml(vi ? "Chụp nhanh ngữ cảnh hiện tại" : "Capture Quick Snapshot")}</button>
                  </div>
                  <div id="fc-shot-status" class="muted" style="font-size:11.5px;margin-top:4px;"></div>
                </div>
              </div>
              <div class="full">
                <label class="fl">${escHtml(vi ? "Xem trước dữ liệu gửi (JSON)" : "Live Payload Preview (JSON)")}</label>
                <pre id="fc-json-preview" style="background:#0F172A;color:#E2E8F0;padding:8px 10px;border-radius:8px;font-size:11.5px;max-height:150px;overflow:auto;white-space:pre-wrap;word-break:break-word;margin:0;"></pre>
              </div>
            </div>
            <div id="fc-result" style="display:none;margin-top:10px;padding:10px 12px;border-radius:8px;font-size:13px;"></div>
            <div class="form-actions" style="margin-top:12px;">
              <button type="button" class="btn ghost" id="fc-btn-close">${escHtml(vi ? "Đóng" : "Close")}</button>
              <button type="submit" class="btn" id="fc-btn-send">${escHtml(isOwner
                ? (vi ? "⚡ Gửi yêu cầu & Sửa ngay" : "⚡ Send & Fix Now")
                : (vi ? "📨 Gửi góp ý / Báo lỗi" : "📨 Send Feedback"))}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", modalHtml);
    const modal = document.getElementById("modal-fix-center");
    const modEl = document.getElementById("fc-module");
    const contactEl = document.getElementById("fc-contact");
    const autoFixChk = document.getElementById("fc-auto-fix");
    const recentEl = document.getElementById("fc-recent-err");
    const errWrap = document.getElementById("fc-err-wrap");
    const errMsgEl = document.getElementById("fc-err-msg");
    const stackEl = document.getElementById("fc-stack");
    const typeEl = document.getElementById("fc-type");
    const noteEl = document.getElementById("fc-note");
    const shotChk = document.getElementById("fc-attach-shot");
    const shotCtrl = document.getElementById("fc-shot-controls");
    const shotFile = document.getElementById("fc-shot-file");
    const shotSnap = document.getElementById("fc-shot-snap");
    const shotStatus = document.getElementById("fc-shot-status");
    const previewEl = document.getElementById("fc-json-preview");
    const resultEl = document.getElementById("fc-result");
    const sendBtn = document.getElementById("fc-btn-send");

    function buildPayload() {
      const hasErr = Boolean((errMsgEl && errMsgEl.value.trim()) || (stackEl && stackEl.value.trim()));
      const isApk = typeof global.isAndroidApk === "function" && global.isAndroidApk();
      const wantAutoFix = Boolean(isOwner && autoFixChk && autoFixChk.checked);
      return {
        source: isApk ? "apk" : "webapp",
        report_type: hasErr ? "crash" : (typeEl ? typeEl.value : "manual"),
        action_mode: wantAutoFix ? "auto_fix" : "feedback",
        module_name: modEl ? modEl.value : "general",
        error_message: errMsgEl ? errMsgEl.value.trim() : "",
        stack_trace: stackEl ? stackEl.value : "",
        user_note: noteEl ? noteEl.value.trim() : "",
        user_contact: contactEl ? contactEl.value.trim() : "",
        app_version: appVer,
        device_info: devInfo,
        language: vi ? "vi" : "en",
        screenshot_png_b64: (shotChk && shotChk.checked) ? screenshotB64 : "",
      };
    }

    function updatePreview() {
      const p = buildPayload();
      const shown = Object.assign({}, p);
      if (shown.screenshot_png_b64) {
        const kb = Math.round((shown.screenshot_png_b64.length * 0.75) / 1024);
        shown.screenshot_png_b64 = `[PNG base64 ~${kb} KB]`;
      }
      if (shown.stack_trace && shown.stack_trace.length > 260) {
        shown.stack_trace = shown.stack_trace.slice(0, 260) + " ...";
      }
      if (previewEl) previewEl.textContent = JSON.stringify(shown, null, 2);
    }

    document.getElementById("fc-btn-x").onclick = () => modal.remove();
    document.getElementById("fc-btn-close").onclick = () => modal.remove();

    if (recentEl) {
      recentEl.onchange = function () {
        if (this.value === "") {
          if (errMsgEl) errMsgEl.value = "";
          if (stackEl) stackEl.value = "";
          if (typeEl) typeEl.value = "manual";
          if (errWrap) errWrap.style.display = "none";
        } else {
          const rec = errBuffer[Number(this.value)];
          if (rec) {
            if (errMsgEl) errMsgEl.value = rec.message;
            if (stackEl) stackEl.value = rec.stack;
            if (typeEl) typeEl.value = "crash";
            if (errWrap) errWrap.style.display = "";
          }
        }
        updatePreview();
      };
    }

    if (shotChk) {
      shotChk.onchange = async function () {
        shotCtrl.style.display = this.checked ? "block" : "none";
        if (this.checked && !screenshotB64) {
          screenshotB64 = await captureQuickViewportCanvas();
          if (shotStatus) {
            const kb = Math.round((screenshotB64.length * 0.75) / 1024);
            shotStatus.textContent = screenshotB64
              ? (vi ? `Đã tạo ảnh chụp ngữ cảnh (~${kb} KB). Bạn có thể chọn tệp ảnh khác ở trên.` : `Diagnostic snapshot ready (~${kb} KB). You can also upload an image file above.`)
              : "";
          }
        }
        updatePreview();
      };
    }

    if (shotFile) {
      shotFile.onchange = async function () {
        const f = this.files && this.files[0];
        if (!f) return;
        screenshotB64 = await readImageFileAsPngB64(f);
        if (shotStatus) {
          const kb = Math.round((screenshotB64.length * 0.75) / 1024);
          shotStatus.textContent = screenshotB64
            ? (vi ? `Đã đính kèm ảnh: ${f.name} (~${kb} KB)` : `Attached image: ${f.name} (~${kb} KB)`)
            : (vi ? "Không đọc được tệp ảnh" : "Could not read image file");
        }
        updatePreview();
      };
    }

    if (shotSnap) {
      shotSnap.onclick = async function () {
        screenshotB64 = await captureQuickViewportCanvas();
        if (shotStatus) {
          const kb = Math.round((screenshotB64.length * 0.75) / 1024);
          shotStatus.textContent = vi ? `Đã chụp lại ngữ cảnh (~${kb} KB)` : `Recaptured snapshot (~${kb} KB)`;
        }
        updatePreview();
      };
    }

    if (autoFixChk) {
      autoFixChk.onchange = function () {
        if (sendBtn && sendBtn.style.display !== "none") {
          sendBtn.textContent = this.checked
            ? (vi ? "⚡ Gửi yêu cầu & Sửa ngay" : "⚡ Send & Fix Now")
            : (vi ? "📨 Gửi góp ý / Phân tích" : "📨 Send for Analysis");
        }
        updatePreview();
      };
    }

    [modEl, contactEl, errMsgEl, noteEl].forEach(el => {
      if (el) el.addEventListener("input", updatePreview);
      if (el) el.addEventListener("change", updatePreview);
    });

    document.getElementById("fc-form").onsubmit = async function (e) {
      e.preventDefault();
      const payload = buildPayload();
      if (!payload.error_message && !payload.user_note && !payload.stack_trace) {
        if (typeof global.toast === "function") {
          global.toast(vi ? "Vui lòng nhập mô tả sự cố trước khi gửi" : "Please describe the issue before sending", true);
        }
        if (noteEl) noteEl.focus();
        return;
      }
      sendBtn.disabled = true;
      const origTxt = sendBtn.textContent;
      sendBtn.textContent = vi ? "Đang gửi..." : "Sending...";
      try {
        const tok = localStorage.getItem("mcnv_token") || (typeof global.token === "string" ? global.token : "");
        const res = await fetch("/api/fix-center/report", {
          method: "POST",
          headers: Object.assign(
            { "Content-Type": "application/json" },
            tok ? { Authorization: "Bearer " + tok } : {}
          ),
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || (vi ? `Lỗi gửi báo cáo (HTTP ${res.status})` : `Failed to submit (HTTP ${res.status})`));
        }
        const ticket = data.ticket_id || ("PP-" + String(data.id || "").padStart(4, "0"));
        const isAutoFix = data.fix_policy === "auto_fix";
        const statusMsg = isAutoFix
          ? (vi ? "Đã gửi yêu cầu và kích hoạt sửa lỗi ngay!" : "Submitted and immediate fix triggered!")
          : (vi ? "Đã tiếp nhận góp ý — Hệ thống sẽ phân tích lỗi và chờ quản trị viên duyệt sửa." : "Feedback received — Issue will be analyzed and await admin approval.");
        resultEl.style.display = "block";
        resultEl.style.background = "#F0FDF4";
        resultEl.style.border = "1px solid #86EFAC";
        resultEl.style.color = "#166534";
        resultEl.innerHTML = `✅ <b>${escHtml(statusMsg)}</b> ` +
          `${escHtml(vi ? "Mã phiếu:" : "Ticket ID:")} <code><b>${escHtml(ticket)}</b></code>`;
        if (typeof global.toast === "function") {
          global.toast(vi ? `Đã gửi Fix Center — Mã phiếu ${ticket}` : `Sent to Fix Center — Ticket ${ticket}`);
        }
        sendBtn.style.display = "none";
      } catch (err) {
        resultEl.style.display = "block";
        resultEl.style.background = "#FEF2F2";
        resultEl.style.border = "1px solid #FECACA";
        resultEl.style.color = "#991B1B";
        resultEl.textContent = "❌ " + (err && err.message ? err.message : String(err));
        if (typeof global.toast === "function") {
          global.toast(err && err.message ? err.message : String(err), true);
        }
        sendBtn.disabled = false;
        sendBtn.textContent = origTxt;
      }
    };

    updatePreview();
  }

  global.openFixCenter = openFixCenter;
  global._fixCenterErrors = errBuffer;
})(window);
