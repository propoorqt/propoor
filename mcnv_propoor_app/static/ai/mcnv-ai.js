/* MCNV PRO-POOR M&E — AI Copilot Configuration & Domain Knowledge */
(function (global) {
  "use strict";

  function isEn() { return typeof getLang === "function" && getLang() === "en"; }
  function fmtNum(n) {
    return Number(n || 0).toLocaleString(isEn() ? "en-US" : "vi-VN");
  }

  function getMcnvContext() {
    const state = typeof S !== "undefined" ? S : null;
    if (!state) return null;
    // only the profile that is open now counts as "the household being viewed"
    const open = state.profileId && state.profileDetail && state.profileDetail.id === state.profileId;
    const hh = open ? state.profileDetail : null;
    return {
      view: state.view || "dashboard",
      kpis: state.dash ? state.dash.kpis : null,
      attention: state.dash ? state.dash.attention : [],
      households: Array.isArray(state.hh) ? state.hh : [],
      selectedHousehold: hh || null
    };
  }

  // Household names, phones and coordinates are personal data (ToR §4.3): only aggregates may leave the browser.
  function getProxyContext(ctx) {
    return ctx ? { view: ctx.view, kpis: ctx.kpis } : null;
  }

  const MCNV_QUICK_QUESTIONS_VI = [
    { label: "Phân tích hộ đang xem", q: "Phân tích chi tiết hộ gia đình tôi đang xem" },
    { label: "Tổng quan chỉ số dự án", q: "Tổng quan KPI và tiến độ M&E hiện tại thế nào?" },
    { label: "Hộ cần chú ý / thiếu tọa độ", q: "Có bao nhiêu hộ cần chú ý, chậm tiến độ hoặc chưa có tọa độ GPS?" },
    { label: "Cách ghi nhận giám sát & ảnh", q: "Quy trình nhập đợt giám sát M&E và tải ảnh minh chứng?" },
    { label: "Hướng dẫn dùng bản đồ hộ", q: "Hướng dẫn sử dụng bản đồ WebGIS và định vị hộ?" },
    { label: "Cách xuất báo cáo Excel", q: "Cách xuất báo cáo Excel tổng hợp M&E?" }
  ];
  const MCNV_QUICK_QUESTIONS_EN = [
    { label: "Analyze open household", q: "Analyze the household profile I am currently viewing" },
    { label: "Project KPI overview", q: "What is the current project KPI and M&E progress overview?" },
    { label: "Attention / missing GPS", q: "How many households need attention, are delayed, or missing GPS?" },
    { label: "M&E & evidence workflow", q: "How to record an M&E round and upload evidence photos?" },
    { label: "Using WebGIS map", q: "How to use the WebGIS map and locate households?" },
    { label: "Export Excel report", q: "How to export the consolidated M&E Excel report?" }
  ];

  const MCNV_RULES = [
    {
      id: "selected_household",
      keywords: ["ho dang xem", "ho dang chon", "ho nay", "phan tich ho", "ho so ho", "chi tiet ho", "household profile", "currently viewing", "analyze"],
      minScore: 1,
      answer: function (ctx) {
        const en = isEn();
        const d = ctx && ctx.selectedHousehold;
        if (!d) {
          return en
            ? "No household profile is currently open.\nClick any household row in Members, Dashboard, or a WebGIS map marker to open its profile, then ask me again."
            : "Hiện chưa có thành viên nào đang mở chi tiết.\nBạn hãy bấm vào một thành viên trên Bảng điều khiển, danh sách Thành viên hoặc điểm trên Bản đồ để mở hồ sơ, sau đó hỏi lại tôi nhé.";
        }
        const gps = d.lat != null && d.lng != null ? `${Number(d.lat).toFixed(5)}, ${Number(d.lng).toFixed(5)}` : (en ? "No GPS coordinates" : "Chưa có tọa độ");
        const village = en ? (d.village_en || d.village_vi || d.village || "-") : (d.village_vi || d.village_name || d.village || "-");
        const commune = en ? (d.commune_en || d.commune_vi || d.commune || "-") : (d.commune_vi || d.commune_name || d.commune || "-");
        const rounds = Array.isArray(d.rounds) ? d.rounds.length : (d.round_count || 0);
        const showFund = typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true;
        const lines = en ? [
          `HOUSEHOLD ${d.smart_id || ""} — ${d.head_name || "Unknown"}:`,
          `• Beneficiary woman: ${d.beneficiary_woman_name || "-"}`,
          `• Location: ${village} / ${commune}`,
          `• Livelihood model: ${d.model_type || "-"}`,
          ...(showFund ? [`• Support budget: ${fmtNum(d.support_amount_vnd)} VND`] : []),
          `• Verification: ${d.verified ? "Verified" : "Not verified"}`,
          `• GPS: ${gps}`,
          `• Monitoring rounds recorded: ${rounds}`
        ] : [
          `HỒ SƠ HỘ ${d.smart_id || ""} — ${d.head_name || "Chưa rõ chủ hộ"}:`,
          `• Phụ nữ thụ hưởng: ${d.beneficiary_woman_name || "-"}`,
          `• Địa bàn: ${village} / ${commune}`,
          `• Mô hình sinh kế: ${d.model_type || "-"}`,
          ...(showFund ? [`• Định mức hỗ trợ: ${fmtNum(d.support_amount_vnd)} VNĐ`] : []),
          `• Trạng thái xác minh: ${d.verified ? "Đã xác minh" : "Chưa xác minh"}`,
          `• Tọa độ: ${gps}`,
          `• Số đợt giám sát đã ghi nhận: ${rounds}`
        ];
        if (showFund && d.livelihood && d.livelihood.disbursement_status) {
          lines.push(en ? `• Disbursement: ${d.livelihood.disbursement_status}` : `• Giải ngân: ${d.livelihood.disbursement_status}`);
        }
        return lines.join("\n");
      }
    },
    {
      id: "project_kpis",
      keywords: ["tong quan", "kpi", "bao nhieu ho", "tien do", "ngan sach", "thong ke", "overview", "budget", "summary", "how many"],
      minScore: 1,
      answer: function (ctx) {
        const en = isEn();
        const k = ctx && ctx.kpis;
        if (!k) {
          return en
            ? "KPI data is still loading. Please wait until the dashboard finishes loading and try again."
            : "Dữ liệu KPI chưa nạp xong. Bạn vui lòng đợi trang tải xong bảng điều khiển rồi thử lại.";
        }
        const showFund = typeof window.ppShowFunding === "function" ? window.ppShowFunding() : true;
        if (en) {
          return (
            "MCNV PRO-POOR M&E PROJECT OVERVIEW:\n" +
            `• Total households: ${fmtNum(k.total_households)} / target ${fmtNum(k.target_households)}\n` +
            `• Verified: ${fmtNum(k.verified_households)} / ${fmtNum(k.total_households)}\n` +
            (showFund ? `• Total support budget: ${fmtNum(k.total_budget_m)}M VND\n` : "") +
            `• Women-headed households: ${k.woman_headed_pct}%\n` +
            `• Monitored: ${fmtNum(k.monitored_households)} | Pending: ${fmtNum(k.not_monitored_households)}\n` +
            `• Delayed: ${fmtNum(k.delayed_households)} | Risk alerts: ${fmtNum(k.risk_alerts)}\n` +
            `• Missing GPS: ${fmtNum(k.unlocated_households)}`
          );
        }
        return (
          "TỔNG QUAN DỰ ÁN MCNV PRO-POOR M&E:\n" +
          `• Tổng số hộ: ${fmtNum(k.total_households)} / mục tiêu ${fmtNum(k.target_households)} hộ\n` +
          `• Đã xác minh: ${fmtNum(k.verified_households)} / ${fmtNum(k.total_households)} hộ\n` +
          (showFund ? `• Tổng ngân sách hỗ trợ: ${fmtNum(k.total_budget_m)} triệu VNĐ\n` : "") +
          `• Tỷ lệ hộ do phụ nữ làm chủ: ${k.woman_headed_pct}%\n` +
          `• Đã giám sát M&E: ${fmtNum(k.monitored_households)} | Chưa giám sát: ${fmtNum(k.not_monitored_households)}\n` +
          `• Chậm tiến độ: ${fmtNum(k.delayed_households)} | Cảnh báo rủi ro: ${fmtNum(k.risk_alerts)}\n` +
          `• Chưa có tọa độ GPS: ${fmtNum(k.unlocated_households)} hộ`
        );
      }
    },
    {
      id: "attention_and_gps",
      keywords: ["can chu y", "chua co toa do", "thieu gps", "cham tien do", "rui ro", "canh bao", "attention", "missing gps", "delayed", "risk"],
      minScore: 1,
      answer: function (ctx) {
        const en = isEn();
        const k = ctx && ctx.kpis;
        const att = (ctx && ctx.attention) || [];
        const lines = [en ? "ATTENTION & MISSING GPS STATUS:" : "TÌNH TRẠNG CẦN CHÚ Ý & THIẾU GPS:"];
        if (k) {
          lines.push(en ? `• Unmonitored households: ${fmtNum(k.not_monitored_households)}` : `• Hộ chưa giám sát M&E: ${fmtNum(k.not_monitored_households)}`);
          lines.push(en ? `• Delayed households: ${fmtNum(k.delayed_households)}` : `• Hộ chậm tiến độ: ${fmtNum(k.delayed_households)}`);
          lines.push(en ? `• Risk alerts: ${fmtNum(k.risk_alerts)}` : `• Cảnh báo rủi ro: ${fmtNum(k.risk_alerts)}`);
          lines.push(en ? `• Households missing GPS: ${fmtNum(k.unlocated_households)}` : `• Hộ chưa định vị GPS: ${fmtNum(k.unlocated_households)}`);
        }
        if (att.length) {
          lines.push(en ? `\nTop ${Math.min(5, att.length)} priority households:` : `\nTop ${Math.min(5, att.length)} hộ trong danh sách cần ưu tiên xử lý:`);
          att.slice(0, 5).forEach((a) => {
            lines.push(en ? `- ${a.smart_id} (${a.head_name}): progress ${a.progress}%` : `- ${a.smart_id} (${a.head_name}): tiến độ ${a.progress}%`);
          });
        } else {
          lines.push(en ? "• No priority alert households right now." : "• Hiện chưa có hộ nào nằm trong danh sách cảnh báo ưu tiên.");
        }
        return lines.join("\n");
      }
    },
    {
      id: "me_workflow",
      keywords: ["m&e", "dot giam sat", "minh chung", "tai anh", "watermark", "am thanh", "cham diem", "monitoring", "photo", "evidence"],
      minScore: 1,
      answer: function () {
        return isEn()
          ? "M&E MONITORING & EVIDENCE WORKFLOW:\n1. Open a household profile (from list, map, or M&E view).\n2. Click '+ Record Monitoring Round': date, officer, progress %, status, challenges, support needs, and next due date.\n3. Click '+ Upload Photo/Audio' to attach field evidence with optional GPS + timestamp watermark."
          : "QUY TRÌNH GIÁM SÁT M&E & TẢI MINH CHỨNG:\n1. Mở hồ sơ một hộ (từ danh sách hộ, bản đồ hoặc mục M&E).\n2. Bấm '+ Ghi nhận đợt giám sát': ngày, cán bộ, tiến độ (%), kết quả, khó khăn, nhu cầu hỗ trợ và hạn cập nhật tiếp theo.\n3. Bấm '+ Tải ảnh/ghi âm' để gắn minh chứng vào đúng đợt; có thể đóng dấu tọa độ + thời gian lên ảnh.";
      }
    },
    {
      id: "webgis_guide",
      keywords: ["ban do", "webgis", "dinh vi", "ve doi tuong", "polygon", "diem", "toa do", "map", "location", "draw"],
      minScore: 1,
      answer: function () {
        return isEn()
          ? "WEBGIS MAP GUIDE:\n• Use the left panel to filter by commune/village, livelihood model, and toggle map layers.\n• Use the right toolbar to draw points, lines, or polygons for livelihood sites.\n• To set missing GPS, open a household profile and click 'Update Location' to pick on the map or capture device GPS."
          : "HƯỚNG DẪN SỬ DỤNG BẢN ĐỒ WEBGIS:\n• Thanh bên trái cho phép lọc theo xã/thôn, nhóm mô hình sinh kế và bật/tắt lớp bản đồ.\n• Thanh công cụ bên phải hỗ trợ chọn đối tượng, vẽ điểm/đường/vùng công trình sinh kế.\n• Nếu hộ chưa có GPS, mở hồ sơ hộ và bấm 'Cập nhật vị trí' để chọn trực tiếp trên bản đồ hoặc lấy GPS thiết bị.";
      }
    },
    {
      id: "excel_export",
      keywords: ["xuat excel", "bao cao", "tai ve", "tong hop", "export", "report", "excel", "download"],
      minScore: 1,
      answer: function () {
        return isEn()
          ? "EXPORTING M&E EXCEL REPORTS:\n• Full workbook: open 'Reports' and click 'Download Excel Report'.\n• Filtered subset: open 'Households', apply filters, and click 'Export Filtered Excel'.\n• Export is restricted to authorized roles (Admin, Project Manager, Director, MCNV Observer)."
          : "XUẤT BÁO CÁO EXCEL M&E:\n• Toàn bộ dữ liệu: vào mục 'Báo cáo' và bấm 'Tải báo cáo Excel'.\n• Theo bộ lọc: vào 'Hồ sơ hộ hưởng lợi', chọn bộ lọc rồi bấm 'Xuất Excel danh sách đang lọc'.\n• Chỉ vai trò có quyền Xuất dữ liệu (Admin, Quản lý dự án, Lãnh đạo) mới được tải báo cáo.";
      }
    }
  ];

  function initMcnvAi() {
    if (!global.AiCopilot) return;
    document.querySelectorAll(".ai-fab, .ai-drawer").forEach(el => el.remove());
    const en = isEn();
    global.mcnvAi = global.AiCopilot.init({
      title: en ? "AI Assistant • PRO-POOR M&E" : "Trợ lý AI • PRO-POOR M&E",
      fabLabel: en ? "AI Assistant" : "Trợ lý AI",
      placeholder: en ? "Ask about KPIs, households, GPS, M&E, reports..." : "Hỏi về KPI, hộ đang xem, GPS, M&E, báo cáo...",
      storageKey: "mcnv_ai_proxy_url",
      welcomeMessage: en
        ? "Hello! I am the PRO-POOR M&E Assistant.\nI can read live project KPIs and the household profile you are viewing. Pick a quick question above or type your question."
        : "Xin chào! Tôi là Trợ lý AI nội bộ của hệ thống PRO-POOR M&E.\nTôi có thể đọc trực tiếp số liệu KPI dự án và hồ sơ hộ bạn đang mở. Hãy bấm câu hỏi gợi ý bên trên hoặc nhập câu hỏi bất kỳ.",
      quickQuestions: en ? MCNV_QUICK_QUESTIONS_EN : MCNV_QUICK_QUESTIONS_VI,
      rules: MCNV_RULES,
      getContext: getMcnvContext,
      getProxyContext: getProxyContext
    });
    const sendBtn = document.querySelector(".ai-input-row button[type='submit']");
    if (sendBtn) sendBtn.textContent = en ? "Send" : "Gửi";
  }
  global.mcnvAiRefreshLang = initMcnvAi;
  document.addEventListener("DOMContentLoaded", initMcnvAi);
})(window);
