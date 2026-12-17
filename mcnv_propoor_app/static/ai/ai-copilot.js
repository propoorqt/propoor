/* Reusable AI Copilot Drawer (Local Knowledge Engine + Optional Admin Proxy with Auto-Fallback) */
(function (global) {
  "use strict";

  function buildDrawerDom(opts) {
    const fab = document.createElement("button");
    fab.type = "button";
    fab.className = "ai-fab";
    fab.setAttribute("aria-label", opts.fabLabel || "AI");
    fab.title = opts.fabLabel || "AI";
    fab.innerHTML =
      '<svg viewBox="0 0 24 24">' +
      '<rect x="4" y="7" width="16" height="12" rx="3"/>' +
      '<line x1="12" y1="3" x2="12" y2="7"/>' +
      '<circle cx="12" cy="2.5" r="1"/>' +
      '<circle cx="9" cy="12.5" r="1.2"/>' +
      '<circle cx="15" cy="12.5" r="1.2"/>' +
      '<line x1="9" y1="16" x2="15" y2="16"/>' +
      '<line x1="2" y1="12" x2="4" y2="12"/>' +
      '<line x1="20" y1="12" x2="22" y2="12"/>' +
      '</svg>';

    const isEn = typeof global.getLang === "function" && global.getLang() === "en";
    const drawer = document.createElement("aside");
    drawer.className = "ai-drawer";
    drawer.setAttribute("aria-label", opts.title);
    drawer.innerHTML = `
      <div class="ai-header">
        <div>
          <div class="ai-header-title"></div>
          <div class="ai-header-sub"></div>
        </div>
        <div class="ai-header-actions">
          <button type="button" class="ai-icon-btn" data-ai-settings>${isEn ? "Settings" : "Cài đặt"}</button>
          <button type="button" class="ai-icon-btn" data-ai-close title="${isEn ? "Close" : "Đóng"}">✕</button>
        </div>
      </div>
      <div class="ai-settings">
        <div class="ai-settings-label">${isEn ? "Optional external AI proxy URL (no secrets stored in browser)" : "Cấu hình máy chủ AI mở rộng (Tùy chọn — không lưu khóa bí mật trên trình duyệt)"}</div>
        <input type="url" data-ai-proxy-input placeholder="${isEn ? "https://... (leave blank for local assistant)" : "https://... (để trống để dùng Trợ lý nội bộ)"}" autocomplete="off" />
        <div class="ai-settings-btns">
          <button type="button" class="ai-btn ai-btn-outline" data-ai-clear-proxy>${isEn ? "Clear" : "Xóa"}</button>
          <button type="button" class="ai-btn ai-btn-primary" data-ai-save-proxy>${isEn ? "Save" : "Lưu cấu hình"}</button>
        </div>
      </div>
      <div class="ai-quick-chips"></div>
      <div class="ai-messages"></div>
      <form class="ai-input-row">
        <input type="text" data-ai-input autocomplete="off" />
        <button type="submit" class="ai-btn ai-btn-primary">${isEn ? "Send" : "Gửi"}</button>
      </form>
    `;

    drawer.querySelector(".ai-header-title").textContent = opts.title;
    drawer.querySelector("[data-ai-input]").placeholder = opts.placeholder;

    document.body.appendChild(fab);
    document.body.appendChild(drawer);
    return { fab, drawer };
  }

  function init(userOptions) {
    const K = global.AiKnowledge;
    if (!K) {
      throw new Error("Thiếu ai-knowledge.js. Hãy nhúng ai-knowledge.js trước ai-copilot.js.");
    }

    const opts = Object.assign(
      {
        title: "Trợ lý AI",
        fabLabel: "Hỏi AI",
        placeholder: "Nhập câu hỏi của bạn...",
        welcomeMessage: "Xin chào! Bấm một câu hỏi gợi ý bên trên hoặc nhập câu hỏi bất kỳ để được giải đáp tức thì.",
        fallbackText: "",
        storageKey: "app_ai_proxy_url",
        timeoutMs: 15000,
        quickQuestions: [],
        rules: [],
        getContext: function () { return null; },
        getProxyContext: null
      },
      userOptions || {}
    );

    const { fab, drawer } = buildDrawerDom(opts);
    const modeBadge = drawer.querySelector(".ai-header-sub");
    const settingsBtn = drawer.querySelector("[data-ai-settings]");
    const closeBtn = drawer.querySelector("[data-ai-close]");
    const settingsPanel = drawer.querySelector(".ai-settings");
    const proxyInput = drawer.querySelector("[data-ai-proxy-input]");
    const saveProxyBtn = drawer.querySelector("[data-ai-save-proxy]");
    const clearProxyBtn = drawer.querySelector("[data-ai-clear-proxy]");
    const chipsBox = drawer.querySelector(".ai-quick-chips");
    const msgBox = drawer.querySelector(".ai-messages");
    const form = drawer.querySelector(".ai-input-row");
    const input = drawer.querySelector("[data-ai-input]");

    function getProxyUrl() {
      return (localStorage.getItem(opts.storageKey) || "").trim();
    }

    function syncBadge() {
      const proxy = getProxyUrl();
      proxyInput.value = proxy;
      modeBadge.textContent = proxy
        ? "Chế độ: Trợ lý trực tuyến (Tự động dự phòng nội bộ)"
        : "Chế độ: Trợ lý nội bộ (Phản hồi tức thì · Dùng được ngoại tuyến)";
    }

    function appendMsg(role, text) {
      const el = document.createElement("div");
      el.className = "ai-msg " + role;
      el.textContent = text;
      msgBox.appendChild(el);
      msgBox.scrollTop = msgBox.scrollHeight;
      return el;
    }

    async function ask(rawText) {
      const q = String(rawText || "").trim();
      if (!q) return;

      appendMsg("user", q);
      input.value = "";

      const context = typeof opts.getContext === "function" ? opts.getContext() : null;
      const proxy = getProxyUrl();

      if (!proxy) {
        appendMsg("bot", K.matchKnowledge(q, context, opts.rules, opts.fallbackText));
        return;
      }

      const pending = appendMsg("bot", "Đang tìm câu trả lời...");
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), opts.timeoutMs) : null;

      try {
        const res = await global.fetch(proxy, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // the app decides what may leave the browser; without a filter, no data is sent
          body: JSON.stringify({ question: q, context: opts.getProxyContext ? opts.getProxyContext(context) : null }),
          signal: controller ? controller.signal : undefined
        });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        pending.textContent =
          data.answer || data.reply || K.matchKnowledge(q, context, opts.rules, opts.fallbackText);
      } catch (err) {
        pending.textContent =
          "Không kết nối được máy chủ mở rộng (" +
          err.message +
          "). Phản hồi từ Trợ lý nội bộ:\n\n" +
          K.matchKnowledge(q, context, opts.rules, opts.fallbackText);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    (opts.quickQuestions || []).forEach((item) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "ai-chip";
      chip.textContent = item.label;
      chip.addEventListener("click", () => ask(item.q));
      chipsBox.appendChild(chip);
    });

    fab.addEventListener("click", () => drawer.classList.toggle("open"));
    closeBtn.addEventListener("click", () => drawer.classList.remove("open"));
    settingsBtn.addEventListener("click", () => settingsPanel.classList.toggle("open"));

    saveProxyBtn.addEventListener("click", () => {
      localStorage.setItem(opts.storageKey, proxyInput.value.trim());
      syncBadge();
      settingsPanel.classList.remove("open");
      appendMsg("bot", "Đã lưu cấu hình Endpoint Proxy trên trình duyệt.");
    });

    clearProxyBtn.addEventListener("click", () => {
      localStorage.removeItem(opts.storageKey);
      syncBadge();
      appendMsg("bot", "Đã xóa Proxy và quay về Local Knowledge Engine (chạy nội bộ 0 giây).");
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      ask(input.value);
    });

    syncBadge();
    appendMsg("bot", opts.welcomeMessage);

    return {
      open: () => drawer.classList.add("open"),
      close: () => drawer.classList.remove("open"),
      ask: ask
    };
  }

  global.AiCopilot = { init };
})(window);
