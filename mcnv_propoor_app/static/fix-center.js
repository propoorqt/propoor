/* PRO-POOR Quick Feedback & Bug Reporter (LVTField-inspired minimalist UX)
   Works consistently across Desktop Website, Mobile Webapp/PWA, and Android APK.
   Preserves existing /api/fix-center/report backend & owner/user relay flows. */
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

  function ensureStyles() {
    if (document.getElementById("pp-fb-style")) return;
    const style = document.createElement("style");
    style.id = "pp-fb-style";
    style.textContent = `
      .pp-fb-box {
        max-width: 440px !important;
        width: 94vw !important;
        max-height: 92vh;
        overflow-y: auto;
        padding: 16px 18px 18px !important;
        border-radius: 14px !important;
      }
      .pp-fb-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 12px;
      }
      .pp-fb-title {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        font-size: 16px;
        font-weight: 800;
        color: #0F172A;
      }
      .pp-fb-title-ico {
        width: 30px;
        height: 30px;
        border-radius: 50%;
        background: #FFFBEB;
        border: 1px solid #FCD34D;
        color: #D97706;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .pp-fb-seg {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
        background: #F1F5F9;
        padding: 4px;
        border-radius: 10px;
        margin-bottom: 10px;
      }
      .pp-fb-seg button {
        border: none;
        background: transparent;
        color: #475569;
        font-size: 13px;
        font-weight: 700;
        padding: 7px 10px;
        border-radius: 7px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: background .15s, color .15s, box-shadow .15s;
      }
      .pp-fb-seg button.active {
        background: #FFFFFF;
        color: #1B5E20;
        box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
      }
      .pp-fb-seg button.active.bug {
        color: #B91C1C;
      }
      .pp-fb-owner {
        display: flex;
        align-items: center;
        gap: 8px;
        background: #ECFDF5;
        border: 1px solid #86EFAC;
        border-radius: 8px;
        padding: 7px 10px;
        margin-bottom: 10px;
        font-size: 12.5px;
        font-weight: 700;
        color: #166534;
        cursor: pointer;
      }
      .pp-fb-owner input { margin: 0; width: 15px; height: 15px; accent-color: #15803D; }
      .pp-fb-textarea {
        width: 100%;
        min-height: 96px;
        max-height: 200px;
        resize: vertical;
        border: 1.5px solid #CBD5E1;
        border-radius: 10px;
        padding: 10px 12px;
        font-family: inherit;
        font-size: 14px;
        line-height: 1.45;
        color: #0F172A;
        background: #FFFFFF;
        outline: none;
        box-sizing: border-box;
      }
      .pp-fb-textarea:focus {
        border-color: #1B5E20;
        box-shadow: 0 0 0 3px rgba(27, 94, 32, 0.12);
      }
      .pp-fb-hint {
        font-size: 11.5px;
        color: #64748B;
        margin: 4px 0 10px;
      }
      .pp-fb-auto-row {
        display: flex;
        align-items: center;
        gap: 8px;
        background: #F8FAFC;
        border: 1px solid #CBD5E1;
        border-radius: 9px;
        padding: 8px 10px;
        margin-bottom: 8px;
        cursor: pointer;
        font-size: 13px;
        font-weight: 600;
        color: #1E293B;
      }
      .pp-fb-auto-row.on {
        border-color: #86EFAC;
        background: #F0FDF4;
      }
      .pp-fb-auto-row input { margin: 0; width: 16px; height: 16px; accent-color: #1B5E20; }
      .pp-fb-preview {
        position: relative;
        margin-bottom: 10px;
        border-radius: 10px;
        overflow: hidden;
        border: 1px solid #CBD5E1;
        background: #0F172A;
      }
      .pp-fb-preview img {
        display: block;
        width: 100%;
        max-height: 155px;
        object-fit: cover;
      }
      .pp-fb-preview-rm {
        position: absolute;
        top: 6px;
        right: 6px;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: none;
        background: rgba(15, 23, 42, 0.72);
        color: #FFFFFF;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .pp-fb-preview-tag {
        position: absolute;
        left: 6px;
        bottom: 6px;
        background: rgba(15, 23, 42, 0.72);
        color: #FFFFFF;
        font-size: 11px;
        font-weight: 600;
        padding: 2px 7px;
        border-radius: 999px;
      }
      .pp-fb-img-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        margin-bottom: 12px;
      }
      .pp-fb-img-btn {
        border: 1px solid #CBD5E1;
        background: #FFFFFF;
        color: #1E293B;
        border-radius: 9px;
        padding: 8px 10px;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: background .15s, border-color .15s;
      }
      .pp-fb-img-btn:hover {
        background: #F8FAFC;
        border-color: #94A3B8;
      }
      .pp-fb-submit {
        width: 100%;
        border: none;
        background: #1B5E20;
        color: #FFFFFF;
        border-radius: 10px;
        padding: 11px 14px;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        transition: background .15s, opacity .15s;
      }
      .pp-fb-submit:hover:not(:disabled) { background: #14532D; }
      .pp-fb-submit:disabled { opacity: 0.55; cursor: not-allowed; }
      .pp-fb-err {
        margin-bottom: 10px;
        padding: 8px 10px;
        border-radius: 8px;
        background: #FEF2F2;
        border: 1px solid #FECACA;
        color: #991B1B;
        font-size: 12.5px;
        font-weight: 600;
      }
      .pp-fb-done {
        text-align: center;
        padding: 10px 6px 4px;
      }
      .pp-fb-done-ico {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background: #DCFCE7;
        color: #15803D;
        font-size: 24px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 10px;
      }
      .pp-fb-done h4 {
        margin: 0 0 6px;
        font-size: 16px;
        font-weight: 800;
        color: #0F172A;
      }
      .pp-fb-done p {
        margin: 0 0 12px;
        font-size: 13px;
        color: #475569;
        line-height: 1.45;
      }
      .pp-fb-ticket {
        display: inline-block;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
        font-weight: 700;
        color: #166534;
        background: #F0FDF4;
        border: 1px solid #BBF7D0;
        padding: 3px 10px;
        border-radius: 999px;
        margin-bottom: 14px;
      }
      @media (max-width: 520px) {
        .pp-fb-box {
          padding: 14px 14px 16px !important;
          border-radius: 14px !important;
        }
        .pp-fb-img-actions {
          grid-template-columns: 1fr 1fr;
          gap: 6px;
        }
        .pp-fb-img-btn {
          font-size: 12px;
          padding: 8px 6px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function recordRuntimeError(entry) {
    const msg = String(entry.message || "").trim();
    if (!msg) return;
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
        "background:#1E293B",
        "color:#F8FAFC",
        "border:1px solid #FCD34D",
        "border-radius:10px",
        "padding:8px 12px",
        "box-shadow:0 8px 24px rgba(0,0,0,0.22)",
        "display:flex",
        "align-items:center",
        "gap:8px",
        "max-width:min(380px,calc(100vw - 28px))",
        "font-size:12.5px",
      ].join(";");
      document.body.appendChild(bannerEl);
    }
    bannerEl.innerHTML = `
      <span style="font-size:15px;flex-shrink:0;">💡</span>
      <span style="flex:1;line-height:1.35;">${escHtml(vi ? "Có lỗi nhỏ — Gửi báo lỗi nhanh?" : "Something went wrong — Report?")}</span>
      <button type="button" id="pp-fc-toast-open" style="background:#F59E0B;color:#1E293B;border:none;border-radius:6px;padding:4px 9px;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap;">${escHtml(vi ? "Báo lỗi" : "Report")}</button>
      <button type="button" id="pp-fc-toast-dismiss" aria-label="Close" style="background:transparent;color:#CBD5E1;border:none;font-size:14px;cursor:pointer;padding:2px 4px;">✕</button>
    `;
    const openBtn = document.getElementById("pp-fc-toast-open");
    const disBtn = document.getElementById("pp-fc-toast-dismiss");
    if (openBtn) {
      openBtn.onclick = function () {
        if (bannerEl) bannerEl.remove();
        openFixCenter({
          report_type: "crash",
          mode: "bug",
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
    }, 12000);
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

  function hasNativeApkCapture() {
    return Boolean(global.ProPoorNative && typeof global.ProPoorNative.captureScreen === "function");
  }

  function captureNativeApkScreen() {
    if (!hasNativeApkCapture()) return "";
    try {
      const dataUrl = String(global.ProPoorNative.captureScreen() || "");
      return dataUrl.startsWith("data:image/") ? dataUrl : "";
    } catch (_) {
      return "";
    }
  }

  function compressImageDataUrl(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl) return resolve("");
      const img = new Image();
      img.onload = function () {
        try {
          const maxDim = 1280;
          const w = img.naturalWidth || img.width || 1;
          const h = img.naturalHeight || img.height || 1;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const cv = document.createElement("canvas");
          cv.width = Math.max(1, Math.round(w * scale));
          cv.height = Math.max(1, Math.round(h * scale));
          const ctx = cv.getContext("2d");
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, cv.width, cv.height);
          ctx.drawImage(img, 0, 0, cv.width, cv.height);
          let out = cv.toDataURL("image/jpeg", 0.84);
          if (out.length > 1_500_000) {
            out = cv.toDataURL("image/jpeg", 0.68);
          }
          resolve(out);
        } catch (_) {
          resolve(dataUrl.length <= 1_500_000 ? dataUrl : "");
        }
      };
      img.onerror = () => resolve("");
      img.src = dataUrl;
    });
  }

  function readImageBlobAsDataUrl(fileOrBlob) {
    return new Promise((resolve) => {
      if (!fileOrBlob) return resolve("");
      const reader = new FileReader();
      reader.onload = async function () {
        const res = String(reader.result || "");
        if (!res.startsWith("data:image/")) return resolve("");
        if (res.length <= 450_000) return resolve(res);
        resolve(await compressImageDataUrl(res));
      };
      reader.onerror = () => resolve("");
      reader.readAsDataURL(fileOrBlob);
    });
  }

  function captureVisibleCanvas() {
    const canvases = [...document.querySelectorAll("canvas")].filter(c => {
      const r = c.getBoundingClientRect();
      return r.width > 120 && r.height > 80 && r.bottom > 0 && r.right > 0;
    });
    for (const c of canvases) {
      try {
        const out = c.toDataURL("image/jpeg", 0.85);
        if (out && out.length > 1000 && out.length <= 1_500_000) return out;
      } catch (_) {}
    }
    return "";
  }

  async function captureBrowserDisplayFrame() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== "function") {
      return "";
    }
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { preferCurrentTab: true },
        audio: false,
      });
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      await new Promise((res, rej) => {
        video.onloadedmetadata = () => {
          video.play().then(res).catch(rej);
        };
        video.onerror = rej;
        setTimeout(() => rej(new Error("timeout")), 5000);
      });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const scale = Math.min(1, 1280 / Math.max(vw, vh));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(vw * scale));
      cv.height = Math.max(1, Math.round(vh * scale));
      cv.getContext("2d").drawImage(video, 0, 0, cv.width, cv.height);
      return cv.toDataURL("image/jpeg", 0.84);
    } catch (_) {
      return "";
    } finally {
      if (stream) {
        try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
      }
    }
  }

  function estimateKb(dataUrl) {
    if (!dataUrl) return 0;
    const b64 = dataUrl.split(",", 2)[1] || dataUrl;
    return Math.max(1, Math.round((b64.length * 0.75) / 1024));
  }

  function openFixCenter(prefill) {
    if (typeof global.closeRibbonDropdown === "function") global.closeRibbonDropdown();
    const existing = document.getElementById("modal-fix-center");
    if (existing) existing.remove();
    ensureStyles();

    // Auto-capture current screen in Android APK right before opening modal (LVTField pattern)
    const autoCapturedScreen = captureNativeApkScreen();

    const vi = isVi();
    const pf = prefill || {};
    const curUser = (typeof global.me !== "undefined" && global.me) ? global.me : {};
    const curUsername = String(curUser.username || "").trim().toLowerCase();
    const isOwner = curUsername === "locvutrung";
    const isApk = typeof global.isAndroidApk === "function" && global.isAndroidApk();
    const initMod = pf.module_name || detectActiveModule();
    const initErrMsg = pf.error_message || "";
    const initStack = pf.stack_trace || "";
    const initContact = pf.user_contact || curUser.phone || curUser.email || "";
    const appVer = "web-v" + (typeof global.APP_WEB_VERSION !== "undefined" ? global.APP_WEB_VERSION : 185);
    const devInfo = `${navigator.userAgent || "browser"} (${window.innerWidth}x${window.innerHeight})`;

    let mode = pf.mode || (initErrMsg || pf.report_type === "crash" ? "bug" : "suggestion");
    let includeAutoScreen = Boolean(autoCapturedScreen);
    let customShotB64 = "";
    let customShotLabel = "";
    let sending = false;

    const bulbSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2v.3h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/></svg>`;
    const canDesktopPaste = !isApk && window.innerWidth > 768;

    const modalHtml = `
      <div class="modal-backdrop on" id="modal-fix-center" style="z-index:10050;">
        <div class="modal-box pp-fb-box" role="dialog" aria-modal="true" aria-labelledby="pp-fb-heading">
          <div class="pp-fb-head">
            <h3 class="pp-fb-title" id="pp-fb-heading">
              <span class="pp-fb-title-ico">${bulbSvg}</span>
              <span>${escHtml(vi ? "Góp ý & Báo lỗi" : "Feedback & Bug Report")}</span>
            </h3>
            <button type="button" class="x-btn" id="fc-btn-x" aria-label="${escHtml(vi ? "Đóng" : "Close")}">✕</button>
          </div>
          <div id="fc-body">
            <form id="fc-form" novalidate>
              <div class="pp-fb-seg" role="tablist">
                <button type="button" id="fc-tab-sug" class="${mode === "suggestion" ? "active" : ""}">💡 ${escHtml(vi ? "Góp ý" : "Suggestion")}</button>
                <button type="button" id="fc-tab-bug" class="${mode === "bug" ? "active bug" : ""}">🐞 ${escHtml(vi ? "Báo lỗi" : "Report Bug")}</button>
              </div>
              ${isOwner ? `
              <label class="pp-fb-owner">
                <input type="checkbox" id="fc-auto-fix" checked>
                <span>⚡ ${escHtml(vi ? "Gửi yêu cầu & sửa ngay (locvutrung)" : "Submit & auto-fix now (locvutrung)")}</span>
              </label>` : ""}
              <textarea class="pp-fb-textarea" id="fc-note" rows="4" maxlength="2000" placeholder="${escHtml(
                mode === "bug"
                  ? (vi ? "Mô tả ngắn gọn lỗi bạn gặp phải..." : "Briefly describe the issue...")
                  : (vi ? "Bạn muốn góp ý hoặc đề xuất điều gì?" : "What would you like to suggest?")
              )}"></textarea>
              ${canDesktopPaste ? `<div class="pp-fb-hint">${escHtml(vi ? "Mẹo: Bạn có thể dán ảnh chụp màn hình trực tiếp bằng Ctrl+V" : "Tip: You can paste a screenshot directly with Ctrl+V")}</div>` : `<div style="height:8px;"></div>`}

              ${autoCapturedScreen ? `
              <label class="pp-fb-auto-row on" id="fc-auto-row">
                <input type="checkbox" id="fc-auto-chk" checked>
                <span>${escHtml(vi ? "Tự động gửi kèm màn hình hiện tại" : "Attach current screen automatically")}</span>
              </label>` : ""}

              <div class="pp-fb-preview" id="fc-preview" style="display:none;">
                <img id="fc-preview-img" alt="Screenshot preview">
                <span class="pp-fb-preview-tag" id="fc-preview-tag"></span>
                <button type="button" class="pp-fb-preview-rm" id="fc-preview-rm" title="${escHtml(vi ? "Gỡ ảnh" : "Remove image")}">✕</button>
              </div>

              <input type="file" id="fc-shot-file" accept="image/*" style="display:none;">
              <div class="pp-fb-img-actions">
                <button type="button" class="pp-fb-img-btn" id="fc-btn-capture">📸 ${escHtml(vi ? "Chụp màn hình" : "Screenshot")}</button>
                <button type="button" class="pp-fb-img-btn" id="fc-btn-upload">🖼️ ${escHtml(vi ? "Tải ảnh lên" : "Upload image")}</button>
              </div>

              <div class="pp-fb-err" id="fc-err" style="display:none;"></div>

              <button type="submit" class="pp-fb-submit" id="fc-btn-send" disabled>
                <span id="fc-btn-send-lbl">${escHtml(isOwner
                  ? (vi ? "⚡ Gửi & Sửa ngay" : "⚡ Send & Fix Now")
                  : (vi ? "Gửi phản hồi" : "Send Feedback"))}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", modalHtml);
    const modal = document.getElementById("modal-fix-center");
    const bodyEl = document.getElementById("fc-body");
    const tabSug = document.getElementById("fc-tab-sug");
    const tabBug = document.getElementById("fc-tab-bug");
    const autoFixChk = document.getElementById("fc-auto-fix");
    const noteEl = document.getElementById("fc-note");
    const autoRow = document.getElementById("fc-auto-row");
    const autoChk = document.getElementById("fc-auto-chk");
    const previewWrap = document.getElementById("fc-preview");
    const previewImg = document.getElementById("fc-preview-img");
    const previewTag = document.getElementById("fc-preview-tag");
    const previewRm = document.getElementById("fc-preview-rm");
    const fileInput = document.getElementById("fc-shot-file");
    const captureBtn = document.getElementById("fc-btn-capture");
    const uploadBtn = document.getElementById("fc-btn-upload");
    const errEl = document.getElementById("fc-err");
    const sendBtn = document.getElementById("fc-btn-send");
    const sendLbl = document.getElementById("fc-btn-send-lbl");

    function getEffectiveScreenshot() {
      if (customShotB64) return customShotB64;
      if (includeAutoScreen && autoCapturedScreen) return autoCapturedScreen;
      return "";
    }

    function syncSendButton() {
      if (!sendBtn) return;
      const hasContent = Boolean((noteEl && noteEl.value.trim()) || initErrMsg || initStack);
      sendBtn.disabled = sending || !hasContent;
      if (!sending && sendLbl) {
        const wantAutoFix = Boolean(isOwner && autoFixChk && autoFixChk.checked);
        sendLbl.textContent = wantAutoFix
          ? (vi ? "⚡ Gửi & Sửa ngay" : "⚡ Send & Fix Now")
          : (vi ? "Gửi phản hồi" : "Send Feedback");
      }
    }

    function renderScreenshotPreview() {
      const shot = getEffectiveScreenshot();
      if (autoChk) {
        autoChk.checked = includeAutoScreen && !customShotB64;
        if (autoRow) autoRow.classList.toggle("on", autoChk.checked);
      }
      if (shot) {
        previewImg.src = shot;
        const kb = estimateKb(shot);
        const lbl = customShotB64
          ? (customShotLabel || (vi ? "Ảnh đính kèm" : "Attached image"))
          : (vi ? "Màn hình hiện tại" : "Current screen");
        previewTag.textContent = `${lbl} • ~${kb} KB`;
        previewWrap.style.display = "block";
      } else {
        previewImg.removeAttribute("src");
        previewWrap.style.display = "none";
      }
    }

    function setMode(next) {
      mode = next === "bug" ? "bug" : "suggestion";
      tabSug.classList.toggle("active", mode === "suggestion");
      tabBug.classList.toggle("active", mode === "bug");
      tabBug.classList.toggle("bug", mode === "bug");
      if (noteEl) {
        noteEl.placeholder = mode === "bug"
          ? (vi ? "Mô tả ngắn gọn lỗi bạn gặp phải..." : "Briefly describe the issue...")
          : (vi ? "Bạn muốn góp ý hoặc đề xuất điều gì?" : "What would you like to suggest?");
      }
    }

    function onPaste(ev) {
      if (!document.body.contains(modal) || !modal.classList.contains("on")) {
        cleanupListeners();
        return;
      }
      const items = ev.clipboardData && ev.clipboardData.items ? [...ev.clipboardData.items] : [];
      const imgItem = items.find(it => it.type && it.type.startsWith("image/"));
      if (!imgItem) return;
      const blob = imgItem.getAsFile();
      if (!blob) return;
      ev.preventDefault();
      readImageBlobAsDataUrl(blob).then(dataUrl => {
        if (!dataUrl) return;
        customShotB64 = dataUrl;
        customShotLabel = vi ? "Ảnh dán từ bộ nhớ tạm" : "Pasted screenshot";
        includeAutoScreen = false;
        renderScreenshotPreview();
        if (typeof global.toast === "function") {
          global.toast(vi ? "Đã chèn ảnh chụp màn hình" : "Screenshot inserted");
        }
      });
    }

    function onKeydown(ev) {
      if (!document.body.contains(modal) || !modal.classList.contains("on")) {
        cleanupListeners();
        return;
      }
      if (ev.key === "Escape") closeModal();
    }

    function cleanupListeners() {
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("keydown", onKeydown);
    }

    function closeModal() {
      cleanupListeners();
      if (modal && modal.parentNode) modal.remove();
    }

    document.addEventListener("paste", onPaste);
    document.addEventListener("keydown", onKeydown);

    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) closeModal();
    });
    document.getElementById("fc-btn-x").onclick = closeModal;
    tabSug.onclick = () => setMode("suggestion");
    tabBug.onclick = () => setMode("bug");

    if (autoFixChk) autoFixChk.onchange = syncSendButton;
    if (noteEl) {
      noteEl.addEventListener("input", () => {
        if (errEl) errEl.style.display = "none";
        syncSendButton();
      });
      setTimeout(() => { try { noteEl.focus(); } catch (_) {} }, 40);
    }

    if (autoChk) {
      autoChk.onchange = function () {
        includeAutoScreen = Boolean(this.checked);
        if (includeAutoScreen) {
          customShotB64 = "";
          customShotLabel = "";
        }
        renderScreenshotPreview();
      };
    }

    previewRm.onclick = function () {
      customShotB64 = "";
      customShotLabel = "";
      includeAutoScreen = false;
      if (fileInput) fileInput.value = "";
      renderScreenshotPreview();
    };

    uploadBtn.onclick = function () {
      if (sending || !fileInput) return;
      fileInput.click();
    };

    fileInput.onchange = async function () {
      const f = this.files && this.files[0];
      if (!f) return;
      const dataUrl = await readImageBlobAsDataUrl(f);
      if (!dataUrl) {
        if (typeof global.toast === "function") {
          global.toast(vi ? "Không đọc được tệp ảnh" : "Could not read image file", true);
        }
        return;
      }
      customShotB64 = dataUrl;
      customShotLabel = f.name ? f.name.slice(0, 28) : (vi ? "Ảnh tải lên" : "Uploaded image");
      includeAutoScreen = false;
      renderScreenshotPreview();
    };

    captureBtn.onclick = async function () {
      if (sending) return;
      // 1. Android APK native WebView capture (real full screen)
      if (hasNativeApkCapture()) {
        modal.style.visibility = "hidden";
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)));
        const shot = captureNativeApkScreen();
        modal.style.visibility = "";
        if (shot) {
          customShotB64 = shot;
          customShotLabel = vi ? "Ảnh chụp màn hình" : "Screen capture";
          includeAutoScreen = false;
          renderScreenshotPreview();
          return;
        }
      }
      // 2. Desktop browser real screen/tab capture
      if (navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function") {
        modal.style.visibility = "hidden";
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)));
        const shot = await captureBrowserDisplayFrame();
        modal.style.visibility = "";
        if (shot) {
          customShotB64 = shot;
          customShotLabel = vi ? "Ảnh chụp màn hình" : "Screen capture";
          includeAutoScreen = false;
          renderScreenshotPreview();
          return;
        }
        return;
      }
      // 3. Mobile browser fallback: capture active chart/map canvas if present, else open gallery/screenshot picker
      const canvasShot = captureVisibleCanvas();
      if (canvasShot) {
        customShotB64 = canvasShot;
        customShotLabel = vi ? "Ảnh chụp màn hình" : "Screen capture";
        includeAutoScreen = false;
        renderScreenshotPreview();
        return;
      }
      if (typeof global.toast === "function") {
        global.toast(vi ? "Chọn ảnh chụp màn hình từ thư viện ảnh của máy" : "Pick a screenshot from your device gallery");
      }
      if (fileInput) fileInput.click();
    };

    document.getElementById("fc-form").onsubmit = async function (e) {
      e.preventDefault();
      if (sending) return;
      const rawNote = noteEl ? noteEl.value.trim() : "";
      if (!rawNote && !initErrMsg && !initStack) {
        if (noteEl) noteEl.focus();
        return;
      }

      sending = true;
      syncSendButton();
      if (sendLbl) sendLbl.textContent = vi ? "Đang gửi..." : "Sending...";
      if (errEl) errEl.style.display = "none";

      const tag = mode === "bug" ? "[Báo lỗi]" : "[Góp ý]";
      const finalNote = rawNote ? `${tag} ${rawNote}` : tag;
      const hasErr = Boolean(initErrMsg || initStack);
      const wantAutoFix = Boolean(isOwner && autoFixChk && autoFixChk.checked);
      const payload = {
        source: isApk ? "apk" : "webapp",
        report_type: hasErr ? "crash" : "manual",
        action_mode: wantAutoFix ? "auto_fix" : "feedback",
        module_name: initMod,
        error_message: initErrMsg,
        stack_trace: initStack,
        user_note: finalNote,
        user_contact: initContact,
        app_version: appVer,
        device_info: devInfo,
        language: vi ? "vi" : "en",
        screenshot_png_b64: getEffectiveScreenshot(),
      };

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
          throw new Error(data.detail || (vi ? `Không gửi được (HTTP ${res.status})` : `Failed to send (HTTP ${res.status})`));
        }
        const ticket = data.ticket_id || ("PP-" + String(data.id || "").padStart(4, "0"));
        const isAutoFix = data.fix_policy === "auto_fix";
        const heading = vi ? "Đã gửi phản hồi thành công!" : "Feedback sent successfully!";
        const desc = isAutoFix
          ? (vi ? "Đã kích hoạt xử lý tự động theo quyền quản trị." : "Automatic fix has been triggered.")
          : (vi ? "Cảm ơn bạn đã góp ý! Nhóm kỹ thuật sẽ xem xét và phản hồi sớm nhất." : "Thank you! Our team will review and address your feedback soon.");

        bodyEl.innerHTML = `
          <div class="pp-fb-done">
            <div class="pp-fb-done-ico">✓</div>
            <h4>${escHtml(heading)}</h4>
            <p>${escHtml(desc)}</p>
            <div class="pp-fb-ticket">#${escHtml(ticket)}</div>
            <button type="button" class="pp-fb-submit" id="fc-done-ok">${escHtml(vi ? "Đóng" : "OK")}</button>
          </div>
        `;
        const okBtn = document.getElementById("fc-done-ok");
        if (okBtn) okBtn.onclick = closeModal;
        if (typeof global.toast === "function") {
          global.toast(vi ? `Cảm ơn bạn đã góp ý (#${ticket})` : `Feedback sent (#${ticket})`);
        }
      } catch (err) {
        sending = false;
        syncSendButton();
        if (errEl) {
          errEl.textContent = err && err.message ? err.message : String(err);
          errEl.style.display = "block";
        }
      }
    };

    renderScreenshotPreview();
    syncSendButton();
  }

  global.openFixCenter = openFixCenter;
  global._fixCenterErrors = errBuffer;
})(window);
