(() => {
  "use strict";

  const C = window.IssueGateComponents;
  const detailPage = window.IssueGatePages.detail;
  const demo = detailPage.frozenExample;
  const assetBase = "/assets";
  const statusLabels = {
    needs_info: "需要补充信息",
    ready_for_coding: "建议进入开发评估",
    duplicate_review: "需人工核对重复",
    docs_help: "优先查看文档",
    decline: "不建议受理",
  };
  const groupMeta = [
    { id: "issue", label: "问题描述", kind: "issue", asset: "evidence-issue.png", imageKind: "issue", description: "原始 Issue 内容" },
    { id: "comments", label: "评论讨论", kind: "discussion", asset: "evidence-comments.png", imageKind: "comments", description: "Issue 评论与补充讨论" },
    { id: "code", label: "相关源码", kind: "code", asset: "evidence-source.png", imageKind: "source", description: "相关文件与代码线索" },
    { id: "docs", label: "项目文档", kind: "document", asset: "evidence-docs.png", imageKind: "docs", description: "项目文档与贡献规范" },
  ];

  const safeUrl = (value) => {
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
  const titleOf = (record) => issueOf(record).title || "未返回标题";
  const routeLabel = (route) => statusLabels[route] || (route ? `状态待确认（${route}）` : "状态待确认");
  const routeTone = (route) => route === "ready_for_coding" ? "success" : route === "decline" ? "danger" : route ? "warning" : "neutral";
  const sourceLabel = (record) => record?.isImported ? "本机导入" : record?.isFrozen ? "内置示例" : "我的分析";
  const recordTime = (record) => record?.analysis_time || record?.analyzed_at || record?.created_at || record?.createdAt || record?.timestamp || "";
  const formatTime = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(date);
  };
  const noteFor = (context, id) => context.storeState?.notes?.[`analysis:${id}`] || "";
  const missingConclusion = "这条记录未保存简要结论，可打开完整报告查看。";
  const summaryOf = (record) => record?.summary || record?.decision?.summary || "";
  const recommendationOf = (record) => record?.recommendation || record?.suggestion || record?.advice || record?.decision?.recommendation || record?.finalGate || "";
  const reasonOf = (record) => record?.reason || record?.rationale || record?.decision?.reason || "";
  const nextOf = (record) => record?.next_action || record?.nextStep || record?.decision?.next_action || "";
  const evidenceGroupsOf = (record) => {
    const groups = Array.isArray(record?.evidenceGroups) ? record.evidenceGroups : detailPage.displayEvidenceGroups(record);
    const byId = new Map(groups.map((group) => [String(group.id || group.kind || "").toLowerCase(), group]));
    return groupMeta.map((meta) => {
      const raw = byId.get(meta.id) || byId.get(meta.kind) || groups.find((group) => String(group.label || "").includes(meta.label.slice(0, 2)));
      return { ...meta, items: Array.isArray(raw?.items) ? raw.items : [] };
    });
  };
  const asset = (meta) => `<span class="history-evidence-icon"><img class="history-evidence-image" data-kind="${C.esc(meta.imageKind)}" src="${assetBase}/${C.esc(meta.asset)}" alt="" aria-hidden="true"></span>`;
  const sourceBadge = (record) => C.badge(sourceLabel(record), record?.isFrozen ? "warning" : record?.isImported ? "neutral" : "success");

  function render(context = {}) {
    const isExample = (context.historySource || "real") === "example";
    const imported = (context.importedSnapshots || []).map((item) => ({ ...item.snapshot, analysis_id: item.localId, source: "local-import", importedFilename: item.filename, isImported: true }));
    const records = isExample ? [demo] : [...(context.analyses || []), ...imported];
    const query = String(context.historyQuery || "").trim().toLowerCase();
    const filter = context.historyFilter || "all";
    const matches = (record) => {
      const issue = issueOf(record);
      const note = noteFor(context, record.analysis_id);
      const haystack = [repoOf(record), issue.title, issue.url, note, record.summary, record.conclusion].filter(Boolean).join(" ").toLowerCase();
      const favorite = context.storeState?.favorites?.includes(record.analysis_id);
      const route = record.route || "";
      const review = ["needs_info", "duplicate_review"].includes(route);
      return haystack.includes(query) && (filter === "all" || (filter === "favorite" && favorite) || (filter === "review" && review) || filter === route);
    };
    const filtered = records.filter(matches);
    const activeId = context.storeState?.activeId;
    const activeSummary = filtered.find((record) => record.analysis_id === activeId) || filtered[0] || null;
    const active = context.activeRecord?.analysis_id === activeSummary?.analysis_id ? { ...activeSummary, ...context.activeRecord } : activeSummary;
    const selected = new Set(context.storeState?.selectedIds || []);
    const expanded = context.historyExpandedGroups || {};
    const statusOptions = [...new Set(records.map((record) => record.route).filter(Boolean))];
    const rows = filtered.map((record) => {
      const id = record.analysis_id || "";
      const isCurrent = active?.analysis_id === id;
      const favorite = context.storeState?.favorites?.includes(id);
      const summary = summaryOf(record) || missingConclusion;
      const time = formatTime(recordTime(record));
      return `<article class="history-record-item${isCurrent ? " is-current" : ""}">
        <label class="history-selection"><input type="checkbox" data-action="toggle-selection" data-record-id="${C.esc(id)}"${selected.has(id) ? " checked" : ""}${record.isFrozen ? " disabled" : ""}><span class="sr-only">选择 ${C.esc(titleOf(record))}</span></label>
        <button class="history-record-main" type="button" data-action="view-record" data-record-id="${C.esc(id)}" aria-current="${isCurrent ? "true" : "false"}">
          <span class="history-record-meta">${C.githubMark()}<span class="history-source-label">${C.esc(sourceLabel(record))}</span><span>${C.esc(repoOf(record))} · #${C.esc(issueOf(record).number || "—")}</span></span>
          <strong>${C.esc(titleOf(record))}</strong>
          <span class="history-record-status">${C.badge(routeLabel(record.route), routeTone(record.route))}</span>
          <span class="history-record-summary">${C.esc(summary)}</span>
          ${time ? `<time datetime="${C.esc(recordTime(record))}">${C.esc(time)}</time>` : ""}
        </button>
        <button class="history-favorite${favorite ? " is-favorite" : ""}" type="button" data-action="toggle-record-favorite" data-record-id="${C.esc(id)}" aria-label="${favorite ? "取消收藏" : "收藏"} ${C.esc(titleOf(record))}" aria-pressed="${favorite}">${favorite ? "★" : "☆"}</button>
      </article>`;
    }).join("");
    const failed = Boolean(context.recordError) && !isExample;
    const listEmpty = filtered.length ? rows : failed ? `<div class="history-empty-state"><h3>分析记录读取失败</h3><p>${C.esc(context.recordError)} 请重试。</p>${C.button("重试", "retry-history", { kind: "primary" })}</div>` : `<div class="history-empty-state"><h3>${query || filter !== "all" ? "没有找到匹配的记录" : "还没有分析记录"}</h3><p>${query || filter !== "all" ? "请调整搜索词或清除筛选后重试。" : "在工作台完成第一次分析后，结果会保存在这里。"}</p>${!query && filter === "all" ? `${C.button("去分析", "navigate", { data: { route: "workbench" }, kind: "primary" })}${C.button("查看内置示例", "history-source-example")}` : C.button("清除筛选", "clear-history-filters")}</div>`;
    const activeMarkup = active ? renderDetail(active, context, expanded) : `<section class="history-detail-card history-detail-empty"><h2>${failed ? "分析记录读取失败" : filtered.length ? "选择一条记录" : "暂未选择记录"}</h2><p>${failed ? C.esc(context.recordError) : "选择一条记录，查看当时的结论与依据。"}</p></section>`;
    return `<section class="page-view history-page ig-records-page">
      <header class="history-page-header"><div><p class="breadcrumb">工作区 <span aria-hidden="true">/</span> 分析记录</p><h1>分析记录</h1><p class="page-description">回看之前的分析结论，查阅判断依据，并添加自己的备注。</p></div><div class="history-header-actions">${C.button("导入记录", "choose-import-file")}${C.button("新建分析", "navigate", { data: { route: "workbench" }, kind: "primary" })}<input class="visually-hidden" type="file" accept="application/json,.json" data-field="import-file"></div></header>
      <div class="history-filter-bar"><label class="history-search"><span aria-hidden="true">⌕</span><input type="search" data-field="history-query" value="${C.esc(context.historyQuery || "")}" placeholder="搜索仓库、问题标题或备注" aria-label="搜索仓库、问题标题或备注"></label><label><span class="sr-only">来源</span><select data-field="history-source"><option value="real"${!isExample ? " selected" : ""}>我的分析</option><option value="example"${isExample ? " selected" : ""}>内置示例</option></select></label><label><span class="sr-only">状态</span><select data-field="history-filter"><option value="all"${filter === "all" ? " selected" : ""}>全部状态</option>${statusOptions.map((route) => `<option value="${C.esc(route)}"${filter === route ? " selected" : ""}>${C.esc(routeLabel(route))}</option>`).join("")}</select></label></div>
      <div class="history-layout"><aside class="history-list-column"><section class="history-list-card"><div class="history-list-heading"><h2>记录列表</h2><span>${filtered.length} 条</span></div><div class="history-record-list" aria-label="记录列表，可滚动">${listEmpty}</div></section></aside>${activeMarkup}</div>
    </section>`;
  }

  function renderDetail(record, context, expanded) {
    const issue = issueOf(record);
    const groups = evidenceGroupsOf(record);
    const total = groups.reduce((sum, group) => sum + group.items.length, 0);
    const note = context.historyNoteDraft !== undefined && context.historyNoteDraftId === record.analysis_id ? context.historyNoteDraft : noteFor(context, record.analysis_id);
    const issueUrl = safeUrl(issue.url);
    const route = record.route;
    const reason = reasonOf(record);
    const recommendation = recommendationOf(record);
    const next = nextOf(record);
    const details = groups.map((group) => {
      const open = expanded[group.id] === true;
      const body = group.items.length ? `<div class="history-evidence-items">${group.items.map((item) => {
        const url = safeUrl(item.url || item.source_url);
        return `<div class="history-evidence-item"><div><strong>${C.esc(item.title || item.path || item.id || "未命名资料")}</strong><small>${C.esc(item.excerpt || item.description || item.path || "当时保存的资料条目")}</small></div><span>${C.esc(item.id || "")}</span>${url ? `<a href="${C.esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="打开 ${C.esc(item.title || "资料来源")}">↗</a>` : ""}</div>`;
      }).join("")}</div>` : `<p class="history-missing-copy">当时未保存此项内容</p>`;
      return `<div class="history-evidence-group-wrap${open ? " is-open" : ""}"><button class="history-evidence-group" type="button" data-action="toggle-history-evidence" data-group-id="${C.esc(group.id)}" aria-expanded="${open}">${asset(group)}<span class="history-evidence-group-copy"><strong>${C.esc(group.label)}</strong><small>${C.esc(group.description)}</small></span><span class="history-evidence-count">${group.items.length} 条</span><span aria-hidden="true">⌄</span></button>${open ? body : ""}</div>`;
    }).join("");
    const reportAvailable = Boolean(record.isFrozen || record.report_available === true || record.report || record.report_html || record.reply_draft || record.conclusion);
    const missingText = missingConclusion;
    return `<section class="history-detail-card"><div class="history-detail-heading"><div><p class="eyebrow">分析结果</p><div class="history-detail-title-row">${sourceBadge(record)}${recordTime(record) ? `<span class="history-detail-time">历史记录 · 分析于 ${C.esc(formatTime(recordTime(record)))}</span>` : ""}</div><p class="history-repo-line">${C.githubMark()}${C.esc(repoOf(record))} · #${C.esc(issue.number || "—")}</p><h3 class="history-issue-title">${C.esc(titleOf(record))}</h3></div></div>
      <section class="history-conclusion"><div class="history-conclusion-status">${C.badge(routeLabel(route), routeTone(route))}</div>${record.conclusion ? `<p class="history-conclusion-copy">${C.esc(record.conclusion)}</p>` : ""}<dl><div><dt>当时的建议</dt><dd>${C.esc(recommendation || missingText)}</dd></div><div><dt>主要理由</dt><dd>${C.esc(reason || missingText)}</dd></div><div><dt>下一步</dt><dd>${C.esc(next || missingText)}</dd></div></dl></section>
      <div class="history-report-actions">${C.button("查看完整分析报告", "open-history-detail", { data: { recordId: record.analysis_id }, kind: "primary", disabled: !reportAvailable, title: reportAvailable ? "" : "原始分析报告暂不可用" })}${issueUrl ? `<a class="button button-secondary" href="${C.esc(issueUrl)}" target="_blank" rel="noopener noreferrer">打开 GitHub 原问题</a>` : `<span class="history-disabled-action" title="这条记录未保存有效的 GitHub Issue 链接">GitHub 原问题链接不可用</span>`}</div>
      <section class="history-detail-section"><div class="history-section-heading"><div><h2>这次判断参考了什么？</h2><p>共 ${total} 条</p></div></div><div class="history-evidence-grid">${details}</div></section>
      <section class="history-detail-section history-notes-section"><div class="history-section-heading"><div><h2>我的备注</h2><p>仅保存在本机，不修改原始报告。</p></div></div><textarea class="history-note-input" data-field="history-note" data-note-id="${C.esc(record.analysis_id)}" placeholder="记下你的判断、待补充的信息或后续处理进展…">${C.esc(note)}</textarea><div class="history-note-actions">${C.button("保存备注", "save-history-note", { kind: "primary", data: { recordId: record.analysis_id } })}${C.button("导出这条记录", "export-current-snapshot", { data: { recordId: record.analysis_id } })}</div></section>
      <p class="history-reminder">这里展示分析当时的结果；GitHub 后续更新需重新分析。</p>
    </section>`;
  }

  window.IssueGatePages = window.IssueGatePages || {};
  window.IssueGatePages.history = Object.freeze({ title: "分析记录", render });
})();
