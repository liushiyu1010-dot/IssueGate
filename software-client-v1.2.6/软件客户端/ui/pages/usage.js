(() => {
  "use strict";

  const C = window.IssueGateComponents;
  const ASSET_ROOT = "/assets/usage/";

  const demoRecord = () => window.IssueGatePages.detail.frozenExample;
  const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);
  const missing = (value) => value === null || value === undefined || value === "";

  function recordsFrom(context) {
    const demo = demoRecord();
    const source = Array.isArray(context.analyses) ? context.analyses : [];
    const seen = new Set();
    return [demo, ...source].filter((record) => {
      const id = String(record?.analysis_id || record?.id || "");
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  function issueOf(record = {}) {
    const issue = record.issue && typeof record.issue === "object" ? record.issue : {};
    const repository = issue.repository || [issue.owner, issue.repo].filter(Boolean).join("/") || record.repository || "";
    return {
      repository: String(repository || ""),
      number: issue.number ?? record.issue_number ?? record.number ?? "",
      title: issue.title || record.title || "",
      url: issue.url || record.issue_url || "",
    };
  }

  function isDemo(record) {
    return Boolean(record?.isFrozen || record?.source === "frozen-example");
  }

  function sourceLabel(record) {
    if (isDemo(record)) return "演示";
    return record?.source === "local-import" || record?.isImported ? "本机导入" : "本机快照";
  }

  function sourceTone(record) {
    return isDemo(record) ? "demo" : "local";
  }

  function modelLabel(record) {
    return record?.model_used || record?.model || "未记录";
  }

  function numericValue(record, key) {
    const usage = record?.usage;
    if (!usage || !hasOwn(usage, key) || missing(usage[key])) return null;
    const number = typeof usage[key] === "number" ? usage[key] : Number(usage[key]);
    return Number.isFinite(number) ? number : null;
  }

  function formatNumber(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "";
    return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 6 }).format(value);
  }

  function formatTokens(record, key) {
    const value = numericValue(record, key);
    return value === null ? "未返回" : `${formatNumber(value)} tokens`;
  }

  function costValue(record) {
    const raw = record?.usage && hasOwn(record.usage, "cost") ? record.usage.cost : null;
    if (missing(raw)) return null;
    const value = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(value) ? value : null;
  }

  function formatCost(record) {
    const value = costValue(record);
    if (value === null) return "未核算";
    const currency = record?.usage?.currency || record?.currency;
    const amount = formatNumber(value);
    return currency ? `${currency} ${amount}` : amount;
  }

  function hasIssueInfo(record) {
    const issue = issueOf(record);
    return Boolean(issue.repository || issue.number || issue.title || issue.url);
  }

  function displayIssue(record) {
    const issue = issueOf(record);
    if (!hasIssueInfo(record)) {
      return `<div class="ub-issue ub-issue-missing"><span class="ub-record-icon ub-record-icon-document" aria-hidden="true"></span><span class="ub-issue-copy"><strong>未保存 Issue 信息</strong><small>${C.esc(sourceLabel(record))}</small></span></div>`;
    }
    const repo = issue.repository || "未保存仓库";
    const number = missing(issue.number) ? "" : ` · #${C.esc(issue.number)}`;
    const title = issue.title || "未返回 Issue 标题";
    const icon = hasIssueInfo(record) ? C.githubMark() : `<span class="ub-record-icon ub-record-icon-document" aria-hidden="true"></span>`;
    return `<div class="ub-issue"><span class="ub-issue-icon">${icon}</span><span class="ub-issue-copy"><strong>${C.esc(repo)}${number}</strong><small>${C.esc(title)}</small></span></div>`;
  }

  function metricValue(records, key, label) {
    const real = records.filter((record) => !isDemo(record));
    const values = real.map((record) => numericValue(record, key)).filter((value) => value !== null);
    if (!values.length) return { value: "未返回", helper: `暂无可用的${label}用量` };
    const total = values.reduce((sum, value) => sum + value, 0);
    const missingCount = real.length - values.length;
    return { value: `${formatNumber(total)} tokens`, helper: missingCount ? `${missingCount} 条记录仍未返回` : "按当前筛选结果汇总" };
  }

  function costMetric(records) {
    const real = records.filter((record) => !isDemo(record));
    const values = real.map(costValue).filter((value) => value !== null);
    if (!values.length) return { value: "未核算", helper: "缺少用量或对应费率" };
    const currencies = new Set(real.map((record) => record?.usage?.currency || record?.currency).filter(Boolean));
    if (currencies.size !== 1) return { value: "已核算", helper: "已核算记录使用不同币种或未标币种" };
    const total = values.reduce((sum, value) => sum + value, 0);
    return { value: `${[...currencies][0]} ${formatNumber(total)}`, helper: "按当前筛选结果汇总" };
  }

  function matches(record, context) {
    const query = String(context.usageQuery || "").trim().toLocaleLowerCase();
    const issue = issueOf(record);
    const haystack = [issue.repository, issue.number, issue.title, record.analysis_id, sourceLabel(record), modelLabel(record)].join(" ").toLocaleLowerCase();
    if (query && !haystack.includes(query)) return false;
    if (context.usageModel && context.usageModel !== "all" && modelLabel(record) !== context.usageModel) return false;
    if (context.usageSource && context.usageSource !== "all" && sourceLabel(record) !== context.usageSource) return false;
    if (context.usageRange === "current") {
      const active = context.activeRecord;
      if (!active || isDemo(active)) return false;
      return String(record.analysis_id || record.id || "") === String(active.analysis_id || active.id || "");
    }
    return true;
  }

  function filteredRecords(context) {
    return recordsFrom(context).filter((record) => matches(record, context));
  }

  function pageState(context, total) {
    const size = [5, 10, 20].includes(Number(context.usagePageSize)) ? Number(context.usagePageSize) : 5;
    const pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(Math.max(Number(context.usagePage) || 1, 1), pages);
    return { size, pages, page, start: total ? (page - 1) * size + 1 : 0, end: Math.min(page * size, total) };
  }

  function selectOptions(values, selected, allLabel) {
    return `<option value="all">${C.esc(allLabel)}</option>${values.map((value) => `<option value="${C.esc(value)}"${selected === value ? " selected" : ""}>${C.esc(value)}</option>`).join("")}`;
  }

  function metricCard(className, asset, label, metric) {
    return `<article class="ub-metric-card ${className}"><img src="${ASSET_ROOT}${asset}" alt="" aria-hidden="true"><div><span>${C.esc(label)}</span><strong>${C.esc(metric.value)}</strong><small>${C.esc(metric.helper)}</small></div></article>`;
  }

  function rowMarkup(record) {
    const id = String(record.analysis_id || record.id || "");
    return `<tr class="ub-request-row${isDemo(record) ? " is-demo" : ""}" data-action="open-usage-drawer" data-record-id="${C.esc(id)}" tabindex="0" role="button" aria-label="查看 ${C.esc(hasIssueInfo(record) ? issueOf(record).title || issueOf(record).repository : "本机快照")} 详情"><td>${displayIssue(record)}</td><td><span class="ub-source-badge ub-source-${sourceTone(record)}">${C.esc(sourceLabel(record))}</span></td><td class="ub-number-cell">${C.esc(formatTokens(record, "input_tokens"))}</td><td class="ub-number-cell">${C.esc(formatTokens(record, "output_tokens"))}</td><td class="ub-number-cell">${C.esc(formatCost(record))}</td><td><button type="button" class="ub-detail-button" data-action="open-usage-drawer" data-record-id="${C.esc(id)}">查看详情</button></td></tr>`;
  }

  function drawerMarkup(record) {
    if (!record) return "";
    const related = hasIssueInfo(record) && !isDemo(record);
    const tech = record.analysis_id || record.id || "";
    return `<div class="ub-drawer-layer"><button type="button" class="ub-drawer-backdrop" data-action="close-usage-drawer" aria-label="关闭请求详情"></button><aside class="ub-drawer" role="dialog" aria-modal="true" aria-labelledby="ub-drawer-title"><header class="ub-drawer-header"><div class="ub-drawer-title-line"><h2 id="ub-drawer-title">请求详情</h2>${isDemo(record) ? `<span class="ub-source-badge ub-source-demo">演示记录</span>` : `<span class="ub-source-badge ub-source-local">${C.esc(sourceLabel(record))}</span>`}</div><button type="button" class="ub-close-button" data-action="close-usage-drawer" aria-label="关闭请求详情">×</button></header><div class="ub-drawer-body"><section class="ub-detail-section"><h3>关联 Issue</h3><div class="ub-related-issue">${displayIssue(record)}</div></section><section class="ub-fee-summary"><img src="${ASSET_ROOT}cost-estimate.png" alt="" aria-hidden="true"><div><span>估算费用</span><strong>${C.esc(formatCost(record))}</strong><small>${isDemo(record) ? "这条演示记录未提供真实 API 用量。" : "缺少用量或对应费率，暂未完成核算。"}</small></div></section><section class="ub-detail-section"><div class="ub-section-heading"><h3>用量明细</h3><span>单位：tokens</span></div><dl class="ub-detail-list"><div><dt>输入合计</dt><dd>${C.esc(formatTokens(record, "input_tokens"))}</dd></div><div><dt>输入缓存命中</dt><dd>${C.esc(formatTokens(record, "cache_hit_tokens"))}</dd></div><div><dt>输入缓存未命中</dt><dd>${C.esc(formatTokens(record, "cache_miss_tokens"))}</dd></div><div><dt>输出用量</dt><dd>${C.esc(formatTokens(record, "output_tokens"))}</dd></div></dl></section><section class="ub-detail-section"><h3>核算信息</h3><dl class="ub-detail-list"><div><dt>分析模型</dt><dd>${C.esc(modelLabel(record))}</dd></div><div><dt>费率版本</dt><dd>${C.esc(record?.usage?.rate_version || record?.rate_version || "未设置")}</dd></div><div><dt>费用状态</dt><dd>${C.esc(formatCost(record) === "未核算" ? "未核算" : "已核算")}</dd></div></dl></section><details class="ub-tech-details"><summary><span aria-hidden="true">›</span>技术信息与原始记录</summary><div class="ub-tech-content"><dl class="ub-detail-list"><div><dt>稳定标识</dt><dd><code>${C.esc(tech || "未记录")}</code></dd></div><div><dt>记录来源</dt><dd>${C.esc(sourceLabel(record))}</dd></div></dl></div></details><p class="ub-drawer-note"><span aria-hidden="true">ⓘ</span>${isDemo(record) ? "演示记录不计入真实用量统计。" : "费用为本机估算，实际账单以服务商为准。"}</p></div><footer class="ub-drawer-footer"><button type="button" class="ub-secondary-button" data-action="close-usage-drawer">关闭</button><button type="button" class="ub-primary-button" data-action="view-usage-analysis" data-record-id="${C.esc(String(record.analysis_id || record.id || ""))}"${related ? "" : " disabled"}>查看关联分析</button></footer></aside></div>`;
  }

  function render(context = {}) {
    if (!context.usagePageSize) context.usagePageSize = 5;
    if (!context.usagePage) context.usagePage = 1;
    const allRecords = recordsFrom(context);
    const visible = filteredRecords(context);
    const page = pageState(context, visible.length);
    const pageRows = visible.slice((page.page - 1) * page.size, page.page * page.size);
    const models = [...new Set(allRecords.map(modelLabel).filter((value) => value !== "未记录"))].sort();
    const sources = [...new Set(allRecords.map(sourceLabel))];
    const currentAvailable = Boolean(context.activeRecord && !isDemo(context.activeRecord));
    const selected = context.usageDrawerId ? allRecords.find((record) => String(record.analysis_id || record.id || "") === String(context.usageDrawerId)) : null;
    const input = metricValue(visible, "input_tokens", "输入");
    const output = metricValue(visible, "output_tokens", "输出");
    const cost = costMetric(visible);
    const emptyHeading = allRecords.length === 1 && visible.length === 0 ? "没有匹配的记录" : "暂无请求记录";
    const emptyCopy = allRecords.length === 1 && visible.length === 0 ? "试试其他关键词，或清除筛选条件。" : "完成一次分析后，可在这里查看保存的用量与费用信息。";
    const rows = pageRows.length ? pageRows.map(rowMarkup).join("") : `<tr><td colspan="6"><div class="ub-empty-state"><img src="${ASSET_ROOT}empty-ledger.png" alt="" aria-hidden="true"><h3>${emptyHeading}</h3><p>${emptyCopy}</p><button type="button" class="ub-secondary-button" data-action="clear-usage-filters">${allRecords.length === 1 && visible.length === 0 ? "清除筛选" : "前往工作台"}</button></div></td></tr>`;
    const rangeDisabled = currentAvailable ? "" : " disabled";

    return `<section class="page-view usage-page ig-usage"><header class="ub-page-header"><div class="ub-title-block"><p class="breadcrumb">工作区 <span aria-hidden="true">/</span> 用量与费用</p><div class="ub-title-row"><img src="${ASSET_ROOT}usage-hero.png" alt="" aria-hidden="true"><div><h1>用量与费用</h1><p>看清每次分析的用量，追溯费用估算依据。</p></div></div></div><div class="ub-page-actions"><button type="button" class="ub-secondary-button" data-action="open-billing-info"><span aria-hidden="true">ⓘ</span>计费说明</button><button type="button" class="ub-primary-button" data-action="export-usage"><span aria-hidden="true">⇩</span>导出记录</button></div></header><section class="ub-filter-strip" aria-label="用量筛选"><div class="ub-segmented" role="group" aria-label="统计范围"><button type="button" data-action="usage-range" data-range="all" aria-pressed="${(context.usageRange || "all") === "all"}">全部记录</button><button type="button" data-action="usage-range" data-range="current" aria-pressed="${context.usageRange === "current"}"${rangeDisabled} title="暂无本次请求可查看">本次请求</button></div><label class="ub-filter-select"><span>模型：</span><select data-field="usage-model" aria-label="模型筛选">${selectOptions(models, context.usageModel || "all", "全部")}</select></label><label class="ub-filter-select"><span>来源：</span><select data-field="usage-source" aria-label="来源筛选">${selectOptions(sources, context.usageSource || "all", "全部")}</select></label><span class="ub-filter-helper"><span aria-hidden="true">⌖</span>统计随筛选更新</span></section><section class="ub-metrics" aria-label="用量汇总">${metricCard("ub-metric-input", "input-usage.png", "输入用量", input)}${metricCard("ub-metric-output", "output-usage.png", "输出用量", output)}${metricCard("ub-metric-cost", "cost-estimate.png", "估算费用", cost)}</section><p class="ub-info-strip"><span aria-hidden="true">ⓘ</span>演示记录不计入真实用量；未核算不代表免费。</p><section class="ub-ledger-card"><div class="ub-ledger-heading"><div><h2>请求记录 <img class="github-mark-icon" src="/assets/workbench/github-mark.png" alt="" aria-hidden="true"></h2><p>分页查看，点击详情追溯单次请求</p></div><label class="ub-search"><span aria-hidden="true">⌕</span><input type="search" data-field="usage-query" value="${C.esc(context.usageQuery || "")}" placeholder="搜索 Issue、仓库或请求" aria-label="搜索 Issue、仓库或请求"></label></div><div class="ub-table-scroll"><table class="ub-table"><thead><tr><th>关联 Issue</th><th>记录来源</th><th>输入 / tokens</th><th>输出 / tokens</th><th>估算费用</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div><div class="ub-pagination"><span class="ub-range-label">${page.start ? `显示第 ${page.start}–${page.end} 条` : "暂无记录"}</span><label class="ub-page-size"><span class="sr-only">每页条数</span><select data-field="usage-page-size" aria-label="每页条数"><option value="5"${page.size === 5 ? " selected" : ""}>每页 5 条</option><option value="10"${page.size === 10 ? " selected" : ""}>每页 10 条</option><option value="20"${page.size === 20 ? " selected" : ""}>每页 20 条</option></select></label><div class="ub-page-actions"><button type="button" class="ub-page-button" data-action="usage-page-prev"${page.page <= 1 ? " disabled" : ""}>上一页</button><span class="ub-page-current">第 ${page.page} 页</span><button type="button" class="ub-page-button" data-action="usage-page-next"${page.page >= page.pages ? " disabled" : ""}>下一页</button></div></div><p class="ub-table-footnote"><span aria-hidden="true">ⓘ</span>费用为本机估算，实际账单以服务商为准。</p></section>${selected ? drawerMarkup(selected) : ""}</section>`;
  }

  function recordsForExport(context = {}) {
    return filteredRecords(context).map((record) => {
      const issue = issueOf(record);
      return [record.analysis_id || record.id || "", hasIssueInfo(record) ? `${issue.repository}${missing(issue.number) ? "" : ` #${issue.number}`}` : "未保存 Issue 信息", sourceLabel(record), numericValue(record, "input_tokens") === null ? "未返回" : numericValue(record, "input_tokens"), numericValue(record, "output_tokens") === null ? "未返回" : numericValue(record, "output_tokens"), formatCost(record)];
    });
  }

  window.IssueGatePages = window.IssueGatePages || {};
  window.IssueGatePages.usage = Object.freeze({ title: "用量与费用", render, usageValue: (value) => missing(value) ? "未返回" : C.esc(value), recordsForExport });
})();
