/* ============================================================================
   PRO-POOR Field Photo Logs & Village-Sorted Gallery
   - Direct camera capture OR image upload (any format, max 500px on server)
   - Automatic server-side watermark: GPS, location/village, photographer, source
   - Per-block photo log + Home page gallery sorted by Village
   ============================================================================ */
"use strict";

(function () {
  function isVi() {
    if (typeof getLang === "function") return getLang() !== "en";
    return typeof ppIsVi === "function" ? ppIsVi() : true;
  }

  function currentUserInfo() {
    if (typeof me !== "undefined" && me && (me.id || me.username)) return me;
    if (window.S && S.user) return S.user;
    try { return JSON.parse(localStorage.getItem("mcnv_user") || "{}"); } catch (_) { return {}; }
  }

  function isLoggedInWriter() {
    const u = currentUserInfo();
    const rc = String(u.role_code || u.role || "").toLowerCase();
    if (!u || !rc || rc === "guest") return false;
    if (rc === "admin") return true;
    const cp = u.custom_permissions;
    if (cp && cp.actions && Array.isArray(cp.actions.propoor_photos)) {
      return cp.actions.propoor_photos.includes("create") || cp.actions.propoor_photos.includes("edit");
    }
    if (typeof can === "function" && can("create", "edit")) return true;
    return rc !== "viewer";
  }

  function villagesList() {
    if (typeof S !== "undefined" && S && S.meta && Array.isArray(S.meta.villages) && S.meta.villages.length) {
      return S.meta.villages;
    }
    if (typeof PP !== "undefined" && PP && Array.isArray(PP.leaders) && PP.leaders.length) {
      return PP.leaders;
    }
    return [];
  }

  window.openPhotoLightbox = function (photoId) {
    const p = (window.PP && Array.isArray(PP.photos) ? PP.photos : []).find(x => x.id === photoId);
    if (!p) return;
    const vi = isVi();
    const gps = (p.lat != null && p.lng != null) ? `${Number(p.lat).toFixed(5)}, ${Number(p.lng).toFixed(5)}` : "N/A";
    const srcLbl = p.capture_source === "upload" ? (vi ? "Tải lên (đã đóng dấu)" : "Uploaded (watermarked)") : (vi ? "Chụp trực tiếp" : "Camera");
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic" onclick="if(event.target===this)closeDynModal()">
        <div class="modal-box" style="max-width:600px">
          <div class="modal-head">
            <h3>📷 [${esc(p.target_group_code)}] ${esc(p.village_name || "")}</h3>
            <button class="x-btn" onclick="closeDynModal()">✕</button>
          </div>
          <div style="text-align:center;background:#0F172A;border-radius:6px;overflow:hidden;margin-bottom:10px;">
            ${p.image_url
              ? `<img src="${esc(p.image_url)}" alt="${esc(p.location_label)}" style="max-width:100%;max-height:500px;object-fit:contain;display:block;margin:0 auto;">`
              : `<div style="padding:36px 16px;color:#E2E8F0;font-weight:700;">⏳ ${vi ? "Ảnh đang chờ đồng bộ lên máy chủ" : "Photo queued offline — waiting to sync"}</div>`}
          </div>
          <div style="font-size:13px;line-height:1.55;color:#1E293B;">
            <div><b>${vi ? "Thôn / Địa danh" : "Village / Location"}:</b> ${esc(p.village_name)} ${p.location_label ? `— ${esc(p.location_label)}` : ""}</div>
            <div><b>${vi ? "Người chụp / tải lên" : "Photographer"}:</b> ${esc(p.photographer_name)} <span class="badge">${esc(srcLbl)}</span></div>
            <div><b>GPS:</b> ${esc(gps)} • <b>${vi ? "Thời gian" : "Time"}:</b> ${esc(p.taken_at)} (${p.width || "?"}×${p.height || "?"}px)</div>
            ${p.caption ? `<div style="margin-top:4px;"><b>${vi ? "Ghi chú" : "Caption"}:</b> ${esc(p.caption)}</div>` : ""}
          </div>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };

  let _camStream = null;
  let _camFacing = "environment";
  let _capturedBlob = null;

  window.stopPhotoCamera = function () {
    if (_camStream) {
      try { _camStream.getTracks().forEach(t => t.stop()); } catch (_) {}
      _camStream = null;
    }
  };

  window.closePhotoModal = function () {
    window.stopPhotoCamera();
    _capturedBlob = null;
    if (typeof closeDynModal === "function") closeDynModal();
  };

  window.startPhotoCamera = async function () {
    const vi = isVi();
    window.stopPhotoCamera();
    const vid = $("dph-video");
    const prev = $("dph-preview");
    const capBtn = $("dph-btn-snap");
    const retakeBtn = $("dph-btn-retake");
    const fallbackBox = $("dph-cam-fallback");
    if (!vid) return;
    _capturedBlob = null;
    if (prev) prev.style.display = "none";
    vid.style.display = "block";
    if (capBtn) capBtn.style.display = "inline-flex";
    if (retakeBtn) retakeBtn.style.display = "none";

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      vid.style.display = "none";
      if (capBtn) capBtn.style.display = "none";
      if (fallbackBox) fallbackBox.style.display = "block";
      return;
    }
    try {
      _camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: _camFacing }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      vid.srcObject = _camStream;
      await vid.play().catch(() => {});
      if (fallbackBox) fallbackBox.style.display = "none";
    } catch (err) {
      vid.style.display = "none";
      if (capBtn) capBtn.style.display = "none";
      if (fallbackBox) {
        fallbackBox.style.display = "block";
        const msgEl = $("dph-cam-err");
        if (msgEl) msgEl.textContent = vi ? "Không mở được camera trực tiếp trong trình duyệt — hãy bấm nút bên dưới để chụp bằng Camera của máy:" : "Browser camera unavailable — tap below to open device Camera:";
      }
    }
  };

  window.switchPhotoCamera = function () {
    _camFacing = _camFacing === "environment" ? "user" : "environment";
    window.startPhotoCamera();
  };

  window.snapPhotoFrame = function () {
    const vid = $("dph-video");
    const prev = $("dph-preview");
    const capBtn = $("dph-btn-snap");
    const retakeBtn = $("dph-btn-retake");
    if (!vid || !vid.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = vid.videoWidth;
    canvas.height = vid.videoHeight;
    canvas.getContext("2d").drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (!blob) return;
      _capturedBlob = blob;
      if (prev) {
        prev.src = URL.createObjectURL(blob);
        prev.style.display = "block";
      }
      vid.style.display = "none";
      if (capBtn) capBtn.style.display = "none";
      if (retakeBtn) retakeBtn.style.display = "inline-flex";
      window.stopPhotoCamera();
    }, "image/jpeg", 0.9);
  };

  window.onNativeCamFilePicked = function (inp) {
    const f = inp && inp.files && inp.files[0];
    const prev = $("dph-preview");
    const vid = $("dph-video");
    if (!f) return;
    _capturedBlob = f;
    window.stopPhotoCamera();
    if (vid) vid.style.display = "none";
    if (prev) {
      prev.src = URL.createObjectURL(f);
      prev.style.display = "block";
    }
  };

  window.openPhotoCaptureModal = function (sourceMode) {
    const vi = isVi();
    const isUpload = sourceMode === "upload";
    _capturedBlob = null;
    window.stopPhotoCamera();
    const u = currentUserInfo();
    const blk = (window.PP && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "HO";
    const blks = typeof allowedBlockCodes === "function" ? allowedBlockCodes() : ["THT", "HO", "NT", "MN"];
    const vils = villagesList();
    const cameraBlock = isUpload ? `
              <div class="full" style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;">
                <label class="fl" style="margin-bottom:6px;display:block;">${vi ? "🖼️ Ảnh tải lên (Mọi định dạng, tự thu gọn Max 500px)" : "🖼️ Upload Image (Max 500px)"}</label>
                <img id="dph-preview" style="display:none;width:100%;max-height:240px;border-radius:6px;object-fit:contain;background:#0F172A;margin-bottom:8px;">
                <label for="dph-file" class="btn" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
                  📷 ${vi ? "Chọn ảnh / Tải lên" : "Select Photo"}
                </label>
                <span id="dph-fname" class="muted" style="font-size:12px;margin-left:8px;"></span>
                <input type="file" id="dph-file" accept="image/*" style="display:none" onchange="onNativeCamFilePicked(this);var fn=$('dph-fname');if(fn&&this.files&&this.files[0])fn.textContent=this.files[0].name;">
              </div>` : `
              <div class="full" style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;">
                <label class="fl" style="margin-bottom:6px;display:block;">${vi ? "📷 Camera chụp ảnh trực tiếp (Max 500px)" : "📷 Live Camera Capture (Max 500px)"}</label>
                <video id="dph-video" autoplay playsinline muted style="width:100%;max-height:260px;border-radius:6px;background:#0F172A;object-fit:cover;"></video>
                <img id="dph-preview" style="display:none;width:100%;max-height:260px;border-radius:6px;object-fit:contain;background:#0F172A;">
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center;">
                  <button type="button" id="dph-btn-snap" class="btn" onclick="snapPhotoFrame()">📸 ${vi ? "Chụp ảnh ngay" : "Snap Photo"}</button>
                  <button type="button" id="dph-btn-retake" class="btn ghost" style="display:none" onclick="startPhotoCamera()">🔄 ${vi ? "Chụp lại" : "Retake"}</button>
                </div>
                <div id="dph-cam-fallback" style="display:none;margin-top:8px;">
                  <div id="dph-cam-err" class="muted" style="font-size:12px;margin-bottom:6px;"></div>
                  <label class="btn" style="cursor:pointer;display:inline-flex;">
                    📷 ${vi ? "Bấm để chụp bằng Camera điện thoại" : "Tap to open Phone Camera"}
                    <input type="file" id="dph-file" accept="image/*" capture="environment" style="display:none" onchange="onNativeCamFilePicked(this)">
                  </label>
                </div>
              </div>`;

    const lastVil = (function () { try { return localStorage.getItem("pp_last_photo_village") || ""; } catch (_) { return ""; } })();
    const html = `
      <div class="modal-backdrop on" id="modal-pp-dynamic">
        <div class="modal-box" style="max-width:560px;max-height:92vh;overflow-y:auto;">
          <div class="modal-head">
            <div>
              <h3 style="margin:0;">${isUpload ? (vi ? "📤 Tải ảnh lên (Tự đóng dấu)" : "📤 Upload Photo") : (vi ? "📷 Chụp ảnh nhanh Hiện trường" : "📷 Quick Field Photo")}</h3>
              <div class="muted" style="font-size:11.5px;margin-top:2px;">👤 ${esc(u.full_name || u.username || "")} • <span id="dph-gps-status">📍 ${vi ? "Đang lấy GPS..." : "Getting GPS..."}</span></div>
            </div>
            <button class="x-btn" onclick="closePhotoModal()">✕</button>
          </div>
          <form onsubmit="submitPhotoLog(event, '${isUpload ? "upload" : "camera"}')">
            <div class="form-grid">
              ${cameraBlock}
              <div><label class="fl">${vi ? "Chuyên đề" : "Group"}</label>
                <select id="dph-tg">
                  ${blks.map(c => `<option value="${c}" ${blk === c ? "selected" : ""}>${esc(typeof ppGroupLabel === "function" ? ppGroupLabel(c) : c)}</option>`).join("")}
                </select>
              </div>
              <div><label class="fl">${vi ? "Thôn bản" : "Village"}</label>
                <select id="dph-vil">
                  <option value="">${vi ? "-- Chọn thôn (tùy chọn) --" : "-- Optional village --"}</option>
                  ${vils.map(v => {
                    const vc = v.code || v.short_code || "";
                    const vDisp = vi ? (v.name_vi || vc) : (v.name_en || v.name_vi || vc);
                    return `<option value="${esc(vc)}" data-name="${esc(v.name_vi || vDisp)}" data-com="${esc(v.commune_code || "")}" ${lastVil && lastVil === vc ? "selected" : ""}>${esc(vDisp)} (${esc(v.commune_code || "")})</option>`;
                  }).join("")}
                </select>
              </div>
              <div class="full">
                <label class="fl">${vi ? "Sự kiện / Ghi chú nhanh (Bấm 1 chạm hoặc bỏ trống)" : "Quick Event / Caption (Optional)"}</label>
                <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px;">
                  ${(vi
                    ? ["Tập huấn", "Cấp phát giống", "Kiểm tra mô hình", "Thu hoạch / Đầu ra", "Sữa học đường", "Họp thôn"]
                    : ["Training", "Seed / Input Delivery", "Model Inspection", "Harvest / Market", "School Milk", "Village Meeting"]
                  ).map(tag =>
                    `<button type="button" class="btn ghost sm" data-tag="${esc(tag)}" onclick="var c=$('dph-cap'),tg=this.dataset.tag;if(c&&tg){c.value=c.value?(c.value+', '+tg):tg;}">+ ${esc(tag)}</button>`
                  ).join("")}
                </div>
                <input id="dph-cap" placeholder="${vi ? "Ghi chú sự kiện (nếu cần)..." : "Optional caption..."}">
                <input type="hidden" id="dph-loc" value="">
                <input type="hidden" id="dph-lat" value="">
                <input type="hidden" id="dph-lng" value="">
              </div>
            </div>
            <div class="form-actions">
              <button type="button" class="btn ghost" onclick="closePhotoModal()">${esc(t("common_cancel"))}</button>
              <button type="submit" class="btn">${vi ? "💾 Lưu ảnh" : "💾 Save Photo"}</button>
            </div>
          </form>
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
    capturePhotoGps(true);
    if (!isUpload) window.startPhotoCamera();
  };

  window.capturePhotoGps = function (silent) {
    const vi = isVi();
    const st = $("dph-gps-status");
    if (!navigator.geolocation) {
      if (st) st.textContent = vi ? "📍 GPS không khả dụng" : "📍 GPS unavailable";
      if (!silent && typeof toast === "function") toast(vi ? "Trình duyệt không hỗ trợ GPS" : "Browser does not support GPS", true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        if ($("dph-lat")) $("dph-lat").value = lat;
        if ($("dph-lng")) $("dph-lng").value = lng;
        if (st) st.textContent = `📍 GPS: ${lat}, ${lng}`;
        if (!silent && typeof toast === "function") toast(vi ? "Đã lấy tọa độ GPS" : "GPS coordinates captured");
      },
      err => {
        if (st) st.textContent = vi ? "📍 Chưa có GPS" : "📍 No GPS signal";
        if (!silent && typeof toast === "function") toast((vi ? "Không lấy được GPS: " : "Failed to get GPS: ") + err.message, true);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  window.submitPhotoLog = async function (e, srcMode) {
    e.preventDefault();
    const vi = isVi();
    const fileInput = $("dph-file");
    const pickedFile = fileInput && fileInput.files && fileInput.files[0];
    const fileToSend = _capturedBlob || pickedFile;
    if (!fileToSend) {
      toast(vi ? "Vui lòng bấm 'Chụp ảnh ngay' hoặc chọn ảnh trước khi lưu" : "Capture or select an image first", true);
      return;
    }
    const vilSel = $("dph-vil");
    const opt = vilSel && vilSel.options[vilSel.selectedIndex];
    const vilCode = val("dph-vil") || "";
    if (vilCode) { try { localStorage.setItem("pp_last_photo_village", vilCode); } catch (_) {} }
    const capturedAtClient = new Date().toISOString();
    const fd = new FormData();
    fd.append("file", fileToSend, fileToSend.name || "camera_capture.jpg");
    fd.append("target_group_code", val("dph-tg") || "ALL");
    fd.append("village_code", vilCode);
    fd.append("village_name", (vilCode && opt) ? (opt.dataset.name || opt.textContent) : (vi ? "Chưa phân thôn" : "Unassigned village"));
    fd.append("commune_code", (vilCode && opt) ? (opt.dataset.com || "") : "");
    fd.append("location_label", val("dph-loc") || "");
    fd.append("caption", val("dph-cap") || "");
    fd.append("capture_source", srcMode);
    fd.append("captured_at_client", capturedAtClient);
    if (val("dph-lat")) fd.append("lat", String(ppParseNum(val("dph-lat")) || ""));
    if (val("dph-lng")) fd.append("lng", String(ppParseNum(val("dph-lng")) || ""));

    try {
      let saved = null;
      const isOff = !navigator.onLine || (typeof Offline !== "undefined" && Offline.active && Offline.active());
      if (isOff && typeof Offline !== "undefined") {
        if (!Offline.ready()) {
          if (Offline.enabled()) {
            const ok = await Offline.promptUnlock();
            if (!ok) {
              toast(vi ? "Cần mở khóa dữ liệu ngoại tuyến để lưu ảnh khi mất mạng." : "Unlock offline data to queue photos while offline.", true);
              return;
            }
            Offline.setOffline(true);
          } else {
            toast(vi ? "Đang mất mạng. Hãy bật chế độ Ngoại tuyến trước để lưu ảnh chờ đồng bộ." : "You are offline. Enable Offline mode first to queue photos for sync.", true);
            return;
          }
        }
        const opId = typeof newOpId === "function" ? newOpId() : ("photo-" + Date.now());
        saved = await Offline.handle("/api/propoor/photo-logs", { method: "POST", form: fd, opId });
      } else if (typeof api === "function") {
        saved = await api("/api/propoor/photo-logs", { method: "POST", form: fd });
      } else {
        const res = await fetch("/api/propoor/photo-logs", {
          method: "POST",
          headers: { "Authorization": "Bearer " + token },
          body: fd,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || t("err_generic"));
        }
        saved = await res.json();
      }
      window.closePhotoModal();
      if (!saved || !saved.pending) {
        toast(vi ? "Đã lưu ảnh (tối đa 500px) và tự đóng dấu thông tin!" : "Photo saved & watermarked!");
      }
      if (window.S && S.view === "portal") await renderPortalGallery();
      else await renderPropoorPhotos();
    } catch (err) { toast(err.message, true); }
  };

  window.deletePhotoLog = async function (photoId, skipConfirm) {
    if (!skipConfirm && !confirm(isVi() ? "Xóa ảnh nhật ký này?" : "Delete this photo?")) return;
    try {
      await api(`/api/propoor/photo-logs/${photoId}`, { method: "DELETE" });
      toast(isVi() ? "Đã xóa ảnh" : "Deleted");
      if (window.S && S.view === "portal") await renderPortalGallery();
      else await renderPropoorPhotos();
    } catch (err) { toast(err.message, true); }
  };

  function groupPhotosByVillage(photos) {
    const map = new Map();
    photos.forEach(p => {
      const key = p.village_name || (isVi() ? "Khác" : "Other");
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi"));
  }

  function renderPhotoCard(p, allowDel) {
    const vi = isVi();
    const u = currentUserInfo();
    const rc = String(u.role_code || u.role || "").toLowerCase();
    const isAdmin = rc === "admin";
    const isOwnerWithin1h = Number(p.created_by) === Number(u.id) && (p.age_seconds == null || Number(p.age_seconds) <= 3600);
    const canDel = allowDel && (isAdmin || isOwnerWithin1h);
    const isUp = p.capture_source === "upload";
    return `
      <div class="pp-photo-card">
        <div class="pp-photo-thumb" onclick="openPhotoLightbox(${p.id})">
          ${p.image_url
            ? `<img src="${esc(p.image_url)}" alt="${esc(p.location_label)}" loading="lazy">`
            : `<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;min-height:120px;background:#1E293B;color:#E2E8F0;font-size:12px;font-weight:700;padding:8px;text-align:center;">⏳ ${vi ? "Chờ đồng bộ" : "Queued offline"}</div>`}
          <span class="pp-photo-tag ${isUp ? "up" : "cam"}">${p.pending ? (vi ? "⏳ Chờ gửi" : "⏳ Queued") : (isUp ? (vi ? "📤 Tải lên" : "Upload") : (vi ? "📷 Chụp ảnh" : "Camera"))}</span>
          <span class="pp-photo-grp">${esc(p.target_group_code)}</span>
        </div>
        <div class="pp-photo-info">
          <div class="pp-photo-loc" title="${esc(p.location_label)}">${esc(p.location_label || p.village_name)}</div>
          <div class="pp-photo-meta">👤 ${esc(p.photographer_name)} • 🕒 ${esc((p.taken_at || "").slice(0, 16))}</div>
          ${p.caption ? `<div class="pp-photo-cap">${esc(p.caption)}</div>` : ""}
          ${canDel ? `<div style="margin-top:4px;text-align:right;"><button type="button" class="btn ghost sm" title="${isAdmin ? (vi ? "Admin xóa ảnh" : "Delete") : (vi ? "Xóa nhanh trong 1 giờ" : "Delete within 1h")}" onclick="deletePhotoLog(${p.id}, ${!isAdmin})">🗑️</button></div>` : ""}
        </div>
      </div>`;
  }

  window.setPhotoPillarFilter = function (code) {
    if (!window.PP) window.PP = {};
    PP.photoPillarFilter = code || "ALL";
    drawPropoorPhotos();
  };

  window.setPhotoVillageFilter = function (vName) {
    if (!window.PP) window.PP = {};
    PP.photoVillageFilter = vName || "ALL";
    drawPropoorPhotos();
  };

  window.drawPropoorPhotos = function () {
    const host = $("v-propoor_photos");
    if (!host) return;
    const vi = isVi();
    const writer = isLoggedInWriter();
    const allPhotos = (window.PP && Array.isArray(PP.photos)) ? PP.photos : [];
    const activeBlk = (window.PP && PP.activeBlock) ? PP.activeBlock : "ALL";
    const isCenterMode = activeBlk === "ALL";
    const pillar = isCenterMode ? ((window.PP && PP.photoPillarFilter) || "ALL") : activeBlk;
    const vil = (window.PP && PP.photoVillageFilter) || "ALL";
    const blks = typeof allowedBlockCodes === "function" ? allowedBlockCodes() : ["THT", "HO", "NT", "MN"];

    const otherLbl = vi ? "Khác" : "Other";
    let filtered = pillar === "ALL" ? allPhotos : allPhotos.filter(p => p.target_group_code === pillar);
    const villageNames = [...new Set(filtered.map(p => p.village_name || otherLbl))].sort((a, b) => a.localeCompare(b, vi ? "vi" : "en"));
    if (vil !== "ALL") filtered = filtered.filter(p => (p.village_name || otherLbl) === vil);

    const groups = groupPhotosByVillage(filtered);
    const grpLabel = c => (typeof ppGroupLabel === "function" ? ppGroupLabel(c) : c);

    const icoFilter = window.PP_ICO_FILTER || "🔽";
    const hasPhotoFilter = (isCenterMode && pillar !== "ALL") || vil !== "ALL";
    host.innerHTML = `
      <div class="page-head pp-one-row" style="flex-wrap:wrap;gap:8px;">
        <h2>📷 ${!isCenterMode ? `${esc(grpLabel(activeBlk))} — ` : ""}${vi ? "Thư viện ảnh Hiện trường theo Thôn" : "Field Photo Gallery (by Village)"} (${filtered.length})</h2>
        <div class="pp-head-actions">
          <button type="button" class="btn ghost sm pp-mob-only pp-mob-btn pp-filter-btn${hasPhotoFilter ? " mob-active" : ""}" onclick="const f=document.getElementById('pp-photo-filter-card');if(f){const o=f.classList.toggle('mob-open');this.classList.toggle('mob-active',o);}" title="${vi ? "Bộ lọc ảnh" : "Filter Photos"}">${icoFilter}<span class="mob-lbl">${vi ? "Bộ lọc" : "Filters"}</span></button>
          ${writer ? `
            <button type="button" class="btn sm pp-mob-btn" onclick="openPhotoCaptureModal('camera')" title="${vi ? "Chụp ảnh trực tiếp" : "Take Photo"}"><span aria-hidden="true">📷</span><span class="mob-lbl">${vi ? "Chụp ảnh trực tiếp" : "Take Photo"}</span></button>
            <button type="button" class="btn ghost sm pp-mob-btn" onclick="openPhotoCaptureModal('upload')" title="${vi ? "Tải ảnh lên (Tự đóng dấu)" : "Upload Photo"}"><span aria-hidden="true">📤</span><span class="mob-lbl">${vi ? "Tải ảnh lên (Tự đóng dấu)" : "Upload Photo"}</span></button>` : ""}
        </div>
      </div>
      <div id="pp-photo-filter-card" class="card pp-mob-collapsible" style="margin-bottom:10px;padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
        ${isCenterMode ? `
          <div class="pp-mob-scroll-row" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;grid-column:1/-1;">
            <b style="font-size:12.5px;color:#334155;">${vi ? "Chuyên đề:" : "Thematic Group:"}</b>
            <button type="button" class="btn sm ${pillar === "ALL" ? "" : "ghost"}" onclick="setPhotoPillarFilter('ALL')">${vi ? "Tất cả" : "All"} (${allPhotos.length})</button>
            ${blks.map(c => {
              const cnt = allPhotos.filter(p => p.target_group_code === c).length;
              return `<button type="button" class="btn sm ${pillar === c ? "" : "ghost"}" onclick="setPhotoPillarFilter('${c}')">${esc(grpLabel(c))} (${cnt})</button>`;
            }).join("")}
          </div>` : `<div style="font-size:13px;font-weight:700;color:#1B5E20;">📌 ${esc(grpLabel(activeBlk))}</div>`}
        <div style="display:flex;gap:6px;align-items:center;grid-column:1/-1;">
          <b style="font-size:12.5px;color:#334155;">${vi ? "Thôn:" : "Village:"}</b>
          <select onchange="setPhotoVillageFilter(this.value)" style="padding:5px 10px;border-radius:4px;border:1px solid #CBD5E1;font-size:12.5px;">
            <option value="ALL">${vi ? "Tất cả các thôn" : "All villages"}</option>
            ${villageNames.map(vn => `<option value="${esc(vn)}" ${vil === vn ? "selected" : ""}>${esc(vn)}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="card pp-mob-hide" style="margin-bottom:12px;padding:8px 14px;background:#F0FDF4;border-color:#C6D6CC;font-size:12.5px;color:#14532D;">
        ℹ️ ${vi ? "Mọi ảnh chụp hoặc tải lên đều tự động chuẩn hóa kích thước tối đa <b>500px</b> và tự đóng dấu thông tin gồm: <b>Tọa độ GPS, Địa danh/Thôn, Tên người dùng, Thời gian & Nguồn (Chụp ảnh / Tải lên)</b>." : "All photos are resized to max <b>500px</b> and auto-watermarked with GPS, location, user & source."}
      </div>
      ${groups.length ? groups.map(([vName, items]) => `
        <div class="card" style="margin-bottom:14px;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;border-bottom:1px solid #E2E8F0;padding-bottom:6px;">
            <h3 style="margin:0;color:#1B5E20;">🏡 ${esc(vName)}</h3>
            <span class="badge ok">${items.length} ${vi ? "ảnh" : "photos"}</span>
          </div>
          <div class="pp-photo-grid">${items.map(p => renderPhotoCard(p, true)).join("")}</div>
        </div>
      `).join("") : `<div class="card"><div class="empty">${vi ? "Chưa có ảnh nhật ký hiện trường nào cho bộ lọc này." : "No field photos for this filter."}</div></div>`}
    `;
  };

  window.renderPropoorPhotos = async function () {
    const host = $("v-propoor_photos");
    if (!host) return;
    host.innerHTML = `<div class="empty">${esc(t("common_loading"))}</div>`;
    const res = await api("/api/propoor/photo-logs");
    PP.photos = res.photos || [];
    PP.photoPillarFilter = (window.PP && PP.activeBlock && PP.activeBlock !== "ALL") ? PP.activeBlock : "ALL";
    PP.photoVillageFilter = "ALL";
    if (typeof renderSidebar === "function") renderSidebar();
    if (typeof renderBlockTabs === "function") renderBlockTabs();
    drawPropoorPhotos();
  };

  window.renderPortalGallery = async function () {
    const host = $("pp-portal-gallery");
    if (!host) return;
    try {
      const res = await api("/api/propoor/photo-logs");
      PP.photos = res.photos || [];
    } catch (_) {
      PP.photos = [];
    }
    const vi = isVi();
    const selVil = host.dataset.vilFilter || "ALL";
    const allPhotos = PP.photos || [];
    const otherLbl = vi ? "Khác" : "Other";
    const villageNames = [...new Set(allPhotos.map(p => p.village_name || otherLbl))].sort((a, b) => a.localeCompare(b, vi ? "vi" : "en"));
    const shown = selVil === "ALL" ? allPhotos : allPhotos.filter(p => (p.village_name || otherLbl) === selVil);
    const groups = groupPhotosByVillage(shown);

    host.innerHTML = `
      <div class="pp-portal-gal-head">
        <h3>📷 ${vi ? "Thư viện Ảnh Hiện trường theo Thôn" : "Field Photo Gallery by Village"} (${allPhotos.length})</h3>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <select id="pp-gal-vil" onchange="const h=$('pp-portal-gallery');if(h){h.dataset.vilFilter=this.value;renderPortalGallery();}" style="padding:5px 10px;border-radius:4px;border:1px solid #CBD5E1;font-size:12.5px;">
            <option value="ALL">${vi ? "Tất cả các thôn" : "All villages"}</option>
            ${villageNames.map(vn => `<option value="${esc(vn)}" ${selVil === vn ? "selected" : ""}>${esc(vn)}</option>`).join("")}
          </select>
          <button type="button" class="btn sm" onclick="openProjectWide('propoor_photos')">${vi ? "Mở Thư viện / Chụp ảnh" : "Open Photo Log"}</button>
        </div>
      </div>
      ${groups.length ? groups.map(([vName, items]) => `
        <div class="pp-gal-vil-group">
          <div class="pp-gal-vil-title">🏡 ${esc(vName)} <span class="badge">${items.length}</span></div>
          <div class="pp-photo-grid">${items.slice(0, 8).map(p => renderPhotoCard(p, false)).join("")}</div>
        </div>
      `).join("") : `<div class="muted" style="text-align:center;padding:12px;">${vi ? "Chưa có ảnh hiện trường nào. Chọn một chuyên đề hoặc bấm 'Mở Thư viện / Chụp ảnh' để ghi nhật ký." : "No field photos yet."}</div>`}
    `;
  };
})();
