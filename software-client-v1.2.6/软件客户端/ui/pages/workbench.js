(() => {
  "use strict";

  const C = window.IssueGateComponents;
  const demo = () => window.IssueGatePages.detail.frozenExample;
  const detailIcon = (name, className = "") => `<span class="wb-icon ${className}" aria-hidden="true"><img src="/assets/icons/detail/${name}.png" alt=""></span>`;

  function parseIssueUrl(value) {
    try {
      const url = new URL(String(value || "").trim());
      if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com") return null;
      const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/issues\/([1-9]\d*)\/?$/);
      if (!match) return null;
      return { owner: match[1], repo: match[2], number: Number(match[3]), url: `https://github.com/${match[1]}/${match[2]}/issues/${match[3]}` };
    } catch { return null; }
  }

  function recentMarkup(records, allRecords = records) {
    const heading = `<div class="wb-recent-header"><h2 class="wb-recent-title">最近分析</h2><span class="wb-count">${allRecords.length} 条</span><a class="wb-recent-all" href="#" data-action="navigate" data-route="history">查看全部</a></div>`;
    if (!records.length) return `${heading}<div class="wb-recent-empty"><img class="wb-empty-art" src="/assets/workbench/recent-empty.png" alt="" aria-hidden="true"><div><strong>还没有分析记录</strong><p>完成一次分析后，结果会保存在这里。</p><span class="sr-only">从第一条 Issue 开始</span></div></div>`;
    const record = records[0];
    const [routeText, routeTone] = C.statusForRoute(record.route);
    const title = record.title || "未返回标题";
    const repository = record.repository || "未返回仓库";
    const count = Number.isFinite(record.evidence_count) ? record.evidence_count : "—";
    const model = record.model_used || record.model || record.analysis_model || "—";
    const extraStatus = allRecords.slice(1).map((item) => { const [text, tone] = C.statusForRoute(item.route); return `<span class="sr-only">${C.badge(text, tone)}</span>`; }).join("");
    return `${heading}<div class="wb-recent-row"><img class="github-mark-icon" src="/assets/workbench/github-mark.png" alt="" aria-hidden="true"><div class="wb-recent-copy"><strong class="wb-recent-record-title" title="${C.esc(title)}">${C.esc(title)}</strong><span class="wb-recent-meta-line">本机快照 · ${C.esc(repository)}${record.issue_number ? ` · #${C.esc(record.issue_number)}` : ""}</span></div><span class="wb-recent-model" title="${C.esc(model)}">${C.esc(model)}</span><span class="wb-recent-advice"><small>模型建议</small>${C.badge(routeText, routeTone)}</span><span class="wb-evidence-mini">证据 ${C.esc(count)}</span>${C.button("查看", "view-record", { data: { recordId: record.analysis_id }, kind: "outline-primary", className: "wb-recent-view" })}${extraStatus}</div>`;
  }

  function render(context = {}) {
    const issueUrl = context.issueUrl || "";
    const parsed = parseIssueUrl(issueUrl);
    const records = (context.analyses || []).slice(0, 1);
    const modelOptions = (context.models?.models || []).map((model) => `<option value="${C.esc(model.id)}"${model.id === context.selectedModel ? " selected" : ""}>${C.esc(model.name || model.id)}${model.recommended ? " · 推荐" : ""}</option>`).join("");
    const serviceText = context.serviceReady ? "IssueGate 在线服务已连接" : context.serviceError || "IssueGate 在线服务待连接";
    const canStart = Boolean(parsed && context.serviceReady && !context.running);
    const semanticReady = context.embedding?.provider === "bge-m3"
      && context.embedding.status === "ready"
      && context.embedding.ready === true
      && context.embedding.semantic_ready !== false;
    const invalidIssueUrl = Boolean(issueUrl.trim() && !parsed);
    const urlHint = parsed
      ? `<span class="parsed-repository" role="status"><img class="github-mark-icon" src="/assets/workbench/github-mark.png" alt="" aria-hidden="true"><strong>${C.esc(parsed.owner)}/${C.esc(parsed.repo)}</strong><span>Issue #${parsed.number}</span></span>`
      : "仅在点击粘贴时读取剪贴板 · 支持公共仓库";
    const actionLabel = context.running ? "分析中…" : "开始分析";
    const actionDisabled = context.running ? ' disabled aria-disabled="true"' : canStart ? "" : " disabled";
    const footerAction = '<button class="button button-primary" type="button" data-action="start-analysis"' + actionDisabled + '>' + actionLabel + detailIcon("07-arrow-right", "wb-icon--arrow") + '</button>';
    const freeze = demo();
    const groups = window.IssueGatePages.detail.displayEvidenceGroups(freeze);
    const missingItems = (freeze.missing_information || []).map((item) => `<li>${C.esc(item)}</li>`).join("");
    const pendingGateItems = (freeze.gateItems || []).filter(([, , ready]) => !ready);
    const pendingGateMarkup = pendingGateItems.map(([title]) => `<li><i aria-hidden="true"></i><span>${C.esc(title)}</span></li>`).join("");
    const groupSummary = groups.map((group) => `<div class="wb-evidence-stat"><dt>${C.esc(group.label)}</dt><dd>${group.items.length}</dd></div>`).join("");
    const totalEvidence = groups.reduce((sum, group) => sum + group.items.length, 0);

    const modelAdvice = C.statusForRoute(freeze.route);
    return `<section class="page-view workbench-page issuegate-workbench" data-layout="${C.esc(context.windowLayout || "windowed")}" data-workbench-asset-fallbacks="/assets/workbench/evidence-dossier.png /assets/workbench/archive-empty.png">
      <div class="wb-topline"><span class="breadcrumb">工作台 <span aria-hidden="true">/</span> 新建分析</span><span class="wb-service"><i class="${context.serviceReady ? "is-ready" : ""}" aria-hidden="true"></i>${C.esc(serviceText)} <button class="wb-settings" type="button" data-action="open-settings" aria-label="打开设置">⚙</button></span></div>
      <header class="page-header workbench-header"><div class="page-heading"><h1>让下一步，有据可循。</h1><p class="page-description">粘贴 GitHub Issue，先核查证据，再决定如何推进。</p></div><button class="guide-button" type="button" data-action="navigate" data-route="help">${detailIcon("06-guide", "wb-icon--guide")}查看使用指南</button></header>
      <div class="workbench-grid">
        <section class="panel intake-panel" aria-labelledby="intake-title"><div class="panel-heading"><div><h2 id="intake-title">分析一个 Issue</h2><p class="panel-subtitle">从问题描述到可追溯的判断依据</p></div><span class="step-marker">01 <span aria-hidden="true">/</span> 输入</span></div>
          <label class="field-label" for="issue-url">GitHub Issue 链接</label>
          <div class="url-row"><span class="url-prefix" aria-hidden="true"><img class="github-mark-icon url-prefix-logo" src="/assets/workbench/github-mark.png" alt="" aria-hidden="true"></span>${detailIcon("01-link", "wb-icon--link wb-icon--url-detail")}<input id="issue-url" class="text-input" type="url" inputmode="url" autocomplete="url" data-field="issue-url" value="${C.esc(issueUrl)}" placeholder="https://github.com/owner/repo/issues/123" aria-describedby="url-hint" aria-invalid="${invalidIssueUrl}">${C.button("粘贴", "paste-issue", { data: { test: "paste-issue" } })}</div>
          <p class="field-hint${parsed ? " is-parsed" : ""}" id="url-hint">${urlHint}</p>
          <div class="mode-heading"><span class="field-label">分析偏好</span><span class="mode-hint">当前由服务端策略执行</span></div>
          <div class="mode-picker" role="radiogroup" aria-label="分析偏好">${[
            ["quick", "快速分析", "梳理问题与关键线索", "/assets/workbench/mode-quick.png"],
            ["deep", "深度分析", "适合复杂问题的复核", "/assets/workbench/mode-deep.png"],
          ].map(([id, title, description, asset]) => `<button class="mode-option${(context.mode || "quick") === id ? " is-selected" : ""}" type="button" role="radio" aria-checked="${(context.mode || "quick") === id}" data-action="choose-mode" data-mode="${id}"><img class="wb-mode-art" src="${asset}" alt="" aria-hidden="true"><span class="mode-copy"><strong>${title}</strong><small>${description}</small></span><span class="mode-radio" aria-hidden="true"></span></button>`).join("")}</div>
          <p class="inline-note">${detailIcon("05-info", "wb-icon--info")}<span>当前版本暂不区分分析深度，偏好不影响本次分析深度。</span><span class="sr-only">在线服务当前不接收分析深度参数</span></p>
          <section class="advanced-options" aria-labelledby="advanced-options-title"><div class="advanced-heading" id="advanced-options-title">更多选项</div><div class="advanced-body"><label class="field-label" for="model-select">分析模型</label><select class="text-input" id="model-select" data-field="model"${context.models?.llm_enabled === false ? " disabled" : ""}>${modelOptions || `<option value="">模型列表暂不可用</option>`}</select><p class="field-hint">${C.esc(context.models?.message || "模型名称来自 IssueGate 在线服务。")}</p><div class="retrieval-status"><span>服务端检索</span>${C.badge(semanticReady ? "BGE-M3 语义就绪" : context.embedding ? "语义服务未就绪" : "状态未返回", semanticReady ? "success" : "neutral")}</div></div></section>
          <section class="wb-analysis-flow" aria-label="分析流程">
            <div class="wb-analysis-step"><span>01</span><div><strong>提取问题</strong><small>整理 Issue 与讨论上下文</small></div></div>
            <div class="wb-analysis-step"><span>02</span><div><strong>汇集证据</strong><small>查看源码与项目文档线索</small></div></div>
            <div class="wb-analysis-step"><span>03</span><div><strong>形成判断</strong><small>说明建议与待补充信息</small></div></div>
          </section>
          <div class="intake-footer"><span class="intake-footer-note">使用 IssueGate 在线服务，分析结果保存在本机</span>${footerAction}</div>
        </section>

        <aside class="panel frozen-card" aria-labelledby="frozen-title"><div class="frozen-card-kicker"><span>内置示例</span><span>只读回放</span></div><div class="wb-example-intro"><div><strong class="wb-example-title">先看一份分析结果</strong><p>了解证据、建议与待补充信息。</p></div><img class="wb-example-art" src="/assets/workbench/workbench-evidence-hero.png" alt="" aria-hidden="true"></div><div class="frozen-content"><p class="repo-line"><img class="github-mark-icon" src="/assets/workbench/github-mark.png" alt="" aria-hidden="true">${C.esc(freeze.issue.repository)} · Issue #${freeze.issue.number}</p><h2 id="frozen-title">${C.esc(freeze.issue.title)}</h2><div class="wb-statuses"><span class="wb-status-group"><small>模型建议</small>${C.badge(modelAdvice[0], modelAdvice[1])}</span><span class="wb-status-group"><small>最终准入</small>${C.badge(freeze.finalGate, "warning")}</span></div><div class="frozen-summary"><strong>判断摘要</strong><p>${C.esc(freeze.conclusion)}</p><div class="frozen-missing"><span>待补充</span><ul>${missingItems}</ul></div></div><div class="evidence-count-heading"><strong>已收集 ${totalEvidence} 条证据</strong></div><dl class="wb-evidence-stats">${groupSummary}</dl><section class="wb-gate-checks" aria-label="开发准入待确认项"><div class="wb-gate-checks-heading"><strong>进入开发前还需确认</strong><span>${pendingGateItems.length} 项</span></div><ul>${pendingGateMarkup}</ul></section>${C.button("查看示例报告", "open-frozen-example", { kind: "outline-primary", className: "button-wide wb-report-button" })}</div></aside>
      </div>
      <section class="panel recent-panel">${recentMarkup(records, context.analyses || [])}</section>
    </section>`;
  }

  window.IssueGatePages = window.IssueGatePages || {};
  window.IssueGatePages.workbench = Object.freeze({ title: "工作台", render, parseIssueUrl });
})();
