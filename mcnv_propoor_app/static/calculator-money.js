/* ============================================================================
   PRO-POOR Thousand-Separator Money Formatter & Pop-up Calculator
   ============================================================================ */
"use strict";

(function () {
  const MONEY_IDS = new Set([
    "f-support", "sp-cash", "sp-kind", "sp-counter",
    "da-bplan", "da-bact", "db-plan", "db-disb",
    "op-fin-amt", "op-att-wage", "op-prod-val"
  ]);

  function isEn() {
    return typeof getLang === "function" && getLang() === "en";
  }

  function calcTxt(vi, en) {
    return isEn() ? en : vi;
  }

  // Safe pure-JS arithmetic evaluator (CSP-compliant, no eval/Function)
  // Supports +, -, *, /, (, ), decimals, and unary +/-
  function evalArithmetic(input) {
    const s = String(input ?? "").replace(/\s+/g, "");
    if (!s) return 0;
    if (/[^0-9+\-*/.()]/.test(s)) throw new Error("Invalid character");

    const tokens = [];
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if ((ch >= "0" && ch <= "9") || ch === ".") {
        let numStr = "";
        let dots = 0;
        while (i < s.length && ((s[i] >= "0" && s[i] <= "9") || s[i] === ".")) {
          if (s[i] === ".") {
            dots++;
            if (dots > 1) throw new Error("Invalid decimal");
          }
          numStr += s[i++];
        }
        if (numStr === ".") throw new Error("Invalid number");
        tokens.push({ type: "num", val: parseFloat(numStr) });
      } else {
        tokens.push({ type: "op", val: ch });
        i++;
      }
    }

    let pos = 0;
    function peek() { return tokens[pos]; }
    function consume() { return tokens[pos++]; }

    function parseExpr() {
      let left = parseTerm();
      while (peek() && peek().type === "op" && (peek().val === "+" || peek().val === "-")) {
        const op = consume().val;
        const right = parseTerm();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parseUnary();
      while (peek() && peek().type === "op" && (peek().val === "*" || peek().val === "/")) {
        const op = consume().val;
        const right = parseUnary();
        left = op === "*" ? left * right : left / right;
      }
      return left;
    }

    function parseUnary() {
      if (peek() && peek().type === "op" && (peek().val === "+" || peek().val === "-")) {
        const op = consume().val;
        const val = parseUnary();
        return op === "-" ? -val : val;
      }
      return parsePrimary();
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) throw new Error("Unexpected end");
      if (tok.type === "num") {
        consume();
        return tok.val;
      }
      if (tok.type === "op" && tok.val === "(") {
        consume();
        const val = parseExpr();
        const close = consume();
        if (!close || close.type !== "op" || close.val !== ")") {
          throw new Error("Unmatched parenthesis");
        }
        return val;
      }
      throw new Error("Unexpected token");
    }

    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) {
      throw new Error("Invalid expression");
    }
    return result;
  }

  window.ppRawMoney = function (v) {
    const s = String(v ?? "").replace(/[^\d]/g, "");
    return s ? parseInt(s, 10) : 0;
  };

  window.ppFmtThousands = function (v) {
    const s = String(v ?? "").replace(/[^\d]/g, "");
    if (!s) return "";
    return parseInt(s, 10).toLocaleString("vi-VN");
  };

  function attachMoneyHelpers() {
    document.querySelectorAll("input").forEach(el => {
      const isMoney = el.dataset.money === "1" || MONEY_IDS.has(el.id);
      if (!isMoney || el.dataset.calcReady === "1") return;
      el.dataset.calcReady = "1";
      // Switch type=number to text so thousand dots render cleanly
      if (el.type === "number") {
        el.type = "text";
        el.inputMode = "numeric";
      }
      if (el.value) el.value = window.ppFmtThousands(el.value);
      el.addEventListener("input", () => {
        const raw = el.value.replace(/[^\d]/g, "");
        el.value = raw ? parseInt(raw, 10).toLocaleString("vi-VN") : "";
      });
      // Add calculator button next to input
      if (el.parentNode && !el.parentNode.querySelector(".pp-calc-btn")) {
        const wrap = document.createElement("div");
        wrap.style.cssText = "display:flex;gap:4px;align-items:center;";
        el.parentNode.insertBefore(wrap, el);
        wrap.appendChild(el);
        el.style.flex = "1";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn ghost sm pp-calc-btn";
        btn.textContent = "🧮";
        btn.title = calcTxt("Máy tính cầm tay", "Calculator");
        btn.addEventListener("mouseenter", () => { btn.title = calcTxt("Máy tính cầm tay", "Calculator"); });
        btn.onclick = () => window.openMoneyCalculator(el);
        wrap.appendChild(btn);
      }
    });
  }

  let _calcTarget = null;
  let _calcExpr = "";

  window.openMoneyCalculator = function (targetElOrId) {
    _calcTarget = typeof targetElOrId === "string" ? document.getElementById(targetElOrId) : targetElOrId;
    const initVal = _calcTarget ? window.ppRawMoney(_calcTarget.value) : 0;
    _calcExpr = initVal > 0 ? String(initVal) : "";
    let box = document.getElementById("pp-calc-modal");
    if (box) box.remove();
    const keys = [
      "7", "8", "9", "/",
      "4", "5", "6", "*",
      "1", "2", "3", "-",
      "0", "000", ".", "+",
      "C", "⌫", "%", "="
    ];
    const html = `
      <div class="modal-backdrop on" id="pp-calc-modal" style="z-index:2600;" onclick="if(event.target===this)this.remove()">
        <div class="modal-box" style="max-width:320px;padding:12px;">
          <div class="modal-head" style="margin-bottom:8px;">
            <h3 style="margin:0;font-size:15px;">🧮 ${calcTxt("Máy tính cầm tay", "Calculator")}</h3>
            <button type="button" class="x-btn" onclick="document.getElementById('pp-calc-modal').remove()">✕</button>
          </div>
          <input id="pp-calc-disp" readonly value="${_calcExpr ? Number(_calcExpr).toLocaleString("vi-VN") : "0"}"
            style="width:100%;text-align:right;font-size:22px;font-weight:800;padding:8px 10px;border:1px solid #CBD5E1;border-radius:6px;background:#F8FAFC;color:#107C41;margin-bottom:8px;">
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;">
            ${keys.map(k => `<button type="button" class="btn ${k === "=" ? "" : "ghost"}" style="padding:10px 4px;font-size:15px;font-weight:800;justify-content:center;" onclick="ppCalcKey('${k}')">${k === "*" ? "×" : k === "/" ? "÷" : k}</button>`).join("")}
          </div>
          ${_calcTarget ? `<button type="button" class="btn" style="width:100%;margin-top:10px;justify-content:center;font-size:14px;" onclick="ppCalcApply()">✅ ${calcTxt("Điền số vào ô nhập", "Fill input")}</button>` : ""}
        </div>
      </div>`;
    document.body.insertAdjacentHTML("beforeend", html);
  };

  window.ppCalcKey = function (k) {
    const disp = document.getElementById("pp-calc-disp");
    if (!disp) return;
    if (k === "C") { _calcExpr = ""; disp.value = "0"; return; }
    if (k === "⌫") { _calcExpr = _calcExpr.slice(0, -1); disp.value = _calcExpr || "0"; return; }
    if (k === "%" && _calcExpr) {
      try {
        const res = evalArithmetic(_calcExpr) / 100;
        if (!Number.isFinite(res)) throw new Error("NaN");
        _calcExpr = String(Math.round(res));
        disp.value = Number(_calcExpr).toLocaleString("vi-VN");
      } catch (_) { disp.value = calcTxt("Lỗi", "Error"); }
      return;
    }
    if (k === "=") {
      try {
        const safe = _calcExpr.replace(/[^0-9+\-*/.()]/g, "");
        const res = safe ? evalArithmetic(safe) : 0;
        if (!Number.isFinite(res)) throw new Error("NaN");
        _calcExpr = String(Math.round(res));
        disp.value = Number(_calcExpr).toLocaleString("vi-VN");
      } catch (_) { disp.value = calcTxt("Lỗi", "Error"); }
      return;
    }
    _calcExpr += k;
    disp.value = _calcExpr;
  };

  window.ppCalcApply = function () {
    window.ppCalcKey("=");
    if (_calcTarget) {
      const n = window.ppRawMoney(_calcExpr);
      _calcTarget.value = n ? n.toLocaleString("vi-VN") : "0";
      _calcTarget.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const m = document.getElementById("pp-calc-modal");
    if (m) m.remove();
  };

  // Strip thousand dots cleanly before form submit on validation/API
  new MutationObserver(() => attachMoneyHelpers()).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", attachMoneyHelpers);
})();
