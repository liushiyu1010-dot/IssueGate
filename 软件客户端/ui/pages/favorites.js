(() => {
  "use strict";

  const C = window.IssueGateComponents;
  const detailPage = window.IssueGatePages.detail;
  const demo = detailPage.frozenExample;
  const fallbackSummary = "这条收藏暂无内容摘要，可查看关联分析了解上下文。";
  const statusLabels = {
    needs_info: "需要补充信息",
    ready_for_coding: "建议进入开发评估",
    duplicate_review: "需人工核对重复",
    docs_help: "优先查看文档",
    decline: "不建议受理",
  };
  const typeMeta = {
    case: { label: "问题案例", asset: "favorite-issue.png" },
    code: { label: "相关源码", asset: "favorite-source.png" },
    docs: { label: "项目文档", asset: "favorite-document.png" },
    other: { label: "其他资料", asset: "" },
  };

  const safeUrl = (value) => {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" ? url.href : "";
    } catch { return ""; }
  };
  const issueOf = (record = {}) => record.issue && typeof record.issue === "object" ? record.issue : {
    url: record.issue_url || record.url || "",
    repository: record.repository || "",
    number: record.issue_number || record.number || "",
    title: record.title || "",
  };
  const repositoryOf = (record, issue = issueOf(record)) => issue.repository || [issue.owner, issue.repo].filter(Boolean).join("/") || "";
  const summaryOf = (record) => record.summary || record.conclusion || record.decision?.summary || record.analysis_summary || "";
  const sourceOf = (record) => record.isFrozen || record.source === "frozen-example" ? "demo" : record.isImported || record.source === "local-import" ? "import" : "analysis";
  const sourceLabel = (source) => source === "demo" ? "内置示例" : source === "import" ? "导入快照" : "我的分析";
  const statusLabel = (route) => statusLabels[route] || (route ? `状态待确认（${route}）` : "状态待确认");
  const noteKey = (id) => String(id || "").includes(":evidence:") ? String(id) : `analysis:${id || ""}`;
  const groupIcon = (id) => id === "review" ? "group-review.png" : "group-folder.png";
  function groupOverflowDirection({ scrollWidth = 0, clientWidth = 0, scrollLeft = 0 } = {}) {
    const maxScrollLeft = scrollWidth - clientWidth;
    if (maxScrollLeft <= 1) return "";
    return scrollLeft < maxScrollLeft - 1 ? "next" : "previous";
  }

  function normalizedRecords(context = {}) {
    const records = (context.analyses || []).map((summary) => {
      const detailed = context.recordCache?.[summary.analysis_id];
      return detailed && typeof detailed === "object" ? { ...summary, ...detailed } : summary;
    });
    records.push(...(context.importedSnapshots || []).map((item) => ({
      ...item.snapshot,
      analysis_id: item.localId,
      source: "local-import",
      importedFilename: item.filename,
      isImported: true,
    })));
    return records;
  }

  function itemsForRecord(record) {
    const id = record.analysis_id;
    if (!id) return [];
    const issue = issueOf(record);
    const repository = repositoryOf(record, issue);
    const issueTitle = issue.title || "";
    const issueNumber = issue.number ? String(issue.number) : "";
    const origin = sourceOf(record);
    const originName = sourceLabel(origin);
    const recordSummary = summaryOf(record);
    const reportUrl = safeUrl(issue.url || record.issue_url);
    const report = {
      id,
      recordId: id,
      title: issueTitle || "未返回 Issue 标题",
      description: recordSummary || fallbackSummary,
      summary: recordSummary,
      type: "case",
      kind: "问题案例",
      repository,
      issueNumber,
      issueTitle,
      route: record.route || "",
      routeLabel: statusLabel(record.route),
      origin,
      originName,
      path: "",
      pathLabel: "",
      sourceUrl: reportUrl,
      recordAvailable: true,
      record,
    };
    const evidence = detailPage.displayEvidenceGroups(record).flatMap((group) => (group.items || []).map((item) => {
      const kind = String(item.kind || group.kind || group.id || "").toLowerCase();
      const groupName = String(group.id || group.kind || group.label || "").toLowerCase();
      const type = /(^|[^a-z])(code|source|源码)([^a-z]|$)/.test(`${kind} ${groupName}`)
        ? "code"
        : /(^|[^a-z])(document|docs|repository|文档)([^a-z]|$)/.test(`${kind} ${groupName}`)
          ? "docs"
          : /(^|[^a-z])(issue|current_issue|case|问题)([^a-z]|$)/.test(`${kind} ${groupName}`)
            ? "case"
            : "other";
      const path = typeof item.path === "string" ? item.path : typeof item.file_path === "string" ? item.file_path : "";
      const filename = typeof item.filename === "string" ? item.filename : typeof item.file_name === "string" ? item.file_name : "";
      const storedTitle = item.title || path || filename || item.id || "未命名资料";
      const description = item.description || item.summary || item.excerpt || "";
      return {
        id: detailPage.favoriteKey(record, item),
        recordId: id,
        evidenceId: item.id || "",
        title: storedTitle,
        description: description || fallbackSummary,
        summary: description,
        type,
        kind: typeMeta[type].label,
        repository: repositoryOf(record, issue),
        issueNumber,
        issueTitle,
        route: record.route || "",
        routeLabel: statusLabel(record.route),
        origin,
        originName,
        path: path || filename,
        pathLabel: path ? (/[\\/]/.test(path) ? "文件路径" : "文件名") : filename ? "文件名" : "",
        sourceUrl: safeUrl(item.url || item.source_url || item.html_url),
        recordAvailable: true,
        record,
      };
    }));
    return [report, ...evidence];
  }

  const demoItems = () => itemsForRecord(demo);
  function snapshotItems(context = {}) {
    return normalizedRecords(context).flatMap(itemsForRecord);
  }

  function unresolvedItem(id, records) {
    const evidenceMarker = ":evidence:";
    const markerIndex = String(id).lastIndexOf(evidenceMarker);
    const recordId = markerIndex >= 0 ? String(id).slice(0, markerIndex) : String(id);
    const evidenceId = markerIndex >= 0 ? String(id).slice(markerIndex + evidenceMarker.length) : "";
    const record = records.find((item) => item.analysis_id === recordId) || null;
    const issue = record ? issueOf(record) : {};
    const repository = record ? repositoryOf(record, issue) : "";
    const origin = record ? sourceOf(record) : "analysis";
    return {
      id: String(id),
      recordId,
      evidenceId,
      title: evidenceId ? `证据 ${evidenceId}` : "关联内容暂不可用",
      description: "关联分析暂不可用，现有收藏关系仍保留。",
      summary: "",
      type: "other",
      kind: "其他资料",
      repository,
      issueNumber: issue.number ? String(issue.number) : "",
      issueTitle: issue.title || "",
      route: record?.route || "",
      routeLabel: statusLabel(record?.route),
      origin,
      originName: sourceLabel(origin),
      path: "",
      pathLabel: "",
      sourceUrl: "",
      recordAvailable: Boolean(record),
      record,
    };
  }

  function image(name, className, extra = "") {
    return `<img class="${className}" src="/assets/favorites/${C.esc(name)}" alt="" aria-hidden="true" ${extra}>`;
  }

  function renderTypeIcon(item, className = "fv-icon-tile") {
    const asset = typeMeta[item.type]?.asset;
    return asset
      ? `<span class="${className}">${image(asset, "fv-type-image", `data-type="${C.esc(item.type)}"`)}</span>`
      : `<span class="${className} fv-icon-generic" aria-hidden="true">资料</span>`;
  }

  function renderGroupIcon(id, className = "fv-group-icon") {
    return `<span class="${className} favorite-group-icon">${image(groupIcon(id), "fv-group-image", `data-group-icon="${C.esc(id || "all")}"`)}</span>`;
  }

  function render(context = {}) {
    const state = context.storeState || { favorites: [], favoriteGroups: {}, favoriteGroup: "all", groups: [], notes: {} };
    const favoriteIds = [...new Set(state.favorites || [])];
    const records = normalizedRecords(context);
    const knownItems = [...demoItems(), ...records.flatMap(itemsForRecord)];
    const byId = new Map(knownItems.map((item) => [item.id, item]));
    const items = favoriteIds.map((id) => byId.get(id) || unresolvedItem(id, records));
    const groups = Array.isArray(state.groups) ? state.groups : [];
    const requestedGroup = context.favoriteGroup ?? state.favoriteGroup ?? "all";
    const group = requestedGroup === "all" || groups.some((item) => item.id === requestedGroup) ? requestedGroup : "all";
    const type = context.favoriteType || "all";
    const source = context.favoriteSource || "all";
    const query = String(context.favoriteQuery || "").trim().toLocaleLowerCase();
    const groupCounts = Object.fromEntries(groups.map((item) => [item.id, items.filter((favorite) => state.favoriteGroups?.[favorite.id] === item.id).length]));
    const matches = (item) => {
      const note = state.notes?.[noteKey(item.id)] || "";
      const haystack = [item.title, item.description, item.summary, item.repository, item.issueNumber, item.issueTitle, item.path, item.kind, item.originName, note].filter(Boolean).join(" ").toLocaleLowerCase();
      return (group === "all" || state.favoriteGroups?.[item.id] === group)
        && (type === "all" || item.type === type)
        && (source === "all" || item.origin === source)
        && haystack.includes(query);
    };
    const filtered = items.filter(matches);
    const requestedActive = context.favoriteActiveId || "";
    const selected = filtered.find((item) => item.id === requestedActive) || filtered[0] || null;
    const selectedGroupId = selected ? state.favoriteGroups?.[selected.id] || "" : "";
    const selectedGroupExists = groups.some((item) => item.id === selectedGroupId);
    const drafts = context.favoriteNoteDrafts || {};
    const selectedNoteKey = selected ? noteKey(selected.id) : "";
    const selectedDraft = selected
      ? Object.hasOwn(drafts, selected.id)
        ? drafts[selected.id]
        : context.favoriteNoteDraftId === selected.id
          ? context.favoriteNoteDraft
          : state.notes?.[selectedNoteKey] || ""
      : "";
    const feedback = selected ? context.favoriteNoteFeedback?.[selected.id] || "" : "";
    const manageGroups = context.favoriteManageGroups === true;
    const arrangeMode = context.favoriteArrangeMode === true;
    const filterActive = Boolean(query) || type !== "all" || source !== "all";
    const batchIds = new Set(context.favoriteSelectedIds || []);
    const groupName = group === "all" ? "全部收藏" : groups.find((item) => item.id === group)?.name || "全部收藏";

    const groupButtons = groups.map((item) => `<button class="fv-group${group === item.id ? " is-active" : ""}" type="button" data-action="favorite-group-filter" data-group="${C.esc(item.id)}" aria-pressed="${group === item.id}">
      ${renderGroupIcon(item.id)}<span class="fv-group-name">${C.esc(item.name)}</span><b>${groupCounts[item.id] || 0}</b>
    </button>`).join("");
    const manager = manageGroups ? `<section class="fv-group-manager" aria-label="管理分组">
      <div class="fv-manager-heading"><h2>管理分组</h2><button class="fv-text-button" type="button" data-action="manage-favorite-groups">完成</button></div>
      ${groups.length ? `<ul>${groups.map((item) => `<li>${renderGroupIcon(item.id)}<span>${C.esc(item.name)}</span><small>${groupCounts[item.id] || 0} 项</small><button class="fv-text-button" type="button" data-action="rename-favorite-group" data-group-id="${C.esc(item.id)}">重命名</button><button class="fv-text-button is-danger" type="button" data-action="delete-favorite-group" data-group-id="${C.esc(item.id)}">删除</button></li>`).join("")}</ul>` : `<p>还没有分组。</p>`}
    </section>` : "";
    const arrangeToolbar = arrangeMode ? `<div class="fv-arrange-toolbar" role="group" aria-label="整理所选收藏">
      <span aria-live="polite">已选择 ${batchIds.size} 项</span>
      <button class="fv-text-button" type="button" data-action="select-visible-favorites">选择当前结果</button>
      <label class="fv-batch-group"><span class="sr-only">移动到分组</span><select data-field="favorite-batch-group"><option value="">未分组</option>${groups.map((item) => `<option value="${C.esc(item.id)}">${C.esc(item.name)}</option>`).join("")}</select></label>
      <button class="button button-secondary" type="button" data-action="move-selected-favorites"${batchIds.size ? "" : " disabled"}>移动分组</button>
      <button class="button button-danger" type="button" data-action="remove-selected-favorites"${batchIds.size ? "" : " disabled"}>取消所选收藏</button>
    </div>` : "";
    const list = filtered.map((item) => {
      const selectedRow = item.id === selected?.id;
      const meta = typeMeta[item.type] || typeMeta.other;
      const groupId = state.favoriteGroups?.[item.id] || "";
      const itemGroup = groups.find((entry) => entry.id === groupId);
      const note = state.notes?.[noteKey(item.id)] || "";
      const summary = item.description || fallbackSummary;
      return `<li class="fv-item${selectedRow ? " is-selected" : ""}" data-favorite-row="${C.esc(item.id)}">
        ${arrangeMode ? `<label class="fv-batch-check"><input type="checkbox" data-field="favorite-batch-item" data-favorite-id="${C.esc(item.id)}"${batchIds.has(item.id) ? " checked" : ""}><span class="sr-only">选择 ${C.esc(item.title)}</span></label>` : ""}
        <button class="fv-item-main" type="button" data-action="select-favorite" data-favorite-id="${C.esc(item.id)}" aria-current="${selectedRow ? "true" : "false"}">
          ${renderTypeIcon(item)}
          <span class="fv-item-body">
            <span class="fv-item-tags"><span class="fv-tag">${C.esc(meta.label)}</span>${item.evidenceId ? `<span class="fv-tag fv-tag-id">${C.esc(item.evidenceId)}</span>` : ""}${item.origin === "demo" ? `<span class="fv-tag fv-tag-example">内置示例</span>` : ""}</span>
            <strong class="fv-item-title">${C.esc(item.title)}</strong>
            <span class="fv-item-summary">${C.esc(summary)}</span>
            <span class="fv-item-meta">${item.repository ? `${C.githubMark()}<span>${C.esc(item.repository)}</span>` : ""}${item.issueNumber ? `<span>Issue #${C.esc(item.issueNumber)}</span>` : ""}${itemGroup ? `<span class="fv-group-chip">${renderGroupIcon(itemGroup.id)}${C.esc(itemGroup.name)}</span>` : `<span class="fv-group-chip">${renderGroupIcon("")}未分组</span>`}</span>
          </span>
        </button>
        <button class="fv-star-button is-favorite" type="button" data-action="toggle-favorite" data-favorite-id="${C.esc(item.id)}" aria-label="取消收藏 ${C.esc(item.title)}" aria-pressed="true">★</button>
        <button class="fv-mobile-detail" type="button" data-action="jump-favorite-detail" data-favorite-id="${C.esc(item.id)}">查看详情</button>
      </li>`;
    }).join("");

    const groupIsEmpty = group !== "all" && !(groupCounts[group] || 0) && !query && type === "all" && source === "all";
    const emptyList = context.favoriteLoadError
      ? `<div class="fv-empty fv-empty-error"><h3>收藏内容读取失败，请重试。</h3><button class="button button-secondary" type="button" data-action="retry-favorites">重试</button></div>`
      : favoriteIds.length === 0
        ? `<div class="fv-empty fv-empty-first">${image("favorites-hero.png", "fv-empty-art")}<h3>还没有收藏内容</h3><p>在分析报告中点击星标，把值得回看的问题或资料留在这里。</p><div class="fv-empty-actions">${C.button("去分析记录", "navigate", { data: { route: "history" } })}${C.button("查看内置示例", "open-favorite-example")}</div></div>`
        : groupIsEmpty
          ? `<div class="fv-empty"><h3>这个分组还没有收藏</h3><p>可在收藏详情中调整所属分组。</p>${C.button("查看全部收藏", "favorite-group-filter", { data: { group: "all" } })}</div>`
          : `<div class="fv-empty"><h3>没有找到匹配的收藏</h3>${C.button("清除筛选", "clear-favorite-filters")}</div>`;

    const selectedMeta = selected ? typeMeta[selected.type] || typeMeta.other : null;
    const groupDialogState = context.favoriteGroupDialog;
    const groupDialog = groupDialogState ? `<dialog class="fv-group-dialog" id="favorite-group-dialog" aria-labelledby="fv-group-dialog-title"><form class="fv-group-dialog-form" id="favorite-group-dialog-form" novalidate><h2 id="fv-group-dialog-title">${groupDialogState.mode === "rename" ? "重命名分组" : "新建分组"}</h2><label for="favorite-group-name">分组名称</label><input id="favorite-group-name" name="name" type="text" maxlength="40" data-field="favorite-group-name" value="${C.esc(groupDialogState.name || "")}" placeholder="输入分组名称" aria-describedby="fv-group-dialog-error" autofocus${groupDialogState.error ? " aria-invalid=\"true\"" : ""}><p class="fv-dialog-error" id="fv-group-dialog-error" role="alert">${C.esc(groupDialogState.error || "")}</p><div class="fv-dialog-actions"><button class="button button-secondary" type="button" data-action="cancel-favorite-group-dialog">取消</button><button class="button button-primary" type="submit">保存分组</button></div></form></dialog>` : "";
    const relation = selected?.recordAvailable ? C.button("查看关联分析", "open-favorite-detail", { kind: "primary", data: { favoriteId: selected.id, recordId: selected.recordId, evidenceId: selected.evidenceId || "" } }) : `<button class="button button-secondary" type="button" disabled title="关联分析暂不可用">查看关联分析</button>`;
    const originalSource = selected?.sourceUrl ? `<a class="fv-original-source" href="${C.esc(selected.sourceUrl)}" target="_blank" rel="noopener noreferrer">打开原始来源</a>` : "";
    const pathName = selected?.path ? selected.path.split(/[\\/]/).filter(Boolean).at(-1) || selected.path : "";
    const hasDetailActions = Boolean(selected?.path || selected?.sourceUrl);
    const detail = selected ? `<section class="fv-panel fv-detail-panel" id="favorite-detail" aria-labelledby="fv-detail-heading">
      <div class="fv-panel-heading">
        <div class="fv-detail-heading"><h2 id="fv-detail-heading">收藏详情</h2><span class="fv-saved-status"><span aria-hidden="true">★</span> 已收藏</span></div>
        ${hasDetailActions ? `<details class="fv-more-menu"><summary aria-label="更多操作" title="更多操作">···</summary><div class="fv-menu-items">${selected.path ? `<button type="button" data-action="copy-favorite-path" data-favorite-id="${C.esc(selected.id)}" data-favorite-path="${C.esc(selected.path)}">复制${selected.pathLabel === "文件名" ? "文件名" : "路径"}</button>` : ""}${selected.sourceUrl ? `<a href="${C.esc(selected.sourceUrl)}" target="_blank" rel="noopener noreferrer">打开原始来源</a>` : ""}</div></details>` : ""}
      </div>
      <div class="fv-detail-title">${renderTypeIcon(selected)}<div class="fv-detail-title-copy"><span class="fv-item-tags"><span class="fv-tag">${C.esc(selectedMeta.label)}</span>${selected.evidenceId ? `<span class="fv-tag fv-tag-id">${C.esc(selected.evidenceId)}</span>` : ""}</span><h3 class="fv-detail-name">${C.esc(selected.title)}</h3></div></div>
      <section class="fv-section"><h3>收藏说明</h3><p class="fv-description">${C.esc(selected.summary || fallbackSummary)}</p>${selected.type === "code" ? `<p class="fv-source-tip">源码命中是线索，准确修改位置仍需人工核对。</p>` : ""}</section>
      <section class="fv-section"><h3>关联分析</h3><div class="fv-linked-analysis"><div class="fv-linked-body"><div class="fv-linked-meta">${selected.repository ? `${C.githubMark()}<span>${C.esc(selected.repository)}</span>` : `<span>仓库未返回</span>`}${selected.issueNumber ? `<span>Issue #${C.esc(selected.issueNumber)}</span>` : ""}<span class="fv-tag${selected.origin === "demo" ? " fv-tag-example" : ""}">${C.esc(selected.originName)}</span></div><strong class="fv-linked-title">${C.esc(selected.issueTitle || (selected.type === "case" ? selected.title : "关联报告标题未返回"))}</strong>${selected.routeLabel ? `<span class="fv-status-text">${C.esc(selected.routeLabel)}</span>` : ""}</div>${relation}</div>${!selected.recordAvailable ? `<p class="fv-unavailable">关联分析暂不可用，已保留当前收藏内容。</p>` : ""}${originalSource}</section>
      <section class="fv-section"><h3>来源与分组</h3><dl class="fv-properties"><dt>来源</dt><dd>${C.esc(selected.originName)}${selected.pathLabel ? ` · ${C.esc(selected.pathLabel)}` : ""}</dd>${selected.path ? `<dt>${C.esc(selected.pathLabel)}</dt><dd class="fv-path-value"><code title="${C.esc(selected.path)}">${C.esc(selected.path)}</code><button class="fv-copy-button" type="button" data-action="copy-favorite-path" data-favorite-id="${C.esc(selected.id)}" data-favorite-path="${C.esc(selected.path)}" aria-label="复制${selected.pathLabel === "文件名" ? "文件名" : "文件路径"}">复制</button></dd>` : ""}<dt>所属仓库</dt><dd>${C.esc(selected.repository || "未返回")}</dd><dt>所属分组</dt><dd><select data-field="favorite-group" data-favorite-id="${C.esc(selected.id)}" aria-label="修改所属分组"><option value=""${selectedGroupExists ? "" : " selected"}>未分组</option>${groups.map((item) => `<option value="${C.esc(item.id)}"${item.id === selectedGroupId ? " selected" : ""}>${C.esc(item.name)}</option>`).join("")}</select></dd></dl></section>
      <section class="fv-section fv-notes-section"><div class="fv-notes-header"><h3>我的备注</h3><span>仅保存在本机</span></div><textarea data-field="favorite-note" data-favorite-id="${C.esc(selected.id)}" data-note-key="${C.esc(selectedNoteKey)}" placeholder="记录为什么收藏，以及后续需要核对的内容…">${C.esc(selectedDraft)}</textarea><div class="fv-note-feedback" aria-live="polite">${C.esc(feedback)}</div><div class="fv-notes-actions"><button class="button button-secondary" type="button" data-action="save-favorite-note" data-favorite-id="${C.esc(selected.id)}" data-note-key="${C.esc(selectedNoteKey)}">保存备注</button><button class="fv-text-button is-danger" type="button" data-action="toggle-favorite" data-favorite-id="${C.esc(selected.id)}">取消收藏</button></div></section>
    </section>` : `<section class="fv-panel fv-detail-empty" id="favorite-detail"><h2>收藏详情</h2><p>选择一项收藏，查看内容与关联分析。</p></section>`;

    return `<section class="page-view favorites-page ig-favorites${arrangeMode ? " is-arranging" : ""}">
      <header class="fv-header">
        <div class="fv-heading-block"><p class="fv-breadcrumb">工作区 <span aria-hidden="true">/</span> 收藏夹</p><div class="fv-title-row"><span class="fv-hero">${image("favorites-hero.png", "fv-hero-image")}</span><div><h1>收藏夹</h1><p class="fv-subtitle">把值得回看的问题、源码和文档放在一起。</p></div></div></div>
        <div class="fv-actions"><button class="button button-secondary" type="button" data-action="sort-favorites">${arrangeMode ? "完成整理" : "整理收藏"}</button><button class="button button-primary" type="button" data-action="create-favorite-group"><span class="fv-add-icon" aria-hidden="true">+</span>新建分组</button></div>
      </header>
      <nav class="fv-groups" aria-label="收藏分组"><div class="fv-group-scroll">
        <button class="fv-group${group === "all" ? " is-active" : ""}" type="button" data-action="favorite-group-filter" data-group="all" aria-pressed="${group === "all"}">${renderGroupIcon("all")}<span class="fv-group-name">全部收藏</span><b>${favoriteIds.length}</b></button>${groupButtons}
      </div><button class="fv-group-next" type="button" data-action="scroll-favorite-groups" data-direction="next" aria-label="查看更多分组" title="查看更多分组" hidden><img class="fv-group-arrow" src="/assets/icons/detail/07-arrow-right.png" alt="" aria-hidden="true"></button><button class="fv-manage-groups" type="button" data-action="manage-favorite-groups" aria-pressed="${manageGroups}">管理分组</button></nav>
      ${manager}
      <section class="fv-filterbar" aria-label="收藏筛选"><label class="fv-search"><span class="sr-only">搜索收藏</span><span aria-hidden="true">⌕</span><input type="search" data-field="favorite-query" value="${C.esc(context.favoriteQuery || "")}" placeholder="搜索标题、仓库或备注"></label><label class="fv-filter"><span class="sr-only">收藏类型</span><select data-field="favorite-type"><option value="all"${type === "all" ? " selected" : ""}>类型：全部</option><option value="case"${type === "case" ? " selected" : ""}>类型：问题案例</option><option value="code"${type === "code" ? " selected" : ""}>类型：源码</option><option value="docs"${type === "docs" ? " selected" : ""}>类型：文档</option><option value="other"${type === "other" ? " selected" : ""}>类型：其他</option></select></label><label class="fv-filter"><span class="sr-only">收藏来源</span><select data-field="favorite-source"><option value="all"${source === "all" ? " selected" : ""}>来源：全部</option><option value="demo"${source === "demo" ? " selected" : ""}>来源：内置示例</option><option value="analysis"${source === "analysis" ? " selected" : ""}>来源：我的分析</option><option value="import"${source === "import" ? " selected" : ""}>来源：导入快照</option></select></label>${filterActive ? `<span class="fv-match-count" aria-live="polite">匹配 ${filtered.length} 项</span>` : ""}</section>
      <div class="fv-layout"><section class="fv-panel fv-list-panel" aria-labelledby="fv-list-heading"><div class="fv-panel-heading fv-list-heading"><div class="fv-list-title"><h2 id="fv-list-heading">${C.esc(groupName)}</h2><span class="fv-count">${filtered.length} 项</span></div><span class="fv-select-hint">选择一项，查看右侧详情</span></div>${arrangeToolbar}<ul class="fv-list">${filtered.length ? list : `<li class="fv-empty-row">${emptyList}</li>`}</ul><p class="fv-list-help"><span aria-hidden="true">☆</span>在分析报告中点击星标，即可收藏问题或资料。</p></section>${detail}</div>${groupDialog}
    </section>`;
  }

  window.IssueGatePages = window.IssueGatePages || {};
  window.IssueGatePages.favorites = Object.freeze({ title: "收藏夹", render, demoItems, snapshotItems, noteKey, groupOverflowDirection });
})();
