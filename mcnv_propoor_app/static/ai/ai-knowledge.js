/* Local Knowledge Engine (Zero API Key, Accent-Insensitive Keyword Scoring + Context-Aware) */
(function (global) {
  "use strict";

  function normalizeText(text) {
    return String(text || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .replace(/[^a-z0-9.\s/_-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function matchKnowledge(question, context, customRules, fallbackText) {
    const normQ = normalizeText(question);
    const rules = Array.isArray(customRules) ? customRules : [];

    let bestRule = null;
    let bestScore = 0;

    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const kws = rule.keywords || [];
      let score = 0;
      for (let j = 0; j < kws.length; j++) {
        const kw = normalizeText(kws[j]);
        if (kw && normQ.includes(kw)) {
          score += kw.includes(" ") ? 2 : 1;
        }
      }
      const minScore = rule.minScore || 1;
      if (score >= minScore && score > bestScore) {
        bestScore = score;
        bestRule = rule;
      }
    }

    if (bestRule) {
      return typeof bestRule.answer === "function"
        ? bestRule.answer(context, question)
        : String(bestRule.answer || "");
    }

    return (
      fallbackText ||
      "Trợ lý AI MCNV PRO-POOR M&E (Local Knowledge Engine — 0 giây).\n" +
        "Bạn hãy bấm vào các câu hỏi gợi ý bên trên hoặc hỏi về: tổng quan KPI dự án, hộ đang chọn, hộ chưa có GPS/chậm tiến độ, cách chấm M&E hoặc xuất báo cáo Excel."
    );
  }

  global.AiKnowledge = {
    normalizeText,
    matchKnowledge
  };
})(window);
