(() => {
  "use strict";

  const C = window.IssueGateComponents;

  // The frozen record remains a real, inspectable example for the workbench.
  // The replay renderer never substitutes it for a saved API or imported record.
  const frozenExample = Object.freeze({
    analysis_id: "demo:pandas:50296",
    source: "frozen-example",
    isFrozen: true,
    issue: {
      owner: "pandas-dev", repo: "pandas", repository: "pandas-dev/pandas", number: 50296,
      title: "BUG: groupby sort issue when using rolling",
      url: "https://github.com/pandas-dev/pandas/issues/50296",
      labels: ["Bug"],
    },
    category: "bug",
    route: "needs_info",
    finalGate: "暂不放行",
    conclusion: "已找到相关讨论与源码线索，但实现范围、验证方式与验收条件仍未明确。",
    missing_information: ["实现范围与可执行步骤", "复现与验证方式", "预期行为与验收条件"],
    confidence: null,
    analysis_mode: "frozen-example",
    model_used: null,
    usage: null,
    evidenceGroups: [
      { id: "issue", label: "Issue", kind: "issue", items: [
        { id: "E01", title: "当前 Issue", description: "问题与讨论上下文", kind: "issue", excerpt: "BUG: groupby sort issue when using rolling" },
      ] },
      { id: "comments", label: "评论", kind: "discussion", items: [
        { id: "E02", title: "补充信息请求", description: "Issue comment", kind: "discussion", excerpt: "需要更多复现环境与预期行为信息。" },
        { id: "E03", title: "相关讨论", description: "Issue comment", kind: "discussion", excerpt: "讨论涉及 groupby 与 rolling 的排序表现。" },
        { id: "E04", title: "进一步的说明", description: "Issue comment", kind: "discussion", excerpt: "实现范围与预期结果仍需 Issue 作者确认。" },
      ] },
      { id: "code", label: "源码", kind: "code", items: [
        { id: "E05", title: "sorting.py", description: "相关排序逻辑，修改位置待确认", kind: "code", path: "sorting.py", favoriteId: "demo:evidence:E05" },
        { id: "E06", title: "groupby/ops.py", description: "受影响模块线索", kind: "code", path: "groupby/ops.py", favoriteId: "demo:evidence:E06" },
        { id: "E07", title: "其他相关源码", description: "关联实现线索，需人工复核", kind: "code" },
      ] },
      { id: "docs", label: "文档", kind: "document", items: [
        { id: "E08", title: "PR template", description: "贡献与验证规范", kind: "document", path: ".github/PULL_REQUEST_TEMPLATE.md", favoriteId: "demo:evidence:E08" },
        { id: "E09", title: "贡献与验证规范", description: "项目文档线索", kind: "document" },
      ] },
    ],
    gateItems: [
      ["找到相关代码", "相关源码已检索，仍需确认修改方案。", true],
      ["定位受影响代码", "尚未验证具体文件与代码位置。", false],
      ["有明确实现步骤", "需要补充可执行的修复方案。", false],
      ["知道如何测试", "需要提供复现步骤与验证方法。", false],
      ["有验收标准", "需要说明预期行为与通过条件。", false],
    ],
    reply_draft: "感谢你提交这个 Issue。我们已查看相关讨论和代码线索，但目前还缺少一些关键信息，包括具体复现步骤、预期行为、实现范围以及验证标准。\n\n如果你能补充这些信息，我们会继续评估并确认合适的处理方式。\n\n谢谢！",
  });

  const own = (value, key) => Boolean(value && Object.prototype.hasOwnProperty.call(value, key));
  const asText = (value, fallback = "") => value === null || value === undefined ? fallback : String(value);
  const safeExternalUrl = (value) => {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" ? url.href : "";
    } catch { return ""; }
  };
  const issueOf = (record = {}) => record.issue && typeof record.issue === "object" ? record.issue : {
    url: record.issue_url || record.url || "", repository: record.repository || "", number: record.issue_number || record.number || "", title: record.title || "",
  };
  const repoOf = (record) => {
    const issue = issueOf(record);
    return issue.repository || [issue.owner, issue.repo].filter(Boolean).join("/") || "未知仓库";
  };
  const titleOf = (record) => issueOf(record).title || "未返回 Issue 标题";
  const routeLabel = (route) => ({
    needs_info: "需要补充信息", ready_for_coding: "建议进入开发评估", duplicate_review: "需人工核对重复",
    docs_help: "优先查看文档", decline: "不建议受理",
  }[route] || route || "未返回判断");
  const routeTechnicalLabel = (route) => ({
    needs_info: "needs_info", ready_for_coding: "ready_for_coding", duplicate_review: "duplicate_review",
    docs_help: "docs_help", decline: "decline",
  }[route] || route || "未返回");
  const routeTone = (route) => route === "ready_for_coding" ? "success" : route === "decline" ? "danger" : route ? "warning" : "neutral";
  const sourceLabel = (record) => record?.isFrozen || record?.source === "frozen-example" ? "内置示例" : record?.isImported || record?.source === "local-import" ? "本机导入" : "本机记录";
  const sourceTone = (record) => record?.isFrozen ? "warning" : "neutral";

  const kindFor = (item = {}, group = {}) => {
    const kind = String(item.kind || group.kind || group.id || "").toLowerCase();
    if (["issue", "current_issue", "problem"].includes(kind)) return "issue";
    if (["code", "source", "repository_code"].includes(kind)) return "source";
    if (["discussion", "comment", "comments"].includes(kind)) return "discussion";
    return "document";
  };
  const typeLabel = (type) => ({ issue: "Issue", source: "源码", discussion: "评论", document: "文档" }[type] || "资料");
  const itemId = (item, group, index) => asText(item.id || item.evidence_id || item.stable_id || item.path || item.url || `${group.id || "evidence"}-${index + 1}`);
  const normalizeItem = (item, group, index) => ({
    ...item,
    id: itemId(item, group, index),
    kind: item.kind || group.kind || group.id || "document",
    title: item.title || item.path || item.name || item.id || "未命名资料",
    description: item.description || item.path || item.repository || item.source || item.kind || "保存的资料条目",
  });

  const displayEvidenceGroups = (record) => {
    const rawGroups = Array.isArray(record?.evidenceGroups) ? record.evidenceGroups : null;
    if (rawGroups) return rawGroups.map((group) => ({ ...group, items: (Array.isArray(group.items) ? group.items : []).map((item, index) => normalizeItem(item, group, index)) }));
    const labels = { current_issue: "Issue", issue: "Issue", discussion: "评论", comment: "评论", comments: "评论", code: "源码", source: "源码", document: "文档", repository: "文档" };
    const order = ["Issue", "评论", "源码", "文档"];
    const groups = new Map(order.map((label) => [label, []]));
    for (const [index, item] of (Array.isArray(record?.evidence) ? record.evidence : []).entries()) {
      const label = labels[item.kind] || "文档";
      const group = { id: label, label, kind: item.kind || label, items: groups.get(label) };
      groups.get(label).push(normalizeItem(item, group, index));
    }
    return order.map((label) => ({ id: label, label, kind: label, items: groups.get(label) })).filter((group) => group.items.length);
  };
  const allEvidence = (record) => displayEvidenceGroups(record).flatMap((group) => group.items);
  const favoriteKey = (record, item) => item.favoriteId || `${record.isFrozen ? "demo" : record.analysis_id}:evidence:${item.id}`;

  const pathOf = (item) => asText(item.path || item.file_path || item.source_path || item.repository_path || "");
  const sourceContentOf = (item) => {
    for (const key of ["content", "source_content", "raw_content", "body", "text"]) {
      if (typeof item?.[key] === "string" && item[key].trim()) return item[key];
    }
    return "";
  };
  const evidenceType = (item) => kindFor(item, { kind: item.kind });
  const evidenceAsset = (item) => evidenceType(item) === "source" ? "/assets/evidence-source.png" : evidenceType(item) === "document" ? "/assets/evidence-docs.png" : "/assets/evidence-issue.png";
  const evidenceFilterMatches = (item, filter) => filter === "all" || (filter === "issue" && ["issue", "discussion"].includes(evidenceType(item))) || (filter === "source" && evidenceType(item) === "source") || (filter === "other" && evidenceType(item) === "document");

  const statusFromValue = (value) => {
    if (value === true) return { key: "met", label: "已满足", tone: "success" };
    if (value === false) return { key: "pending", label: "待补充", tone: "warning" };
    if (typeof value === "string") {
      const normalized = value.toLowerCase();
      if (["true", "passed", "pass", "ready", "satisfied", "已满足", "通过"].includes(normalized)) return { key: "met", label: "已满足", tone: "success" };
      if (["false", "failed", "fail", "pending", "待补充", "不通过"].includes(normalized)) return { key: "pending", label: "待补充", tone: "warning" };
    }
    return { key: "missing", label: "未提供", tone: "neutral" };
  };
  const valueFromCheck = (item) => {
    if (Array.isArray(item)) return item.length > 2 ? item[2] : undefined;
    if (!item || typeof item !== "object") return undefined;
    for (const key of ["value", "status", "state", "ready", "passed", "satisfied", "ok"]) if (own(item, key)) return item[key];
    return undefined;
  };
  const reasonFromCheck = (item) => Array.isArray(item) ? item[1] : item?.reason || item?.details || item?.message || "";
  const titleFromCheck = (item) => Array.isArray(item) ? item[0] : item?.title || item?.name || item?.label || "检查项";
  const hasList = (value) => Array.isArray(value) ? value.length > 0 : typeof value === "string" ? value.trim().length > 0 : Boolean(value);
  const listValue = (...values) => {
    const provided = values.filter((value) => value !== undefined && value !== null);
    return provided.length ? provided.some(hasList) : undefined;
  };
  const gateItemsFor = (record) => {
    const explicit = Array.isArray(record?.gateItems) ? record.gateItems : Array.isArray(record?.gate_items) ? record.gate_items : Array.isArray(record?.development_checks) ? record.development_checks : null;
    if (explicit) return explicit.map((item) => {
      const status = statusFromValue(valueFromCheck(item));
      return { title: titleFromCheck(item), reason: reasonFromCheck(item) || (status.key === "missing" ? "这条记录未提供检查结果。" : "这条记录保存了检查结果。"), ...status };
    });
    const plan = record?.maintenance_plan || {};
    const packet = record?.coding_packet || {};
    const evidence = allEvidence(record);
    const evidenceKnown = Array.isArray(record?.evidence) || Array.isArray(record?.evidenceGroups);
    const derived = [
      ["找到相关代码", evidenceKnown ? evidence.some((item) => evidenceType(item) === "source") : undefined, "检索到源码线索；修改方案仍需人工确认。", "这条记录没有源码证据。"],
      ["定位受影响代码", listValue(plan.affected_code), "快照包含具体代码位置，仍需开发者复核。", "快照未返回已验证的受影响代码位置。"],
      ["有明确实现步骤", listValue(plan.implementation_steps), "快照保存了实现步骤。", "快照未返回实现步骤。"],
      ["知道如何测试", listValue(plan.test_plan, packet.reproduction_steps), "快照包含测试或复现信息。", "快照未返回可复核的测试步骤。"],
      ["有验收标准", listValue(plan.acceptance_criteria, packet.acceptance_criteria), "快照包含验收条件。", "快照未返回验收条件。"],
    ];
    return derived.map(([title, present, positive, missing]) => ({ title, reason: present === true ? positive : present === false ? missing : "这条记录未提供该检查结果。", ...statusFromValue(present) }));
  };

  const finalGateValue = (record) => {
    const candidates = [record?.finalGate, record?.final_gate, record?.gate_result, record?.admission, record?.admission_status];
    const value = candidates.find((candidate) => candidate !== undefined && candidate !== null && candidate !== "");
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? "准入" : "不准入";
    if (typeof value === "object") return value.label || value.status || value.value || null;
    return String(value);
  };
  const finalGateTone = (value) => value === null ? "neutral" : /不|拒|fail|block/i.test(String(value)) ? "warning" : "success";
  const finalGateDescription = (value) => value === null ? "这条记录未包含最终开发准入结果。缺少结果，不代表检查通过或不通过。" : "这是保存报告中的最终准入字段，与模型建议分开记录。";

  const recordSummary = (record) => record?.conclusion || record?.summary || record?.decision?.summary || record?.reason || record?.next_action || "这条记录未保存简要结论。";
  const missingItems = (record) => {
    const values = [
      ...(Array.isArray(record?.missing_information) ? record.missing_information : []),
      ...(Array.isArray(record?.decision?.missing_information) ? record.decision.missing_information : []),
      ...(Array.isArray(record?.next_steps) ? record.next_steps : []),
    ].filter(Boolean).map(String);
    return [...new Set(values)].slice(0, 8);
  };
  const draftFor = (context, state, id, record) => {
    if (context.replyDraftBuffers && own(context.replyDraftBuffers, id)) return asText(context.replyDraftBuffers[id]);
    if (context.replyDraftId === id && context.replyBuffer !== undefined) return asText(context.replyBuffer);
    if (own(state?.replyDrafts, id)) return asText(state.replyDrafts[id]);
    return asText(record?.reply_draft);
  };
  const noteFor = (context, state, id) => {
    if (context.analysisNoteDrafts && own(context.analysisNoteDrafts, id)) return asText(context.analysisNoteDrafts[id]);
    if (context.analysisNoteDraftId === id && context.analysisNoteDraft !== undefined) return asText(context.analysisNoteDraft);
    return asText(state?.notes?.[`analysis:${id}`]);
  };

  const asset = (path, className = "") => `<img class="${C.esc(className)}" src="${C.esc(path)}" alt="" aria-hidden="true">`;
  const link = (url, label, className = "") => safeExternalUrl(url) ? `<a class="${C.esc(className)}" href="${C.esc(safeExternalUrl(url))}" target="_blank" rel="noopener noreferrer">${C.esc(label)}</a>` : "";
  const actionButton = (label, action, options = {}) => C.button(label, action, options);

  function renderHeader(record, context, state, id, issue, repo, title, items, issueUrl) {
    const frozen = Boolean(record.isFrozen || record.source === "frozen-example");
    const saved = Array.isArray(state?.favorites) && state.favorites.includes(id);
    const origin = context.detailOrigin === "history" ? "分析记录" : context.detailOrigin === "favorites" ? "收藏夹" : "示例回放";
    const expanded = context.detailTitleExpanded === true;
    const titlePreview = title.length > 150 && !expanded ? `${title.slice(0, 150).trimEnd()}…` : title;
    const view = context.detailView || "overview";
    const tabs = [
      ["overview", "结论概览"], ["evidence", `证据与依据 ${items.length}`], ["followup", "后续处理"],
    ].map(([key, label]) => `<button type="button" role="tab" class="replay-tab${view === key ? " is-active" : ""}" data-action="detail-main-tab" data-tab="${key}" aria-selected="${view === key}">${C.esc(label)}</button>`).join("");
    return `<header class="replay-header">
      <div class="replay-heading-row"><div class="replay-heading"><p class="breadcrumb">${C.esc(origin)} <span aria-hidden="true">/</span> 判断详情</p><div class="replay-title-lockup">${asset("/assets/replay-hero.png", "replay-hero-art")}<div><p class="replay-kicker">保存结果回看</p><h1>示例回放</h1><p class="replay-purpose">回看一次分析，了解结论从何而来。</p></div></div></div><div class="replay-readonly"><span class="replay-lock" aria-hidden="true">◌</span><strong>只读回看</strong><span>原始结论不变；备注和本机草稿可编辑</span></div></div>
      <section class="replay-identity-card" aria-label="报告身份">
        <div class="replay-identity-main"><div class="replay-repo-line">${C.githubMark()}<span>${C.esc(repo)}</span><span aria-hidden="true">·</span><span>Issue #${C.esc(issue.number || "—")}</span>${C.badge(sourceLabel(record), sourceTone(record))}</div><h2>${C.esc(titlePreview)}</h2>${title.length > 150 ? actionButton(expanded ? "收起完整标题" : "展开完整标题", "toggle-detail-title", { className: "replay-text-action" }) : ""}<p class="replay-identity-meta"><span>来源：${C.esc(sourceLabel(record))}</span>${record.category ? `<span>类别：${C.esc(record.category)}</span>` : ""}${record.analysis_mode ? `<span>分析模式：${C.esc(record.analysis_mode)}</span>` : ""}</p></div>
        <div class="replay-actions">${actionButton(saved ? "★ 已收藏" : "☆ 收藏", "toggle-record-favorite", { data: { recordId: id }, className: saved ? "is-selected" : "" })}${actionButton("导出记录", "export-current-snapshot", { data: { recordId: id } })}${issueUrl ? link(issueUrl, "打开原始 Issue", "button button-secondary") : ""}<details class="replay-more"><summary>更多</summary><div>${actionButton("保存快照", "save-current-snapshot", { data: { recordId: id }, disabled: frozen })}</div></details></div>
      </section>
      <nav class="replay-tabs" role="tablist" aria-label="报告视图">${tabs}</nav>
    </header>`;
  }

  function renderOverview(record, context, state, id, issue, repo, title, items) {
    const [label, tone] = C.statusForRoute(record.route);
    const finalGate = finalGateValue(record);
    const groups = displayEvidenceGroups(record);
    const issueCount = items.filter((item) => ["issue", "discussion"].includes(evidenceType(item))).length;
    const sourceCount = items.filter((item) => evidenceType(item) === "source").length;
    const otherCount = items.filter((item) => evidenceType(item) === "document").length;
    const missing = missingItems(record);
    const suggestions = missing.length ? missing : [record.next_action || "这条记录未保存待核对清单。"];
    const summary = recordSummary(record);
    return `<section class="replay-view replay-overview" data-view="overview" role="tabpanel">
      <div class="replay-overview-grid replay-overview-primary"><article class="replay-card replay-recommendation-card"><div class="replay-card-heading"><div class="replay-heading-icon">${asset("/assets/reasoning-evidence.png", "replay-card-art")}</div><div><p class="eyebrow">MODEL RECOMMENDATION</p><h2>模型建议</h2></div>${C.badge(routeTechnicalLabel(record.route), tone)}</div><div class="replay-status-line"><strong>${C.esc(label)}</strong></div><p class="replay-card-copy replay-clamp-copy">${C.esc(summary)}</p><button type="button" class="replay-inline-link" data-action="detail-main-tab" data-tab="evidence">查看判断依据 <span aria-hidden="true">→</span></button></article>
        <article class="replay-card replay-gate-summary"><div class="replay-card-heading"><div class="replay-heading-icon">${asset("/assets/review-checklist.png", "replay-card-art")}</div><div><p class="eyebrow">DEVELOPMENT GATE</p><h2>开发准入</h2></div>${C.badge(finalGate === null ? "未返回" : finalGate, finalGateTone(finalGate))}</div><strong class="replay-gate-value">${C.esc(finalGate === null ? "未返回" : finalGate)}</strong><p class="replay-card-copy">${C.esc(finalGateDescription(finalGate))}</p><button type="button" class="replay-inline-link" data-action="detail-main-tab" data-tab="followup">查看开发检查 <span aria-hidden="true">→</span></button></article></div>
      <div class="replay-overview-grid replay-overview-secondary"><article class="replay-card replay-evidence-summary"><div class="replay-card-heading"><div><p class="eyebrow">SAVED MATERIALS</p><h2>本次保存的资料</h2></div><span class="replay-card-count">${items.length}</span></div><p class="replay-card-copy">按保存时的资料类型统计，查看不会重新检索。</p><div class="replay-material-stats"><button type="button" data-action="detail-evidence-filter" data-filter="issue"><strong>${issueCount}</strong><span>Issue 与讨论</span></button><button type="button" data-action="detail-evidence-filter" data-filter="source"><strong>${sourceCount}</strong><span>源码</span></button>${otherCount ? `<button type="button" data-action="detail-evidence-filter" data-filter="other"><strong>${otherCount}</strong><span>其他资料</span></button>` : ""}</div><div class="replay-source-group-hint">${groups.map((group) => `${C.esc(group.label)} ${group.items.length}`).join(" · ")}</div></article>
        <article class="replay-card replay-check-summary"><div class="replay-card-heading"><div><p class="eyebrow">NEXT REVIEW</p><h2>建议先核对什么</h2></div><span class="replay-card-count">${suggestions.length}</span></div><ul class="replay-suggestion-list">${suggestions.slice(0, 4).map((item) => `<li><span aria-hidden="true">•</span><span>${C.esc(item)}</span></li>`).join("")}</ul>${suggestions.length > 4 ? `<button type="button" class="replay-inline-link" data-action="detail-main-tab" data-tab="evidence">查看完整依据 <span aria-hidden="true">→</span></button>` : ""}</article></div>
      <section class="replay-card replay-overview-note"><div><strong>准备开始复核？</strong><p>在后续处理中记录本机判断，不会修改原始分析结果。</p></div>${actionButton("添加复核备注", "focus-detail-note", { kind: "primary" })}</section>
    </section>`;
  }

  function renderEvidence(record, context, state, id, issue, repo, items) {
    const query = asText(context.evidenceQuery).trim().toLowerCase();
    const filter = context.evidenceType || "all";
    const groups = displayEvidenceGroups(record);
    const matchingGroups = groups.map((group) => ({ ...group, items: group.items.filter((item) => evidenceFilterMatches(item, filter) && (!query || [item.id, item.title, item.description, item.path, item.repository].filter(Boolean).join(" ").toLowerCase().includes(query))) })).filter((group) => group.items.length);
    const visible = matchingGroups.flatMap((group) => group.items);
    const selectedId = asText(context.selectedEvidenceId || "");
    const selected = visible.find((item) => item.id === selectedId) || (selectedId && !visible.length ? null : visible[0]);
    const detailTab = context.detailTab || "judgment";
    const selectedType = selected ? evidenceType(selected) : "document";
    const selectedPath = pathOf(selected);
    const selectedContent = sourceContentOf(selected);
    const selectedUrl = safeExternalUrl(selected?.url || selected?.source_url || selected?.html_url);
    const favoriteId = selected ? favoriteKey(record, selected) : "";
    const isFavorite = Boolean(favoriteId && state?.favorites?.includes(favoriteId));
    const evidenceRows = matchingGroups.map((group) => `<section class="replay-evidence-group"><div class="replay-evidence-group-heading"><h3>${C.esc(group.label)}</h3><span>${group.items.length}</span></div>${group.items.map((item) => {
      const active = selected?.id === item.id;
      const key = favoriteKey(record, item);
      const itemFavorite = state?.favorites?.includes(key);
      return `<article class="replay-evidence-row${active ? " is-current" : ""}"><button class="replay-evidence-select" type="button" data-action="select-evidence" data-evidence-id="${C.esc(item.id)}" aria-current="${active}"><span class="replay-evidence-art">${asset(evidenceAsset(item), "replay-evidence-icon")}</span><span class="replay-evidence-copy"><strong>${C.esc(item.title)}</strong><small>${C.esc(item.description || pathOf(item) || "保存的资料条目")}</small></span></button><button class="icon-button replay-evidence-favorite${itemFavorite ? " is-favorite" : ""}" type="button" data-action="toggle-evidence-favorite" data-favorite-id="${C.esc(key)}" aria-label="${itemFavorite ? "取消收藏" : "收藏"} ${C.esc(item.title)}" aria-pressed="${itemFavorite}">${itemFavorite ? "★" : "☆"}</button></article>`;
    }).join("")}</section>`).join("");
    const detailMarkup = !selected ? `<div class="replay-detail-empty"><h3>${visible.length ? "选择一条资料" : "没有找到匹配的资料"}</h3><p>${visible.length ? "选择左侧一条资料，查看保存的内容与依据。" : "没有找到匹配的资料。试试文件名、路径或 Issue 编号。"}</p></div>` : detailTab === "source" ? `<div class="replay-source-panel"><div class="replay-detail-title-row"><div><p class="eyebrow">SAVED SOURCE</p><h3>${C.esc(selected.title)}</h3></div>${C.badge(typeLabel(selectedType), "neutral")}</div>${selectedContent ? `<pre class="replay-code-block"><code>${C.esc(selectedContent)}</code></pre>` : `<div class="replay-missing-state"><strong>这条记录未保存来源正文。</strong><p>此处不会拉取最新源码或评论来冒充保存时的内容。</p></div>`}${selectedUrl ? link(selectedUrl, "打开保存的来源", "replay-source-link") : ""}</div>` : detailTab === "info" ? `<div class="replay-info-panel"><div class="replay-detail-title-row"><div><p class="eyebrow">EVIDENCE METADATA</p><h3>${C.esc(selected.title)}</h3></div>${actionButton(isFavorite ? "★ 已收藏资料" : "☆ 收藏资料", "toggle-evidence-favorite", { data: { favoriteId }, className: isFavorite ? "is-selected" : "" })}</div><dl class="replay-info-list"><dt>类型</dt><dd>${C.esc(typeLabel(selectedType))}</dd><dt>仓库</dt><dd>${C.esc(selected.repository || repo)}</dd>${selectedPath ? `<dt>完整路径</dt><dd><div class="replay-copy-row"><code>${C.esc(selectedPath)}</code>${actionButton("复制路径", "copy-evidence-path", { data: { path: selectedPath } })}</div></dd>` : ""}<dt>稳定标识</dt><dd><code>${C.esc(selected.id)}</code></dd>${selected.commit_sha || selected.version ? `<dt>版本</dt><dd><code>${C.esc(selected.commit_sha || selected.version)}</code></dd>` : ""}<dt>来源</dt><dd>${selectedUrl ? link(selectedUrl, "保存的来源链接") : "未提供"}</dd></dl></div>` : `<div class="replay-judgement-panel"><div class="replay-detail-title-row"><div><p class="eyebrow">REASONING</p><h3>${C.esc(selected.title)}</h3></div>${C.badge("本报告的判断说明", "neutral")}</div><div class="replay-judgement-block"><strong>找到的线索</strong><p>${C.esc(selected.reasoning || selected.analysis || selected.description || recordSummary(record))}</p></div><div class="replay-judgement-block replay-judgement-muted"><strong>仍无法确认</strong><p>${C.esc((record.missing_information || []).join("；") || "源码检索提供线索，不等于已经执行代码验证或确认修改位置。")}</p></div><div class="replay-citation-list">${visible.filter((item) => evidenceType(item) === "source").slice(0, 5).map((item) => `<button type="button" data-action="select-evidence" data-evidence-id="${C.esc(item.id)}">${C.esc(item.id)} · ${C.esc(item.title)}</button>`).join("") || `<span>当前筛选中没有可用的源码引用。</span>`}</div></div>`;
    return `<section class="replay-view replay-evidence-view" data-view="evidence" role="tabpanel"><div class="replay-evidence-layout"><aside class="replay-card replay-evidence-sidebar"><div class="replay-card-heading"><div><p class="eyebrow">EVIDENCE SOURCES</p><h2>证据与依据</h2></div><span class="replay-card-count">${items.length}</span></div><label class="replay-search"><span class="sr-only">搜索证据</span><span aria-hidden="true">⌕</span><input type="search" data-field="evidence-search" value="${C.esc(context.evidenceQuery || "")}" placeholder="搜索标题或路径" aria-label="搜索标题或路径"></label><div class="replay-filter-row" role="toolbar" aria-label="证据类型筛选">${[["all", "全部", items.length], ["issue", "Issue 与讨论", items.filter((item) => ["issue", "discussion"].includes(evidenceType(item))).length], ["source", "源码", items.filter((item) => evidenceType(item) === "source").length], ["other", "其他", items.filter((item) => evidenceType(item) === "document").length]].map(([key, label, count]) => `<button type="button" class="replay-filter${filter === key ? " is-active" : ""}" data-action="detail-evidence-filter" data-filter="${key}" aria-pressed="${filter === key}">${C.esc(label)} <span>${count}</span></button>`).join("")}</div><div class="replay-evidence-list">${evidenceRows || `<div class="replay-list-empty">没有找到匹配的资料。试试文件名、路径或 Issue 编号。</div>`}</div></aside><section class="replay-card replay-evidence-detail"><div class="replay-detail-toolbar">${selected ? `<div class="replay-selected-label">${asset(evidenceAsset(selected), "replay-selected-art")}<span>当前资料：${C.esc(selected.id)}</span></div>` : `<span class="replay-selected-label">未选择资料</span>`}<div class="replay-detail-actions">${selected && selectedPath ? actionButton("复制路径", "copy-evidence-path", { data: { path: selectedPath } }) : ""}${selected && selectedUrl ? link(selectedUrl, "打开来源", "button button-secondary") : ""}</div></div><div class="segmented-control replay-detail-tabs" role="tablist" aria-label="证据详情"><button type="button" role="tab" data-action="detail-tab" data-tab="judgment" aria-selected="${detailTab === "judgment"}">判断说明</button><button type="button" role="tab" data-action="detail-tab" data-tab="source" aria-selected="${detailTab === "source"}">来源内容</button><button type="button" role="tab" data-action="detail-tab" data-tab="info" aria-selected="${detailTab === "info"}">基本信息</button></div>${detailMarkup}</section></div><p class="replay-view-note">此处展示保存时的资料与判断，不代表已经执行代码验证。</p></section>`;
  }

  function renderFollowup(record, context, state, id, repo) {
    const checks = gateItemsFor(record);
    const finalGate = finalGateValue(record);
    const note = noteFor(context, state, id);
    const draft = draftFor(context, state, id, record);
    const original = asText(record.reply_draft);
    const hasSavedDraft = own(state?.replyDrafts, id) || typeof record.reply_draft === "string";
    const emptyDraftLabel = hasSavedDraft ? "本机回复草稿已清空。" : "这条记录未保存回复草稿。";
    const editing = context.replyMode === "edit" && (context.replyDraftId === id || !context.replyDraftId);
    const noteFeedback = context.analysisNoteFeedback?.[id] || "";
    const replyFeedback = context.replyDraftFeedback?.[id] || "";
    const replyFeedbackMarkup = replyFeedback ? `<span class="replay-feedback">${C.esc(replyFeedback)}</span>` : "";
    return `<section class="replay-view replay-followup-view" data-view="followup" role="tabpanel"><div class="replay-followup-layout"><div class="replay-followup-left"><section class="replay-card replay-checklist-card" id="detail-checklist" data-section="detail-checklist"><div class="replay-card-heading"><div class="replay-heading-icon">${asset("/assets/review-checklist.png", "replay-card-art")}</div><div><p class="eyebrow">DEVELOPMENT CHECK</p><h2>开发检查</h2></div><button type="button" class="replay-header-action" data-action="focus-checklist">定位检查</button></div><p class="replay-card-copy">检查项只显示这条记录实际保存的结果；最终准入与模型建议分别保留。</p><div class="replay-followup-gate"><span>最终开发准入</span><strong>${C.esc(finalGate === null ? "未返回" : finalGate)}</strong><p>${C.esc(finalGateDescription(finalGate))}</p></div><ol class="replay-check-list">${checks.map((check, index) => `<li><span class="gate-number">${String(index + 1).padStart(2, "0")}</span><div><strong>${C.esc(check.title)}</strong><p>${C.esc(check.reason)}</p></div>${C.badge(check.label, check.tone)}</li>`).join("")}</ol><p class="replay-check-footnote">未提供表示保存报告没有该字段，不等同于未通过。</p></section><section class="replay-card replay-note-card"><div class="replay-card-heading"><div><p class="eyebrow">LOCAL REVIEW</p><h2>本机复核备注</h2></div></div><p class="replay-card-copy">记录你的复核判断，不修改原分析。</p><textarea id="analysis-note" data-field="analysis-note" placeholder="写下待核对的信息或后续处理进展…">${C.esc(note)}</textarea><div class="replay-note-actions">${actionButton("保存备注", "save-analysis-note", { kind: "primary" })}${noteFeedback ? `<span class="replay-feedback">${C.esc(noteFeedback)}</span>` : ""}</div></section></div><section class="replay-card replay-reply-card"><div class="replay-card-heading"><div class="replay-heading-icon">${asset("/assets/reply-draft.png", "replay-card-art")}</div><div><p class="eyebrow">LOCAL DRAFT</p><h2>回复草稿</h2></div>${C.badge(own(state?.replyDrafts, id) ? "本机草稿" : "保存的建议", "neutral")}</div><p class="replay-card-copy">修改仅保存为本机草稿，原始分析结果保持不变。</p>${editing ? `<textarea class="reply-editor replay-reply-editor" data-field="reply-draft" aria-label="编辑回复草稿" placeholder="这条记录未保存回复草稿，请写下本机草稿…">${C.esc(draft)}</textarea><div class="replay-reply-actions">${actionButton("保存草稿", "save-reply-draft", { kind: "primary" })}${actionButton("取消编辑", "cancel-reply-draft")}${replyFeedbackMarkup}</div>` : `<div class="reply-preview replay-reply-preview">${draft ? C.esc(draft) : emptyDraftLabel}</div><div class="replay-reply-actions">${actionButton("编辑草稿", "toggle-reply-mode")}${actionButton("复制回复", "copy-reply", { kind: "primary" })}${replyFeedbackMarkup}</div>`}${original && original !== draft ? `<details class="replay-original-draft"><summary>查看原始建议回复</summary><div>${C.esc(original)}</div></details>` : ""}<p class="replay-send-note">复制后由你自行发送，不会自动提交到 GitHub。</p></section></div></section>`;
  }

  function render(context = {}) {
    const record = context.record;
    if (!record) return `<section class="page-view detail-page ig-replay">${C.emptyState("04", "evidence-empty", "还没有可查看的快照", "分析完成后，判断详情会保存在本机。你也可以先回看冻结示例。", C.button("打开冻结示例", "open-frozen-example", { kind: "primary" }))}</section>`;
    const state = context.storeState || { favorites: [], notes: {}, replyDrafts: {} };
    const id = asText(record.analysis_id || record.id || "unknown");
    const issue = issueOf(record);
    const repo = repoOf(record);
    const title = titleOf(record);
    const issueUrl = safeExternalUrl(issue.url || record.issue_url);
    const groups = displayEvidenceGroups(record);
    const items = groups.flatMap((group) => group.items);
    const view = context.detailView || "overview";
    const body = view === "evidence" ? renderEvidence(record, context, state, id, issue, repo, items) : view === "followup" ? renderFollowup(record, context, state, id, repo) : renderOverview(record, context, state, id, issue, repo, title, items);
    return `<section class="page-view detail-page ig-replay" data-record-id="${C.esc(id)}">${renderHeader(record, context, state, id, issue, repo, title, items, issueUrl)}${body}</section>`;
  }

  window.IssueGatePages = window.IssueGatePages || {};
  window.IssueGatePages.detail = Object.freeze({ title: "示例回放与判断详情", frozenExample, render, allEvidence, displayEvidenceGroups, favoriteKey });
})();
