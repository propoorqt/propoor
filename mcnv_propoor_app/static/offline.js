/* Offline work. The device keeps (a) a copy of the user's households and forms and (b) a queue of
   entries not yet sent, both encrypted with AES-GCM under a random key that only the user's password
   can unwrap. The key lives in memory only. Queued entries survive logout and expired sessions; the
   read copy does not. Sending is idempotent (operation id) and never overwrites someone else's change
   without the user deciding. Uses send(), api() and helpers from app.js. */
"use strict";

Object.assign(I18N.vi, {
  nav_offline: "Ngoại tuyến & Đồng bộ", off_need_net: "Thao tác này cần có mạng", off_banner_offline: "Đang ngoại tuyến",
  off_banner_pending: "mục chờ đồng bộ", off_sync: "Đồng bộ ngay", off_details: "Chi tiết", off_unlock: "Mở khóa",
  off_unlock_title: "Mở khóa dữ liệu ngoại tuyến", off_unlock_hint: "Nhập mật khẩu của bạn. Nếu mật khẩu vừa được quản trị viên đặt lại, nhập mật khẩu cũ.",
  off_wrong: "Mật khẩu không mở được dữ liệu trên thiết bị này", off_enable: "Cho phép dùng ngoại tuyến trên thiết bị này",
  off_enable_hint: "Chỉ bật trên thiết bị được giao cho bạn và có khóa màn hình. Dữ liệu được mã hóa bằng mật khẩu của bạn.",
  off_unsupported: "Trình duyệt chỉ cho dùng ngoại tuyến khi mở bằng HTTPS hoặc localhost.", off_password: "Mật khẩu của bạn",
  off_refresh: "Tải dữ liệu mới về máy", off_data_at: "Dữ liệu trên máy tải lúc", off_stale: "Dữ liệu trên máy đã cũ hơn 7 ngày, hãy tải lại khi có mạng.",
  off_ready: "Đã sẵn sàng làm việc khi mất mạng", off_locked: "Dữ liệu ngoại tuyến đang khóa", off_queue: "Mục chờ đồng bộ",
  off_none: "Không có mục nào chờ đồng bộ", off_saved_local: "Đã lưu trên máy, sẽ đồng bộ khi có mạng", off_synced: "Đã đồng bộ",
  off_state_pending: "Chờ gửi", off_state_conflict: "Xung đột", off_state_error: "Bị từ chối", off_resolve_mine: "So sánh & ghi đè",
  off_resolve_theirs: "Bỏ bản của tôi", off_drop: "Bỏ", off_retry: "Thử lại", off_discard_q: "Bỏ mục này (và các sửa đổi tiếp theo phụ thuộc vào nó)? Một bản sao vẫn được giữ trong 'Mục đã bỏ'.",
  off_export: "Xuất bản sao mục chờ (.json)", off_export_warn: "Tệp xuất ra chứa thông tin cá nhân và KHÔNG được mã hóa. Tiếp tục?",
  off_discarded: "Mục đã bỏ (còn giữ trên máy)", off_remove: "Xóa dữ liệu ngoại tuyến khỏi thiết bị",
  off_remove_q: "Xóa toàn bộ dữ liệu ngoại tuyến trên thiết bị này?", off_remove_pending: "CÒN mục chưa đồng bộ sẽ MẤT VĨNH VIỄN. Gõ XOA để xác nhận:",
  off_logout_pending: "Còn mục chưa đồng bộ. Chúng được giữ mã hóa trên máy và gửi khi bạn đăng nhập lại. Đăng xuất?",
  off_what: "Nội dung", off_when: "Lúc nhập", off_state: "Trạng thái", off_k_household_create: "Thêm hộ", off_k_household_update: "Sửa hồ sơ hộ",
  off_k_round_save: "Đợt giám sát", off_k_support_create: "Gói hỗ trợ", off_k_support_update: "Sửa gói hỗ trợ", off_k_media_create: "Ảnh / ghi âm",
  off_k_gis_create: "Đối tượng bản đồ mới", off_k_gis_update: "Cập nhật đối tượng bản đồ", off_k_gis_delete: "Xóa đối tượng bản đồ", off_k_gis_photo: "Ảnh đối tượng bản đồ", off_k_form_create: "Phiếu mới", off_k_form_update: "Sửa phiếu", off_k_form_submit: "Gửi duyệt phiếu",
  off_k_photo_log_create: "Ảnh nhật ký hiện trường",
  off_err_locked: "Phiếu/hồ sơ đã bị khóa trên máy chủ, không thể ghi đè. Hãy kiểm tra lại hoặc bỏ mục này.",
  off_err_state: "Trạng thái phiếu/hồ sơ đã thay đổi trên máy chủ (đã gửi/duyệt hoặc lưu trữ), không thể gửi tiếp.",
  off_err_duplicate: "Bản ghi trùng lặp trên máy chủ, không thể tự động gửi lại.",
  off_relogin: "Phiên đăng nhập đã hết: đăng nhập lại để đồng bộ", off_start_fail: "Không có mạng và thiết bị chưa được mở khóa để làm việc ngoại tuyến."
});
Object.assign(I18N.en, {
  nav_offline: "Offline & Sync", off_need_net: "This action needs a connection", off_banner_offline: "Working offline",
  off_banner_pending: "entries waiting to sync", off_sync: "Sync now", off_details: "Details", off_unlock: "Unlock",
  off_unlock_title: "Unlock offline data", off_unlock_hint: "Enter your password. If an administrator just reset it, enter the old one.",
  off_wrong: "That password does not open the data on this device", off_enable: "Allow offline work on this device",
  off_enable_hint: "Only on a device assigned to you with a screen lock. Data is encrypted with your password.",
  off_unsupported: "The browser allows offline work only over HTTPS or localhost.", off_password: "Your password",
  off_refresh: "Download fresh data", off_data_at: "Device data downloaded at", off_stale: "Device data is more than 7 days old; refresh when connected.",
  off_ready: "Ready to work without a connection", off_locked: "Offline data is locked", off_queue: "Waiting to sync",
  off_none: "Nothing is waiting to sync", off_saved_local: "Saved on this device; will sync when connected", off_synced: "Synced",
  off_state_pending: "Waiting", off_state_conflict: "Conflict", off_state_error: "Rejected", off_resolve_mine: "Compare & overwrite",
  off_resolve_theirs: "Drop mine", off_drop: "Drop", off_retry: "Retry", off_discard_q: "Drop this entry (and later edits depending on it)? A copy stays under 'Dropped entries'.",
  off_export: "Export a copy of waiting entries (.json)", off_export_warn: "The exported file holds personal data and is NOT encrypted. Continue?",
  off_discarded: "Dropped entries (kept on the device)", off_remove: "Remove offline data from this device",
  off_remove_q: "Remove all offline data from this device?", off_remove_pending: "Unsynced entries will be LOST FOR GOOD. Type XOA to confirm:",
  off_logout_pending: "Some entries are not synced. They stay encrypted on this device and are sent when you sign in again. Sign out?",
  off_what: "Entry", off_when: "Entered", off_state: "State", off_k_household_create: "New household", off_k_household_update: "Household edit",
  off_k_round_save: "Monitoring visit", off_k_support_create: "Support package", off_k_support_update: "Support package edit", off_k_media_create: "Photo / audio",
  off_k_gis_create: "New map feature", off_k_gis_update: "Update map feature", off_k_gis_delete: "Delete map feature", off_k_gis_photo: "Map feature photo", off_k_form_create: "New form", off_k_form_update: "Form edit", off_k_form_submit: "Form submission",
  off_k_photo_log_create: "Field photo log",
  off_err_locked: "This form/record is locked on the server and cannot be overwritten. Review or drop this queued entry.",
  off_err_state: "This form/record state has changed on the server (submitted/approved or archived) and cannot be applied.",
  off_err_duplicate: "Duplicate record on the server; cannot auto-retry.",
  off_relogin: "Session expired: sign in again to sync", off_start_fail: "No connection, and this device is not unlocked for offline work."
});

const Offline = (() => {
  const ITERATIONS = 310000, STALE_DAYS = 7, PURGE_DAYS = 30;
  let idb = null, vault = null, key = null, cache = null, offline = false, syncing = false, waiting = 0, unlockWaiter = null;

  const supported = () => !!(window.isSecureContext && window.crypto && crypto.subtle && window.indexedDB);
  const enabled = () => !!vault;
  const ready = () => !!key && !!cache;
  const active = () => ready() && (offline || navigator.onLine === false);

  // ------------------------------------------------------------ storage + encryption
  const request = r => new Promise((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
  function run(store, mode, action) {
    return new Promise((ok, bad) => {
      const tx = idb.transaction(store, mode, { durability: "strict" });
      const r = action(tx.objectStore(store));
      tx.oncomplete = () => ok(r && r.result); tx.onerror = tx.onabort = () => bad(tx.error);
    });
  }
  const metaGet = k => run("meta", "readonly", s => s.get(k));
  const metaPut = (k, v) => run("meta", "readwrite", s => s.put(v, k));
  const metaDel = k => run("meta", "readwrite", s => s.delete(k));

  async function init(username) {
    if (!supported() || !username || idb) return;
    const open = indexedDB.open("mcnv-offline-" + username, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("meta");
      open.result.createObjectStore("outbox", { keyPath: "seq", autoIncrement: true });
      open.result.createObjectStore("discarded", { keyPath: "seq", autoIncrement: true });
    };
    idb = await request(open);
    vault = await metaGet("vault") || null;
    const at = await metaGet("bundleAt");
    if (at && Date.now() - at > PURGE_DAYS * 864e5) { await metaDel("bundle"); await metaDel("bundleAt"); }  // forgotten devices
    waiting = await run("outbox", "readonly", s => s.count());
    updateBanner();
  }

  async function derive(password, salt) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" }, base,
      { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
  }
  const unwrap = async (password, extractable) => crypto.subtle.unwrapKey("raw", vault.wrapped, await derive(password, vault.salt),
    { name: "AES-GCM", iv: vault.iv }, { name: "AES-GCM" }, extractable, ["encrypt", "decrypt"]);
  async function wrap(dataKey, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const wrapped = await crypto.subtle.wrapKey("raw", dataKey, await derive(password, salt), { name: "AES-GCM", iv });
    vault = { salt, iv, wrapped };
    await metaPut("vault", vault);
  }
  async function sealBytes(bytes) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes) };
  }
  const openBytes = box => crypto.subtle.decrypt({ name: "AES-GCM", iv: box.iv }, key, box.data);
  const seal = value => sealBytes(new TextEncoder().encode(JSON.stringify(value)));
  const unseal = async box => JSON.parse(new TextDecoder().decode(await openBytes(box)));
  const saveCache = async () => metaPut("bundle", await seal(cache));

  async function loadCache() {
    const box = await metaGet("bundle");
    cache = box ? await unseal(box) : null;
  }

  async function enable(password) {
    await send("/api/auth/verify-password", { method: "POST", body: { password } });
    if (vault) { await unlockWith(password); } else {
      const dataKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
      await wrap(dataKey, password);
      key = await unwrap(password, false);
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();  // ask the browser not to evict
    await refresh();
  }

  async function unlockWith(password) {
    key = await unwrap(password, false);  // throws on a wrong password
    await loadCache();
    updateBanner();
  }

  async function rewrap(oldPassword, newPassword) {
    if (!vault) return;
    try { await wrap(await unwrap(oldPassword, true), newPassword); }
    catch (e) { /* vault was locked under an earlier password: it keeps that one */ }
  }

  async function refresh() {
    const bundle = await send("/api/sync/bundle");
    const prevPhotoLogs = (cache && Array.isArray(cache.photo_logs)) ? cache.photo_logs : [];
    cache = bundle;
    if (!cache.blocks) cache.blocks = { blocks: [] };
    if (!Array.isArray(cache.photo_logs)) cache.photo_logs = prevPhotoLogs;
    await saveCache();
    await metaPut("bundleAt", Date.now());
    await replayLocalView();
    updateBanner();
  }

  // ------------------------------------------------------------ unlock dialog
  function promptUnlock() {
    if (ready()) return Promise.resolve(true);
    if (!enabled()) return Promise.resolve(false);
    $("modal-unlock").querySelector("form").reset();
    $("modal-unlock").classList.add("on");
    return new Promise(done => { unlockWaiter = done; });
  }
  function closeUnlock(result) {
    $("modal-unlock").classList.remove("on");
    if (unlockWaiter) { unlockWaiter(result); unlockWaiter = null; }
  }
  async function submitUnlock(e) {
    e.preventDefault();
    await once(e.target, async () => {
      try { await unlockWith($("unlock-password").value); } catch (err) { throw new Error(t("off_wrong")); }
      if (!cache && !offline && navigator.onLine) await refresh();
      closeUnlock(true);
      sync();
    });
  }

  // ------------------------------------------------------------ reading while offline
  const needNet = () => Object.assign(new Error(t("off_need_net")), { network: true });
  function read(path) {
    const url = new URL(path, location.origin), p = url.pathname;
    let m;
    if (p === "/api/auth/me") return cache.user;
    if (p === "/api/meta") return cache.meta;
    if (p === "/api/households" && !url.searchParams.get("archived")) return cache.households;
    if (p === "/api/gis-features") return cache.gis;
    if (p === "/api/mn/teachers") return { items: Array.isArray(cache.mn_teachers) ? cache.mn_teachers : [] };
    if (p === "/api/dashboard/summary") return cache.summary;
    if (p === "/api/propoor/blocks") {
      const b = cache.blocks;
      return Array.isArray(b) ? { blocks: b } : (b && Array.isArray(b.blocks) ? b : { blocks: [] });
    }
    if (p === "/api/propoor/photo-logs") return { photos: Array.isArray(cache.photo_logs) ? cache.photo_logs : [] };
    if (p === "/api/form-templates") return cache.templates;
    if (p === "/api/forms") {
      const hh = url.searchParams.get("household_id");
      return cache.forms.filter(f => !hh || String(f.household_id) === hh);
    }
    if ((m = p.match(/^\/api\/households\/(-?\d+)$/))) { const h = cache.households.find(x => x.id === +m[1]); if (h) return h; }
    if ((m = p.match(/^\/api\/households\/(-?\d+)\/media$/))) return cache.media[m[1]] || [];
    if ((m = p.match(/^\/api\/forms\/(-?\d+)$/))) { const f = cache.forms.find(x => x.id === +m[1]); if (f) return f; }
    throw needNet();
  }

  // ------------------------------------------------------------ writing while offline
  const ROUTES = [
    ["POST", /^\/api\/households$/, "household.create"],
    ["PUT", /^\/api\/households\/(-?\d+)$/, "household.update"],
    ["POST", /^\/api\/households\/(-?\d+)\/rounds$/, "round.save"],
    ["POST", /^\/api\/households\/(-?\d+)\/support$/, "support.create"],
    ["PUT", /^\/api\/households\/(-?\d+)\/support\/(-?\d+)$/, "support.update"],
    ["POST", /^\/api\/households\/(-?\d+)\/media$/, "media.create"],
    ["POST", /^\/api\/propoor\/photo-logs$/, "photo_log.create"],
    ["POST", /^\/api\/gis-features$/, "gis.create"],
    ["PUT", /^\/api\/gis-features\/(-?\d+)$/, "gis.update"],
    ["DELETE", /^\/api\/gis-features\/(-?\d+)$/, "gis.delete"],
    ["POST", /^\/api\/gis-features\/(-?\d+)\/photo$/, "gis.photo"],
    ["POST", /^\/api\/forms$/, "form.create"],
    ["PUT", /^\/api\/forms\/(-?\d+)$/, "form.update"],
    ["POST", /^\/api\/forms\/(-?\d+)\/submit$/, "form.submit"],
  ];
  const tempId = () => -(Date.now() * 100 + Math.floor(Math.random() * 100));
  const now = () => today() + " " + new Date().toTimeString().slice(0, 5);

  function entityOf(op) {
    const ids = op.path.match(/-?\d+/g) || [];
    if (op.kind === "household.update") return "hh:" + ids[0];
    if (op.kind === "round.save") return `round:${ids[0]}:${op.body.round_number}`;
    if (op.kind === "support.update") return "support:" + ids[1];
    if (op.kind === "gis.update" || op.kind === "gis.delete" || op.kind === "gis.photo") return "gis:" + ids[0];
    if (op.kind === "form.update" || op.kind === "form.submit") return "form:" + ids[0];
    return "op:" + op.opId;
  }

  async function ops() {
    const rows = await run("outbox", "readonly", s => s.getAll());
    const out = [];
    for (const r of rows) out.push({ ...(await unseal(r.box)), seq: r.seq, file: r.file });
    return out;
  }
  async function store(op) {
    const { seq, file, ...body } = op;
    const record = { box: await seal(body), file };
    if (seq !== undefined) record.seq = seq;
    await run("outbox", "readwrite", s => s.put(record));
  }
  const drop = seq => run("outbox", "readwrite", s => s.delete(seq));

  function summarise(h) {
    const rounds = [...(h.rounds || [])].sort((a, b) => a.round_number - b.round_number), last = rounds[rounds.length - 1];
    Object.assign(h, {
      rounds, rounds_done: rounds.length, monitored: !!last, last_round_date: last ? last.monitoring_date : null,
      progress: last ? last.progress_percent : 0, health_status: last ? last.health_status : "", needs_support: last ? last.needs_support : "",
      risk_flag: !!(last && last.risk_flag), delayed: !!last && last.progress_percent < (cache.meta.delay_threshold || 70),
      next_due_date: last ? last.next_due_date : null, overdue: !!(last && last.next_due_date && last.next_due_date < today()),
      delivered_vnd: (h.support_packages || []).reduce((s, p) => s + (p.support_cash_vnd || 0) + (p.support_inkind_value_vnd || 0), 0)
    });
    return h;
  }
  const householdOf = id => { const h = cache.households.find(x => x.id === +id); if (!h) throw needNet(); return h; };

  // shows a queued entry in the device copy and returns what the server would roughly answer
  function applyLocally(op) {
    const ids = (op.path.match(/-?\d+/g) || []).map(Number), body = op.body || {};
    const { base_version, ...fields } = body;
    const next = (base_version || 0) + 1;
    if (op.kind === "household.create") {
      const villages = (cache.meta && Array.isArray(cache.meta.villages)) ? cache.meta.villages : [];
      const communes = (cache.meta && Array.isArray(cache.meta.communes)) ? cache.meta.communes : [];
      const v = villages.find(x => x && x.code === body.village_code) || null;
      const c = (v && v.commune_code) ? (communes.find(x => x && x.code === v.commune_code) || null) : null;
      let h = cache.households.find(x => x.id === op.tempId);
      if (!h) {
        const { initial_support, activity_name_vi, activity_name_en, village_code, ...rest } = body;
        const comCode = (c && c.code) || (v && v.commune_code) || "";
        const comVi = (c && c.name_vi) || "";
        const comEn = (c && c.name_en) || "";
        const vilVi = (v && v.name_vi) || village_code || "";
        const vilEn = (v && v.name_en) || vilVi;
        h = {
          ...rest, id: op.tempId, version: 1, smart_id: "TẠM-" + String(-op.tempId).slice(-4), status: "Đang triển khai",
          commune_code: comCode, commune_vi: comVi, commune_en: comEn, village_code, village_vi: vilVi, village_en: vilEn,
          address: [vilVi, comVi].filter(Boolean).join(", "), activity_vi: activity_name_vi, activity_en: activity_name_en || activity_name_vi,
          current_cycle: 1, archived_at: null, counterpart_total_vnd: 0, last_updated_at: now(), pending: true,
          livelihood: { counterpart_description: body.counterpart_description, disbursement_status: body.disbursement_status },
          rounds: [], gis_features: [], support_packages: initial_support ? [{ ...initial_support, id: op.tempId - 1, version: 1, pending: true }] : []
        };
        cache.households.push(summarise(h));
        cache.media[op.tempId] = [];
      }
      return h;
    }
    if (op.kind === "household.update") {
      const h = householdOf(ids[0]);
      const { activity_name_vi, activity_name_en, ...rest } = fields;
      Object.assign(h, rest, { version: next, pending: true, last_updated_at: now() });
      if (activity_name_vi !== undefined) h.activity_vi = activity_name_vi;
      if (activity_name_en !== undefined) h.activity_en = activity_name_en;
      h.livelihood = { ...h.livelihood, counterpart_description: h.counterpart_description, disbursement_status: h.disbursement_status };
      return h;
    }
    if (op.kind === "round.save") {
      const h = householdOf(ids[0]);
      const i = h.rounds.findIndex(r => r.round_number === body.round_number);
      const round = { ...(h.rounds[i] || {}), ...fields, version: next, pending: true };
      round.overdue = !!(round.next_due_date && round.next_due_date < today());
      if (i === -1) h.rounds.push(round); else h.rounds[i] = round;
      return summarise(h);
    }
    if (op.kind === "support.create" || op.kind === "support.update") {
      const h = householdOf(ids[0]);
      const pid = op.kind === "support.create" ? op.tempId : ids[1];
      const i = h.support_packages.findIndex(p => p.id === pid);
      const pkg = { ...(h.support_packages[i] || { id: pid }), ...fields, version: op.kind === "support.create" ? 1 : next, pending: true };
      if (i === -1) h.support_packages.push(pkg); else h.support_packages[i] = pkg;
      return summarise(h);
    }
    if (op.kind === "media.create") {
      const list = cache.media[ids[0]] || (cache.media[ids[0]] = []);
      let m = list.find(x => x.id === op.tempId);
      if (!m) { m = { id: op.tempId, household_id: ids[0], media_type: body.media_type, description: body.description || "", round_number: body.round_number ? +body.round_number : null, captured_at: now(), captured_at_client: op.captured_at_client || body.captured_at_client || null, watermark_gps: "", pending: true }; list.unshift(m); }
      return m;
    }
    if (op.kind === "photo_log.create") {
      if (!Array.isArray(cache.photo_logs)) cache.photo_logs = [];
      let p = cache.photo_logs.find(x => x.id === op.tempId);
      if (!p) {
        p = {
          id: op.tempId,
          target_group_code: body.target_group_code || "ALL",
          commune_code: body.commune_code || "",
          village_code: body.village_code || "",
          village_name: body.village_name || "",
          location_label: body.location_label || "",
          caption: body.caption || "",
          capture_source: body.capture_source || "camera",
          lat: body.lat ? Number(body.lat) : null,
          lng: body.lng ? Number(body.lng) : null,
          image_url: "",
          photographer_name: (cache.user && (cache.user.full_name || cache.user.username)) || "",
          taken_at: now(),
          captured_at_client: op.captured_at_client || body.captured_at_client || null,
          created_by: (cache.user && cache.user.id) || null,
          age_seconds: 0,
          pending: true,
        };
        cache.photo_logs.unshift(p);
      }
      return p;
    }
    function _localGisMetrics(ftype, geom) {
      const rad = Math.PI / 180, R = 6371008.8;
      const haversine = (a, b) => {
        const dLat = (b[1] - a[1]) * rad, dLng = (b[0] - a[0]) * rad;
        const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
      };
      if (!geom || !geom.coordinates) return { area_ha: 0, length_m: 0 };
      if (ftype === "Line") {
        const cs = geom.coordinates || [];
        let len = 0;
        for (let i = 1; i < cs.length; i++) len += haversine(cs[i - 1], cs[i]);
        return { area_ha: 0, length_m: Math.round(len * 10) / 10 };
      }
      if (ftype === "Polygon") {
        const ring = (geom.coordinates && geom.coordinates[0]) || [];
        let s = 0, perim = 0;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          s += (b[0] - a[0]) * rad * (2 + Math.sin(a[1] * rad) + Math.sin(b[1] * rad));
          if (i > 0) perim += haversine(ring[i - 1], ring[i]);
        }
        return { area_ha: Math.round((Math.abs(s) * R * R / 2 / 10000) * 10000) / 10000, length_m: Math.round(perim * 10) / 10 };
      }
      return { area_ha: 0, length_m: 0 };
    }
    if (op.kind === "gis.create") {
      let g = cache.gis.find(x => x.id === op.tempId);
      if (!g) {
        const h = householdOf(body.household_id);
        const m = _localGisMetrics(body.feature_type, body.geometry);
        g = {
          id: op.tempId,
          household_id: h.id,
          smart_id: h.smart_id,
          head_name: h.head_name || "",
          target_group_code: h.target_group_code || "HO",
          commune_code: h.commune_code || "",
          village_vi: h.village_vi || "",
          feature_type: body.feature_type,
          geometry: body.geometry,
          label: body.label || h.smart_id,
          category: body.category || (body.feature_type === "Point" ? "interview_gps" : "other"),
          round_number: body.round_number || null,
          survey_date: body.survey_date || today(),
          notes: body.notes || "",
          attributes: body.attributes || {},
          gps_accuracy_m: body.gps_accuracy_m ?? null,
          captured_offline: true,
          photo_url: "",
          area_ha: m.area_ha,
          length_m: m.length_m,
          pending: true,
        };
        cache.gis.push(g);
        if (!Array.isArray(h.gis_features)) h.gis_features = [];
        h.gis_features.push(g);
        if (body.feature_type === "Point" && (body.set_household_gps || h.lat == null) && body.geometry && Array.isArray(body.geometry.coordinates)) {
          h.lng = body.geometry.coordinates[0];
          h.lat = body.geometry.coordinates[1];
        }
      }
      return g;
    }
    if (op.kind === "gis.update") {
      const g = cache.gis.find(x => x.id === ids[0]);
      if (!g) throw needNet();
      if (body.household_id !== undefined && body.household_id !== g.household_id) {
        const oldH = cache.households.find(x => x.id === g.household_id);
        const newH = householdOf(body.household_id);
        if (oldH && Array.isArray(oldH.gis_features)) oldH.gis_features = oldH.gis_features.filter(x => x.id !== g.id);
        g.household_id = newH.id;
        g.smart_id = newH.smart_id;
        g.head_name = newH.head_name || "";
        if (!Array.isArray(newH.gis_features)) newH.gis_features = [];
        if (!newH.gis_features.some(x => x.id === g.id)) newH.gis_features.push(g);
      }
      if (body.geometry) {
        g.geometry = body.geometry;
        const m = _localGisMetrics(g.feature_type, body.geometry);
        g.area_ha = m.area_ha;
        g.length_m = m.length_m;
      }
      ["label", "category", "round_number", "survey_date", "notes", "attributes", "gps_accuracy_m"].forEach(k => {
        if (body[k] !== undefined) g[k] = body[k];
      });
      g.pending = true;
      g.updated_at = now();
      return g;
    }
    if (op.kind === "gis.delete") {
      const idx = cache.gis.findIndex(x => x.id === ids[0]);
      if (idx !== -1) {
        const g = cache.gis[idx];
        cache.gis.splice(idx, 1);
        const h = cache.households.find(x => x.id === g.household_id);
        if (h && Array.isArray(h.gis_features)) h.gis_features = h.gis_features.filter(x => x.id !== g.id);
      }
      return { status: "deleted", pending: true };
    }
    if (op.kind === "gis.photo") {
      const g = cache.gis.find(x => x.id === ids[0]);
      if (!g) throw needNet();
      g.pending = true;
      return g;
    }
    // forms
    const template = code => cache.templates.find(x => x.code === code);
    let form = cache.forms.find(x => x.id === (op.kind === "form.create" ? op.tempId : ids[0]));
    if (op.kind === "form.create" && !form) {
      const h = body.household_id ? householdOf(body.household_id) : null;
      const villages = (cache.meta && Array.isArray(cache.meta.villages)) ? cache.meta.villages : [];
      const v = villages.find(x => x && x.code === (h ? h.village_code : body.village_code)) || null;
      form = {
        id: op.tempId, template_code: body.template_code, household_id: h ? h.id : null, smart_id: h ? h.smart_id : "",
        head_name: h ? h.head_name : "",
        village_code: (v && v.code) || (h ? (h.village_code || "") : (body.village_code || "")),
        village_vi: (v && v.name_vi) || (h ? (h.village_vi || "") : ""),
        village_en: (v && v.name_en) || (h ? (h.village_en || "") : ""),
        commune_code: (v && v.commune_code) || (h ? (h.commune_code || "") : ""),
        status: "draft", version: 1, review_note: "", created_by: cache.user ? cache.user.full_name : ""
      };
      cache.forms.unshift(form);
    }
    if (!form) throw needNet();
    if (op.kind !== "form.create") form.version = next;
    if (op.kind === "form.submit") form.status = "submitted";
    else {
      const data = JSON.parse(JSON.stringify(body.data));
      form.data = data;
      form.computed = Forms.compute(template(form.template_code), data);
      form.title = String(data[template(form.template_code).title_field] || "");
    }
    Object.assign(form, { updated_at: now(), pending: true });
    return form;
  }

  // after downloading fresh data, show again what is still waiting to be sent
  async function replayLocalView() {
    for (const op of await ops()) { try { applyLocally(op); } catch (e) { /* its record is gone: stays in the queue */ } }
    await saveCache();
  }

  async function filesOf(form) {
    const fields = {};
    let file = null;
    for (const [name, value] of form.entries()) {
      if (value instanceof Blob) file = { field: name, name: value.name || "file", type: value.type, bytes: await value.arrayBuffer() };
      else fields[name] = value;
    }
    return { fields, file };
  }

  async function enqueue(path, opts) {
    const route = ROUTES.find(([m, re]) => m === opts.method && re.test(path));
    if (!route) throw needNet();
    const op = { kind: route[2], method: opts.method, path, opId: opts.opId, body: opts.body ? JSON.parse(JSON.stringify(opts.body)) : {}, createdAt: now(), status: "pending", tempId: tempId() };
    let file;
    if (opts.form) {
      const parts = await filesOf(opts.form);
      op.body = parts.fields;
      if (parts.file) {
        const { bytes, ...info } = parts.file;
        op.fileInfo = info;
        file = await sealBytes(bytes);
      }
    }
    if (op.kind === "media.create" || op.kind === "photo_log.create") {
      const capturedIso = (op.body && op.body.captured_at_client) || new Date().toISOString();
      op.captured_at_client = capturedIso;
      op.body.captured_at_client = capturedIso;
    }
    // a support package that has not reached the server yet is edited inside its queued creation
    const temp = op.kind === "support.update" && +path.split("/").pop() < 0;
    if (temp) {
      const pid = +path.split("/").pop();
      const queued = (await ops()).find(o => (o.kind === "support.create" && o.tempId === pid) || (o.kind === "household.create" && o.tempId - 1 === pid));
      if (!queued) throw needNet();
      const { base_version, ...fields } = op.body;
      if (queued.kind === "support.create") queued.body = { ...queued.body, ...fields };
      else queued.body.initial_support = { ...queued.body.initial_support, ...fields };
      queued.status = "pending";
      await store(queued);
      const result = applyLocally({ ...op, body: fields });
      await saveCache();
      return result;
    }
    const result = applyLocally(op);   // validates that the target exists before queuing
    await store({ ...op, file });
    await saveCache();
    waiting = await run("outbox", "readonly", s => s.count());
    updateBanner();
    toast(t("off_saved_local"));
    return JSON.parse(JSON.stringify(result));
  }

  async function handle(path, opts) {
    if (!opts.method || opts.method === "GET") return JSON.parse(JSON.stringify(read(path)));
    return enqueue(path, opts);
  }

  // ------------------------------------------------------------ sending
  async function sync() {
    if (!ready() || syncing || navigator.onLine === false) return;
    syncing = true;
    let sent = 0;
    try {
      const idMap = (await metaGet("idMap")) || {};
      const real = id => (id < 0 ? idMap[id] : id);
      const blocked = new Set();
      for (const op of await ops()) {
        const entity = entityOf(op);
        if (op.status !== "pending") { blocked.add(entity); continue; }
        if (blocked.has(entity)) continue;
        let unresolved = false;
        const path = op.path.replace(/\/(-\d+)(?=\/|$)/g, (_, id) => { const r = real(+id); if (!r) unresolved = true; return "/" + r; });
        const body = { ...op.body };
        if (body.household_id < 0) { body.household_id = real(body.household_id); unresolved = unresolved || !body.household_id; }
        if (unresolved) continue;  // waits for the record it depends on
        const options = { method: op.method, opId: op.opId };
        if (op.kind === "media.create" || op.kind === "photo_log.create" || op.kind === "gis.photo") {
          const fd = new FormData();
          if (op.fileInfo && op.file) {
            fd.append(op.fileInfo.field, new Blob([await openBytes(op.file)], { type: op.fileInfo.type }), op.fileInfo.name);
          }
          const uploadFields = { ...body };
          if (op.captured_at_client && !uploadFields.captured_at_client) {
            uploadFields.captured_at_client = op.captured_at_client;
          }
          Object.entries(uploadFields).forEach(([k, v]) => {
            if (v !== undefined && v !== null) fd.append(k, v);
          });
          options.form = fd;
        } else options.body = body;
        try {
          const result = await send(path, options);
          if (op.kind === "household.create" || op.kind === "form.create" || op.kind === "gis.create") {
            idMap[op.tempId] = result.id;
            await metaPut("idMap", idMap);
          }
          await drop(op.seq);
          sent++;
          offline = false;
        } catch (e) {
          if (e.network) { offline = true; break; }
          if (e.status === 401 || e.detail === "password_change_required") { toast(t("off_relogin"), true); break; }
          const detailObj = (e.detail && typeof e.detail === "object") ? e.detail : null;
          const errCode = detailObj ? detailObj.code : null;
          if (e.status >= 500 || (e.status === 409 && errCode === "duplicate")) {
            const msg = errCode === "duplicate" ? t("off_err_duplicate") : (e.message || `HTTP ${e.status}`);
            await store({ ...op, status: "error", error: msg, current: null });
            blocked.add(entity);
            continue;
          }
          if (e.status === 409 && (errCode === "locked" || errCode === "state")) {
            const msg = errCode === "locked" ? t("off_err_locked") : t("off_err_state");
            await store({ ...op, status: "error", error: msg, current: null });
            blocked.add(entity);
            continue;
          }
          const hasCurrent = !!(detailObj && detailObj.current);
          const clash = e.status === 409 && hasCurrent && (errCode === "conflict" || (!errCode && detailObj.current.version !== op.body.base_version));
          await store({ ...op, status: clash ? "conflict" : "error", error: e.message, current: clash ? detailObj.current : null });
          blocked.add(entity);
        }
      }
    } finally {
      syncing = false;
      waiting = await run("outbox", "readonly", s => s.count());
    }
    if (sent) {
      toast(`${t("off_synced")}: ${sent}`);
      if (!offline) { try { await refresh(); await reloadData(); } catch (e) { /* the next sync refreshes */ } }
    }
    updateBanner();
    if (S.view) renderView(S.view).catch(() => { });
  }

  async function discard(seq) {
    if (!confirm(t("off_discard_q"))) return;
    const all = await ops(), first = all.find(o => o.seq === seq);
    if (!first) return;
    const entity = entityOf(first), doomed = new Set([seq]);
    for (const o of all) {
      if (o.seq <= seq) continue;
      const dependsOnTemp = (first.kind === "household.create" || first.kind === "form.create") &&
        (o.path.includes(String(first.tempId)) || o.body.household_id === first.tempId);
      if (dependsOnTemp || (entityOf(o) === entity && !entity.startsWith("op:"))) doomed.add(o.seq);
    }
    for (const o of all.filter(x => doomed.has(x.seq))) {
      const { seq: id, file, ...kept } = o;
      const box = await seal({ ...kept, droppedAt: now() });
      await run("discarded", "readwrite", s => s.add({ box, file }));
      await drop(id);
    }
    if (navigator.onLine && !offline) { try { await refresh(); await reloadData(); } catch (e) { /* offline again */ } }
    waiting = await run("outbox", "readonly", s => s.count());
    render();
  }

  async function overwrite(seq) {
    const all = await ops(), op = all.find(o => o.seq === seq);
    if (!op || !op.current) return;
    const entity = entityOf(op), server = op.current.version || 0, shift = server - (op.body.base_version || 0);
    await store({ ...op, status: "pending", error: "", current: null, opId: newOpId(), body: { ...op.body, base_version: server } });
    for (const later of all.filter(o => o.seq > seq && entityOf(o) === entity)) {
      await store({ ...later, body: { ...later.body, base_version: (later.body.base_version || 0) + shift } });
    }
    await sync();
    render();
  }

  async function retry(seq) {
    const op = (await ops()).find(o => o.seq === seq);
    if (!op) return;
    await store({ ...op, status: "pending", error: "", opId: newOpId() });
    await sync();
    render();
  }

  // ------------------------------------------------------------ housekeeping
  async function pendingCount() { return idb ? run("outbox", "readonly", s => s.count()) : 0; }

  async function clearReadCache() {
    if (!idb) return;
    await metaDel("bundle"); await metaDel("bundleAt");
    cache = null; key = null;
  }

  async function exportPending() {
    if (!confirm(t("off_export_warn"))) return;
    const list = (await ops()).map(({ file, ...o }) => o);
    download(`MCNV_offline_pending_${today()}.json`, new Blob([JSON.stringify(list, null, 2)], { type: "application/json" }));
  }

  async function wipe() {
    const n = await pendingCount();
    if (n) { if (prompt(t("off_remove_pending")) !== "XOA") return; }
    else if (!confirm(t("off_remove_q"))) return;
    idb.close();
    await request(indexedDB.deleteDatabase("mcnv-offline-" + me.username));
    location.reload();
  }

  function setOffline(state) { offline = state; updateBanner(); }

  function updateBanner() {
    const el = $("offline-banner");
    if (!el) return;
    const off = offline || navigator.onLine === false;
    const parts = [];
    if (off) parts.push(`<b>● ${esc(t("off_banner_offline"))}</b>`);
    if (waiting) parts.push(`<span>${waiting} ${esc(t("off_banner_pending"))}</span>`);
    if (enabled() && !key) parts.push(`<button class="btn sm" onclick="Offline.promptUnlock()">${esc(t("off_unlock"))}</button>`);
    if (waiting && key && !off) parts.push(`<button class="btn sm" onclick="Offline.sync()">${esc(t("off_sync"))}</button>`);
    const show = off || waiting > 0;
    el.innerHTML = show ? parts.join("") + `<button class="btn ghost sm" onclick="go('offline')">${esc(t("off_details"))}</button>` : "";
    el.classList.toggle("on", show);
    el.classList.toggle("off", off);
  }

  async function render() {
    const box = $("offline-body");
    if (!box) return;
    if (!supported()) { box.innerHTML = `<div class="card">${esc(t("off_unsupported"))}</div>`; return; }
    if (!enabled()) {
      box.innerHTML = `<div class="card" style="max-width:520px"><h3>${esc(t("off_enable"))}</h3><p class="muted" style="margin:8px 0">${esc(t("off_enable_hint"))}</p>
        <form onsubmit="Offline.submitEnable(event)"><label class="fl">${esc(t("off_password"))}</label><input type="password" id="off-password" autocomplete="current-password" required style="margin-bottom:10px">
        <button type="submit" class="btn">${esc(t("off_enable"))}</button></form></div>`;
      return;
    }
    const at = await metaGet("bundleAt"), list = key ? await ops() : [], dropped = await run("discarded", "readonly", s => s.count());
    const stale = at && Date.now() - at > STALE_DAYS * 864e5;
    box.innerHTML = `<div class="card" style="margin-bottom:12px">
        <p><b style="color:var(--g)">${esc(key ? t("off_ready") : t("off_locked"))}</b></p>
        <p class="muted">${esc(t("off_data_at"))}: ${at ? esc(new Date(at).toLocaleString(getLang() === "vi" ? "vi-VN" : "en-GB")) : "–"}</p>
        ${stale ? `<p style="color:var(--warn)">${esc(t("off_stale"))}</p>` : ""}
        <div class="btn-row">${key ? `<button class="btn" onclick="Offline.refreshNow()">${esc(t("off_refresh"))}</button>
          <button class="btn ghost" onclick="Offline.sync()">${esc(t("off_sync"))}</button>
          ${list.length ? `<button class="btn ghost" onclick="Offline.exportPending()">${esc(t("off_export"))}</button>` : ""}`
        : `<button class="btn" onclick="Offline.promptUnlock().then(()=>Offline.render())">${esc(t("off_unlock"))}</button>`}
          <button class="btn danger" onclick="Offline.wipe()">${esc(t("off_remove"))}</button></div>
      </div>
      <h3 style="margin-bottom:8px">${esc(t("off_queue"))} (${waiting})</h3>
      ${list.length ? `<div class="tbl-wrap"><table><thead><tr><th>${esc(t("off_what"))}</th><th>${esc(t("off_when"))}</th><th>${esc(t("off_state"))}</th><th></th></tr></thead><tbody>
        ${list.map(o => `<tr><td>${esc(t("off_k_" + o.kind.replace(".", "_")))} ${esc(o.body.head_name || (o.body.round_number ? "#" + o.body.round_number : "") || o.body.funding_source || o.body.village_name || o.body.caption || "")}</td>
          <td>${esc(o.createdAt)}</td><td><span class="badge ${o.status === "pending" ? "b-mute" : "b-bad"}">${esc(t("off_state_" + o.status))}</span>${o.error ? `<div class="muted">${esc(o.error)}</div>` : ""}</td>
          <td>${o.status === "conflict" ? `<button class="btn ghost sm" onclick="Offline.compare(${o.seq})">${esc(t("off_resolve_mine"))}</button>` : ""}
              ${o.status === "error" ? `<button class="btn ghost sm" onclick="Offline.retry(${o.seq})">${esc(t("off_retry"))}</button>` : ""}
              <button class="btn danger sm" onclick="Offline.discard(${o.seq})">${esc(t(o.status === "conflict" ? "off_resolve_theirs" : "off_drop"))}</button></td></tr>`).join("")}</tbody></table></div>`
        : `<div class="muted">${esc(t("off_none"))}</div>`}
      ${dropped ? `<p class="muted" style="margin-top:12px">${esc(t("off_discarded"))}: ${dropped}</p>` : ""}`;
  }

  async function compare(seq) {
    const op = (await ops()).find(o => o.seq === seq);
    if (op && await askConflict(op.body, op.current)) await overwrite(seq);
  }

  async function submitEnable(e) {
    e.preventDefault();
    await once(e.target, async () => { await enable($("off-password").value); toast(t("off_ready")); await render(); });
  }
  async function refreshNow() {
    try { await refresh(); await reloadData(); toast(t("off_synced")); render(); } catch (e) { toast(e.message, true); }
  }

  window.addEventListener("online", () => { offline = false; updateBanner(); sync(); });
  window.addEventListener("offline", () => updateBanner());
  setInterval(() => { if (ready() && waiting) sync(); }, 30000);

  return {
    supported, enabled, ready, active, init, enable, unlockWith, rewrap, promptUnlock, closeUnlock, submitUnlock, submitEnable, handle, sync,
    discard, overwrite, compare, retry, pendingCount, clearReadCache, exportPending, wipe, setOffline, updateBanner, render, refresh, refreshNow, ops
  };
})();
