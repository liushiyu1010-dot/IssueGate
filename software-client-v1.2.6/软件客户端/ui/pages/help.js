(() => {
  "use strict";

  const C = window.IssueGateComponents;
  const image = (name, className = "") => `<img class="${className}" src="/assets/${name}" alt="" aria-hidden="true">`;

  // Local index used by this page only. It never queries models, GitHub, or saved issues.
  const searchEntries = Object.freeze([
    { id: "help-quick-start", title: "快速上手", summary: "粘贴 Issue 链接，核对证据与建议，复核后决定如何推进。", keywords: "开始 第一次 公开问题 链接 github 工作台" },
    { id: "hp-guide-results", title: "读懂分析结果", summary: "区分模型建议、证据与最终准入。", keywords: "证据 模型建议 准入 示例 报告" },
    { id: "hp-guide-privacy", title: "本机数据与隐私", summary: "了解分析记录、收藏和偏好如何保存在本机；服务端凭据由 IssueGate 管理。", keywords: "隐私 本地 本机 数据 保存 收藏 服务器 凭据 密钥 token api key" },
    { id: "hp-guide-assistant", title: "使用悬浮助手", summary: "在摘要与主窗口间继续同一个任务。", keywords: "悬浮 小助手 窗口 摘要 任务" },
    { id: "hp-guide-usage", title: "用量与费用", summary: "查看请求用量，理解费用估算状态。", keywords: "费用 计费 用量 tokens token 未核算 未返回" },
    { id: "help-diagnostics-model", title: "模型与连接", summary: "查看模型配置与连接状态。", keywords: "api key apikey 密钥 deepseek 模型 连接 网络" },
    { id: "help-diagnostics-retrieval", title: "检索资源", summary: "查看检索方式与资源状态。", keywords: "检索 资源 来源 下载" },
    { id: "help-diagnostics-updates", title: "更新与诊断", summary: "查看更新信息与问题排查入口。", keywords: "更新 诊断 错误 故障 排查" },
    { id: "help-faq-gate", title: "模型建议等于最终开发准入吗？", summary: "不等于。模型建议提供参考，是否进入开发仍需结合证据，由你复核决定。", body: "不等于。模型建议提供参考，是否进入开发仍需结合证据，由你复核决定。请同时查看证据来源、缺失信息和最终准入结果；如果最终结果未返回，不能据此判定检查通过或不通过。", keywords: "模型建议 准入 通过 未返回 人工 判断 最终结果 缺失信息 检查" },
    { id: "help-faq-cost", title: "为什么费用显示“未核算”？", summary: "缺少真实用量或对应费率时，费用暂时无法核算。", body: "记录缺少真实用量或对应费率时，费用暂时无法核算。演示记录也可能不包含真实 API 用量。“未核算”不代表免费或费用为 0，可前往用量与费用查看具体记录。", keywords: "费用 未核算 费率 免费 零 演示 真实用量 对应费率 API 用量 费用为 0" },
    { id: "help-faq-depth", title: "快速分析和深度分析有什么区别？", summary: "当前版本的实际支持情况应以程序实现为准。", body: "当前版本尚未按“快速 / 深度”执行不同的分析深度，选择仅作为偏好标记。请以实际返回的证据和分析结果为准。", keywords: "快速 深度 偏好 分析深度 实际返回 证据 分析结果" },
    { id: "help-faq-reply", title: "回复草稿会自动发送吗？", summary: "不会。编辑和复制后由你自行发送。", body: "不会。你可以编辑并复制回复草稿，再自行发送。修改草稿不会自动提交到 GitHub，也不会替你发送消息。", keywords: "回复 草稿 发送 复制 github 评论 修改草稿 自动提交 发送消息" },
  ]);

  function normalized(value) { return String(value || "").trim().toLocaleLowerCase(); }
  function searchResults(query) {
    const needle = normalized(query);
    if (!needle) return [];
    return searchEntries.filter((entry) => normalized(`${entry.title} ${entry.summary} ${entry.body || ""} ${entry.keywords}`).includes(needle));
  }
  function actionButton(label, action, options = {}) { return C.button(label, action, options); }
  function guideCard({ id, art, title, description, action, actionLabel, actionOptions = {} }) {
    return `<article class="hp-guide hp-search-target" id="${id}" data-help-id="${id}">${image(art, "hp-guide-art")}<div class="hp-guide-body"><h3>${title}</h3><p>${description}</p>${actionButton(`${actionLabel} <span aria-hidden="true">→</span>`, action, { className: "hp-text-link", ...actionOptions })}</div></article>`;
  }
  function faqItem(id, title, answer, open = false, context = {}) {
    const expanded = open || Boolean(context.helpExpandedFaq?.[id]);
    return `<details class="hp-faq-item hp-search-target" id="${id}" data-help-id="${id}" data-help-kind="faq"${expanded ? " open" : ""}><summary>${title}</summary><p>${answer}</p></details>`;
  }
  function searchMarkup(query, context = {}) {
    const trimmed = String(query || "").trim();
    if (!trimmed || context.helpSearchOpen === false) return "";
    const results = Array.isArray(context.helpSearchResults) ? context.helpSearchResults : searchResults(trimmed);
    if (!results.length) return `<div class="hp-search-results" id="help-search-results" data-help-search-results role="status"><strong>没有找到相关帮助</strong><p>试试“模型”“费用”或“本机数据”等关键词。</p>${actionButton("清除搜索", "clear-help-search", { className: "hp-search-clear" })}</div>`;
    const activeIndex = Number.isInteger(context.helpSearchIndex) ? context.helpSearchIndex : 0;
    return `<div class="hp-search-results" id="help-search-results" data-help-search-results role="listbox" aria-label="帮助搜索结果"><p class="hp-search-count" role="status">找到 ${results.length} 条帮助</p>${results.map((entry, index) => `<button class="hp-search-result" id="help-search-result-${index}" type="button" role="option" aria-selected="${index === activeIndex}" data-action="help-search-result" data-help-id="${entry.id}" data-help-target="${entry.id}"><strong>${entry.title}</strong><small>${entry.summary}</small></button>`).join("")}</div>`;
  }

  function render(context = {}) {
    const query = String(context.helpQuery || "");
    return `<section class="page-view help-page ig-help" aria-labelledby="help-page-title">
      <header class="hp-page-header"><div class="hp-header-copy"><p class="breadcrumb hp-breadcrumb">个人 <span aria-hidden="true">/</span> 帮助中心</p><h1 class="hp-title" id="help-page-title">帮助中心</h1><p class="hp-description">从第一次分析，到读懂每一次判断。</p></div><div class="hp-search-wrap"><label class="sr-only" for="help-search">搜索帮助内容</label><span class="hp-search-icon" aria-hidden="true">⌕</span><input class="hp-search" id="help-search" type="search" data-field="help-search" value="${C.esc(query)}" placeholder="搜索使用方法或常见问题" autocomplete="off" aria-controls="help-search-results" aria-activedescendant="${context.helpSearchOpen && context.helpSearchIndex >= 0 ? `help-search-result-${context.helpSearchIndex}` : ""}" aria-expanded="${Boolean(query.trim()) && context.helpSearchOpen !== false}">${searchMarkup(query, context)}</div></header>
      <section class="hp-hero hp-search-target" id="help-quick-start" data-help-id="help-quick-start" aria-labelledby="help-quick-start-title"><div class="hp-hero-copy"><span class="hp-kicker">快速上手</span><h2 id="help-quick-start-title">第一次使用，从这三步开始。</h2><div class="hp-steps"><div class="hp-step"><span class="hp-step-number">01</span><div><h3>粘贴 Issue 链接</h3><p>在工作台输入公开问题链接</p></div></div><div class="hp-step"><span class="hp-step-number">02</span><div><h3>核对证据与建议</h3><p>查看来源、线索和缺失信息</p></div></div><div class="hp-step"><span class="hp-step-number">03</span><div><h3>决定下一步</h3><p>复核后决定如何推进</p></div></div></div><div class="hp-hero-actions">${actionButton("前往工作台", "navigate", { kind: "primary", data: { route: "workbench" } })}${actionButton("先看示例", "open-frozen-example")}</div></div>${image("help-hero.png", "hp-hero-art")}</section>
      <section class="hp-section" aria-labelledby="hp-guides-title"><div class="hp-section-heading"><h2 id="hp-guides-title">按功能查找帮助</h2><p>找到你现在需要的操作。</p></div><div class="hp-guides">${guideCard({ id: "hp-guide-results", art: "guide-results.png", title: "读懂分析结果", description: "区分模型建议、证据与最终准入。", action: "open-frozen-example", actionLabel: "查看示例" })}${guideCard({ id: "hp-guide-privacy", art: "guide-privacy.png", title: "本机数据与隐私", description: "分析记录、收藏和偏好保存在本机；服务端凭据由 IssueGate 管理。", action: "settings-section", actionLabel: "查看数据设置", actionOptions: { data: { settingsSection: "data" } } })}${guideCard({ id: "hp-guide-assistant", art: "guide-assistant.png", title: "使用悬浮助手", description: "在摘要与主窗口间继续同一个任务。", action: "show-assistant", actionLabel: "打开小助手" })}${guideCard({ id: "hp-guide-usage", art: "guide-usage.png", title: "用量与费用", description: "查看请求用量，理解费用估算状态。", action: "navigate", actionLabel: "查看用量说明", actionOptions: { data: { route: "usage" } } })}</div></section>
      <div class="hp-bottom"><section class="hp-card hp-card" aria-labelledby="hp-section-title"><h2 id="hp-section-title">常见问题</h2><div class="hp-faq-list">${faqItem("help-faq-gate", "模型建议等于最终开发准入吗？", "不等于。模型建议提供参考，是否进入开发仍需结合证据，由你复核决定。请同时查看证据来源、缺失信息和最终准入结果；如果最终结果未返回，不能据此判定检查通过或不通过。", true, context)}${faqItem("help-faq-cost", "为什么费用显示“未核算”？", "记录缺少真实用量或对应费率时，费用暂时无法核算。演示记录也可能不包含真实 API 用量。“未核算”不代表免费或费用为 0，可前往用量与费用查看具体记录。", false, context)}${faqItem("help-faq-depth", "快速分析和深度分析有什么区别？", "当前版本尚未按“快速 / 深度”执行不同的分析深度，选择仅作为偏好标记。请以实际返回的证据和分析结果为准。", false, context)}${faqItem("help-faq-reply", "回复草稿会自动发送吗？", "不会。你可以编辑并复制回复草稿，再自行发送。修改草稿不会自动提交到 GitHub，也不会替你发送消息。", false, context)}</div></section><section class="hp-card hp-card" aria-labelledby="hp-diagnostics-title"><div class="hp-diagnostics-heading">${image("help-diagnostics.png", "hp-diagnostics-art")}<div><h2 id="hp-diagnostics-title">连接与问题排查</h2><p>遇到问题，先检查这些设置。</p></div></div><div class="hp-diagnostics-list">${actionButton(`<img class="hp-diagnostics-icon" src="/assets/icons/sidebar/07-settings.png" alt="" aria-hidden="true"><span><strong>模型与连接</strong><small>查看模型配置与连接状态。</small></span><span aria-hidden="true">›</span>`, "settings-section", { className: "hp-diagnostics-row", data: { helpId: "help-diagnostics-model", settingsSection: "model" } })}${actionButton(`<img class="hp-diagnostics-icon" src="/assets/icons/sidebar/09-local.png" alt="" aria-hidden="true"><span><strong>检索资源</strong><small>查看检索方式与资源状态。</small></span><span aria-hidden="true">›</span>`, "settings-section", { className: "hp-diagnostics-row", data: { helpId: "help-diagnostics-retrieval", settingsSection: "retrieval" } })}${actionButton(`<img class="hp-diagnostics-icon" src="/assets/icons/detail/05-info.png" alt="" aria-hidden="true"><span><strong>更新与诊断</strong><small>查看更新信息与问题排查入口。</small></span><span aria-hidden="true">›</span>`, "settings-section", { className: "hp-diagnostics-row", data: { helpId: "help-diagnostics-updates", settingsSection: "updates" } })}</div></section></div>
      <p class="hp-footer-note"><img class="hp-footer-note-mark" src="/assets/icons/sidebar/09-local.png" alt="" aria-hidden="true"><span>分析记录保存在本机；在线分析需要连接模型与 GitHub。</span></p>
    </section>`;
  }

  window.IssueGatePages = window.IssueGatePages || {};
  window.IssueGatePages.help = Object.freeze({ title: "帮助中心", render, searchEntries, searchResults });
})();








