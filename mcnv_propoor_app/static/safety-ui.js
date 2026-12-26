/* Screens that protect data: edit conflicts, change history, archive and restore, data checks,
   backup status and the forced password change. */
"use strict";

Object.assign(I18N.vi, {
  cf_title: "Bản ghi đã được người khác thay đổi", cf_hint: "Chọn bản được giữ. Dù chọn cách nào, bản trước đó vẫn nằm trong lịch sử thay đổi.",
  cf_field: "Mục", cf_server: "Trên máy chủ", cf_mine: "Của tôi", cf_keep_server: "Giữ bản trên máy chủ", cf_keep_mine: "Ghi đè bằng bản của tôi",
  cf_kept_server: "Đã giữ bản trên máy chủ; thay đổi của bạn chưa được lưu.", cf_same: "Nội dung giống nhau, chỉ khác phiên bản.",
  hs_button: "Lịch sử thay đổi", hs_title: "Lịch sử thay đổi", hs_restore: "Khôi phục trạng thái này", hs_restore_q: "Khôi phục về trạng thái này? Trạng thái hiện tại vẫn được giữ trong lịch sử.",
  hs_restored: "Đã khôi phục", hs_deleted: "Đã xóa (còn khôi phục được)", hs_none: "Chưa có thay đổi nào", hs_household: "Hồ sơ hộ", hs_monitoring_round: "Đợt giám sát",
  hs_support_package: "Gói hỗ trợ", hs_media: "Ảnh / ghi âm", hs_gis_feature: "Đối tượng bản đồ", hs_before: "Giá trị trước khi đổi",
  hs_update: "Sửa", hs_archive: "Lưu trữ", hs_restore_a: "Khôi phục", hs_delete: "Xóa",
  ar_button: "Lưu trữ hộ", ar_reason: "Lý do lưu trữ (hộ nhập nhầm, trùng, rút khỏi dự án...):", ar_done: "Đã lưu trữ hộ", ar_undo: "Khôi phục hộ",
  ar_list: "Hộ đã lưu trữ", ar_banner: "Hộ đã lưu trữ, chỉ xem", ar_at: "Lưu trữ lúc", ar_why: "Lý do", money_budget: "Ngân sách được duyệt", money_delivered: "Đã cấp (theo gói)",
  kpi_delivered_m: "Đã cấp (triệu VND)", th_delivered: "Đã cấp (VND)",
  nav_quality: "Kiểm tra dữ liệu", q_title: "Kiểm tra chất lượng dữ liệu", q_hint: "Danh sách hộ cần người phụ trách xem lại. Ứng dụng không tự sửa dữ liệu.",
  q_none: "Không có mục cần kiểm tra", q_issues: "Cần kiểm tra", q_woman_name_suspect: "Tên phụ nữ hưởng lợi có vẻ là tên nam",
  q_woman_headed_suspect: "Có vẻ phụ nữ là chủ hộ nhưng chưa đánh dấu", q_duplicate_name: "Trùng tên chủ hộ trong thôn", q_over_budget: "Đã cấp vượt ngân sách",
  q_no_budget: "Chưa có ngân sách được duyệt", q_overdue_visit: "Quá hạn giám sát", q_no_gps: "Chưa có tọa độ", q_unverified: "Chưa xác minh",
  nav_safety: "An toàn dữ liệu", sf_title: "An toàn dữ liệu", sf_ok: "Không có cảnh báo", sf_db: "Cơ sở dữ liệu", sf_dir: "Nơi lưu sao lưu", sf_integrity: "Kiểm tra toàn vẹn",
  sf_good: "Đạt", sf_bad: "LỖI", sf_backup_now: "Sao lưu ngay", sf_download: "Tải bản sao lưu đầy đủ (.zip)", sf_backups: "Các bản sao lưu gần đây", sf_done: "Đã sao lưu và kiểm tra",
  sf_synced_folder: "Cơ sở dữ liệu nằm trong thư mục đồng bộ đám mây (dễ hỏng file). Chuyển ra ngoài bằng tools/move_data.py.",
  sf_backup_same_drive: "Bản sao lưu nằm cùng ổ đĩa với dữ liệu. Đặt MCNV_BACKUP_DIR sang ổ khác hoặc chép ra nơi thứ hai.",
  sf_backup_stale: "Chưa có bản sao lưu trong 48 giờ qua.", sf_default_passwords: "Tài khoản còn dùng mật khẩu mặc định:", sf_demo_mode: "Đang ở chế độ dùng thử: không dùng cho dữ liệu thật.",
  sf_no_https: "Đang truy cập qua mạng mà không có HTTPS.",
  acc_must_change: "Bạn phải đổi mật khẩu trước khi tiếp tục"
});
Object.assign(I18N.en, {
  cf_title: "Someone else changed this record", cf_hint: "Choose what to keep. Either way the earlier state stays in the history.",
  cf_field: "Field", cf_server: "On the server", cf_mine: "Mine", cf_keep_server: "Keep the server version", cf_keep_mine: "Overwrite with mine",
  cf_kept_server: "Kept the server version; your change was not saved.", cf_same: "Same content, different version.",
  hs_button: "Change history", hs_title: "Change history", hs_restore: "Restore this state", hs_restore_q: "Restore this state? The current one stays in the history.",
  hs_restored: "Restored", hs_deleted: "Deleted (can be restored)", hs_none: "No changes yet", hs_household: "Household record", hs_monitoring_round: "Monitoring visit",
  hs_support_package: "Support package", hs_media: "Photo / audio", hs_gis_feature: "Map feature", hs_before: "Values before the change",
  hs_update: "Edit", hs_archive: "Archive", hs_restore_a: "Restore", hs_delete: "Delete",
  ar_button: "Archive household", ar_reason: "Reason (entered by mistake, duplicate, left the project...):", ar_done: "Household archived", ar_undo: "Restore household",
  ar_list: "Archived households", ar_banner: "Archived household, read only", ar_at: "Archived at", ar_why: "Reason", money_budget: "Approved budget", money_delivered: "Delivered (packages)",
  kpi_delivered_m: "Delivered (million VND)", th_delivered: "Delivered (VND)",
  nav_quality: "Data checks", q_title: "Data quality checks", q_hint: "Households a person should review. The app never changes data by itself.",
  q_none: "Nothing to check", q_issues: "To check", q_woman_name_suspect: "Beneficiary woman's name looks male",
  q_woman_headed_suspect: "Looks woman-headed but not marked", q_duplicate_name: "Same head name in the village", q_over_budget: "Delivered exceeds budget",
  q_no_budget: "No approved budget", q_overdue_visit: "Visit overdue", q_no_gps: "No coordinates", q_unverified: "Not verified",
  nav_safety: "Data Safety", sf_title: "Data safety", sf_ok: "No warnings", sf_db: "Database", sf_dir: "Backup folder", sf_integrity: "Integrity check",
  sf_good: "Passed", sf_bad: "FAILED", sf_backup_now: "Back up now", sf_download: "Download full backup (.zip)", sf_backups: "Recent backups", sf_done: "Backed up and verified",
  sf_synced_folder: "The database is inside a cloud-synchronised folder (risk of corruption). Move it with tools/move_data.py.",
  sf_backup_same_drive: "Backups are on the same drive as the data. Point MCNV_BACKUP_DIR elsewhere or copy them to a second place.",
  sf_backup_stale: "No backup in the last 48 hours.", sf_default_passwords: "Accounts still using the default password:", sf_demo_mode: "Demonstration mode: do not use for real data.",
  sf_no_https: "Accessed over the network without HTTPS.",
  acc_must_change: "Change your password to continue"
});

function openInfo(title, html) {
  $("info-title").textContent = title;
  $("info-body").innerHTML = html;
  $("modal-info").classList.add("on");
}

// ---------------------------------------------------------------- edit conflicts
const FIELD_LABELS = {
  head_name: "th_head", beneficiary_woman_name: "th_woman", is_woman_headed: "prof_woman_headed", ethnicity: "prof_ethnicity", poverty_status: "prof_poverty",
  member_count: "prof_members", phone: "prof_phone", lat: "fm_lat", lng: "fm_lng", activity_vi: "th_activity", activity_name_vi: "th_activity", support_amount_vnd: "money_budget",
  counterpart_description: "fm_counterpart", disbursement_status: "prof_disb", status: "th_status", verified: "th_verified", key_person_name: "fm_key_name", key_person_phone: "fm_key_phone",
  current_stage: "th_stage", household_status: "th_hhstatus", monitoring_date: "rnd_date", progress_percent: "rnd_progress", health_status: "th_health", risk_flag: "att_risk",
  notes: "th_notes", needs_support: "th_needs", difficulties: "rnd_difficulties", field_officer_name: "rnd_officer", update_frequency: "rnd_frequency", next_due_date: "rnd_due",
  funding_source: "fm_fund_source", support_cash_vnd: "prof_cash", support_inkind_desc: "sup_inkind_desc", support_inkind_value_vnd: "sup_inkind_value", counterpart_vnd: "fm_counterpart_vnd",
  disbursed_at: "sup_date", label: "feat_label"
};
const fieldName = k => (FIELD_LABELS[k] ? t(FIELD_LABELS[k]) : k);
const shown = v => (v === true ? t("common_yes") : v === false ? t("common_no") : v === null || v === undefined || v === "" ? "–" : typeof v === "object" ? JSON.stringify(v) : tv(v));

let conflictAnswer = null;
// resolves true when the user chooses to overwrite the server's record with their own
function askConflict(mine, theirs) {
  const alias = { activity_name_vi: "activity_vi", activity_name_en: "activity_en" };
  const source = mine.data ? mine.data : mine, other = (mine.data ? theirs.data : theirs) || {};
  const rows = Object.keys(source).filter(k => k !== "base_version" && other[alias[k] || k] !== undefined && String(shown(source[k])) !== String(shown(other[alias[k] || k])));
  $("conflict-body").innerHTML = rows.length ? `<div class="tbl-wrap"><table><thead><tr><th>${esc(t("cf_field"))}</th><th>${esc(t("cf_server"))}</th><th>${esc(t("cf_mine"))}</th></tr></thead><tbody>
    ${rows.map(k => `<tr><td>${esc(fieldName(k))}</td><td>${esc(shown(other[alias[k] || k]))}</td><td>${esc(shown(source[k]))}</td></tr>`).join("")}</tbody></table></div>`
    : `<p class="muted">${esc(t("cf_same"))}</p>`;
  $("modal-conflict").classList.add("on");
  return new Promise(done => { conflictAnswer = done; });
}
function answerConflict(overwrite) {
  closeModal("modal-conflict");
  if (conflictAnswer) { conflictAnswer(overwrite); conflictAnswer = null; }
}

// a save that never overwrites someone else's change without asking; returns null when the server version is kept
async function saveRecord(path, method, body) {
  try { return await api(path, { method, body }); }
  catch (e) {
    if (e.status !== 409 || !e.detail || e.detail.code !== "conflict") throw e;
    if (!await askConflict(body, e.detail.current)) {
      await reloadData();
      toast(t("cf_kept_server"), true);
      return null;
    }
    return api(path, { method, body: { ...body, base_version: e.detail.current.version || 0 } });
  }
}

// ---------------------------------------------------------------- history, deleted items, archive
async function openHistory(hhId) {
  try {
    const [revisions, detail] = await Promise.all([api(`/api/households/${hhId}/history`), api(`/api/households/${hhId}`)]);
    const deleted = can("delete") ? await api(`/api/households/${hhId}/deleted`) : { media: [], gis_features: [] };
    const showFundHist = typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true;
    const fundingHidden = showFundHist ? [] : ["support_amount_vnd", "counterpart_description", "disbursement_status", "funding_source", "support_cash_vnd", "support_inkind_desc", "support_inkind_value_vnd", "counterpart_vnd", "disbursed_at"];
    const hidden = ["id", "version", "household_id", "created_at", "last_updated_at", "monitor_user_id", "livelihood", "geojson", "file_path", "uploaded_by", "deleted_by", "archived_by", "import_ref", "village_id", ...fundingHidden];
    const current = r => r.entity === "household" ? { ...detail, activity_name_vi: detail.activity_vi } : r.entity === "monitoring_round"
      ? detail.rounds.find(x => x.id === r.entity_id) : r.entity === "support_package" ? detail.support_packages.find(x => x.id === r.entity_id) : null;
    const entry = r => {
      if (!showFundHist && r.entity === "support_package") return "";
      const now = current(r), data = { ...r.data, ...(r.data.livelihood || {}) };
      const changed = Object.keys(data).filter(k => !hidden.includes(k) && (now ? now[k] !== undefined && String(shown(now[k])) !== String(shown(data[k])) : r.entity === "gis_feature" && k === "label"));
      return `<div class="rcard"><div class="rhead"><b>${esc(t("hs_" + r.entity))}${r.data.round_number ? " #" + r.data.round_number : ""}</b>
        <span class="muted">${esc(r.changed_at)} • ${esc(r.changed_by)} • ${esc(t(r.action === "restore" ? "hs_restore_a" : "hs_" + r.action))}</span>
        ${can("delete") && ["household", "monitoring_round", "support_package"].includes(r.entity) && !detail.archived_at ? `<button class="btn ghost sm" onclick="restoreRevision(${hhId},${r.id})">${esc(t("hs_restore"))}</button>` : ""}</div>
        ${changed.length ? `<div class="muted">${esc(t("hs_before"))}:</div><dl class="kv">${changed.map(k => `<dt>${esc(fieldName(k))}</dt><dd>${esc(shown(data[k]))}</dd>`).join("")}</dl>` : ""}</div>`;
    };
    const lost = [...deleted.media.map(m => `<div class="rcard"><div class="rhead"><b>${esc(t("hs_media"))}</b><span class="muted">${esc(m.captured_at)} ${esc(m.description || "")}</span>
        <button class="btn ghost sm" onclick="undelete('media',${m.id},${hhId})">${esc(t("hs_restore_a"))}</button></div></div>`),
    ...deleted.gis_features.map(g => `<div class="rcard"><div class="rhead"><b>${esc(t("hs_gis_feature"))}</b><span class="muted">${esc(t("ft_" + g.feature_type))}: ${esc(g.label)}</span>
        <button class="btn ghost sm" onclick="undelete('gis-features',${g.id},${hhId})">${esc(t("hs_restore_a"))}</button></div></div>`)];
    openInfo(`${t("hs_title")} • ${detail.smart_id}`, (lost.length ? `<h4>${esc(t("hs_deleted"))}</h4>${lost.join("")}<hr>` : "") +
      (revisions.length ? revisions.map(entry).join("") : `<div class="muted">${esc(t("hs_none"))}</div>`));
  } catch (e) { if (e.message !== "401") toast(e.message, true); }
}

async function afterRestore(hhId) {
  await reloadData();
  if (can("view")) S.gis = await api("/api/gis-features");
  toast(t("hs_restored"));
  if (S.view) await renderView(S.view);
  openProfile(hhId);
  openHistory(hhId);
}
async function restoreRevision(hhId, revisionId) {
  if (!confirm(t("hs_restore_q"))) return;
  try { await api(`/api/households/${hhId}/history/${revisionId}/restore`, { method: "POST" }); await afterRestore(hhId); }
  catch (e) { if (e.message !== "401") toast(e.message, true); }
}
async function undelete(kind, id, hhId) {
  try { await api(`/api/${kind}/${id}/restore`, { method: "POST" }); await afterRestore(hhId); }
  catch (e) { if (e.message !== "401") toast(e.message, true); }
}

async function archiveHousehold(hhId) {
  const reason = prompt(t("ar_reason"), "");
  if (!reason || !reason.trim()) return;
  try {
    await api(`/api/households/${hhId}/archive`, { method: "POST", body: { reason } });
    closeProfile();
    await reloadData();
    toast(t("ar_done"));
    if (S.view) await renderView(S.view);
  } catch (e) { if (e.message !== "401") toast(e.message, true); }
}
async function unarchiveHousehold(hhId) {
  try {
    await api(`/api/households/${hhId}/unarchive`, { method: "POST" });
    closeModal("modal-info");
    await reloadData();
    toast(t("hs_restored"));
    if (S.view) await renderView(S.view);
    openProfile(hhId);
  } catch (e) { if (e.message !== "401") toast(e.message, true); }
}
async function openArchived() {
  try {
    const list = await api("/api/households?archived=true");
    openInfo(t("ar_list"), list.length ? list.map(h => `<div class="rcard"><div class="rhead"><b>${esc(h.smart_id)}</b><span>${esc(h.head_name)} • ${esc(nm(h, "village"))}</span>
      <button class="btn ghost sm" onclick="unarchiveHousehold(${h.id})">${esc(t("ar_undo"))}</button></div>
      <dl class="kv"><dt>${esc(t("ar_at"))}</dt><dd>${esc(h.archived_at)}</dd><dt>${esc(t("ar_why"))}</dt><dd>${esc(h.archive_reason)}</dd></dl></div>`).join("")
      : `<div class="muted">${esc(t("common_none"))}</div>`);
  } catch (e) { if (e.message !== "401") toast(e.message, true); }
}

// ---------------------------------------------------------------- data checks
async function renderQuality() {
  const data = await api("/api/data-quality");
  const showFund = typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true;
  const hiddenCodes = showFund ? new Set() : new Set(["over_budget", "no_budget"]);
  const chosen = hiddenCodes.has(S.qualityCode) ? "" : (S.qualityCode || "");
  const codes = Object.keys(data.counts).filter(c => !hiddenCodes.has(c));
  $("q-filters").innerHTML = codes.map(c => `<button class="btn sm ${chosen === c ? "" : "ghost"}" onclick="pickQuality('${c}')">${esc(t("q_" + c))} (${data.counts[c]})</button>`).join("");
  const rows = data.items
    .map(i => ({ ...i, codes: (i.codes || []).filter(c => !hiddenCodes.has(c)) }))
    .filter(i => i.codes.length && (!chosen || i.codes.includes(chosen)));
  $("q-body").innerHTML = rows.length ? rows.map(i => `<tr class="clickable" onclick="openProfile(${i.id})"><td><b>${esc(i.smart_id)}</b></td><td>${esc(nm(i, "village"))}</td><td>${esc(i.head_name)}</td>
    <td>${i.codes.map(c => `<span class="badge ${["woman_name_suspect", "over_budget", "duplicate_name"].includes(c) ? "b-bad" : "b-warn"}">${esc(t("q_" + c))}</span>`).join(" ")}</td></tr>`).join("")
    : `<tr><td colspan="4" class="empty">${esc(t("q_none"))}</td></tr>`;
}
function pickQuality(code) { S.qualityCode = S.qualityCode === code ? "" : code; renderQuality().catch(e => toast(e.message, true)); }

// ---------------------------------------------------------------- backup status (administrators)
async function renderSafety() {
  const s = await api("/api/admin/safety");
  $("safety-body").innerHTML = `
    <div class="card" style="margin-bottom:12px">${s.warnings.length ? s.warnings.map(w => `<div class="notice bad">${esc(t("sf_" + w))} ${w === "default_passwords" ? "<b>" + esc(s.default_password_users.join(", ")) + "</b>" : ""}</div>`).join("") : `<div class="notice">${esc(t("sf_ok"))}</div>`}
      <dl class="kv"><dt>${esc(t("sf_db"))}</dt><dd>${esc(s.database)}</dd><dt>${esc(t("sf_integrity"))}</dt><dd><span class="badge ${s.database_ok ? "b-ok" : "b-bad"}">${esc(t(s.database_ok ? "sf_good" : "sf_bad"))}</span></dd>
      <dt>${esc(t("sf_dir"))}</dt><dd>${esc(s.backup_dir)}</dd></dl>
      <div class="btn-row"><button class="btn" onclick="backupNow(this)">${esc(t("sf_backup_now"))}</button><button class="btn ghost" onclick="downloadBackup()">${esc(t("sf_download"))}</button></div></div>
    <h3 style="margin-bottom:8px">${esc(t("sf_backups"))}</h3>
    <div class="tbl-wrap"><table><thead><tr><th>${esc(t("th_time"))}</th><th>${esc(t("th_detail"))}</th><th class="num">KB</th></tr></thead><tbody>
      ${s.backups.map(b => `<tr><td>${esc(b.created)}</td><td>${esc(b.name)}</td><td class="num">${num(Math.round(b.size / 1024))}</td></tr>`).join("") || `<tr><td colspan="3" class="empty">${esc(t("common_none"))}</td></tr>`}</tbody></table></div>`;
}
async function backupNow(button) {
  button.disabled = true;
  try { await api("/api/admin/backups", { method: "POST" }); toast(t("sf_done")); await renderSafety(); }
  catch (e) { toast(e.message, true); button.disabled = false; }
}

// ---------------------------------------------------------------- temporary or default password
function openForcedPasswordForm() {
  openPasswordForm();
  $("modal-pw").classList.add("forced");
  $("pw-forced").textContent = t("acc_must_change");
}
