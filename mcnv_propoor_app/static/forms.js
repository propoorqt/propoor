/* Planning forms: list, editor built from the server's template, workflow buttons and history.
   Totals shown while typing are a preview; the server recalculates every value when saving. */
"use strict";

Object.assign(I18N.vi, {
  nav_forms: "Phiếu kế hoạch", fr_title: "Phiếu kế hoạch phát triển", fr_new: "+ Lập phiếu", fr_template: "Loại phiếu", fr_status: "Trạng thái",
  fr_name: "Tên phiếu", fr_household: "Hộ", fr_updated: "Cập nhật", fr_export: "Xuất Excel các phiếu", fr_pick_household: "Chọn hộ", fr_pick_village: "Chọn thôn",
  fr_draft: "Bản nháp", fr_submitted: "Đã gửi duyệt", fr_returned: "Trả lại để bổ sung", fr_approved: "Đã phê duyệt", fr_pending: "Chờ đồng bộ",
  fr_save: "Lưu nháp", fr_submit: "Gửi duyệt", fr_approve: "Phê duyệt", fr_return: "Trả lại", fr_docx: "Tải Word", fr_history: "Các phiên bản",
  fr_archive: "Lưu trữ phiếu", fr_close: "Đóng", fr_add_row: "+ Thêm dòng", fr_unsaved: "Phiếu có thay đổi chưa lưu. Đóng và bỏ thay đổi?",
  fr_saved: "Đã lưu phiếu", fr_note_approve: "Ghi chú phê duyệt (có thể để trống):", fr_note_return: "Lý do trả lại (bắt buộc):",
  fr_submit_q: "Gửi phiếu để duyệt? Sau khi gửi sẽ không sửa được trừ khi được trả lại.", fr_reviewer_note: "Ý kiến người duyệt",
  fr_errors: "Cần kiểm tra các mục sau:", fr_err_required: "chưa điền", fr_err_type: "sai kiểu dữ liệu", fr_err_range: "giá trị ngoài giới hạn",
  fr_err_too_long: "quá dài", fr_err_date: "ngày không hợp lệ", fr_err_option: "lựa chọn không hợp lệ", fr_err_rows: "quá nhiều dòng",
  fr_err_unknown: "trường không thuộc phiếu", fr_err_characters: "có ký tự không hợp lệ", fr_row: "dòng", fr_locked: "Phiếu đang khóa, chỉ xem.",
  fr_none: "Chưa có phiếu", fr_archive_reason: "Lý do lưu trữ phiếu:", fr_by: "bởi", fr_values_of: "Nội dung phiên bản", fr_restore_hint: "Muốn dùng lại nội dung cũ: bấm 'Nạp vào phiếu' rồi Lưu.",
  fr_load_version: "Nạp vào phiếu", fr_section_in_profile: "Phiếu kế hoạch"
});
Object.assign(I18N.en, {
  nav_forms: "Planning Forms", fr_title: "Development planning forms", fr_new: "+ New form", fr_template: "Form type", fr_status: "Status",
  fr_name: "Title", fr_household: "Household", fr_updated: "Updated", fr_export: "Export forms to Excel", fr_pick_household: "Choose a household", fr_pick_village: "Choose a village",
  fr_draft: "Draft", fr_submitted: "Submitted", fr_returned: "Returned for changes", fr_approved: "Approved", fr_pending: "Waiting to sync",
  fr_save: "Save draft", fr_submit: "Submit", fr_approve: "Approve", fr_return: "Return", fr_docx: "Download Word", fr_history: "Versions",
  fr_archive: "Archive form", fr_close: "Close", fr_add_row: "+ Add row", fr_unsaved: "There are unsaved changes. Close and lose them?",
  fr_saved: "Form saved", fr_note_approve: "Approval note (optional):", fr_note_return: "Reason for returning (required):",
  fr_submit_q: "Submit for review? It is locked until approved or returned.", fr_reviewer_note: "Reviewer's note",
  fr_errors: "Please check:", fr_err_required: "missing", fr_err_type: "wrong type", fr_err_range: "out of range",
  fr_err_too_long: "too long", fr_err_date: "invalid date", fr_err_option: "invalid choice", fr_err_rows: "too many rows",
  fr_err_unknown: "not part of this form", fr_err_characters: "invalid characters", fr_row: "row", fr_locked: "This form is locked (read only).",
  fr_none: "No forms yet", fr_archive_reason: "Reason for archiving:", fr_by: "by", fr_values_of: "Version contents", fr_restore_hint: "To reuse earlier content: press 'Load into form', then Save.",
  fr_load_version: "Load into form", fr_section_in_profile: "Planning forms"
});

const Forms = (() => {
  let templates = null, cur = null;  // cur: {tpl, form, householdId, villageCode, dirty, editable}
  const NUMERIC = ["int", "number", "money"];
  const showFund = () => (typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true);
  const FUNDING_FORM_FIELDS = new Set([
    "support_request", "support_total", "counterpart", "counterpart_total", "grand_total", "counterpart_pct",
    "contribution", "contribution_total", "total_amount", "total_mcnv", "total_household", "total_group", "funding_gap"
  ]);
  const FUNDING_FORM_COLS = new Set(["mcnv", "household", "group"]);
  const isFundingCol = (tableId, col) => FUNDING_FORM_COLS.has(col.id) || (tableId === "activities" && (col.id === "price" || col.id === "amount"));
  const isFundingSection = s => Array.isArray(s.fields) && s.fields.length > 0 && s.fields.every(f => FUNDING_FORM_FIELDS.has(f.id));
  const cleanSectionTitle = title => {
    if (showFund() || !title) return title || "";
    return String(title)
      .replace(/\s*VÀ\s*KHẢ\s*NĂNG\s*ĐỐI\s*ỨNG/gi, "")
      .replace(/\s*and\s*(own\s*)?contribution/gi, "")
      .replace(/HOẠT\s*ĐỘNG\s*VÀ\s*CHI\s*PHÍ\s*ĐẦU\s*TƯ/gi, "KẾ HOẠCH HOẠT ĐỘNG")
      .replace(/Activities\s*and\s*investment/gi, "Activity plan");
  };
  const cleanFieldLabel = (f, text) => {
    if (showFund() || !text) return text || "";
    if (f.id === "commitment") {
      return String(text)
        .replace(/thực hiện đầy đủ phần đối ứng,\s*/gi, "")
        .replace(/thực hiện đủ phần đối ứng,\s*/gi, "")
        .replace(/contributing its share,\s*/gi, "")
        .replace(/our full contribution,\s*/gi, "")
        .replace(/its full contribution,\s*/gi, "");
    }
    return text;
  };
  const lbl = o => cleanFieldLabel(o, getLang() === "vi" ? o.label_vi : o.label_en);
  const tplName = tpl => (getLang() === "vi" ? tpl.name_vi : tpl.name_en);
  const optLabel = (tpl, v) => (getLang() === "vi" ? v : (tpl.option_en[v] || tv(v)));
  const badge = f => `<span class="badge ${f.status === "approved" ? "b-ok" : f.status === "returned" ? "b-bad" : f.status === "submitted" ? "b-warn" : "b-mute"}">${esc(t("fr_" + f.status))}</span>${f.pending ? ` <span class="badge b-warn">${esc(t("fr_pending"))}</span>` : ""}`;
  const fields = tpl => tpl.sections.flatMap(s => s.fields);

  async function load() { if (!templates) templates = await api("/api/form-templates"); return templates; }

  // mirrors form_engine.compute so totals appear while typing and in offline copies
  function compute(tpl, values) {
    const out = {}, n = v => (typeof v === "number" ? v : 0), round = v => Math.round(v * 100) / 100;
    for (const spec of fields(tpl)) {
      if (spec.type === "table") {
        for (const col of spec.columns.filter(c => c.formula)) {
          for (const row of values[spec.id] || []) {
            const args = col.formula.args.map(a => row[a]);
            if (args.every(a => typeof a === "number")) row[col.id] = round(args.reduce((x, y) => x * y, 1)); else delete row[col.id];
          }
        }
      } else if (spec.type === "computed") {
        const f = spec.formula;
        let r;
        if (f.op === "sum") r = (values[f.table] || []).reduce((s, row) => s + n(row[f.column]), 0);
        else {
          const a = f.args.map(id => n(id in out ? out[id] : values[id]));
          r = f.op === "add" ? a.reduce((x, y) => x + y, 0) : f.op === "sub" ? a.slice(1).reduce((x, y) => x - y, a[0]) : (a[1] ? a[0] / a[1] * 100 : 0);
        }
        out[spec.id] = round(r);
      }
    }
    return out;
  }

  // ------------------------------------------------------------ list
  async function render() {
    await load();
    fillSelect("fr-template", [{ v: "ALL", l: t("common_all") }, ...templates.map(x => ({ v: x.code, l: tplName(x) }))]);
    fillSelect("fr-status", [{ v: "ALL", l: t("common_all") }, ...["draft", "submitted", "returned", "approved"].map(v => ({ v, l: t("fr_" + v) }))]);
    $("fr-export").style.display = can("export") ? "" : "none";
    $("fr-new").innerHTML = can("edit") ? templates.map(x => `<button class="btn ghost sm" onclick="Forms.start('${x.code}')">${esc(t("fr_new"))}: ${esc(tplName(x))}</button>`).join("") : "";
    const all = await api("/api/forms"), type = val("fr-template"), status = val("fr-status");
    const rows = all.filter(f => (type === "ALL" || f.template_code === type) && (status === "ALL" || f.status === status));
    $("fr-body").innerHTML = rows.length ? rows.map(f => `<tr class="clickable" onclick="Forms.open(${f.id})">
      <td>${esc(tplName(templates.find(x => x.code === f.template_code)))}</td><td><b>${esc(f.title || "–")}</b></td>
      <td>${esc(f.smart_id || "–")}</td><td>${esc(nm(f, "village"))}</td><td>${badge(f)}</td>
      <td>${esc(f.updated_at || "")}<div class="muted">${esc(f.updated_by || "")}</div></td></tr>`).join("")
      : `<tr><td colspan="6" class="empty">${esc(t("fr_none"))}</td></tr>`;
  }

  async function profileSection(householdId) {
    const box = $("prof-forms");
    if (!box) return;
    try {
      await load();
      const list = await api("/api/forms?household_id=" + householdId);
      if (S.profileId !== householdId || !$("prof-forms")) return;
      $("prof-forms").innerHTML = (list.length ? list.map(f => `<div class="rcard"><div class="rhead"><b>${esc(tplName(templates.find(x => x.code === f.template_code)))}</b> ${badge(f)}
          <button class="btn ghost sm" onclick="Forms.open(${f.id})">${esc(t("btn_view"))}</button></div><div>${esc(f.title || "")} <span class="muted">${esc(f.updated_at || "")}</span></div></div>`).join("")
        : `<div class="muted">${esc(t("fr_none"))}</div>`) +
        (can("edit") ? `<div class="btn-row">${templates.filter(x => x.subject === "household").map(x => `<button class="btn ghost sm" onclick="Forms.start('${x.code}',${householdId})">${esc(t("fr_new"))}: ${esc(tplName(x))}</button>`).join("")}</div>` : "");
    } catch (e) { box.innerHTML = `<div class="muted">${esc(e.message)}</div>`; }
  }

  // ------------------------------------------------------------ opening
  async function start(code, householdId) {
    await load();
    const tpl = templates.find(x => x.code === code);
    if (tpl.subject === "household" && !householdId) return pick(tpl, "household");
    if (tpl.subject === "group" && !householdId) return pick(tpl, "village");
    const h = S.hhById[householdId];
    const data = {};
    for (const f of fields(tpl)) {
      if (f.type === "table" && f.rows) data[f.id] = f.rows.map(r => ({ ...r }));
      if (f.prefill && h && h[f.prefill] !== undefined && h[f.prefill] !== "") {
        const v = h[f.prefill];
        if (f.type !== "select" || f.options.includes(v)) data[f.id] = NUMERIC.includes(f.type) ? Number(v) : String(v);
      }
    }
    show({ tpl, form: null, householdId, data, editable: true });
  }

  function pick(tpl, kind) {
    S.pendingForm = { code: tpl.code, kind };
    $("pick-title").textContent = t(kind === "household" ? "fr_pick_household" : "fr_pick_village");
    fillSelect("pick-value", kind === "household" ? S.hh.map(h => ({ v: String(h.id), l: `${h.smart_id} – ${h.head_name}` }))
      : S.meta.villages.map(v => ({ v: v.code, l: nm(v, "name") })));
    $("modal-pick").classList.add("on");
  }

  async function picked(e) {
    e.preventDefault();
    closeModal("modal-pick");
    const { code, kind } = S.pendingForm, value = val("pick-value");
    if (kind === "household") return start(code, +value);
    const tpl = templates.find(x => x.code === code), data = {};
    for (const f of fields(tpl)) if (f.type === "table" && f.rows) data[f.id] = f.rows.map(r => ({ ...r }));
    show({ tpl, form: null, villageCode: value, data, editable: true });
  }

  async function open(id) {
    try {
      await load();
      const form = await api("/api/forms/" + id);
      const tpl = templates.find(x => x.code === form.template_code);
      const editable = can("edit") && !form.archived_at && ["draft", "returned"].includes(form.status);
      show({ tpl, form, householdId: form.household_id, data: JSON.parse(JSON.stringify(form.data)), editable });
    } catch (e) { if (e.message !== "401") toast(e.message, true); }
  }

  // ------------------------------------------------------------ editor
  function inputHtml(tpl, spec, value, attrs, off) {
    const dis = off || spec.formula ? "disabled" : "";
    if (spec.type === "textarea") return `<textarea rows="2" maxlength="5000" ${attrs} ${dis}>${esc(value ?? "")}</textarea>`;
    if (spec.type === "select") return `<select ${attrs} ${dis}><option value=""></option>${spec.options.map(o => `<option value="${esc(o)}" ${o === value ? "selected" : ""}>${esc(optLabel(tpl, o))}</option>`).join("")}</select>`;
    if (spec.type === "multiselect") return `<div class="checks">${spec.options.map(o => `<label><input type="checkbox" ${attrs} value="${esc(o)}" ${(value || []).includes(o) ? "checked" : ""} ${dis}> ${esc(optLabel(tpl, o))}</label>`).join("")}</div>`;
    if (NUMERIC.includes(spec.type)) return `<input type="number" inputmode="decimal" step="${spec.type === "int" ? 1 : "any"}" min="${spec.min || 0}" ${attrs} value="${value ?? ""}" ${dis}>`;
    const type = spec.type === "date" ? "date" : spec.type === "month" ? "month" : "text";
    return `<input type="${type}" maxlength="500" ${attrs} value="${esc(value ?? "")}" ${dis}>`;
  }

  function tableHtml(tpl, spec, rows, off) {
    const fundCls = FUNDING_FORM_FIELDS.has(spec.id) ? " pp-funding-only" : "";
    return `<div class="full${fundCls}"><label class="fl">${esc(lbl(spec))}</label><div class="tbl-wrap"><table class="ftable" data-table="${spec.id}"><thead><tr>
      ${spec.columns.map(c => `<th${isFundingCol(spec.id, c) ? ' class="pp-funding-only"' : ""}>${esc(lbl(c))}</th>`).join("")}${off ? "" : "<th></th>"}</tr></thead><tbody>
      ${rows.map(r => rowHtml(tpl, spec, r, off)).join("")}</tbody></table></div>
      ${off ? "" : `<button type="button" class="btn ghost sm" style="margin-top:6px" onclick="Forms.addRow('${spec.id}')">${esc(t("fr_add_row"))}</button>`}</div>`;
  }
  function rowHtml(tpl, spec, row, off) {
    return `<tr>${spec.columns.map(c => `<td class="col-${c.type}${isFundingCol(spec.id, c) ? " pp-funding-only" : ""}">${inputHtml(tpl, c, row[c.id], `data-col="${c.id}" aria-label="${esc(lbl(c))}"`, off)}</td>`).join("")}
      ${off ? "" : `<td><button type="button" class="btn danger sm" onclick="this.closest('tr').remove();Forms.changed()">✕</button></td>`}</tr>`;
  }

  function show(state) {
    cur = { ...state, dirty: false };
    const { tpl, form, editable } = cur, data = cur.data, off = !editable;
    const h = cur.householdId ? S.hhById[cur.householdId] : null;
    const status = form ? form.status : "draft";
    $("fe-title").textContent = `${tplName(tpl)}${h ? " • " + h.smart_id : ""}`;
    $("fe-status").innerHTML = badge(form || { status: "draft" });
    const btn = (label, action, cls = "") => `<button type="button" class="btn ${cls} sm" onclick="Forms.${action}">${esc(t(label))}</button>`;
    const reviewing = form && can("approve") && !form.pending;
    $("fe-actions").innerHTML = (editable ? btn("fr_save", "save()") + btn("fr_submit", "submit()", "ghost") : "") +
      (reviewing && status === "submitted" ? btn("fr_approve", "review('approve')") : "") +
      (reviewing && ["submitted", "approved"].includes(status) ? btn("fr_return", "review('return')", "ghost") : "") +
      (form && form.id > 0 ? btn("fr_docx", "docx()", "ghost") + btn("fr_history", "history()", "ghost") : "") +
      (form && form.id > 0 && can("delete") ? btn("fr_archive", "archive()", "danger") : "") + btn("fr_close", "close()", "ghost");
    $("fe-body").innerHTML = `<div id="fe-errors"></div>
      ${form && form.review_note ? `<div class="notice"><b>${esc(t("fr_reviewer_note"))}</b> (${esc(form.reviewed_by)}): ${esc(form.review_note)}</div>` : ""}
      ${off ? `<div class="notice">${esc(t("fr_locked"))}</div>` : ""}
      ${tpl.sections.map(s => `<details class="card fsec${isFundingSection(s) ? " pp-funding-only" : ""}" open><summary>${esc(cleanSectionTitle(getLang() === "vi" ? s.title_vi : s.title_en))}</summary><div class="form-grid">
        ${s.fields.map(f => {
      const fHide = FUNDING_FORM_FIELDS.has(f.id) ? " pp-funding-only" : "";
      if (f.type === "table") return tableHtml(tpl, f, data[f.id] || [], off);
      if (f.type === "computed") return `<div class="${fHide.trim()}"><label class="fl">${esc(lbl(f))}</label><output class="computed" id="fc-${f.id}"></output></div>`;
      if (f.type === "checkbox") return `<div class="full${fHide}" data-field="${f.id}"><label><input type="checkbox" data-fid="${f.id}" ${data[f.id] ? "checked" : ""} ${off ? "disabled" : ""}> ${esc(lbl(f))}</label></div>`;
      return `<div class="${(f.type === "textarea" || f.type === "multiselect" ? "full" : "") + fHide}" data-field="${f.id}"><label class="fl">${esc(lbl(f))}${f.required ? " *" : ""}</label>${inputHtml(tpl, f, data[f.id], `data-fid="${f.id}"`, off)}</div>`;
    }).join("")}</div></details>`).join("")}`;
    $("form-editor").classList.add("on");
    $("fe-body").scrollTop = 0;
    refresh();
  }

  function collect() {
    const values = {};
    const read = (spec, el) => {
      if (el.value === "") return undefined;
      return NUMERIC.includes(spec.type) ? Number(el.value) : el.value;
    };
    for (const spec of fields(cur.tpl)) {
      if (spec.type === "computed") continue;
      if (spec.type === "table") {
        const rows = [...document.querySelectorAll(`#fe-body table[data-table="${spec.id}"] tbody tr`)].map(tr => {
          const row = {};
          for (const col of spec.columns) {
            if (col.formula) continue;
            const v = read(col, tr.querySelector(`[data-col="${col.id}"]`));
            if (v !== undefined) row[col.id] = v;
          }
          return row;
        }).filter(r => Object.keys(r).length);
        if (rows.length) values[spec.id] = rows;
        continue;
      }
      const els = [...document.querySelectorAll(`#fe-body [data-fid="${spec.id}"]`)];
      if (spec.type === "checkbox") values[spec.id] = els[0].checked;
      else if (spec.type === "multiselect") { const on = els.filter(e => e.checked).map(e => e.value); if (on.length) values[spec.id] = on; }
      else { const v = read(spec, els[0]); if (v !== undefined) values[spec.id] = v; }
    }
    return values;
  }

  function refresh() {
    const values = collect(), totals = compute(cur.tpl, values);
    for (const spec of fields(cur.tpl)) {
      if (spec.type === "computed") {
        $("fc-" + spec.id).textContent = spec.unit === "percent" ? totals[spec.id] + "%" : num(totals[spec.id]);
      } else if (spec.type === "table") {
        for (const col of spec.columns.filter(c => c.formula)) {
          document.querySelectorAll(`#fe-body table[data-table="${spec.id}"] tbody tr`).forEach(tr => {
            const args = col.formula.args.map(a => tr.querySelector(`[data-col="${a}"]`).value);
            tr.querySelector(`[data-col="${col.id}"]`).value = args.every(a => a !== "") ? Math.round(args.reduce((x, y) => x * y, 1) * 100) / 100 : "";
          });
        }
      }
    }
  }

  function changed() { if (cur && cur.editable) { cur.dirty = true; refresh(); } }

  function addRow(tableId) {
    const spec = fields(cur.tpl).find(f => f.id === tableId);
    document.querySelector(`#fe-body table[data-table="${tableId}"] tbody`).insertAdjacentHTML("beforeend", rowHtml(cur.tpl, spec, {}, false));
    cur.dirty = true;
  }

  function showErrors(errors) {
    document.querySelectorAll("#fe-body .invalid").forEach(e => e.classList.remove("invalid"));
    $("fe-errors").innerHTML = errors && errors.length ? `<div class="notice bad"><b>${esc(t("fr_errors"))}</b><ul>${errors.map(e =>
      `<li>${esc(lbl(e))}${e.row ? ` (${esc(t("fr_row"))} ${e.row})` : ""}: ${esc(t("fr_err_" + e.code))}</li>`).join("")}</ul></div>` : "";
    (errors || []).forEach(e => { const el = document.querySelector(`#fe-body [data-field="${e.field}"]`); if (el) el.classList.add("invalid"); });
    if (errors && errors.length) $("fe-body").scrollTop = 0;
  }

  function fail(e) {
    if (e.detail && e.detail.errors) showErrors(e.detail.errors);
    if (e.message !== "401") toast(e.message, true);
  }

  async function save(quiet) {
    if (cur.saving) return false;
    cur.saving = true;
    try {
      const data = collect();
      let form;
      if (!cur.form) {
        form = await api("/api/forms", { method: "POST", body: { template_code: cur.tpl.code, household_id: cur.householdId || null, village_code: cur.villageCode || null, data } });
      } else {
        form = await saveRecord("/api/forms/" + cur.form.id, "PUT", { data, base_version: cur.form.version });
        if (!form) { cur.saving = false; cur.dirty = false; await open(cur.form.id); return false; }
      }
      showErrors([]);
      const state = { ...cur, form, data: JSON.parse(JSON.stringify(form.data)), saving: false };
      show(state);
      if (!quiet) toast(t("fr_saved"));
      afterChange();
      return true;
    } catch (e) { fail(e); cur.saving = false; return false; }
  }

  async function submit() {
    if (!confirm(t("fr_submit_q"))) return;
    if (cur.dirty || !cur.form) { if (!await save(true)) return; }
    try {
      const form = await api(`/api/forms/${cur.form.id}/submit`, { method: "POST", body: { base_version: cur.form.version } });
      show({ ...cur, form, data: form.data, editable: false });
      toast(t("fr_submitted"));
      afterChange();
    } catch (e) { fail(e); }
  }

  async function review(action) {
    const note = prompt(t(action === "approve" ? "fr_note_approve" : "fr_note_return"), "");
    if (note === null) return;
    try {
      await api(`/api/forms/${cur.form.id}/${action}`, { method: "POST", body: { base_version: cur.form.version, note } });
      await open(cur.form.id);
      afterChange();
    } catch (e) { fail(e); }
  }

  async function archive() {
    const reason = prompt(t("fr_archive_reason"), "");
    if (!reason || !reason.trim()) return;
    try {
      await api(`/api/forms/${cur.form.id}/archive`, { method: "POST", body: { reason } });
      cur.dirty = false; close(); afterChange();
    } catch (e) { fail(e); }
  }

  const docx = () => downloadFile(`/api/forms/${cur.form.id}/docx`, `MCNV_PROPOOR_phieu_${cur.form.id}.docx`);
  const exportAll = () => downloadFile("/api/export/forms.xlsx", `MCNV_PROPOOR_forms_${today()}.xlsx`);

  async function history() {
    try {
      const list = await api(`/api/forms/${cur.form.id}/history`);
      cur.versions = list;
      openInfo(t("fr_history"), (cur.editable ? `<p class="muted">${esc(t("fr_restore_hint"))}</p>` : "") + (list.length ? list.map((r, i) => `
        <div class="rcard"><div class="rhead"><b>v${r.version}</b><span>${esc(r.changed_at)} ${esc(t("fr_by"))} ${esc(r.changed_by)} (${esc(r.action)})</span>
        ${cur.editable ? `<button class="btn ghost sm" onclick="Forms.loadVersion(${i})">${esc(t("fr_load_version"))}</button>` : ""}</div>
        <dl class="kv">${fields(cur.tpl).filter(f => f.type !== "table" && f.type !== "computed" && r.data.values[f.id] !== undefined)
          .map(f => `<dt>${esc(lbl(f))}</dt><dd>${esc(String(r.data.values[f.id]))}</dd>`).join("")}</dl></div>`).join("") : `<div class="muted">${esc(t("common_none"))}</div>`));
    } catch (e) { fail(e); }
  }

  function loadVersion(i) {
    const values = JSON.parse(JSON.stringify(cur.versions[i].data.values));
    closeModal("modal-info");
    show({ ...cur, data: values });
    cur.dirty = true;
  }

  function close() {
    if (cur && cur.dirty && !confirm(t("fr_unsaved"))) return;
    cur = null;
    $("form-editor").classList.remove("on");
  }

  function afterChange() {
    if (S.view === "forms") render().catch(() => { });
    if (S.profileId) profileSection(S.profileId);
  }

  const dirty = () => !!(cur && cur.dirty);
  document.addEventListener("input", e => { if (e.target.closest("#fe-body")) changed(); });
  document.addEventListener("change", e => { if (e.target.closest("#fe-body")) changed(); });
  window.addEventListener("beforeunload", e => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });

  return { compute, render, profileSection, start, picked, open, changed, addRow, save, submit, review, archive, docx, exportAll, history, loadVersion, close, dirty, load };
})();
