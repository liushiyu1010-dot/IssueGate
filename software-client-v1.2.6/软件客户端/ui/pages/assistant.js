(() => {
  "use strict";

  const C = window.IssueGateComponents;

  function compactAssistant(context = {}) {
    const state = context.storeState || {};
    const task = state.task || {};
    const record = context.record || context.activeRecord;
    const taskRecord = record && task.id && task.id === record.analysis_id ? record : null;
    const hasSnapshot = Boolean(taskRecord || task.id);
    const status = task.status === "running" ? "分析进行中" : task.status === "complete" ? "已完成" : task.status === "failed" ? "分析失败" : task.status === "cancelled" ? "已取消" : task.status === "example" ? "冻结示例" : hasSnapshot ? "已有快照" : "等待任务";
    const title = taskRecord?.issue?.title || (task.status === "example" ? "BUG: groupby sort issue when using rolling" : "尚无共享任务");
    const summary = task.summary || taskRecord?.conclusion || taskRecord?.next_action || "主窗口分析完成后，这里会展示同一任务的摘要。";
    const issueUrl = task.issueUrl || taskRecord?.issue?.url || "";
    const id = task.id || taskRecord?.analysis_id || state.activeId || "";
    return `<section class="assistant-window" data-window="assistant"><header class="assistant-window-header"><div class="assistant-window-brand"><span class="ig-brand-logo ig-brand-mask" role="img" aria-label="IssueGate"></span><small>悬浮助手 · 同步主窗口</small></div>${C.button("隐藏助手", "hide-assistant", { className: "assistant-close", title: "隐藏助手窗口" })}</header>
      <main class="assistant-window-body"><div class="assistant-status-row"><span class="status-dot${task.status === "complete" || task.status === "example" ? " is-ready" : ""}" aria-hidden="true"></span><span>${C.esc(status)}</span>${taskRecord?.route ? C.badge(taskRecord.route, "warning") : ""}</div>
        ${!hasSnapshot && !taskRecord ? `<div class="assistant-empty">${C.assetMarkup("12", "assistant-idle", "assistant-idle-image")}<h1>等待你的下一步</h1><p>在主窗口开始分析后，摘要会同步到这里。</p></div>` : `<article class="assistant-summary-card"><p class="eyebrow">SHARED ISSUE SNAPSHOT</p>${issueUrl ? `<span class="repo-line">${C.githubMark()}${C.esc(taskRecord?.issue?.repository || "GitHub Issue")}${taskRecord?.issue?.number ? ` · #${C.esc(taskRecord.issue.number)}` : ""}</span>` : ""}<h1>${C.esc(title)}</h1><p>${C.esc(summary)}</p>${taskRecord?.missing_information?.length ? `<div class="assistant-missing"><strong>仍需补充</strong><ul>${taskRecord.missing_information.slice(0, 3).map((item) => `<li>${C.esc(item)}</li>`).join("")}</ul></div>` : ""}</article>`}
        ${hasSnapshot && id ? C.button("在主窗口查看详情", "focus-existing-detail", { data: { recordId: id }, kind: "primary", className: "button-wide" }) : C.button("打开主窗口", "show-main", { kind: "primary", className: "button-wide" })}
        <p class="assistant-footnote">助手显示同一份共享快照；“查看详情”只聚焦现有结果，不会重新分析。</p>
      </main><footer class="assistant-window-footer"><span>本机优先 · 证据先行</span>${C.button(context.storeState?.pinned ? "取消置顶" : "保持置顶", "toggle-assistant-pin", { className: context.storeState?.pinned ? "is-selected" : "" })}</footer></section>`;
  }

  function launcherSnapshot(context, state) {
    const task = state.task || {};
    if (!task.id || task.status === "idle" || task.status === "example") return null;

    const record = context.record || context.activeRecord;
    const taskRecord = record && record.analysis_id === task.id ? record : null;
    const summary = task.summary || taskRecord?.conclusion || taskRecord?.next_action || "当前任务还没有可显示的摘要。";
    return {
      title: taskRecord?.issue?.title || "当前任务摘要",
      repository: taskRecord?.issue?.repository || "",
      number: taskRecord?.issue?.number || "",
      summary,
      status: task.status === "running" ? "分析进行中" : task.status === "complete" ? "已完成" : task.status === "failed" ? "分析失败" : task.status === "cancelled" ? "已取消" : "共享任务",
    };
  }

  function previewMarkup(snapshot) {
    return `<div class="assistant-preview-window" aria-label="悬浮助手只读预览">
        <div class="assistant-preview-window-header"><span class="ig-brand-logo ig-brand-mask" role="img" aria-label="IssueGate"></span><span class="assistant-preview-window-label">同步摘要</span></div>
        <div class="assistant-preview-content"><img class="assistant-preview-chat" src="/assets/assistant/assistant-chat.png" alt="" aria-hidden="true"><div class="assistant-preview-copy">${snapshot?.repository ? `<span class="assistant-preview-repository">${C.esc(snapshot.repository)}${snapshot.number ? ` · #${C.esc(snapshot.number)}` : ""}</span>` : ""}<h3>${C.esc(snapshot?.title || "任务摘要会显示在这里")}</h3><p>${C.esc(snapshot?.summary || "完成一次分析后，即可随时查看摘要")}</p></div></div>
        <div class="assistant-preview-window-footer"><span>快照摘要 · 与主窗口同步</span>${snapshot ? `<span class="assistant-preview-task-state">${C.esc(snapshot.status)}</span>` : ""}</div>
      </div>`;
  }

  function preferenceRow(key, title, description, preferences, available, saving) {
    if (!available) {
      return `<div class="assistant-preference-row"><div class="assistant-preference-copy"><strong>${C.esc(title)}</strong><small>${C.esc(description)}</small></div><span class="assistant-preference-managed">由桌面端管理</span></div>`;
    }
    const enabled = preferences[key] === true;
    const disabled = saving ? " disabled" : "";
    return `<div class="assistant-preference-row"><div class="assistant-preference-copy"><strong>${C.esc(title)}</strong><small>${C.esc(description)}</small></div><span class="assistant-preference-state">${enabled ? "已开启" : "已关闭"}</span><button class="assistant-switch${enabled ? " is-on" : ""}" type="button" role="switch" aria-label="${C.esc(title)}" aria-checked="${enabled}" data-action="toggle-assistant-preference" data-preference="${C.esc(key)}"${disabled}><span aria-hidden="true"></span></button></div>`;
  }

  function launcherPage(context = {}) {
    const state = context.storeState || {};
    const preferences = context.windowPreferences || {};
    const available = preferences.available === true;
    const loaded = context.windowPreferencesLoaded === true;
    const opening = context.assistantActionLoading === true;
    const failed = Boolean(context.assistantActionError);
    const status = !loaded ? "状态待确认" : !available ? "需要桌面客户端" : opening ? "正在打开" : failed ? "打开失败" : preferences.assistant_visible ? "已打开" : "尚未打开";
    const primaryLabel = !loaded ? "正在检查桌面状态…" : !available ? "请在桌面客户端中打开" : opening ? "打开中…" : failed ? "重试打开" : preferences.assistant_visible ? "显示悬浮助手" : "打开悬浮助手";
    const snapshot = launcherSnapshot(context, state);
    const actionMessage = context.assistantActionError
      ? `<p class="assistant-action-error" role="alert">${C.esc(context.assistantActionError)}</p>`
      : !loaded ? `<p class="assistant-launcher-guidance" role="status">正在确认桌面窗口状态。</p>`
        : !available ? `<p class="assistant-launcher-guidance" role="status">请在 Windows 桌面客户端中使用悬浮助手及窗口偏好。</p>` : "";
    const saving = Boolean(context.assistantPreferenceSaving);
    const pinDescription = available ? "保持在其他窗口上方，方便随时查看摘要。" : "请在 Windows 桌面客户端中查看或调整此偏好。";
    const positionDescription = available
      ? preferences.remember_window_position === true ? "下次打开时恢复上次窗口位置。" : "下次打开时使用桌面端默认位置。"
      : "请在 Windows 桌面客户端中查看或调整此偏好。";
    const preferenceError = context.assistantPreferenceError
      ? `<p class="assistant-preference-error" role="alert">${C.esc(context.assistantPreferenceError)}</p>`
      : "";

    return `<section class="page-view assistant-launcher-page" aria-labelledby="assistant-page-title">
      <header class="assistant-page-header"><div class="assistant-page-heading"><p class="breadcrumb">个人 <span aria-hidden="true">/</span> 打开小助手</p><h1 id="assistant-page-title">让任务摘要，一直在手边。</h1><p class="assistant-page-description">与主窗口共享同一份快照，随时查看，轻松回到详情。</p></div><img class="assistant-launcher-image" src="/assets/assistant/assistant-window.png" alt="" aria-hidden="true"></header>
      <section class="assistant-launcher-card panel" aria-labelledby="assistant-launcher-title"><div class="assistant-preview-stage"><div class="assistant-preview-stage-heading"><strong>助手预览</strong><span>示意效果</span></div>${previewMarkup(snapshot)}<p class="assistant-preview-caption">预览示意，不代表助手已打开</p></div><div class="assistant-launcher-copy"><div class="assistant-window-status${preferences.assistant_visible && available ? " is-visible" : ""}" role="status"><span aria-hidden="true"></span>${C.esc(status)}</div><h2 id="assistant-launcher-title">把专注留给当前工作</h2><p class="assistant-launcher-description">查看摘要，无需反复切换窗口。需要完整证据时，一键返回主窗口。</p><div class="assistant-launcher-actions">${C.button(primaryLabel, "show-assistant", { kind: "primary", className: "assistant-open-button", disabled: !loaded || !available || opening })}${C.button("返回工作台", "navigate", { className: "assistant-return-button", data: { route: "workbench" } })}</div>${actionMessage}<div class="assistant-preferences"><h3>窗口偏好</h3>${preferenceRow("assistant_on_top", "窗口置顶", pinDescription, preferences, available, saving)}${preferenceRow("remember_window_position", "记住窗口位置", positionDescription, preferences, available, saving)}${preferenceError}<p class="assistant-preferences-note">由桌面端保存窗口偏好</p></div></div></section>
      <section class="assistant-feature-grid" aria-label="悬浮助手功能说明"><article class="assistant-feature-card panel"><div><span class="assistant-feature-index">01</span><h3>同一份快照</h3><p>摘要与主窗口引用同一份记录，查看详情不会重新发起分析。</p></div><img src="/assets/assistant/snapshot.png" alt="" aria-hidden="true"></article><article class="assistant-feature-card panel"><div><span class="assistant-feature-index">02</span><h3>专注当前任务</h3><p>在其他窗口工作时保留摘要入口，需要时快速回到完整详情。</p></div><img src="/assets/assistant/window-pin.png" alt="" aria-hidden="true"></article><article class="assistant-feature-card panel"><div><span class="assistant-feature-index">03</span><h3>记住你的习惯</h3><p>窗口位置与偏好保存在本机，下次打开，继续熟悉的工作方式。</p></div><img src="/assets/assistant/local-shield.png" alt="" aria-hidden="true"></article></section>
      <nav class="assistant-start-guide" aria-label="三步开始使用"><h2>三步开始使用</h2><div class="assistant-step-sequence"><div class="assistant-step"><span>01</span><strong>完成一次分析</strong></div><span class="assistant-step-chevron" aria-hidden="true">›</span><div class="assistant-step"><span>02</span><strong>打开悬浮助手</strong></div><span class="assistant-step-chevron" aria-hidden="true">›</span><div class="assistant-step"><span>03</span><strong>随时查看摘要</strong></div></div>${C.button("使用帮助 <span aria-hidden=\"true\">›</span>", "open-assistant-help", { className: "assistant-help-link" })}</nav>
    </section>`;
  }

  function render(context = {}) {
    return context.isAssistantWindow ? compactAssistant(context) : launcherPage(context);
  }

  window.IssueGatePages = window.IssueGatePages || {};
  window.IssueGatePages.assistant = Object.freeze({ title: "打开小助手", render, compactAssistant, launcherPage });
})();
