/* PRO-POOR MCNV — WebGIS Pro Module (Offline Tiles, Household-Centric GIS CRUD,
   Interactive Vertex Editor, Walk-to-Polygon GPS Track, KML/GeoJSON Import/Export).
   Domain invariant: every spatial feature (Point / Line / Polygon) belongs to a Household:
   - Point: representative GPS per interview / monitoring round (or household location).
   - Line / Polygon: measured routes & areas matching the household's livelihood data needs. */
(function (global) {
  "use strict";

  const TILE_DB_NAME = "mcnv_map_tiles_v1";
  const TILE_STORE = "tiles";
  let tileDbPromise = null;

  const isVi = () => (typeof global.getLang === "function" ? global.getLang() !== "en" : true);
  const _t = (vi, en) => (isVi() ? vi : en);
  const _esc = s => (typeof global.esc === "function" ? global.esc(s) : String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const _escJs = s => (typeof global.escJs === "function" ? global.escJs(s) : String(s ?? "").replace(/\\/g, "\\\\").replace(/'/g, "\\'"));

  const GIS_CATS = [
    { code: "interview_gps", vi: "Điểm GPS phỏng vấn / Giám sát", en: "Interview / Monitoring GPS", icon: "📍", color: "#0284C7", fill: "#38BDF8" },
    { code: "farm_plot", vi: "Vùng canh tác / Vườn cây", en: "Farm Plot / Plantation", icon: "🌿", color: "#15803D", fill: "#22C55E" },
    { code: "livestock_zone", vi: "Khu chuồng trại / Chăn nuôi", en: "Livestock / Barn Zone", icon: "🐄", color: "#EA580C", fill: "#FB923C" },
    { code: "water_infra", vi: "Công trình / Tuyến nước", en: "Water / Irrigation Line", icon: "💧", color: "#0891B2", fill: "#22D3EE" },
    { code: "access_road", vi: "Đường nội đồng / Tiếp cận", en: "Access / Farm Road", icon: "🛣️", color: "#DC2626", fill: "#F87171" },
    { code: "garden_school", vi: "Vườn rau / Khuôn viên MN", en: "Kindergarten Garden / Site", icon: "🏫", color: "#7C3AED", fill: "#A78BFA" },
    { code: "tht_production", vi: "Vùng sản xuất / Kho THT", en: "Cooperative Production Site", icon: "🏭", color: "#0D9488", fill: "#2DD4BF" },
    { code: "other", vi: "Đối tượng đo vẽ khác", en: "Other Measured Feature", icon: "🗂️", color: "#475569", fill: "#94A3B8" },
  ];
  const CAT_BY_CODE = Object.fromEntries(GIS_CATS.map(c => [c.code, c]));
  const catInfo = (code, ftype) => CAT_BY_CODE[code] || (ftype === "Point" ? CAT_BY_CODE.interview_gps : CAT_BY_CODE.other);

  const PRESET_REGIONS = {
    HP: { vi: "Xã Hướng Phùng", en: "Huong Phung Commune", bounds: [16.65, 106.50, 16.81, 106.71] },
    HL: { vi: "Xã Hướng Lập", en: "Huong Lap Commune", bounds: [16.77, 106.48, 16.92, 106.66] },
    BOTH: { vi: "Cả 2 xã (Hướng Phùng & Hướng Lập)", en: "Both Communes (HP & HL)", bounds: [16.65, 106.48, 16.92, 106.71] },
    VIEW: { vi: "Khung bản đồ đang xem", en: "Current Map Viewport", bounds: null },
  };

  // Internal state
  const MP = {
    followGps: false,
    lastAcc: null,
    lastPos: null,
    lockedHhId: null,
    activeCatFilter: "ALL",
    fabOpen: false,
    mnTeachersCache: null,
    mnTeachersAt: 0,
    // Interactive vertex editor state
    editing: null, // { feature, pts: L.LatLng[], layerGroup, handles: [] }
    // Walk-to-polygon auto-track state
    track: null, // { active, paused, mode: 'Polygon'|'Line', minStepM: 8, pts: L.LatLng[], accs: [], watchId, hhId }
    // Offline compass nav state
    navTarget: null, // { hh, lineLayer }
    // Live field compass HUD state
    compass: null, // { heading, source, handler }
    // Offline tile downloader state
    dlCancel: false,
    dlRunning: false,
    // Cached modal state
    modalMode: "create", // 'create' | 'edit'
    editFeatureId: null,
    pendingType: "Point",
    pendingPts: [],
    pendingAcc: null,
    pendingOffline: false,
  };

  // =========================================================================
  // 1. IndexedDB Offline Tile Store & Offline-Capable Leaflet TileLayer
  // =========================================================================
  function openTileDb() {
    if (!global.indexedDB) return Promise.resolve(null);
    if (!tileDbPromise) {
      tileDbPromise = new Promise(resolve => {
        try {
          const req = indexedDB.open(TILE_DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(TILE_STORE)) {
              db.createObjectStore(TILE_STORE, { keyPath: "k" });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    }
    return tileDbPromise;
  }

  async function tileGet(key) {
    const db = await openTileDb();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(TILE_STORE, "readonly");
        const r = tx.objectStore(TILE_STORE).get(key);
        r.onsuccess = () => resolve(r.result ? r.result.blob : null);
        r.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  async function tilePut(key, blob) {
    const db = await openTileDb();
    if (!db || !blob) return;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(TILE_STORE, "readwrite");
        tx.objectStore(TILE_STORE).put({ k: key, blob, sz: blob.size || 0, ts: Date.now() });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  async function tileStats() {
    const db = await openTileDb();
    if (!db) return { count: 0, bytes: 0 };
    return new Promise(resolve => {
      try {
        let count = 0, bytes = 0;
        const tx = db.transaction(TILE_STORE, "readonly");
        const cur = tx.objectStore(TILE_STORE).openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (c) {
            count++;
            bytes += c.value.sz || (c.value.blob ? c.value.blob.size : 0) || 0;
            c.continue();
          } else resolve({ count, bytes });
        };
        cur.onerror = () => resolve({ count: 0, bytes: 0 });
      } catch (_) { resolve({ count: 0, bytes: 0 }); }
    });
  }

  async function tileClear() {
    const db = await openTileDb();
    if (!db) return;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(TILE_STORE, "readwrite");
        tx.objectStore(TILE_STORE).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }

  function makeFallbackTileUrl(coords) {
    try {
      const cv = document.createElement("canvas");
      cv.width = 256; cv.height = 256;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#F1F5F9";
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, 255, 255);
      ctx.beginPath();
      ctx.moveTo(128, 0); ctx.lineTo(128, 256);
      ctx.moveTo(0, 128); ctx.lineTo(256, 128);
      ctx.strokeStyle = "#E2E8F0";
      ctx.stroke();
      ctx.fillStyle = "#94A3B8";
      ctx.font = "11px sans-serif";
      ctx.fillText(`Offline z${coords.z}/${coords.x}/${coords.y}`, 10, 22);
      return cv.toDataURL("image/png");
    } catch (_) {
      return "";
    }
  }

  function createOfflineTileLayer(basemapKey, bm) {
    const OfflineLayer = L.TileLayer.extend({
      createTile: function (coords, done) {
        const img = document.createElement("img");
        img.alt = "";
        img.setAttribute("role", "presentation");
        const url = this.getTileUrl(coords);
        const key = `${basemapKey}:${coords.z}/${coords.x}/${coords.y}`;
        const setFromBlob = blob => {
          const objUrl = URL.createObjectURL(blob);
          img.onload = () => { URL.revokeObjectURL(objUrl); done(null, img); };
          img.onerror = () => { URL.revokeObjectURL(objUrl); done(null, img); };
          img.src = objUrl;
        };
        tileGet(key).then(cached => {
          if (cached) {
            setFromBlob(cached);
            return;
          }
          if (navigator.onLine === false) {
            img.src = makeFallbackTileUrl(coords);
            done(null, img);
            return;
          }
          // Try CORS fetch to cache tile into IndexedDB; fall back to normal <img> src if server lacks CORS
          fetch(url, { mode: "cors" })
            .then(resp => (resp.ok ? resp.blob() : Promise.reject(new Error("http"))))
            .then(blob => {
              tilePut(key, blob);
              setFromBlob(blob);
            })
            .catch(() => {
              img.onload = () => done(null, img);
              img.onerror = () => { img.src = makeFallbackTileUrl(coords); done(null, img); };
              img.src = url;
            });
        });
        return img;
      }
    });
    return new OfflineLayer(bm.url, { attribution: bm.attr, maxZoom: 20, subdomains: "abc" });
  }

  function lon2tile(lon, z) { return Math.floor(((lon + 180) / 360) * Math.pow(2, z)); }
  function lat2tile(lat, z) {
    const r = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, z));
  }

  function tileListForBounds(bounds, minZ, maxZ) {
    const [s, w, n, e] = bounds;
    const out = [];
    for (let z = minZ; z <= maxZ; z++) {
      const x0 = Math.min(lon2tile(w, z), lon2tile(e, z));
      const x1 = Math.max(lon2tile(w, z), lon2tile(e, z));
      const y0 = Math.min(lat2tile(n, z), lat2tile(s, z));
      const y1 = Math.max(lat2tile(n, z), lat2tile(s, z));
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          out.push({ z, x, y });
          if (out.length >= 3500) return out; // safe cap (~60MB max per batch)
        }
      }
    }
    return out;
  }

  function resolveTileUrl(bm, z, x, y) {
    const subs = ["a", "b", "c"];
    const sub = subs[(x + y) % subs.length];
    return bm.url
      .replace("{s}", sub)
      .replace("{z}", String(z))
      .replace("{x}", String(x))
      .replace("{y}", String(y))
      .replace("{r}", "");
  }

  async function openOfflineTilesModal() {
    closeFab();
    const stats = await tileStats();
    const curBm = (global.$("gis-basemap") && global.$("gis-basemap").value) || "esri_sat";
    // Recommend Esri Sat / OSM for CORS-cacheable offline tiles
    const defaultBm = ["esri_sat", "esri_topo", "osm", "carto_light"].includes(curBm) ? curBm : "esri_sat";
    document.getElementById("modal-map-offline-tiles")?.remove();
    const mb = (stats.bytes / (1024 * 1024)).toFixed(1);
    const html = `<div class="modal-backdrop on" id="modal-map-offline-tiles">
      <div class="modal-box" style="max-width:500px;width:94vw;">
        <div class="modal-head">
          <h3>🗺️ ${_esc(_t("Tải bản đồ nền Offline", "Download Offline Basemap Tiles"))}</h3>
          <button type="button" class="x-btn" onclick="MapPro.closeOfflineTilesModal()">✕</button>
        </div>
        <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:13px;color:#14532D;">
          <b>${_esc(_t("Đang lưu trên máy:", "Cached on this device:"))}</b>
          <span id="ot-stats">${stats.count.toLocaleString()} tiles (~${mb} MB)</span>
          <div style="font-size:12px;color:#3F6212;margin-top:3px;">${_esc(_t("Tải trước khi ra vùng mất sóng để ảnh vệ tinh / địa hình vẫn hiển thị đầy đủ khi đi thực địa.", "Pre-download before going off-grid so satellite/topo imagery stays visible in the field."))}</div>
        </div>
        <div class="fld">
          <label class="fl">${_esc(_t("Vùng tải bản đồ", "Region to download"))}</label>
          <select id="ot-region" onchange="MapPro.updateOfflineEstimate()">
            <option value="HP">${_esc(_t(PRESET_REGIONS.HP.vi, PRESET_REGIONS.HP.en))}</option>
            <option value="HL">${_esc(_t(PRESET_REGIONS.HL.vi, PRESET_REGIONS.HL.en))}</option>
            <option value="BOTH">${_esc(_t(PRESET_REGIONS.BOTH.vi, PRESET_REGIONS.BOTH.en))}</option>
            <option value="VIEW">${_esc(_t(PRESET_REGIONS.VIEW.vi, PRESET_REGIONS.VIEW.en))}</option>
          </select>
        </div>
        <div class="fld">
          <label class="fl">${_esc(_t("Lớp nền hỗ trợ lưu Offline", "Offline-capable Basemap"))}</label>
          <select id="ot-basemap" onchange="MapPro.updateOfflineEstimate()">
            <option value="esri_sat" ${defaultBm === "esri_sat" ? "selected" : ""}>${_esc(_t("Ảnh vệ tinh Esri (Khuyên dùng)", "Esri World Imagery (Recommended)"))}</option>
            <option value="esri_topo" ${defaultBm === "esri_topo" ? "selected" : ""}>${_esc(_t("Địa hình Esri Topo", "Esri Topographic"))}</option>
            <option value="osm" ${defaultBm === "osm" ? "selected" : ""}>${_esc(_t("Bản đồ đường phố OpenStreetMap", "OpenStreetMap"))}</option>
            <option value="carto_light" ${defaultBm === "carto_light" ? "selected" : ""}>${_esc(_t("Nền sáng tối giản CARTO", "CARTO Light"))}</option>
          </select>
        </div>
        <div class="fld">
          <label class="fl">${_esc(_t("Độ chi tiết (Mức thu phóng)", "Detail Level (Zoom Range)"))}</label>
          <select id="ot-zoom" onchange="MapPro.updateOfflineEstimate()">
            <option value="12-14">${_esc(_t("Nhẹ (Zoom 12–14, toàn xã nhanh)", "Light (Zoom 12–14, fast overview)"))}</option>
            <option value="12-15" selected>${_esc(_t("Chuẩn thực địa (Zoom 12–15, khuyến nghị)", "Field Standard (Zoom 12–15, recommended)"))}</option>
            <option value="12-16">${_esc(_t("Chi tiết cao (Zoom 12–16, nhìn rõ thửa rẫy)", "High Detail (Zoom 12–16, clear farm plots)"))}</option>
          </select>
        </div>
        <div id="ot-est" style="font-size:12.5px;color:#475569;margin:8px 0;"></div>
        <div id="ot-prog-wrap" style="display:none;margin:10px 0;">
          <div style="height:10px;background:#E2E8F0;border-radius:99px;overflow:hidden;">
            <div id="ot-prog-bar" style="height:100%;width:0%;background:#16A34A;transition:width .15s;"></div>
          </div>
          <div id="ot-prog-txt" style="font-size:12px;color:#334155;margin-top:4px;"></div>
        </div>
        <div class="form-actions" style="justify-content:space-between;flex-wrap:wrap;gap:6px;">
          <button type="button" class="btn danger sm" onclick="MapPro.clearOfflineTiles()">🗑️ ${_esc(_t("Xóa cache nền", "Clear Cache"))}</button>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn ghost sm" onclick="MapPro.closeOfflineTilesModal()">${_esc(_t("Đóng", "Close"))}</button>
            <button type="button" class="btn sm" id="ot-start-btn" onclick="MapPro.startOfflineDownload()">⬇️ ${_esc(_t("Bắt đầu tải", "Start Download"))}</button>
          </div>
        </div>
      </div>
    </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
    updateOfflineEstimate();
  }

  function getSelectedOfflineBounds() {
    const reg = document.getElementById("ot-region")?.value || "HP";
    if (reg === "VIEW" && global.M && global.M.map) {
      const b = global.M.map.getBounds();
      return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
    }
    return (PRESET_REGIONS[reg] || PRESET_REGIONS.HP).bounds;
  }

  function updateOfflineEstimate() {
    const estEl = document.getElementById("ot-est");
    if (!estEl) return;
    const bounds = getSelectedOfflineBounds();
    const [z0, z1] = (document.getElementById("ot-zoom")?.value || "12-15").split("-").map(Number);
    const list = tileListForBounds(bounds, z0, z1);
    const estMb = ((list.length * 18) / 1024).toFixed(1);
    estEl.textContent = _t(
      `Ước tính: ${list.length.toLocaleString()} ô ảnh bản đồ (~${estMb} MB).`,
      `Estimated: ${list.length.toLocaleString()} tiles (~${estMb} MB).`
    );
  }

  async function startOfflineDownload() {
    if (MP.dlRunning) {
      MP.dlCancel = true;
      return;
    }
    if (navigator.onLine === false) {
      global.toast(_t("Cần có mạng Internet để tải trước bản đồ nền.", "Internet connection required to pre-download tiles."), true);
      return;
    }
    const bmKey = document.getElementById("ot-basemap")?.value || "esri_sat";
    const bm = global.BASEMAPS && global.BASEMAPS[bmKey];
    if (!bm) return;
    const bounds = getSelectedOfflineBounds();
    const [z0, z1] = (document.getElementById("ot-zoom")?.value || "12-15").split("-").map(Number);
    const tiles = tileListForBounds(bounds, z0, z1);
    const btn = document.getElementById("ot-start-btn");
    const wrap = document.getElementById("ot-prog-wrap");
    const bar = document.getElementById("ot-prog-bar");
    const txt = document.getElementById("ot-prog-txt");
    MP.dlRunning = true;
    MP.dlCancel = false;
    if (wrap) wrap.style.display = "";
    if (btn) btn.textContent = "⏹ " + _t("Dừng tải", "Stop");

    let done = 0, ok = 0, skipped = 0;
    const CONCURRENCY = 6;
    let cursor = 0;

    async function worker() {
      while (!MP.dlCancel && cursor < tiles.length) {
        const idx = cursor++;
        const tc = tiles[idx];
        const key = `${bmKey}:${tc.z}/${tc.x}/${tc.y}`;
        const existing = await tileGet(key);
        if (existing) {
          skipped++;
        } else {
          try {
            const url = resolveTileUrl(bm, tc.z, tc.x, tc.y);
            const r = await fetch(url, { mode: "cors" });
            if (r.ok) {
              await tilePut(key, await r.blob());
              ok++;
            }
          } catch (_) {}
        }
        done++;
        if (done % 5 === 0 || done === tiles.length) {
          const pct = Math.round((done / tiles.length) * 100);
          if (bar) bar.style.width = pct + "%";
          if (txt) txt.textContent = _t(
            `Đang tải ${done}/${tiles.length} (${pct}%) — Mới: ${ok}, Có sẵn: ${skipped}`,
            `Downloading ${done}/${tiles.length} (${pct}%) — New: ${ok}, Cached: ${skipped}`
          );
        }
      }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
    MP.dlRunning = false;
    if (btn) btn.textContent = "⬇️ " + _t("Bắt đầu tải", "Start Download");
    const st = await tileStats();
    const stEl = document.getElementById("ot-stats");
    if (stEl) stEl.textContent = `${st.count.toLocaleString()} tiles (~${(st.bytes / (1024 * 1024)).toFixed(1)} MB)`;
    // Auto-switch basemap to the downloaded offline-capable layer
    if (!MP.dlCancel && global.$("gis-basemap")) {
      global.$("gis-basemap").value = bmKey;
      global.switchBasemap(bmKey);
      global.toast(_t(`✅ Đã lưu xong ${ok + skipped} ô bản đồ nền để dùng ngoại tuyến!`, `✅ Cached ${ok + skipped} basemap tiles for offline use!`));
    }
  }

  async function clearOfflineTiles() {
    await tileClear();
    const stEl = document.getElementById("ot-stats");
    if (stEl) stEl.textContent = "0 tiles (~0.0 MB)";
    global.toast(_t("Đã xóa bộ nhớ đệm bản đồ nền.", "Cleared offline basemap cache."));
  }

  function closeOfflineTilesModal() {
    MP.dlCancel = true;
    document.getElementById("modal-map-offline-tiles")?.remove();
  }

  // =========================================================================
  // 2. GPS Accuracy Pill, Follow GPS & Weighted GPS Averaging
  // =========================================================================
  function updateGpsHud(pos) {
    if (!pos || !pos.coords) return;
    MP.lastPos = pos;
    const acc = Math.round(pos.coords.accuracy || 0);
    MP.lastAcc = acc;
    const pill = document.getElementById("mp-gps-pill");
    if (pill) {
      const bg = acc <= 10 ? "#16A34A" : acc <= 25 ? "#D97706" : "#DC2626";
      const label = acc <= 10 ? _t("Tốt", "Good") : acc <= 25 ? _t("TB", "Fair") : _t("Yếu", "Weak");
      pill.style.display = "inline-flex";
      pill.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:${bg};display:inline-block;"></span> 🛰️ ±${acc}m (${label})`;
    }
    if (MP.followGps && global.M && global.M.map) {
      global.M.map.panTo([pos.coords.latitude, pos.coords.longitude], { animate: true });
    }
    if (MP.navTarget && global.M && global.M.map) {
      renderNavLine();
    }
    if (MP.compass) {
      if (pos.coords.heading != null && !Number.isNaN(pos.coords.heading) && MP.compass.source !== "sensor") {
        MP.compass.heading = Math.round(pos.coords.heading) % 360;
        MP.compass.source = "gps";
      }
      updateCompassHud();
    }
  }

  function toggleFollowGps() {
    MP.followGps = !MP.followGps;
    const b = document.getElementById("mp-btn-follow");
    if (b) b.classList.toggle("active", MP.followGps);
    if (MP.followGps) {
      global.locateMe();
      global.toast(_t("🧭 Đã bật bám theo vị trí GPS đang đi", "🧭 Follow-GPS enabled"));
    } else {
      global.toast(_t("Đã tắt bám theo vị trí GPS", "Follow-GPS disabled"));
    }
  }

  function sampleAveragedGps(samples = 3) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error(_t("Thiết bị không hỗ trợ GPS", "GPS unavailable")));
        return;
      }
      const readings = [];
      let watchId = null;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (watchId != null) navigator.geolocation.clearWatch(watchId);
        if (!readings.length) {
          reject(new Error(_t("Không nhận được tín hiệu GPS", "Could not acquire GPS signal")));
          return;
        }
        // Inverse-variance weighted average by accuracy
        let wSum = 0, latSum = 0, lngSum = 0, bestAcc = Infinity;
        readings.forEach(r => {
          const a = Math.max(2, r.acc || 25);
          const w = 1 / (a * a);
          wSum += w;
          latSum += r.lat * w;
          lngSum += r.lng * w;
          if (r.acc < bestAcc) bestAcc = r.acc;
        });
        resolve({ lat: latSum / wSum, lng: lngSum / wSum, accuracy: Math.round(bestAcc), count: readings.length });
      };
      const timer = setTimeout(finish, 9000);
      watchId = navigator.geolocation.watchPosition(
        pos => {
          updateGpsHud(pos);
          readings.push({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy || 25 });
          if (readings.length >= samples || (pos.coords.accuracy && pos.coords.accuracy <= 6 && readings.length >= 2)) {
            clearTimeout(timer);
            finish();
          }
        },
        () => {
          if (readings.length) { clearTimeout(timer); finish(); }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 8500 }
      );
    });
  }

  // =========================================================================
  // 3. Household-Centric Map Actions (FAB, Quick-Create HH, Unlocated Pin, Nav)
  // =========================================================================
  function toggleFab(force) {
    MP.fabOpen = typeof force === "boolean" ? force : !MP.fabOpen;
    const menu = document.getElementById("mp-fab-menu");
    const btn = document.getElementById("mp-fab-btn");
    if (menu) menu.classList.toggle("on", MP.fabOpen);
    if (btn) btn.classList.toggle("open", MP.fabOpen);
    if (MP.fabOpen) {
      toggleMapPanel(false);
    }
  }
  function closeFab() { toggleFab(false); }

  function toggleMapPanel(force) {
    const panel = document.getElementById("map-panel");
    const bd = document.getElementById("map-panel-backdrop");
    if (!panel) return;
    const next = typeof force === "boolean" ? force : !panel.classList.contains("on");
    panel.classList.toggle("on", next);
    if (bd) bd.classList.toggle("on", next);
    if (next) {
      closeFab();
    }
  }

  function toggleMobileSearch(force) {
    const box = document.getElementById("map-search-box");
    const inp = document.getElementById("mf-q");
    if (!box) return;
    const next = typeof force === "boolean" ? force : !box.classList.contains("open-mob");
    box.classList.toggle("open-mob", next);
    if (next) {
      toggleMapPanel(false);
      closeFab();
      setTimeout(() => inp && inp.focus(), 60);
    }
  }

  function clearMobileSearch() {
    const inp = document.getElementById("mf-q");
    if (inp && inp.value) {
      inp.value = "";
      if (typeof global.mapFilterChanged === "function") global.mapFilterChanged();
    }
    toggleMobileSearch(false);
  }

  function closeAllMapOverlays(silentMove) {
    let closed = false;
    const panel = document.getElementById("map-panel");
    if (panel && panel.classList.contains("on")) {
      toggleMapPanel(false);
      closed = true;
    }
    if (MP.fabOpen) {
      closeFab();
      closed = true;
    }
    const sbox = document.getElementById("map-search-box");
    const inp = document.getElementById("mf-q");
    if (sbox && sbox.classList.contains("open-mob") && (!inp || !inp.value.trim())) {
      sbox.classList.remove("open-mob");
      if (!silentMove) closed = true;
    }
    return closed;
  }

  function toggleToolsPanel(force) {
    const el = document.querySelector(".map-tools");
    if (!el) return;
    const isMob = window.innerWidth <= 900;
    const cls = isMob ? "collapsed-mob" : "collapsed-desk";
    const isCollapsed = el.classList.contains(cls);
    const show = typeof force === "boolean" ? force : isCollapsed;
    el.classList.toggle(cls, !show);
    const mobBtn = document.getElementById("mp-btn-tools-mob");
    if (mobBtn) {
      mobBtn.classList.toggle("is-collapsed", !show);
      mobBtn.textContent = show ? "▲" : "🧰";
      mobBtn.title = show ? _t("Thu gọn thanh công cụ", "Collapse Tools") : _t("Mở thanh công cụ", "Expand Tools");
    }
    const deskBtn = document.getElementById("mp-btn-tools-desk");
    if (deskBtn) {
      deskBtn.textContent = show ? "−" : "🧰";
      deskBtn.title = show ? _t("Thu gọn thanh công cụ", "Collapse Tools") : _t("Mở thanh công cụ", "Expand Tools");
    }
    if (show) {
      toggleMapPanel(false);
      closeFab();
    }
  }

  // Android WebView hardware/gesture Back handler: close overlays/modals or go home instead of exiting app
  global.__ppHandleBack = function () {
    // 1. Any open modal backdrop
    const modals = Array.from(document.querySelectorAll(".modal-backdrop.on"));
    if (modals.length) {
      const top = modals[modals.length - 1];
      if (top.id === "modal-feat" && typeof global.cancelFeature === "function") global.cancelFeature();
      else if (top.id && top.id.startsWith("modal-map-")) top.remove();
      else top.classList.remove("on");
      return true;
    }
    // 2. Household profile slide-over
    const prof = document.getElementById("prof-panel");
    if (prof && prof.classList.contains("on")) {
      if (typeof global.closeProfile === "function") global.closeProfile();
      else prof.classList.remove("on");
      return true;
    }
    // 3. Map overlays (filter drawer, FAB, tools, attribute table, mobile nav)
    if (MP.compass) {
      closeCompass();
      return true;
    }
    if (closeAllMapOverlays()) return true;
    const attr = document.getElementById("attr-drawer");
    if (attr && attr.classList.contains("on")) {
      attr.classList.remove("on");
      return true;
    }
    const mnav = document.getElementById("mobile-nav") || document.querySelector(".mobile-nav.on");
    if (mnav && mnav.classList.contains("on")) {
      mnav.classList.remove("on");
      return true;
    }
    // 4. Active drawing/editing/tracking on map
    if (MP.editing || MP.track || (global.M && (global.M.tool !== "select" || global.M.pick))) {
      if (typeof global.cancelAction === "function") global.cancelAction();
      return true;
    }
    // 5. If currently on a sub-view (map, households, forms...), return to portal instead of exiting app
    if (global.S && global.S.view && global.S.view !== "portal" && typeof global.openPortal === "function") {
      global.openPortal();
      return true;
    }
    return false;
  };

  function startNewHouseholdOnMap() {
    closeFab();
    if (!global.can || !global.can("create")) {
      global.toast(_t("Bạn chưa có quyền tạo hộ mới", "No permission to create household"), true);
      return;
    }
    global.startPick(
      _t("Chấm điểm trên bản đồ hoặc bấm 'Dùng GPS' để tạo hộ mới tại vị trí này", "Tap on map or click 'Use GPS' to create a new household here"),
      ll => {
        global.openHhForm(null);
        global.setFormCoords(ll.lat, ll.lng);
        global.toast(_t(`📍 Đã gán tọa độ (${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}) vào biểu mẫu thêm hộ`, `📍 Coordinates set on new household form`));
      },
      null,
      true
    );
  }

  async function startInterviewGpsForHousehold(hhId) {
    closeFab();
    if (!global.can || !global.can("edit")) {
      global.toast(_t("Bạn chưa có quyền ghi điểm GPS", "No edit permission"), true);
      return;
    }
    MP.lockedHhId = hhId || null;
    if (global.M && global.M.map) global.M.map.closePopup();
    global.toast(_t("🛰️ Đang lấy GPS chuẩn (đọc 3 mẫu)...", "🛰️ Acquiring accurate GPS (3 samples)..."));
    try {
      const fix = await sampleAveragedGps(3);
      const ll = L.latLng(fix.lat, fix.lng);
      if (global.M && global.M.map) global.M.map.flyTo(ll, Math.max(global.M.map.getZoom(), 17));
      openFeatureModal({
        mode: "create",
        type: "Point",
        pts: [ll],
        hhId: hhId || null,
        category: "interview_gps",
        accuracy: fix.accuracy,
      });
    } catch (_) {
      // Fallback: let user tap directly on map or retry GPS
      global.startPick(
        _t("Không đọc được GPS — hãy chấm trực tiếp vị trí phỏng vấn trên bản đồ", "GPS unavailable — tap the interview location on map"),
        ll => openFeatureModal({ mode: "create", type: "Point", pts: [ll], hhId: hhId || null, category: "interview_gps" }),
        null,
        true
      );
    }
  }

  function startDrawForHousehold(hhId, toolType, defaultCategory) {
    closeFab();
    if (!global.can || !global.can("edit")) {
      global.toast(_t("Bạn chưa có quyền vẽ bản đồ", "No edit permission"), true);
      return;
    }
    if (global.M && global.M.map) global.M.map.closePopup();
    MP.lockedHhId = hhId || null;
    MP.defaultDrawCategory = defaultCategory || (toolType === "line" ? "access_road" : toolType === "poly" ? "farm_plot" : "interview_gps");
    global.setTool(toolType);
    const h = hhId && global.S && global.S.hhById ? global.S.hhById[hhId] : null;
    if (h) {
      global.toast(_t(`Đang đo vẽ cho hộ ${h.smart_id} (${h.head_name})`, `Drawing for ${h.smart_id} (${h.head_name})`));
    }
  }

  function startMoveHouseholdGps(hhId) {
    if (!global.can || !global.can("edit")) return;
    const h = global.S && global.S.hhById ? global.S.hhById[hhId] : null;
    if (!h) return;
    if (global.M && global.M.map) global.M.map.closePopup();
    global.startPick(
      _t(`Chấm vị trí mới (hoặc bấm Dùng GPS) cho hộ ${h.smart_id} – ${h.head_name}`, `Tap new location (or Use GPS) for ${h.smart_id} – ${h.head_name}`),
      async ll => {
        try {
          const updated = await global.api("/api/households/" + h.id, {
            method: "PUT",
            body: { lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), base_version: h.version },
          });
          global.putHousehold(updated);
          global.renderMap();
          global.toast(_t(`✅ Đã cập nhật tọa độ GPS cho hộ ${h.smart_id}`, `✅ Updated GPS for ${h.smart_id}`));
        } catch (e) {
          if (e.message !== "401") global.toast(e.message, true);
        }
      },
      null,
      true
    );
  }

  function openUnlocatedModal() {
    closeFab();
    const unl = (global.S && global.S.hh ? global.S.hh : []).filter(h => h.lat == null || h.lng == null);
    document.getElementById("modal-map-unlocated")?.remove();
    const rowsHtml = unl.length
      ? unl.map(h => `<div class="mp-unl-row" data-q="${_esc((h.smart_id + " " + h.head_name + " " + (h.village_vi || "")).toLowerCase())}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-bottom:1px solid #E2E8F0;">
          <div style="min-width:0;">
            <div style="font-weight:700;font-size:13px;color:#0F172A;">${_esc(h.smart_id)} — ${_esc(h.head_name)}</div>
            <div style="font-size:12px;color:#64748B;">${_esc(h.village_vi || "")} • ${_esc(h.model_type || "")}</div>
          </div>
          <div style="display:flex;gap:4px;flex-shrink:0;">
            <button type="button" class="btn sm" onclick="MapPro.quickPinUnlocated(${h.id}, true)">📍 GPS</button>
            <button type="button" class="btn ghost sm" onclick="MapPro.quickPinUnlocated(${h.id}, false)">🗺️ ${_esc(_t("Chấm", "Pick"))}</button>
          </div>
        </div>`).join("")
      : `<div class="empty">${_esc(_t("Tất cả các hộ đều đã có tọa độ GPS!", "All households already have GPS coordinates!"))}</div>`;
    const html = `<div class="modal-backdrop on" id="modal-map-unlocated">
      <div class="modal-box" style="max-width:560px;width:94vw;max-height:86vh;display:flex;flex-direction:column;">
        <div class="modal-head">
          <h3>📍 ${_esc(_t(`Hộ chưa có GPS (${unl.length})`, `Unlocated Households (${unl.length})`))}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-map-unlocated')?.remove()">✕</button>
        </div>
        <input type="text" id="mp-unl-q" placeholder="${_esc(_t("Tìm mã hộ, chủ hộ, thôn...", "Search Smart ID, head name, village..."))}" oninput="MapPro.filterUnlocated(this.value)" style="margin-bottom:8px;">
        <div style="overflow-y:auto;flex:1;border:1px solid #E2E8F0;border-radius:8px;">${rowsHtml}</div>
      </div>
    </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  }

  function filterUnlocated(q) {
    const k = String(q || "").trim().toLowerCase();
    document.querySelectorAll("#modal-map-unlocated .mp-unl-row").forEach(el => {
      el.style.display = !k || (el.dataset.q || "").includes(k) ? "flex" : "none";
    });
  }

  async function quickPinUnlocated(hhId, useGps) {
    document.getElementById("modal-map-unlocated")?.remove();
    const h = global.S && global.S.hhById ? global.S.hhById[hhId] : null;
    if (!h) return;
    if (useGps) {
      global.toast(_t(`🛰️ Đang lấy GPS cho hộ ${h.smart_id}...`, `🛰️ Getting GPS for ${h.smart_id}...`));
      try {
        const fix = await sampleAveragedGps(3);
        const updated = await global.api("/api/households/" + h.id, {
          method: "PUT",
          body: { lat: +fix.lat.toFixed(6), lng: +fix.lng.toFixed(6), base_version: h.version },
        });
        global.putHousehold(updated);
        global.renderMap();
        global.focusHH(h.id);
        global.toast(_t(`✅ Đã cắm mốc GPS (±${fix.accuracy}m) cho ${h.smart_id}`, `✅ Pinned ${h.smart_id} (±${fix.accuracy}m)`));
      } catch (e) {
        global.toast(e.message || _t("Không lấy được GPS", "GPS failed"), true);
      }
    } else {
      startMoveHouseholdGps(hhId);
    }
  }

  // ---- Navigate to household (Google Maps online + Compass bearing line offline)
  function navigateToHousehold(hhId) {
    const h = global.S && global.S.hhById ? global.S.hhById[hhId] : null;
    if (!h || h.lat == null || h.lng == null) {
      global.toast(_t("Hộ này chưa có tọa độ GPS", "Household has no GPS"), true);
      return;
    }
    if (navigator.onLine !== false) {
      const url = `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}`;
      window.open(url, "_blank", "noopener");
    }
    // Always also show in-app bearing/distance guide line (works 100% offline!)
    MP.navTarget = { hh: h, layer: MP.navTarget ? MP.navTarget.layer : null };
    renderNavLine();
  }

  function calcBearingDeg(lat1, lng1, lat2, lng2) {
    const rad = Math.PI / 180;
    const y = Math.sin((lng2 - lng1) * rad) * Math.cos(lat2 * rad);
    const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lng2 - lng1) * rad);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function compassDir(deg) {
    const dirs = isVi()
      ? ["Bắc", "Đông Bắc", "Đông", "Đông Nam", "Nam", "Tây Nam", "Tây", "Tây Bắc"]
      : ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(deg / 45) % 8];
  }

  function renderNavLine() {
    if (!MP.navTarget || !global.M || !global.M.map) return;
    if (MP.navTarget.layer) {
      global.M.map.removeLayer(MP.navTarget.layer);
      MP.navTarget.layer = null;
    }
    const h = MP.navTarget.hh;
    const my = global.M.lastUserPos;
    let bar = document.getElementById("mp-nav-hud");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "mp-nav-hud";
      bar.style.cssText = "position:absolute;top:54px;left:50%;transform:translateX(-50%);z-index:940;background:#0F172A;color:#F8FAFC;padding:6px 12px;border-radius:99px;font-size:12.5px;display:flex;align-items:center;gap:8px;box-shadow:0 4px 14px rgba(0,0,0,.28);max-width:92vw;";
      document.getElementById("map-area")?.appendChild(bar);
    }
    if (my) {
      const dist = global.M.map.distance(my, [h.lat, h.lng]);
      const brg = Math.round(calcBearingDeg(my.lat, my.lng, h.lat, h.lng));
      MP.navTarget.layer = L.polyline([my, [h.lat, h.lng]], { color: "#0284C7", weight: 3, dashArray: "8 6" }).addTo(global.M.map);
      bar.innerHTML = `<span>🧭 <b>${_esc(h.smart_id)}</b> • ${global.fmtLen(dist)} • ${brg}° (${compassDir(brg)})</span>
        <button type="button" onclick="MapPro.stopNavigate()" style="background:transparent;border:none;color:#FDA4AF;cursor:pointer;font-weight:700;">✕</button>`;
    } else {
      bar.innerHTML = `<span>🧭 <b>${_esc(h.smart_id)}</b> (${h.lat.toFixed(5)}, ${h.lng.toFixed(5)}) — ${_esc(_t("Đang chờ GPS...", "Waiting for GPS..."))}</span>
        <button type="button" onclick="MapPro.stopNavigate()" style="background:transparent;border:none;color:#FDA4AF;cursor:pointer;font-weight:700;">✕</button>`;
    }
  }

  function stopNavigate() {
    if (MP.navTarget && MP.navTarget.layer && global.M && global.M.map) {
      global.M.map.removeLayer(MP.navTarget.layer);
    }
    MP.navTarget = null;
    document.getElementById("mp-nav-hud")?.remove();
    if (MP.compass) updateCompassHud();
  }

  // ---- Field Compass HUD (Live Device Orientation + GPS Bearing to Household)
  function _compassCardinals() {
    return isVi()
      ? { N: "B", E: "Đ", S: "N", W: "T" }
      : { N: "N", E: "E", S: "S", W: "W" };
  }

  function _onDeviceOrientation(ev) {
    if (!MP.compass || !ev) return;
    let hdg = null;
    if (typeof ev.webkitCompassHeading === "number" && !Number.isNaN(ev.webkitCompassHeading)) {
      hdg = ev.webkitCompassHeading;
    } else if (typeof ev.alpha === "number" && !Number.isNaN(ev.alpha)) {
      hdg = (360 - ev.alpha) % 360;
    }
    if (hdg == null) return;
    MP.compass.heading = (Math.round(hdg) + 360) % 360;
    MP.compass.source = "sensor";
    updateCompassHud();
  }

  function _bindCompassListeners() {
    if (!MP.compass || MP.compass.bound) return;
    MP.compass.bound = true;
    global.addEventListener("deviceorientationabsolute", _onDeviceOrientation, true);
    global.addEventListener("deviceorientation", _onDeviceOrientation, true);
  }

  function requestCompassPermission() {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      DeviceOrientationEvent.requestPermission().then(res => {
        if (res === "granted") {
          _bindCompassListeners();
          const btn = document.getElementById("mp-cmp-perm");
          if (btn) btn.style.display = "none";
          global.toast(_t("🧭 Đã bật cảm biến la bàn!", "🧭 Compass sensor enabled!"));
        } else {
          global.toast(_t("Bạn chưa cấp quyền cảm biến la bàn", "Compass permission denied"), true);
        }
      }).catch(() => {});
    } else {
      _bindCompassListeners();
    }
  }

  function openCompass() {
    closeFab();
    if (MP.compass && document.getElementById("mp-compass-hud")) {
      closeCompass();
      return;
    }
    MP.compass = { heading: null, source: "none", bound: false };
    const mapArea = document.getElementById("map-area") || document.body;
    document.getElementById("mp-compass-hud")?.remove();
    const c = _compassCardinals();
    const needIosPerm = typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function";

    const locatedHhs = (global.S && global.S.hh ? global.S.hh : [])
      .filter(h => h.lat != null && h.lng != null)
      .map(h => ({
        h,
        d: MP.lastPos && global.M && global.M.map
          ? global.M.map.distance([MP.lastPos.coords.latitude, MP.lastPos.coords.longitude], [h.lat, h.lng])
          : Infinity,
      }))
      .sort((a, b) => a.d - b.d);

    const curTargetId = MP.navTarget && MP.navTarget.hh ? MP.navTarget.hh.id : "";
    const targetOpts = `<option value="">${_esc(_t("— Chọn hộ dẫn hướng (tùy chọn) —", "— Pick target household (optional) —"))}</option>`
      + locatedHhs.map(({ h, d }) => {
        const dist = d !== Infinity ? ` (${global.fmtLen(d)})` : "";
        return `<option value="${h.id}" ${Number(curTargetId) === Number(h.id) ? "selected" : ""}>${_esc(h.smart_id)} – ${_esc(h.head_name || "")}${dist}</option>`;
      }).join("");

    const box = document.createElement("div");
    box.id = "mp-compass-hud";
    box.style.cssText = [
      "position:absolute",
      "top:76px",
      "left:10px",
      "z-index:965",
      "width:min(248px,calc(100vw - 70px))",
      "background:rgba(15,23,42,.92)",
      "color:#F8FAFC",
      "backdrop-filter:blur(8px)",
      "border:1px solid rgba(148,163,184,.35)",
      "border-radius:14px",
      "padding:10px",
      "box-shadow:0 10px 28px rgba(0,0,0,.32)",
      "font-size:12px",
    ].join(";");
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
        <b style="font-size:12.5px;color:#86EFAC;">🧭 ${_esc(_t("La bàn thực địa", "Field Compass"))}</b>
        <button type="button" onclick="MapPro.closeCompass()" style="background:rgba(255,255,255,.12);border:none;color:#F8FAFC;width:24px;height:24px;border-radius:99px;cursor:pointer;font-weight:700;">✕</button>
      </div>
      <div style="display:flex;align-items:center;gap:10px;">
        <div style="position:relative;width:82px;height:82px;flex-shrink:0;">
          <svg viewBox="0 0 100 100" style="width:82px;height:82px;display:block;">
            <circle cx="50" cy="50" r="46" fill="#0F172A" stroke="#475569" stroke-width="2.5"/>
            <g id="mp-cmp-dial" transform="rotate(0 50 50)">
              <circle cx="50" cy="50" r="40" fill="none" stroke="#334155" stroke-width="1" stroke-dasharray="2 4"/>
              <text x="50" y="18" text-anchor="middle" fill="#F87171" font-size="13" font-weight="800">${c.N}</text>
              <text x="84" y="54" text-anchor="middle" fill="#CBD5E1" font-size="11" font-weight="700">${c.E}</text>
              <text x="50" y="90" text-anchor="middle" fill="#CBD5E1" font-size="11" font-weight="700">${c.S}</text>
              <text x="16" y="54" text-anchor="middle" fill="#CBD5E1" font-size="11" font-weight="700">${c.W}</text>
              <polygon points="50,24 45,50 55,50" fill="#EF4444"/>
              <polygon points="50,76 45,50 55,50" fill="#E2E8F0"/>
              <g id="mp-cmp-target-arrow" style="display:none;" transform="rotate(0 50 50)">
                <polygon points="50,6 44,18 56,18" fill="#22C55E"/>
              </g>
            </g>
            <circle cx="50" cy="50" r="4" fill="#F8FAFC"/>
            <polygon points="50,1 47,7 53,7" fill="#FACC15"/>
          </svg>
        </div>
        <div style="min-width:0;flex:1;line-height:1.45;">
          <div id="mp-cmp-deg" style="font-size:21px;font-weight:800;letter-spacing:.3px;color:#FFFFFF;">---°</div>
          <div id="mp-cmp-dir" style="font-size:12.5px;font-weight:700;color:#86EFAC;">${_esc(_t("Xoay máy để lấy hướng", "Rotate device"))}</div>
          <div id="mp-cmp-gps" style="font-size:11px;color:#CBD5E1;margin-top:2px;font-family:monospace;"></div>
        </div>
      </div>
      ${needIosPerm ? `<button type="button" id="mp-cmp-perm" class="btn sm" onclick="MapPro.requestCompassPermission()" style="width:100%;margin-top:7px;">🔓 ${_esc(_t("Bật cảm biến la bàn", "Enable Compass Sensor"))}</button>` : ""}
      <div style="margin-top:8px;">
        <select id="mp-cmp-target" onchange="MapPro.setCompassTarget(this.value)" style="width:100%;padding:4px 6px;border-radius:7px;border:1px solid #475569;background:#1E293B;color:#F8FAFC;font-size:11.5px;">${targetOpts}</select>
        <div id="mp-cmp-target-info" style="font-size:11.5px;color:#86EFAC;margin-top:4px;display:none;"></div>
      </div>
    `;
    mapArea.appendChild(box);
    if (!needIosPerm) _bindCompassListeners();
    if (typeof global.locateMe === "function" && !MP.lastPos) global.locateMe();
    updateCompassHud();
  }

  function setCompassTarget(hhIdRaw) {
    const id = hhIdRaw ? Number(hhIdRaw) : 0;
    if (!id) {
      stopNavigate();
      updateCompassHud();
      return;
    }
    const h = global.S && global.S.hhById ? global.S.hhById[id] : null;
    if (!h || h.lat == null || h.lng == null) return;
    MP.navTarget = { hh: h, layer: MP.navTarget ? MP.navTarget.layer : null };
    renderNavLine();
    updateCompassHud();
  }

  function updateCompassHud() {
    if (!MP.compass || !document.getElementById("mp-compass-hud")) return;
    const hdg = MP.compass.heading;
    const dial = document.getElementById("mp-cmp-dial");
    const degEl = document.getElementById("mp-cmp-deg");
    const dirEl = document.getElementById("mp-cmp-dir");
    const gpsEl = document.getElementById("mp-cmp-gps");
    const tgtArrow = document.getElementById("mp-cmp-target-arrow");
    const tgtInfo = document.getElementById("mp-cmp-target-info");

    if (hdg != null) {
      if (dial) dial.setAttribute("transform", `rotate(${-hdg} 50 50)`);
      if (degEl) degEl.textContent = `${String(hdg).padStart(3, "0")}°`;
      if (dirEl) dirEl.textContent = compassDir(hdg);
    }
    if (gpsEl) {
      if (MP.lastPos && MP.lastPos.coords) {
        const c = MP.lastPos.coords;
        gpsEl.textContent = `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)} (±${Math.round(c.accuracy || 0)}m)`;
      } else {
        gpsEl.textContent = _t("Đang chờ GPS...", "Waiting GPS...");
      }
    }
    if (MP.navTarget && MP.navTarget.hh && MP.lastPos && MP.lastPos.coords) {
      const h = MP.navTarget.hh;
      const from = [MP.lastPos.coords.latitude, MP.lastPos.coords.longitude];
      const brg = Math.round(calcBearingDeg(from[0], from[1], h.lat, h.lng));
      const dist = global.M && global.M.map ? global.M.map.distance(from, [h.lat, h.lng]) : 0;
      if (tgtArrow) {
        tgtArrow.style.display = "";
        tgtArrow.setAttribute("transform", `rotate(${brg} 50 50)`);
      }
      if (tgtInfo) {
        tgtInfo.style.display = "block";
        tgtInfo.textContent = `🎯 ${h.smart_id}: ${global.fmtLen(dist)} • ${brg}° (${compassDir(brg)})`;
      }
    } else {
      if (tgtArrow) tgtArrow.style.display = "none";
      if (tgtInfo) tgtInfo.style.display = "none";
    }
  }

  function closeCompass() {
    if (MP.compass && MP.compass.bound) {
      global.removeEventListener("deviceorientationabsolute", _onDeviceOrientation, true);
      global.removeEventListener("deviceorientation", _onDeviceOrientation, true);
    }
    MP.compass = null;
    document.getElementById("mp-compass-hud")?.remove();
  }

  // =========================================================================
  // 4. Interactive Vertex Editor (Drag Vertices, Insert Midpoints, Delete Vertex)
  // =========================================================================
  function stopEditGeometry() {
    if (!MP.editing) return;
    if (MP.editing.layerGroup && global.M && global.M.map) {
      global.M.map.removeLayer(MP.editing.layerGroup);
    }
    MP.editing = null;
    global.hideBar();
    global.renderMap();
  }

  function startEditGeometry(fid) {
    if (!global.can || !global.can("edit")) return;
    const g = (global.S && global.S.gis || []).find(x => x.id === fid);
    if (!g || !g.geometry) return;
    global.resetInteraction();
    if (MP.editing) stopEditGeometry();
    if (global.M && global.M.map) global.M.map.closePopup();

    let pts = [];
    if (g.feature_type === "Point") {
      const c = g.geometry.coordinates;
      pts = [L.latLng(c[1], c[0])];
    } else if (g.feature_type === "Line") {
      pts = (g.geometry.coordinates || []).map(c => L.latLng(c[1], c[0]));
    } else if (g.feature_type === "Polygon") {
      const ring = (g.geometry.coordinates && g.geometry.coordinates[0]) || [];
      pts = ring.slice(0, ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? -1 : ring.length)
        .map(c => L.latLng(c[1], c[0]));
    }
    if (!pts.length) return;

    MP.editing = {
      feature: g,
      pts,
      layerGroup: L.layerGroup().addTo(global.M.map),
    };
    if (pts.length === 1) global.M.map.panTo(pts[0]);
    else global.M.map.fitBounds(L.latLngBounds(pts).pad(0.25), { maxZoom: 18 });
    redrawEditGeometry();
  }

  function redrawEditGeometry() {
    const ed = MP.editing;
    if (!ed) return;
    ed.layerGroup.clearLayers();
    const g = ed.feature;
    const pts = ed.pts;
    const ci = catInfo(g.category, g.feature_type);

    if (g.feature_type === "Polygon" && pts.length >= 3) {
      L.polygon(pts, { color: ci.color, weight: 3, dashArray: "6 4", fillColor: ci.fill, fillOpacity: 0.28, interactive: false }).addTo(ed.layerGroup);
    } else if (g.feature_type === "Line" && pts.length >= 2) {
      L.polyline(pts, { color: ci.color, weight: 4, dashArray: "6 4", interactive: false }).addTo(ed.layerGroup);
    }

    // Draggable vertex handles
    const minPts = g.feature_type === "Polygon" ? 3 : g.feature_type === "Line" ? 2 : 1;
    pts.forEach((ll, idx) => {
      const icon = L.divIcon({
        className: "mp-vtx-handle",
        html: `<div style="width:16px;height:16px;border-radius:50%;background:#FFFFFF;border:3px solid ${ci.color};box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:move;"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      const mk = L.marker(ll, { icon, draggable: true, zIndexOffset: 1000 }).addTo(ed.layerGroup);
      mk.on("drag", ev => {
        ed.pts[idx] = ev.target.getLatLng();
        updateEditShapePreview();
      });
      mk.on("dragend", () => redrawEditGeometry());
      if (pts.length > minPts) {
        mk.on("click", () => {
          ed.pts.splice(idx, 1);
          redrawEditGeometry();
        });
        mk.bindTooltip(_t("Kéo để di chuyển • Bấm để xóa đỉnh", "Drag to move • Click to remove vertex"), { direction: "top", offset: [0, -10] });
      } else {
        mk.bindTooltip(_t("Kéo để di chuyển đỉnh", "Drag to move vertex"), { direction: "top", offset: [0, -10] });
      }
    });

    // Midpoint "+" handles to insert new vertices on Line / Polygon
    if (g.feature_type === "Line" || g.feature_type === "Polygon") {
      const segCount = g.feature_type === "Polygon" ? pts.length : pts.length - 1;
      for (let i = 0; i < segCount; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const mid = L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);
        const midIcon = L.divIcon({
          className: "mp-mid-handle",
          html: `<div style="width:14px;height:14px;border-radius:50%;background:rgba(255,255,255,.88);border:2px dashed ${ci.color};color:${ci.color};font-size:11px;font-weight:900;line-height:10px;text-align:center;cursor:pointer;">+</div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        });
        const mm = L.marker(mid, { icon: midIcon, zIndexOffset: 900 }).addTo(ed.layerGroup);
        mm.on("click", () => {
          ed.pts.splice(i + 1, 0, mid);
          redrawEditGeometry();
        });
        mm.bindTooltip(_t("Bấm để chèn thêm đỉnh", "Click to insert vertex"), { direction: "top", offset: [0, -8] });
      }
    }
    updateEditBar();
  }

  function updateEditShapePreview() {
    const ed = MP.editing;
    if (!ed) return;
    updateEditBar();
  }

  function updateEditBar() {
    const ed = MP.editing;
    if (!ed) return;
    const g = ed.feature;
    let metric = `${ed.pts.length} ${_t("đỉnh", "vertices")}`;
    if (g.feature_type === "Polygon" && ed.pts.length >= 3) {
      metric += ` • ${global.fmtArea(global.ringAreaM2(ed.pts))}`;
    } else if (g.feature_type === "Line" && ed.pts.length >= 2) {
      metric += ` • ${global.fmtLen(global.pathLen(ed.pts))}`;
    } else if (g.feature_type === "Point") {
      metric = `${ed.pts[0].lat.toFixed(5)}, ${ed.pts[0].lng.toFixed(5)}`;
    }
    global.showBar(
      `${_t("✏️ Đang sửa hình học:", "✏️ Editing geometry:")} ${g.label || g.smart_id} — ${metric}`,
      { finish: true, finishLabel: "💾 " + _t("Lưu hình học", "Save Geometry"), gps: g.feature_type === "Point", undo: false }
    );
  }

  async function saveEditedGeometry() {
    const ed = MP.editing;
    if (!ed) return;
    const g = ed.feature;
    const c = ed.pts.map(l => [+l.lng.toFixed(7), +l.lat.toFixed(7)]);
    const geometry = g.feature_type === "Point"
      ? { type: "Point", coordinates: c[0] }
      : g.feature_type === "Line"
        ? { type: "LineString", coordinates: c }
        : { type: "Polygon", coordinates: [[...c, c[0]]] };
    try {
      const updated = await global.api("/api/gis-features/" + g.id, {
        method: "PUT",
        body: { geometry },
      });
      global.putGisFeature(updated);
      stopEditGeometry();
      global.toast(_t("✅ Đã lưu hình học mới!", "✅ Geometry saved!"));
    } catch (e) {
      if (e.message !== "401") global.toast(e.message, true);
    }
  }

  // =========================================================================
  // 5. Walk-to-Polygon / Auto GPS Track (Works 100% Offline!)
  // =========================================================================
  function openTrackModal(prefillHhId) {
    closeFab();
    if (!global.can || !global.can("edit")) {
      global.toast(_t("Bạn chưa có quyền đo vẽ bản đồ", "No edit permission"), true);
      return;
    }
    document.getElementById("modal-map-track")?.remove();
    const html = `<div class="modal-backdrop on" id="modal-map-track">
      <div class="modal-box" style="max-width:440px;width:92vw;">
        <div class="modal-head">
          <h3>🚶 ${_esc(_t("Đi bộ đo rẫy / tuyến bằng GPS", "Walk-to-Measure GPS Track"))}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-map-track')?.remove()">✕</button>
        </div>
        <p style="font-size:13px;color:#475569;margin-bottom:10px;">${_esc(_t("Cầm điện thoại đi quanh rẫy hoặc dọc tuyến đường — hệ thống tự thả đỉnh GPS theo bước đi, chạy hoàn toàn ngoại tuyến.", "Walk around a farm plot or along a route — vertices are dropped automatically by distance, works 100% offline."))}</p>
        <div class="fld">
          <label class="fl">${_esc(_t("Chế độ đo vẽ", "Geometry Mode"))}</label>
          <select id="trk-mode">
            <option value="Polygon">⬠ ${_esc(_t("Vùng / Thửa đất (Polygon)", "Area / Farm Plot (Polygon)"))}</option>
            <option value="Line">〰️ ${_esc(_t("Tuyến / Đường (Line)", "Route / Line"))}</option>
          </select>
        </div>
        <div class="fld">
          <label class="fl">${_esc(_t("Khoảng cách tự động ghi 1 điểm", "Auto-drop vertex interval"))}</label>
          <select id="trk-step">
            <option value="5">5 m (${_esc(_t("Chi tiết cao", "High detail"))})</option>
            <option value="8" selected>8 m (${_esc(_t("Khuyến nghị đo rẫy", "Recommended for plots"))})</option>
            <option value="15">15 m (${_esc(_t("Đo tuyến dài", "Long routes"))})</option>
          </select>
        </div>
        <div class="form-actions">
          <button type="button" class="btn ghost" onclick="document.getElementById('modal-map-track')?.remove()">${_esc(_t("Hủy", "Cancel"))}</button>
          <button type="button" class="btn" onclick="MapPro.startWalkTrack(${prefillHhId || "null"})">▶️ ${_esc(_t("Bắt đầu đi đo", "Start Tracking"))}</button>
        </div>
      </div>
    </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  }

  function startWalkTrack(hhId) {
    if (!navigator.geolocation) {
      global.toast(_t("Thiết bị không hỗ trợ GPS", "GPS unavailable"), true);
      return;
    }
    const mode = document.getElementById("trk-mode")?.value || "Polygon";
    const step = Number(document.getElementById("trk-step")?.value || 8);
    document.getElementById("modal-map-track")?.remove();
    global.resetInteraction();
    if (MP.editing) stopEditGeometry();
    stopWalkTrack(false);

    MP.track = {
      active: true,
      paused: false,
      mode,
      minStepM: step,
      pts: [],
      accs: [],
      hhId: hhId || MP.lockedHhId || null,
      watchId: null,
    };
    MP.followGps = true;
    MP.track.watchId = navigator.geolocation.watchPosition(
      pos => {
        updateGpsHud(pos);
        if (!MP.track || !MP.track.active || MP.track.paused) return;
        const acc = pos.coords.accuracy || 999;
        // Skip noisy jumps > 30m after first point
        if (MP.track.pts.length > 0 && acc > 30) return;
        const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
        const last = MP.track.pts[MP.track.pts.length - 1];
        if (!last || global.M.map.distance(last, ll) >= MP.track.minStepM) {
          MP.track.pts.push(ll);
          MP.track.accs.push(acc);
          redrawWalkTrack();
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
    redrawWalkTrack();
    global.toast(_t("🚶 Đã bắt đầu ghi hành trình GPS — hãy bắt đầu di chuyển!", "🚶 GPS tracking started — begin walking!"));
  }

  function redrawWalkTrack() {
    const tr = MP.track;
    if (!tr || !global.M || !global.M.drawGroup) return;
    global.M.drawGroup.clearLayers();
    const st = { color: "#15803D", weight: 3.5, dashArray: "6 4", fillColor: "#22C55E", fillOpacity: 0.22, interactive: false };
    if (tr.mode === "Polygon" && tr.pts.length >= 3) L.polygon(tr.pts, st).addTo(global.M.drawGroup);
    else if (tr.pts.length >= 2) L.polyline(tr.pts, st).addTo(global.M.drawGroup);
    tr.pts.forEach((p, idx) => {
      L.circleMarker(p, {
        radius: idx === 0 ? 6 : 4,
        color: idx === 0 ? "#DC2626" : "#15803D",
        fillColor: "#fff",
        fillOpacity: 1,
        weight: 2,
        interactive: false,
      }).addTo(global.M.drawGroup);
    });
    const m = tr.mode === "Polygon" && tr.pts.length >= 3
      ? global.fmtArea(global.ringAreaM2(tr.pts))
      : (tr.pts.length >= 2 ? global.fmtLen(global.pathLen(tr.pts)) : "");
    global.showBar(
      `🚶 ${tr.paused ? _t("Tạm dừng", "Paused") : _t("Đang ghi GPS", "Tracking GPS")} (${tr.pts.length} ${_t("điểm", "pts")}${m ? " • " + m : ""})`,
      { finish: true, finishLabel: "✅ " + _t("Hoàn tất & Lưu", "Finish & Save"), gps: true, undo: tr.pts.length > 0 }
    );
  }

  function stopWalkTrack(openSave) {
    const tr = MP.track;
    if (!tr) return;
    if (tr.watchId != null) navigator.geolocation.clearWatch(tr.watchId);
    const pts = [...tr.pts];
    const mode = tr.mode;
    const hhId = tr.hhId;
    const avgAcc = tr.accs.length ? Math.round(tr.accs.reduce((a, b) => a + b, 0) / tr.accs.length) : MP.lastAcc;
    MP.track = null;
    global.hideBar();
    if (global.M && global.M.drawGroup) global.M.drawGroup.clearLayers();
    if (openSave) {
      const min = mode === "Polygon" ? 3 : 2;
      if (pts.length < min) {
        global.toast(_t(`Cần ít nhất ${min} điểm GPS để lưu ${mode === "Polygon" ? "vùng" : "tuyến"}`, `Need at least ${min} GPS points`), true);
        return;
      }
      openFeatureModal({
        mode: "create",
        type: mode,
        pts,
        hhId,
        category: mode === "Polygon" ? "farm_plot" : "access_road",
        accuracy: avgAcc,
      });
    }
  }

  // =========================================================================
  // 6. Enriched Create/Edit Feature Modal (Searchable HH + Attributes + Photo)
  // =========================================================================
  function buildHouseholdOptions(firstPt, selectedId, filterText) {
    const q = String(filterText || "").trim().toLowerCase();
    const list = (global.S && global.S.hh ? global.S.hh : []).map(h => ({
      h,
      d: firstPt && h.lat != null && global.M && global.M.map ? global.M.map.distance(firstPt, [h.lat, h.lng]) : Infinity,
    })).sort((a, b) => a.d - b.d);

    const filtered = !q
      ? list
      : list.filter(({ h }) => (
        (h.smart_id || "").toLowerCase().includes(q)
        || (h.head_name || "").toLowerCase().includes(q)
        || (h.village_vi || "").toLowerCase().includes(q)
        || String(h.id) === String(selectedId)
      ));

    const draftSel = !selectedId ? " selected" : "";
    const draftOpt = `<option value=""${draftSel}>📝 ${_esc(_t("Lưu Bản nháp (chưa gán hộ — có thể gán sau)", "Save as Draft (unassigned — assign later)"))}</option>`;

    return draftOpt + filtered.map(({ h, d }, i) => {
      const distStr = d !== Infinity ? ` (${global.fmtLen(d)}${i === 0 && !q ? ", " + _t("gần nhất", "nearest") : ""})` : "";
      const sel = selectedId && Number(h.id) === Number(selectedId) ? " selected" : "";
      return `<option value="${h.id}"${sel}>${_esc(h.smart_id)} – ${_esc(h.head_name)} (${_esc(h.village_vi || h.commune_code || "")})${distStr}</option>`;
    }).join("");
  }

  function onFeatureHouseholdChange() {
    const wrap = global.$("feat-set-hh-gps-wrap");
    if (!wrap) return;
    const hasHh = Boolean(global.val("feat-hh"));
    wrap.style.display = (MP.pendingType === "Point" && hasHh) ? "" : "none";
    if (!hasHh && global.$("feat-set-hh-gps")) global.$("feat-set-hh-gps").checked = false;
  }

  function filterFeatureHouseholdSelect(q) {
    const sel = global.$("feat-hh");
    if (!sel) return;
    const curVal = sel.value;
    const first = MP.pendingPts && MP.pendingPts[0] ? MP.pendingPts[0] : null;
    sel.innerHTML = buildHouseholdOptions(first, curVal, q);
  }

  function openFeatureModal(opts) {
    const mode = opts.mode || (opts.editFeature ? "edit" : "create");
    const g = opts.editFeature || null;
    MP.modalMode = mode;
    MP.editFeatureId = g ? g.id : null;
    MP.pendingType = g ? g.feature_type : (opts.type || "Point");
    MP.pendingPts = opts.pts || [];
    MP.pendingAcc = opts.accuracy ?? (g ? g.gps_accuracy_m : MP.lastAcc);
    MP.pendingOffline = navigator.onLine === false;

    const first = MP.pendingPts[0] || (g && g.geometry && g.geometry.type === "Point"
      ? L.latLng(g.geometry.coordinates[1], g.geometry.coordinates[0]) : null);
    const chosenHhId = g ? g.household_id : (opts.hhId || MP.lockedHhId || null);

    if (global.$("feat-hh-search")) global.$("feat-hh-search").value = "";
    if (global.$("feat-hh")) global.$("feat-hh").innerHTML = buildHouseholdOptions(first, chosenHhId, "");

    // Category dropdown
    const catSel = global.$("feat-category");
    if (catSel) {
      catSel.innerHTML = GIS_CATS.map(c => `<option value="${c.code}">${c.icon} ${_esc(_t(c.vi, c.en))}</option>`).join("");
      catSel.value = g
        ? (g.category || (g.feature_type === "Point" ? "interview_gps" : "other"))
        : (opts.category || MP.defaultDrawCategory || (MP.pendingType === "Point" ? "interview_gps" : MP.pendingType === "Polygon" ? "farm_plot" : "access_road"));
    }

    const attrs = (g && g.attributes) || {};
    if (global.$("feat-round")) global.$("feat-round").value = g && g.round_number ? String(g.round_number) : "";
    if (global.$("feat-date")) global.$("feat-date").value = (g && g.survey_date) || (typeof global.today === "function" ? global.today() : new Date().toISOString().slice(0, 10));
    if (global.$("feat-label")) global.$("feat-label").value = g ? (g.label || "") : "";
    if (global.$("feat-notes")) global.$("feat-notes").value = g ? (g.notes || "") : "";
    if (global.$("feat-attr-subject")) global.$("feat-attr-subject").value = attrs.subject || "";
    if (global.$("feat-attr-condition")) global.$("feat-attr-condition").value = attrs.condition || "";
    if (global.$("feat-attr-declared")) global.$("feat-attr-declared").value = attrs.declared_area_ha ?? "";
    if (global.$("feat-set-hh-gps-wrap")) {
      global.$("feat-set-hh-gps-wrap").style.display = (MP.pendingType === "Point" && chosenHhId) ? "" : "none";
      if (global.$("feat-set-hh-gps")) global.$("feat-set-hh-gps").checked = false;
    }
    if (global.$("feat-photo")) global.$("feat-photo").value = "";
    const photoPrev = global.$("feat-photo-preview");
    if (photoPrev) {
      photoPrev.innerHTML = g && g.photo_url
        ? `<img src="${_esc(g.photo_url)}" style="max-height:90px;border-radius:6px;border:1px solid #CBD5E1;">`
        : "";
    }

    // Metrics summary
    let m = `${_t("Loại hình học:", "Geometry:")} ${global.t("ft_" + MP.pendingType)}`;
    if (mode === "edit" && g) {
      if (g.feature_type === "Line") m += ` • ${global.t("m_length")}: ${global.fmtLen(g.length_m || 0)}`;
      if (g.feature_type === "Polygon") m += ` • ${global.t("m_area")}: ${(g.area_ha || 0).toFixed(3)} ha (${global.fmtLen(g.length_m || 0)})`;
    } else {
      if (MP.pendingType === "Line" && MP.pendingPts.length >= 2) m += ` • ${global.t("m_length")}: ${global.fmtLen(global.pathLen(MP.pendingPts))}`;
      if (MP.pendingType === "Polygon" && MP.pendingPts.length >= 3) m += ` • ${global.t("m_area")}: ${global.fmtArea(global.ringAreaM2(MP.pendingPts))}`;
      if (MP.pendingType === "Point" && MP.pendingPts[0]) m += ` • ${MP.pendingPts[0].lat.toFixed(5)}, ${MP.pendingPts[0].lng.toFixed(5)}`;
    }
    if (MP.pendingAcc != null) m += ` • GPS ±${Math.round(MP.pendingAcc)}m`;
    if (global.$("feat-metrics")) global.$("feat-metrics").textContent = m;
    const titleEl = document.querySelector("#modal-feat .modal-head h3");
    if (titleEl) {
      titleEl.textContent = mode === "edit"
        ? _t("✏️ Sửa đối tượng bản đồ / Gán vào hộ", "✏️ Edit Map Feature / Assign Household")
        : _t("💾 Lưu đối tượng bản đồ (Hộ hoặc Bản nháp)", "💾 Save Map Feature (Household or Draft)");
    }

    global.$("modal-feat").classList.add("on");
  }

  async function submitFeatureForm(e) {
    e.preventDefault();
    const rawHh = (global.val("feat-hh") || "").trim();
    const hhId = rawHh ? +rawHh : null;
    const category = global.val("feat-category") || (MP.pendingType === "Point" ? "interview_gps" : "other");
    const roundRaw = global.val("feat-round");
    const roundNum = roundRaw ? Number(roundRaw) : null;
    const surveyDate = global.val("feat-date") || "";
    const label = global.val("feat-label") || "";
    const notes = global.val("feat-notes") || "";
    const attrs = {};
    const subj = (global.val("feat-attr-subject") || "").trim();
    const cond = (global.val("feat-attr-condition") || "").trim();
    const decl = (global.val("feat-attr-declared") || "").trim();
    if (subj) attrs.subject = subj;
    if (cond) attrs.condition = cond;
    if (decl !== "" && !Number.isNaN(Number(decl))) attrs.declared_area_ha = Number(decl);
    const setHhGps = !!(global.$("feat-set-hh-gps") && global.$("feat-set-hh-gps").checked);
    const photoInput = global.$("feat-photo");
    const photoFile = photoInput && photoInput.files && photoInput.files[0] ? photoInput.files[0] : null;

    await global.once(e.target, async () => {
      let saved;
      if (MP.modalMode === "edit" && MP.editFeatureId) {
        saved = await global.api("/api/gis-features/" + MP.editFeatureId, {
          method: "PUT",
          body: {
            household_id: hhId,
            label,
            category,
            round_number: roundNum,
            survey_date: surveyDate,
            notes,
            attributes: attrs,
            set_household_gps: setHhGps,
          },
        });
      } else {
        const pts = MP.pendingPts;
        if (!pts || !pts.length) return;
        const c = pts.map(l => [+l.lng.toFixed(7), +l.lat.toFixed(7)]);
        const geometry = MP.pendingType === "Point"
          ? { type: "Point", coordinates: c[0] }
          : MP.pendingType === "Line"
            ? { type: "LineString", coordinates: c }
            : { type: "Polygon", coordinates: [[...c, c[0]]] };
        saved = await global.api("/api/gis-features", {
          method: "POST",
          body: {
            household_id: hhId,
            feature_type: MP.pendingType,
            geometry,
            label,
            category,
            round_number: roundNum,
            survey_date: surveyDate,
            notes,
            attributes: attrs,
            gps_accuracy_m: MP.pendingAcc != null ? Number(MP.pendingAcc) : null,
            captured_offline: navigator.onLine === false,
            set_household_gps: setHhGps,
          },
        });
      }
      if (photoFile && saved && saved.id) {
        try {
          const fd = new FormData();
          fd.append("file", photoFile);
          saved = await global.api(`/api/gis-features/${saved.id}/photo`, { method: "POST", form: fd });
        } catch (pe) {
          global.toast(_t("Đã lưu đối tượng, nhưng lỗi tải ảnh: ", "Feature saved, photo failed: ") + pe.message, true);
        }
      }
      global.putGisFeature(saved);
      if (hhId && MP.pendingType === "Point" && setHhGps && saved.geometry && saved.geometry.coordinates) {
        const h = global.S.hhById[hhId];
        if (h) {
          h.lng = saved.geometry.coordinates[0];
          h.lat = saved.geometry.coordinates[1];
        }
      }
      MP.lockedHhId = null;
      MP.defaultDrawCategory = null;
      global.closeModal("modal-feat");
      global.toast(
        MP.modalMode === "edit"
          ? (hhId ? _t("✅ Đã cập nhật & gán đối tượng bản đồ", "✅ Map feature updated") : _t("📝 Đã lưu cập nhật Bản nháp", "📝 Draft feature updated"))
          : (hhId ? global.t("feat_saved") : _t("📝 Đã lưu Bản nháp trên bản đồ (bấm vào đối tượng để gán hộ sau)", "📝 Saved as Draft on map (tap feature to assign a household later)"))
      );
      global.resetInteraction();
      if (global.M.tool !== "select") global.updateBar();
      global.renderMap();
      if (hhId && global.S && global.S.profileId === hhId && document.getElementById("prof-panel")?.classList.contains("on")) {
        global.openProfile(hhId);
      }
    });
  }

  // ---- Delete with 1-tap Undo toast (no ugly window.confirm)
  function confirmDeleteFeature(fid) {
    const g = (global.S && global.S.gis || []).find(x => x.id === fid);
    if (!g) return;
    document.getElementById("modal-map-del-confirm")?.remove();
    const html = `<div class="modal-backdrop on" id="modal-map-del-confirm">
      <div class="modal-box" style="max-width:400px;width:92vw;">
        <div class="modal-head">
          <h3>🗑️ ${_esc(_t("Xác nhận xóa đối tượng bản đồ", "Confirm Delete Map Feature"))}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-map-del-confirm')?.remove()">✕</button>
        </div>
        <p style="font-size:13.5px;margin:8px 0 14px;color:#334155;">
          ${_esc(_t("Xóa đối tượng", "Delete feature"))} <b>${_esc(g.label || g.smart_id)}</b>
          (${_esc(g.smart_id)})?
          <br><span style="font-size:12px;color:#64748B;">${_esc(_t("Bản ghi được xóa mềm và có thể hoàn tác ngay sau khi xóa.", "Soft-deleted and can be undone immediately."))}</span>
        </p>
        <div class="form-actions">
          <button type="button" class="btn ghost" onclick="document.getElementById('modal-map-del-confirm')?.remove()">${_esc(_t("Hủy", "Cancel"))}</button>
          <button type="button" class="btn danger" onclick="MapPro.executeDeleteFeature(${fid})">🗑️ ${_esc(_t("Xóa", "Delete"))}</button>
        </div>
      </div>
    </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  }

  async function executeDeleteFeature(fid) {
    document.getElementById("modal-map-del-confirm")?.remove();
    try {
      await global.api("/api/gis-features/" + fid, { method: "DELETE" });
      global.removeGisFeature(fid);
      if (global.M && global.M.map) global.M.map.closePopup();
      global.renderMap();
      showUndoToast(fid);
    } catch (e) {
      if (e.message !== "401") global.toast(e.message, true);
    }
  }

  function showUndoToast(fid) {
    document.getElementById("mp-undo-toast")?.remove();
    if (fid < 0) {
      global.toast(_t("Đã xóa đối tượng ngoại tuyến", "Deleted offline feature"));
      return;
    }
    const el = document.createElement("div");
    el.id = "mp-undo-toast";
    el.style.cssText = "position:fixed;bottom:76px;left:50%;transform:translateX(-50%);z-index:9999;background:#1E293B;color:#fff;padding:9px 14px;border-radius:10px;display:flex;align-items:center;gap:10px;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.3);";
    el.innerHTML = `<span>🗑️ ${_esc(_t("Đã xóa đối tượng bản đồ", "Map feature deleted"))}</span>
      <button type="button" id="mp-undo-btn" style="background:#22C55E;color:#052E16;border:none;border-radius:6px;padding:4px 10px;font-weight:700;cursor:pointer;">↩️ ${_esc(_t("Hoàn tác", "Undo"))}</button>`;
    document.body.appendChild(el);
    document.getElementById("mp-undo-btn").onclick = async () => {
      el.remove();
      try {
        await global.api(`/api/gis-features/${fid}/restore`, { method: "POST" });
        const fresh = await global.api("/api/gis-features");
        global.S.gis = fresh;
        global.renderMap();
        global.toast(_t("↩️ Đã khôi phục đối tượng bản đồ!", "↩️ Map feature restored!"));
      } catch (e) {
        global.toast(e.message, true);
      }
    };
    setTimeout(() => el.remove(), 9000);
  }

  // =========================================================================
  // 7. Import KML / GeoJSON Modal & Export KML
  // =========================================================================
  function openImportModal(prefillHhId) {
    closeFab();
    if (!global.can || !global.can("edit")) {
      global.toast(_t("Bạn chưa có quyền nhập dữ liệu bản đồ", "No edit permission"), true);
      return;
    }
    document.getElementById("modal-map-import")?.remove();
    const hhOpts = buildHouseholdOptions(null, prefillHhId || MP.lockedHhId || null, "");
    const catOpts = GIS_CATS.map(c => `<option value="${c.code}" ${c.code === "farm_plot" ? "selected" : ""}>${c.icon} ${_esc(_t(c.vi, c.en))}</option>`).join("");
    const html = `<div class="modal-backdrop on" id="modal-map-import">
      <div class="modal-box" style="max-width:480px;width:94vw;">
        <div class="modal-head">
          <h3>📥 ${_esc(_t("Nhập KML / GeoJSON (Hộ hoặc Bản nháp)", "Import KML / GeoJSON (Household or Draft)"))}</h3>
          <button type="button" class="x-btn" onclick="document.getElementById('modal-map-import')?.remove()">✕</button>
        </div>
        <form onsubmit="MapPro.submitImport(event)">
          <div class="fld">
            <label class="fl">${_esc(_t("Gắn vào Hộ hoặc lưu Bản nháp", "Assign to Household or Save as Draft"))}</label>
            <input type="text" placeholder="${_esc(_t("Gõ mã hộ / tên chủ hộ để lọc nhanh...", "Type Smart ID / head name to filter..."))}" oninput="MapPro.filterImportHh(this.value)" style="margin-bottom:4px;">
            <select id="imp-hh">${hhOpts}</select>
          </div>
          <div class="fld">
            <label class="fl">${_esc(_t("Phân loại đối tượng", "Feature Category"))}</label>
            <select id="imp-cat">${catOpts}</select>
          </div>
          <div class="form-grid">
            <div class="fld">
              <label class="fl">${_esc(_t("Gắn đợt phỏng vấn", "Interview Round"))}</label>
              <select id="imp-round">
                <option value="">— ${_esc(_t("Không gắn đợt", "None"))} —</option>
                <option value="1">${_esc(_t("Đợt 1", "Round 1"))}</option>
                <option value="2">${_esc(_t("Đợt 2", "Round 2"))}</option>
                <option value="3">${_esc(_t("Đợt 3", "Round 3"))}</option>
                <option value="4">${_esc(_t("Đợt 4", "Round 4"))}</option>
              </select>
            </div>
            <div class="fld">
              <label class="fl">${_esc(_t("Ngày đo vẽ", "Survey Date"))}</label>
              <input type="date" id="imp-date" value="${typeof global.today === "function" ? global.today() : ""}">
            </div>
          </div>
          <div class="fld">
            <label class="fl">${_esc(_t("Tệp bản đồ (.kml, .geojson, .json)", "Spatial File (.kml, .geojson, .json)"))} *</label>
            <input type="file" id="imp-file" accept=".kml,.geojson,.json" required>
          </div>
          <div class="fld">
            <label class="fl">${_esc(_t("Ghi chú", "Notes"))}</label>
            <input type="text" id="imp-notes" maxlength="300" placeholder="${_esc(_t("VD: Đo bằng máy GPS cầm tay / LVTField", "e.g., Measured with LVTField / GPS"))}">
          </div>
          <div class="form-actions">
            <button type="button" class="btn ghost" onclick="document.getElementById('modal-map-import')?.remove()">${_esc(_t("Hủy", "Cancel"))}</button>
            <button type="submit" class="btn">📥 ${_esc(_t("Nhập vào bản đồ", "Import to Map"))}</button>
          </div>
        </form>
      </div>
    </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  }

  function filterImportHh(q) {
    const sel = document.getElementById("imp-hh");
    if (!sel) return;
    sel.innerHTML = buildHouseholdOptions(null, sel.value, q);
  }

  async function submitImport(e) {
    e.preventDefault();
    const f = document.getElementById("imp-file")?.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    fd.append("household_id", document.getElementById("imp-hh").value);
    fd.append("category", document.getElementById("imp-cat").value);
    const rnd = document.getElementById("imp-round").value;
    if (rnd) fd.append("round_number", rnd);
    fd.append("survey_date", document.getElementById("imp-date").value || "");
    fd.append("notes", document.getElementById("imp-notes").value || "");
    await global.once(e.target, async () => {
      const res = await global.api("/api/gis-features/import", { method: "POST", form: fd });
      (res.features || []).forEach(g => global.putGisFeature(g));
      document.getElementById("modal-map-import")?.remove();
      global.renderMap();
      global.toast(_t(`✅ Đã nhập ${res.imported} đối tượng bản đồ cho hộ!`, `✅ Imported ${res.imported} GIS features!`));
      if (res.features && res.features[0]) focusGisFeature(res.features[0].id);
    });
  }

  async function exportKml() {
    closeFab();
    try {
      const com = global.val("mf-commune");
      const qs = com && com !== "ALL" ? `?commune=${encodeURIComponent(com)}` : "";
      const tok = localStorage.getItem("mcnv_token") || "";
      const resp = await fetch("/api/export/gis.kml" + qs, {
        headers: tok ? { Authorization: "Bearer " + tok } : {},
      });
      if (!resp.ok) throw new Error((await resp.json().catch(() => ({}))).detail || "Export KML failed");
      const blob = await resp.blob();
      global.download(`MCNV_PROPOOR_map_${global.today()}.kml`, blob);
      global.toast(_t("✅ Đã xuất tệp KML (mở trực tiếp trên Google Earth / QGIS)", "✅ Exported KML file"));
    } catch (e) {
      global.toast(e.message, true);
    }
  }

  // =========================================================================
  // 8. Category Styling, Popups, Focus Feature & Household Profile GIS Section
  // =========================================================================
  function styleForFeature(g) {
    const isDraft = Boolean(g.is_draft || g.household_id == null);
    const ci = catInfo(g.category, g.feature_type);
    if (isDraft) {
      if (g.feature_type === "Polygon") {
        return { color: "#D97706", weight: 2.5, dashArray: "6 4", fillColor: "#F59E0B", fillOpacity: 0.24 };
      }
      if (g.feature_type === "Line") {
        return { color: "#D97706", weight: 3.5, dashArray: "6 4", opacity: 0.95 };
      }
      return { radius: 7, color: "#FFFFFF", fillColor: "#D97706", fillOpacity: 0.95, weight: 2.5 };
    }
    if (g.feature_type === "Polygon") {
      return { color: ci.color, weight: 2.5, fillColor: ci.fill, fillOpacity: 0.28 };
    }
    if (g.feature_type === "Line") {
      return { color: ci.color, weight: 3.5, opacity: 0.92 };
    }
    return { radius: 7, color: "#FFFFFF", fillColor: ci.color, fillOpacity: 0.95, weight: 2 };
  }

  function householdPopupHtml(h) {
    const canEdit = typeof global.can === "function" && global.can("edit");
    const feats = (global.S && global.S.gis ? global.S.gis : []).filter(g => g.household_id === h.id);
    const ivPts = feats.filter(g => g.feature_type === "Point").length;
    const shapes = feats.filter(g => g.feature_type !== "Point").length;
    return `<div class="pop" style="min-width:235px;">
      <div class="pid">${_esc(h.smart_id)} ${global.modelChip(h.model_type)}</div>
      <div><b>${_esc(h.head_name)}</b> • ${_esc(global.nm(h, "village"))}</div>
      <div class="muted">${_esc(global.t("th_woman"))}: ${_esc(h.beneficiary_woman_name)}</div>
      <div><i>${_esc(global.nm(h, "activity"))}</i></div>
      <div class="pp-funding-only">${_esc(global.t("th_budget"))}: <b>${global.num(h.support_amount_vnd)}</b></div>
      <div>${_esc(global.t("th_progress"))}: ${h.progress}%${global.progBar(h.progress)}</div>
      <div style="margin-top:5px;display:flex;gap:5px;flex-wrap:wrap;font-size:11.5px;">
        ${h.verified ? `<span class="badge b-ok">${_esc(global.t("f_ver_yes"))}</span>` : `<span class="badge b-mute">${_esc(global.t("f_ver_no"))}</span>`}
        ${global.issueBadges(h)}
        ${ivPts ? `<span class="badge" style="background:#E0F2FE;color:#0369A1;">📍 ${ivPts} ${_esc(_t("điểm GPS", "GPS pts"))}</span>` : ""}
        ${shapes ? `<span class="badge" style="background:#DCFCE7;color:#15803D;">⬠ ${shapes} ${_esc(_t("tuyến/vùng", "shapes"))}</span>` : ""}
      </div>
      <div class="pbtns" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:8px;">
        <button class="btn sm" data-act="profile" data-id="${h.id}">📋 ${_esc(_t("Hồ sơ", "Profile"))}</button>
        <button class="btn ghost sm" onclick="MapPro.navigateToHousehold(${h.id})">🧭 ${_esc(_t("Chỉ đường", "Directions"))}</button>
        ${canEdit ? `
          <button class="btn ghost sm" onclick="MapPro.startInterviewGpsForHousehold(${h.id})">📍 ${_esc(_t("GPS phỏng vấn", "Interview GPS"))}</button>
          <button class="btn ghost sm" onclick="MapPro.startDrawForHousehold(${h.id},'poly','farm_plot')">⬠ ${_esc(_t("Vẽ vùng", "Draw Area"))}</button>
          <button class="btn ghost sm" onclick="MapPro.startDrawForHousehold(${h.id},'line','access_road')">〰️ ${_esc(_t("Vẽ tuyến", "Draw Line"))}</button>
          <button class="btn ghost sm" onclick="MapPro.startMoveHouseholdGps(${h.id})">🎯 ${_esc(_t("Đổi vị trí", "Move Pin"))}</button>
        ` : ""}
      </div>
    </div>`;
  }

  function gisPopupHtml(g) {
    const isDraft = Boolean(g.is_draft || g.household_id == null);
    const ci = catInfo(g.category, g.feature_type);
    const canEdit = typeof global.can === "function" && global.can("edit");
    const metric = g.feature_type === "Polygon"
      ? `${global.t("m_area")}: <b>${(g.area_ha || 0).toFixed(3)} ha</b> (${Math.round((g.area_ha || 0) * 10000).toLocaleString()} m²)`
      : g.feature_type === "Line"
        ? `${global.t("m_length")}: <b>${global.fmtLen(g.length_m || 0)}</b>`
        : (g.geometry && g.geometry.coordinates ? `GPS: <b>${Number(g.geometry.coordinates[1]).toFixed(5)}, ${Number(g.geometry.coordinates[0]).toFixed(5)}</b>` : "");
    const attrs = g.attributes || {};
    const metaParts = [];
    if (g.round_number) metaParts.push(`${_t("Đợt", "Round")} ${g.round_number}`);
    if (g.survey_date) metaParts.push(g.survey_date);
    if (g.gps_accuracy_m != null) metaParts.push(`±${Math.round(g.gps_accuracy_m)}m`);
    if (g.captured_offline) metaParts.push("Offline");
    if (g.pending) metaParts.push(_t("Chờ đồng bộ", "Pending sync"));
    return `<div class="pop" style="min-width:235px;">
      <div class="pid" style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
        <span style="background:${ci.color};color:#fff;border-radius:5px;padding:1px 6px;font-size:11px;">${ci.icon} ${_esc(_t(ci.vi, ci.en))}</span>
        ${isDraft ? `<span style="background:#FEF3C7;color:#B45309;border:1px solid #F59E0B;border-radius:5px;padding:1px 6px;font-size:11px;font-weight:700;">📝 ${_esc(_t("Bản nháp", "Draft"))}</span>` : ""}
      </div>
      <div style="font-weight:700;margin-top:4px;">${_esc(g.label || (isDraft ? _t("Đối tượng bản nháp", "Draft Feature") : g.smart_id))}</div>
      ${isDraft
        ? `<div style="font-size:12px;color:#B45309;">📝 ${_esc(_t("Chưa gán hộ — có thể gán bất cứ lúc nào", "Unassigned draft — assign to any household anytime"))}</div>`
        : `<div style="font-size:12px;color:#475569;">🏡 <b>${_esc(g.smart_id)}</b>${g.head_name ? " – " + _esc(g.head_name) : ""}</div>`}
      ${metaParts.length ? `<div style="font-size:11.5px;color:#64748B;margin-top:2px;">${_esc(metaParts.join(" • "))}</div>` : ""}
      ${metric ? `<div style="margin-top:3px;">${metric}</div>` : ""}
      ${attrs.subject ? `<div style="font-size:12px;">🌱 ${_esc(_t("Đối tượng:", "Subject:"))} <b>${_esc(attrs.subject)}</b></div>` : ""}
      ${attrs.condition ? `<div style="font-size:12px;">📊 ${_esc(_t("Hiện trạng:", "Condition:"))} <b>${_esc(attrs.condition)}</b></div>` : ""}
      ${attrs.declared_area_ha != null ? `<div style="font-size:12px;">📐 ${_esc(_t("Khai báo:", "Declared:"))} <b>${attrs.declared_area_ha} ha</b></div>` : ""}
      ${g.notes ? `<div style="font-size:12px;color:#334155;margin-top:3px;font-style:italic;">“${_esc(g.notes)}”</div>` : ""}
      ${g.photo_url ? `<div style="margin-top:6px;"><a href="${_esc(g.photo_url)}" target="_blank" rel="noopener"><img src="${_esc(g.photo_url)}" style="max-width:100%;max-height:120px;border-radius:6px;border:1px solid #CBD5E1;"></a></div>` : ""}
      <div class="pbtns" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:8px;">
        ${isDraft
          ? (canEdit ? `<button class="btn sm" onclick="MapPro.editFeatureAttrs(${g.id})">🔗 ${_esc(_t("Gán vào hộ", "Assign Household"))}</button>` : "")
          : `<button class="btn sm" data-act="gishh" data-id="${g.household_id}">📋 ${_esc(_t("Hồ sơ hộ", "Household"))}</button>`}
        ${canEdit ? `
          <button class="btn ghost sm" onclick="MapPro.startEditGeometry(${g.id})">✏️ ${_esc(_t("Sửa đỉnh", "Edit Shape"))}</button>
          <button class="btn ghost sm" onclick="MapPro.editFeatureAttrs(${g.id})">📝 ${_esc(_t("Thuộc tính", "Attributes"))}</button>
          <button class="btn danger sm" onclick="MapPro.confirmDeleteFeature(${g.id})">🗑️ ${_esc(_t("Xóa", "Delete"))}</button>
        ` : ""}
      </div>
    </div>`;
  }

  function editFeatureAttrs(fid) {
    const g = (global.S && global.S.gis || []).find(x => x.id === fid);
    if (!g) return;
    if (global.M && global.M.map) global.M.map.closePopup();
    openFeatureModal({ mode: "edit", editFeature: g });
  }

  async function focusGisFeature(fid) {
    const g = (global.S && global.S.gis || []).find(x => x.id === fid);
    if (!g || !g.geometry) return;
    if (global.S.view !== "map") await global.go("map");
    if (global.$("lyr-gis") && !global.$("lyr-gis").checked) {
      global.$("lyr-gis").checked = true;
      global.renderMap();
    }
    const tmp = L.geoJSON(g.geometry);
    const b = tmp.getBounds();
    if (b && b.isValid()) {
      if (g.feature_type === "Point") global.M.map.setView(b.getCenter(), 17);
      else global.M.map.fitBounds(b.pad(0.25), { maxZoom: 18 });
    }
    if (global.M && global.M.gisGroup) {
      global.M.gisGroup.eachLayer(l => {
        if (l._mcnvGisId === fid && l.openPopup) l.openPopup();
      });
    }
  }

  function setCategoryFilter(catCode) {
    MP.activeCatFilter = catCode || "ALL";
    global.renderMap();
  }

  function renderCategoryFilterSelect() {
    const sel = global.$("mf-gis-cat");
    if (!sel) return;
    const cur = sel.value || MP.activeCatFilter || "ALL";
    sel.innerHTML = `<option value="ALL">${_esc(_t("Tất cả loại đối tượng GIS", "All GIS Categories"))}</option>`
      + `<option value="DRAFT" ${cur === "DRAFT" ? "selected" : ""}>📝 ${_esc(_t("Chỉ xem Bản nháp (chưa gán hộ)", "Draft Features Only (Unassigned)"))}</option>`
      + GIS_CATS.map(c => `<option value="${c.code}" ${cur === c.code ? "selected" : ""}>${c.icon} ${_esc(_t(c.vi, c.en))}</option>`).join("");
  }

  function getCachedMnTeachers() {
    const now = Date.now();
    if (MP.mnTeachersCache && (now - MP.mnTeachersAt < 60000)) {
      return Promise.resolve(MP.mnTeachersCache);
    }
    return global.api("/api/mn/teachers").then(res => {
      MP.mnTeachersCache = (res && res.items) ? res.items : [];
      MP.mnTeachersAt = Date.now();
      return MP.mnTeachersCache;
    }).catch(() => MP.mnTeachersCache || []);
  }

  function renderProfileGisSection(d, editable) {
    const list = Array.isArray(d.gis_features) ? d.gis_features : [];
    const points = list.filter(g => g.feature_type === "Point");
    const shapes = list.filter(g => g.feature_type !== "Point");

    const renderRow = g => {
      const ci = catInfo(g.category, g.feature_type);
      const metric = g.feature_type === "Polygon"
        ? `${(g.area_ha || 0).toFixed(3)} ha`
        : g.feature_type === "Line"
          ? global.fmtLen(g.length_m || 0)
          : (g.geometry && g.geometry.coordinates ? `${Number(g.geometry.coordinates[1]).toFixed(5)}, ${Number(g.geometry.coordinates[0]).toFixed(5)}` : "");
      return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border:1px solid #E2E8F0;border-radius:8px;margin-bottom:5px;background:#F8FAFC;">
        <div style="min-width:0;font-size:12.5px;">
          <span style="display:inline-block;background:${ci.color};color:#fff;border-radius:4px;padding:0 5px;font-size:11px;margin-right:4px;">${ci.icon} ${_esc(_t(ci.vi, ci.en))}</span>
          <b>${_esc(g.label || g.smart_id)}</b>
          ${g.round_number ? `<span class="badge" style="margin-left:4px;">${_esc(_t("Đợt", "R"))}${g.round_number}</span>` : ""}
          <div style="font-size:11.5px;color:#64748B;margin-top:2px;">
            ${_esc(metric)}${g.survey_date ? " • " + _esc(g.survey_date) : ""}${g.gps_accuracy_m != null ? " • ±" + Math.round(g.gps_accuracy_m) + "m" : ""}
          </div>
          ${g.notes ? `<div style="font-size:11.5px;color:#475569;font-style:italic;">${_esc(g.notes)}</div>` : ""}
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0;">
          <button type="button" class="btn ghost sm" onclick="closeProfile();MapPro.focusGisFeature(${g.id})">🗺️</button>
          ${editable ? `<button type="button" class="btn ghost sm" onclick="closeProfile();MapPro.startEditGeometry(${g.id})">✏️</button>` : ""}
        </div>
      </div>`;
    };

    return `<div class="psec">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
        <h4 style="margin:0;">🗺️ ${_esc(_t("Dữ liệu Bản đồ & GPS của Hộ", "Household Spatial & GPS Records"))}</h4>
        ${editable ? `<div style="display:flex;gap:4px;flex-wrap:wrap;">
          <button type="button" class="btn ghost sm" onclick="closeProfile();go('map').then(()=>MapPro.startInterviewGpsForHousehold(${d.id}))">📍 ${_esc(_t("+ GPS phỏng vấn", "+ Interview GPS"))}</button>
          <button type="button" class="btn ghost sm" onclick="closeProfile();go('map').then(()=>MapPro.startDrawForHousehold(${d.id},'poly','farm_plot'))">⬠ ${_esc(_t("+ Vẽ vùng", "+ Draw Area"))}</button>
          <button type="button" class="btn ghost sm" onclick="closeProfile();go('map').then(()=>MapPro.openImportModal(${d.id}))">📥 KML</button>
        </div>` : ""}
      </div>
      <div style="font-size:12px;font-weight:700;color:#0369A1;margin:4px 0;">📍 ${_esc(_t(`Điểm GPS phỏng vấn & mốc (${points.length})`, `Interview & Reference GPS Points (${points.length})`))}</div>
      ${points.length ? points.map(renderRow).join("") : `<div class="muted" style="font-size:12px;margin-bottom:6px;">${_esc(_t("Chưa có điểm GPS phỏng vấn riêng", "No interview GPS points yet"))}</div>`}
      <div style="font-size:12px;font-weight:700;color:#15803D;margin:8px 0 4px;">⬠ ${_esc(_t(`Đường & Vùng đo vẽ (${shapes.length})`, `Measured Lines & Polygons (${shapes.length})`))}</div>
      ${shapes.length ? shapes.map(renderRow).join("") : `<div class="muted" style="font-size:12px;">${_esc(_t("Chưa có tuyến/vùng đo vẽ nào", "No measured lines or polygons yet"))}</div>`}
    </div>`;
  }

  function handleActionBarFinish() {
    if (MP.editing) { saveEditedGeometry(); return true; }
    if (MP.track) { stopWalkTrack(true); return true; }
    return false;
  }

  function handleActionBarUndo() {
    if (MP.track && MP.track.pts.length) {
      MP.track.pts.pop();
      MP.track.accs.pop();
      redrawWalkTrack();
      return true;
    }
    return false;
  }

  function handleActionBarCancel() {
    if (MP.editing) { stopEditGeometry(); return true; }
    if (MP.track) { stopWalkTrack(false); return true; }
    return false;
  }

  function handleActionBarGps() {
    if (MP.editing && MP.editing.feature.feature_type === "Point") {
      sampleAveragedGps(3).then(fix => {
        MP.editing.pts = [L.latLng(fix.lat, fix.lng)];
        global.M.map.panTo(MP.editing.pts[0]);
        redrawEditGeometry();
        global.toast(_t(`📍 Đã cập nhật điểm về GPS (±${fix.accuracy}m)`, `📍 Moved point to GPS (±${fix.accuracy}m)`));
      }).catch(e => global.toast(e.message, true));
      return true;
    }
    if (MP.track) {
      sampleAveragedGps(2).then(fix => {
        const ll = L.latLng(fix.lat, fix.lng);
        MP.track.pts.push(ll);
        MP.track.accs.push(fix.accuracy);
        global.M.map.panTo(ll);
        redrawWalkTrack();
        global.toast(_t(`📍 +1 điểm GPS thủ công (±${fix.accuracy}m)`, `📍 +1 manual GPS vertex (±${fix.accuracy}m)`));
      }).catch(e => global.toast(e.message, true));
      return true;
    }
    return false;
  }

  function quickSwitchBasemap() {
    const sel = global.$("gis-basemap");
    if (!sel) return;
    const next = sel.value === "esri_sat" ? "esri_topo" : (sel.value === "google_hybrid" ? "esri_sat" : "google_hybrid");
    sel.value = next;
    global.switchBasemap(next);
    global.toast(_t("🗺️ Đã chuyển bản đồ nền: ", "🗺️ Basemap: ") + sel.options[sel.selectedIndex].text);
  }

  global.MapPro = {
    GIS_CATS,
    catInfo,
    state: MP,
    createOfflineTileLayer,
    openOfflineTilesModal,
    closeOfflineTilesModal,
    updateOfflineEstimate,
    startOfflineDownload,
    clearOfflineTiles,
    updateGpsHud,
    toggleFollowGps,
    sampleAveragedGps,
    toggleFab,
    closeFab,
    toggleMapPanel,
    toggleMobileSearch,
    clearMobileSearch,
    closeAllMapOverlays,
    toggleToolsPanel,
    startNewHouseholdOnMap,
    startInterviewGpsForHousehold,
    startDrawForHousehold,
    startMoveHouseholdGps,
    openUnlocatedModal,
    filterUnlocated,
    quickPinUnlocated,
    navigateToHousehold,
    stopNavigate,
    openCompass,
    closeCompass,
    setCompassTarget,
    requestCompassPermission,
    startEditGeometry,
    stopEditGeometry,
    saveEditedGeometry,
    openTrackModal,
    startWalkTrack,
    stopWalkTrack,
    openFeatureModal,
    filterFeatureHouseholdSelect,
    onFeatureHouseholdChange,
    submitFeatureForm,
    confirmDeleteFeature,
    executeDeleteFeature,
    openImportModal,
    filterImportHh,
    submitImport,
    exportKml,
    styleForFeature,
    householdPopupHtml,
    gisPopupHtml,
    editFeatureAttrs,
    focusGisFeature,
    setCategoryFilter,
    renderCategoryFilterSelect,
    getCachedMnTeachers,
    renderProfileGisSection,
    handleActionBarFinish,
    handleActionBarUndo,
    handleActionBarCancel,
    handleActionBarGps,
    quickSwitchBasemap,
  };
})(window);
