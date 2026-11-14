(() => {
  "use strict";

  const C = window.IssueGateComponents;
  const sections = Object.freeze([
    { id: "model", label: "模型与连接", icon: "icon-model.png" },
    { id: "retrieval", label: "检索资源", icon: "icon-search-resources.png" },
    { id: "data", label: "本地数据", icon: "icon-local-data.png" },
    { id: "appearance", label: "外观与快捷键", icon: "icon-appearance.png" },
    { id: "updates", label: "更新与诊断", icon: "icon-diagnostics.png" },
  ]);

  const activeSection = (value) => sections.some((item) => item.id === value) ? value : "model";
  const localIcon = (name, className = "") => `<img class="${C.esc(className)}" src="/assets/${C.esc(name)}" alt="" aria-hidden="true">`;

  function summaryCard(icon, label, value, hint, state = "") {
    return `<article class="settings-overview-card${state ? ` is-${C.esc(state)}` : ""}">${localIcon(icon, "settings-overview-icon")}<div class="settings-overview-copy"><span>${C.esc(label)}</span><strong>${C.esc(value)}</strong><small>${C.esc(hint)}</small></div></article>`;
  }

  function overview(context) {
    const models = Array.isArray(context.models?.models) ? context.models.models : [];
    const preferences = context.storeState?.preferences || {};
    const selectedId = context.settingsDraft?.selectedModel || preferences.selectedModel || context.models?.default_model || "";
    const selected = models.find((item) => item.id === selectedId);
    const modelName = selected ? selected.name || selected.id : selectedId || "未选择";
    const modelHint = models.length ? "来自 IssueGate 在线服务的可用模型" : "等待在线服务返回模型目录";
    const connectionValue = context.serviceReady ? "已连接" : "暂不可用";
    const connectionHint = context.serviceReady ? "issuegate.eu.cc 在线分析服务可用" : context.serviceError || "检查网络或稍后重试";
    const embedding = context.embedding;
    const semanticReady = embedding?.provider === "bge-m3" && embedding.ready === true && embedding.status === "ready" && embedding.semantic_ready !== false;
    const database = context.diagnostics?.database_available;
    const dataValue = database === false ? "暂不可用" : "本机优先";
    const dataHint = database === true ? "SQLite 已连接；快照与收藏保存在本机" : "快照、收藏与备注保存在本机";
    return `<div class="settings-overview-grid" aria-label="设置概览">
      ${summaryCard("icon-model.png", "默认模型", modelName, modelHint)}
      ${summaryCard("icon-search-resources.png", "服务端 BGE-M3", semanticReady ? "语义就绪" : "状态待确认", semanticReady ? "在线分析启用语义混合检索" : "可在检索资源中查看服务器状态", semanticReady ? "success" : "neutral")}
      ${summaryCard("icon-link.png", "在线服务", connectionValue, connectionHint, context.serviceReady ? "success" : "danger")}
      ${summaryCard("icon-local-data.png", "数据存储", dataValue, dataHint, database === false ? "danger" : "")}
    </div>`;
  }

  function modelPanel(context) {
    const models = Array.isArray(context.models?.models) ? context.models.models : [];
    const selectedModel = context.settingsDraft?.selectedModel || context.storeState?.preferences?.selectedModel || context.models?.default_model || "";
    const options = models.map((item) => `<option value="${C.esc(item.id)}"${item.id === selectedModel ? " selected" : ""}>${C.esc(item.name || item.id)}${item.recommended ? " · 推荐" : ""}</option>`).join("");
    const serviceClass = context.serviceReady ? "is-success" : "is-danger";
    const serviceMessage = context.serviceReady
      ? "服务器负责 GitHub 与 DeepSeek 请求；客户端只发送 Issue 链接和模型选择。"
      : context.serviceError || "无法连接 IssueGate 在线服务。请检查网络后重试。";
    return `<section class="settings-panel settings-model-panel" aria-labelledby="settings-model-title">
      <header class="settings-panel-heading"><div><p class="settings-panel-kicker">在线服务配置</p><h2 id="settings-model-title">模型与连接</h2><p>GitHub 与 DeepSeek 凭据由 IssueGate 服务器安全管理；客户端不会保存服务端密钥。</p></div>${C.badge(context.serviceReady ? "在线服务已连接" : "在线服务不可用", context.serviceReady ? "success" : "neutral")}</header>
      <div class="settings-form-section"><div class="settings-step-heading"><span aria-hidden="true">01</span><div><h3>默认模型</h3><p>分析任务默认使用的模型</p></div></div>
        <select class="text-input settings-model-select" id="model-settings-select" data-field="settings-model" aria-label="默认模型"${models.length ? "" : " disabled"}>${options || "<option value=\"\">模型列表未返回</option>"}</select>
        <p class="field-hint">${C.esc(context.models?.message || (models.length ? "模型由在线服务提供。" : "在线模型目录尚未返回；不会用本地猜测填充。"))}</p>
      </div>
      <div class="settings-form-section"><div class="settings-step-heading"><span aria-hidden="true">02</span><div><h3>服务端凭据</h3><p>由 IssueGate 服务器保管</p></div></div>
        <p class="field-hint">GitHub 令牌和 DeepSeek API Key 不会打包进客户端，也不会随分析请求发往其他地址。</p>
      </div>
      <div class="settings-form-section settings-connection-section"><div class="settings-step-heading"><span aria-hidden="true">03</span><div><h3>在线服务状态</h3><p>检查网站、模型目录与分析接口</p></div></div>
        <div class="settings-connection-state ${serviceClass}" role="status" aria-live="polite"><span class="settings-state-dot" aria-hidden="true"></span><div><strong>${context.serviceReady ? "IssueGate 在线服务已连接" : "IssueGate 在线服务不可用"}</strong><p>${C.esc(serviceMessage)}</p></div>${C.button("刷新状态", "refresh-diagnostics")}</div>
      </div>
      <div class="settings-howto" aria-label="设置步骤"><div><span>1</span><strong>选择模型</strong><small>使用在线模型</small></div><div><span>2</span><strong>提交 Issue</strong><small>服务器执行分析</small></div><div><span>3</span><strong>查看记录</strong><small>结果保存在本机</small></div></div>
    </section>`;
  }

  function retrievalPanel(context) {
    const status = context.embedding;
    const isBge = status?.provider === "bge-m3";
    const ready = isBge && status?.status === "ready" && status?.ready === true && status?.semantic_ready !== false;
    const statusLabel = status ? `${status.status || "状态未返回"}${ready ? " · 语义可用" : status.ready === true ? " · 状态待确认" : " · 未就绪"}` : "在线服务尚未返回检索状态";
    const retrieval = status?.retrieval || (isBge && ready ? "BM25 + BGE-M3 (RRF)" : "BM25");
    const error = status?.error || context.embeddingError || "";
    const description = ready
      ? "服务器已启用 BGE-M3，在线分析使用语义向量与 BM25 混合检索。"
      : isBge
        ? "BGE-M3 由服务器加载和维护；客户端无需下载模型文件。"
        : status?.provider === "hash-lexical"
          ? "服务器当前使用关键词与词法哈希检索，BGE-M3 语义增强不可用。"
          : "请刷新状态；语义模型由 IssueGate 服务器管理。";
    return `<section class="settings-panel"><header class="settings-panel-heading"><div><p class="settings-panel-kicker">服务端状态</p><h2>检索资源</h2><p>${C.esc(description)}</p></div>${C.badge(ready ? "语义资源就绪" : isBge ? "BGE-M3 未就绪" : "状态未确认", ready ? "success" : "neutral")}</header>
      <dl class="diagnostic-list"><dt>分析服务</dt><dd>issuegate.eu.cc</dd><dt>提供方</dt><dd>${C.esc(status?.provider || "未返回")}</dd><dt>运行状态</dt><dd>${C.esc(statusLabel)}</dd><dt>语义就绪</dt><dd>${ready ? "是" : "否"}</dd><dt>当前检索方式</dt><dd>${C.esc(retrieval)}</dd></dl>
      ${error ? `<div class="inline-alert alert-danger" role="alert">${C.esc(error)}</div>` : ""}
    </section>`;
  }

  function dataPanel(context) {
    const diagnostics = context.diagnostics;
    const local = context.storeState || {};
    const records = (context.analyses || []).length;
    const imported = (local.importedSnapshots || []).length;
    const favorites = (local.favorites || []).length;
    return `<section class="settings-panel"><header class="settings-panel-heading"><div><p class="settings-panel-kicker">本机保存</p><h2>本地数据</h2><p>记录留在本机；冻结示例不计入 SQLite 记录数。</p></div>${C.badge(diagnostics?.database_available === true ? "SQLite 可读" : diagnostics?.database_available === false ? "SQLite 不可用" : "状态未返回", diagnostics?.database_available === true ? "success" : "neutral")}</header>
      <div class="local-data-counts"><article><strong>${records}</strong><span>SQLite 快照</span></article><article><strong>${imported}</strong><span>导入快照</span></article><article><strong>${favorites}</strong><span>收藏项</span></article></div>
      <dl class="diagnostic-list"><dt>数据库状态</dt><dd>${diagnostics?.database_available === true ? "可访问" : diagnostics?.database_available === false ? "不可访问" : "未返回"}</dd><dt>数据位置</dt><dd>%LOCALAPPDATA%\IssueGate</dd><dt>保存内容</dt><dd>分析快照、收藏、备注和界面偏好</dd></dl>
      ${C.button("打开本机数据文件夹", "open-data-directory")}
      <p class="field-hint">删除 SQLite 快照可在“分析记录”页选择后执行，并会先显示确认。</p>
    </section>`;
  }

  function appearancePanel(context) {
    const draft = context.settingsDraft || {};
    const prefs = context.storeState?.preferences || {};
    const win = context.windowPreferences || {};
    const onTop = typeof draft.assistantOnTop === "boolean" ? draft.assistantOnTop : context.storeState?.pinned === true;
    const remember = typeof draft.rememberWindowPosition === "boolean" ? draft.rememberWindowPosition : (win.remember_window_position ?? prefs.rememberWindowPosition ?? true);
    const startup = typeof draft.startupAssistant === "boolean" ? draft.startupAssistant : (win.startup_assistant ?? prefs.startupAssistant ?? false);
    const density = draft.density || prefs.density || "comfortable";
    const checked = (value) => value ? " checked" : "";
    return `<section class="settings-panel"><header class="settings-panel-heading"><div><p class="settings-panel-kicker">窗口偏好</p><h2>外观与快捷键</h2><p>窗口状态由桌面宿主管理；显示“不可用”时表示当前不是完整桌面运行环境。</p></div></header>
      <label class="field-label" for="density-select">内容密度</label><select class="text-input" id="density-select" data-field="settings-density"><option value="comfortable"${density === "comfortable" ? " selected" : ""}>舒适</option><option value="compact"${density === "compact" ? " selected" : ""}>紧凑</option></select>
      <label class="settings-check"><input type="checkbox" data-field="assistant-on-top"${checked(onTop)}><span><strong>保持置顶</strong><small>悬浮窗口显示在其他窗口上方。</small></span></label>
      <label class="settings-check"><input type="checkbox" data-field="remember-window-position"${checked(remember)}><span><strong>记住窗口位置</strong><small>保存主窗口与助手窗口的上次位置。</small></span></label>
      <label class="settings-check"><input type="checkbox" data-field="startup-assistant"${checked(startup)}><span><strong>启动时打开助手</strong><small>下次启动桌面客户端时自动显示悬浮助手。</small></span></label>
      <div class="hotkey-card"><span>唤起快捷键</span><kbd>Ctrl + Shift + G</kbd><small>${win.available === false ? "桌面窗口状态不可用" : win.hotkey_registered === true ? "系统已注册" : win.hotkey_registered === false ? "系统未注册或快捷键被占用" : "尚未返回注册状态"}</small></div>
    </section>`;
  }

  function updatesPanel(context) {
    const diagnostics = context.diagnostics;
    const checks = diagnostics ? [
      ["IssueGate 在线服务", context.serviceReady === true ? "已连接" : context.serviceError || "未连接"],
      ["SQLite", diagnostics.database_available === true ? "可访问" : diagnostics.database_available === false ? "不可访问" : "未返回"],
      ["服务端 BGE-M3", context.embedding?.status || "未返回"],
      ["系统", [diagnostics.platform, diagnostics.python_version].filter(Boolean).join(" · ") || "未返回"],
    ] : [];
    return `<section class="settings-panel"><header class="settings-panel-heading"><div><p class="settings-panel-kicker">客户端与服务</p><h2>更新与诊断</h2><p>诊断项只展示本机接口返回的状态；客户端版本未返回时保持未知。</p></div></header>
      <div class="inline-alert">当前客户端尚未提供自动更新服务。你可以检查在线分析服务、服务器 BGE-M3 状态和本机数据库。</div>
      <dl class="diagnostic-list">${checks.length ? checks.map(([name, value]) => `<dt>${C.esc(name)}</dt><dd>${C.esc(value)}</dd>`).join("") : `<dt>诊断</dt><dd>尚未获取诊断信息</dd>`}<dt>客户端版本</dt><dd>${C.esc(diagnostics?.client_version || "未返回")}</dd></dl>
      ${C.button("刷新诊断", "refresh-diagnostics")}${C.button("检查更新", "check-updates")}
      <div class="diagnostic-empty">${C.assetMarkup("10", "diagnostics-empty", "empty-art")}<span>诊断结果来自最近一次本机检查。</span></div>
    </section>`;
  }

  function navigation(context, section) {
    return `<div class="settings-navigation-card"><nav class="settings-navigation" aria-label="设置分类">${sections.map((item) => `<button class="settings-tab${item.id === section ? " is-active" : ""}" type="button" data-action="settings-section" data-settings-section="${item.id}" aria-current="${item.id === section ? "page" : "false"}">${localIcon(item.icon, "settings-icon")}<span>${C.esc(item.label)}</span></button>`).join("")}</nav><div class="settings-nav-note"><strong>设置说明</strong><p>这里选择模型并查看服务器状态；服务器凭据由 IssueGate 管理，本机偏好和分析记录保存在此设备。</p></div></div>`;
  }

  function securityPanel(context) {
    return `<section class="settings-side-card settings-security-card" aria-labelledby="settings-security-title"><h2 id="settings-security-title">令牌由 IssueGate 服务器管理</h2><p>客户端不保存 GitHub 令牌或 DeepSeek API Key。</p>${localIcon("security-vault.png", "settings-vault-image")}<ul class="settings-security-list"><li>${localIcon("icon-security.png")}<span><strong>服务端保管</strong><small>上游凭据仅由在线服务使用。</small></span></li><li>${localIcon("icon-document.png")}<span><strong>客户端不转发密钥</strong><small>分析请求只包含 Issue 链接与模型选择。</small></span></li><li>${localIcon("icon-remove.png")}<span><strong>记录留在本机</strong><small>分析结果保存在此 Windows 用户的 SQLite 数据库。</small></span></li></ul></section>`;
  }

  function troubleshootingPanel() {
    return `<section class="settings-side-card settings-troubleshooting-card"><h2>连接遇到问题？</h2><p>按顺序检查以下项目：</p><ol><li>确认电脑可以访问互联网</li><li>检查 IssueGate 在线服务状态</li><li>查看诊断信息并稍后重试</li></ol><button class="settings-diagnostics-link" type="button" data-action="settings-section" data-settings-section="updates">前往更新与诊断 <span aria-hidden="true">→</span></button></section>`;
  }

  const panelFor = Object.freeze({ model: modelPanel, retrieval: retrievalPanel, data: dataPanel, appearance: appearancePanel, updates: updatesPanel });

  function render(context = {}) {
    const section = activeSection(context.settingsSection || context.section);
    const modelPanelMarkup = panelFor[section](context);
    return `<section class="page-view settings-page"><header class="settings-header"><div><p class="breadcrumb">个人 <span aria-hidden="true">/</span> 设置</p><h1>设置</h1><p class="page-description">管理连接、检索状态、本机数据与窗口偏好。</p></div><div class="settings-header-art"><span>设置概览</span>${localIcon("settings-control-console.png", "settings-console-image")}</div></header>
      ${overview(context)}
      <div class="settings-workspace">${navigation(context, section)}<div class="settings-main-panel">${modelPanelMarkup}</div><aside class="settings-context-rail" aria-label="设置说明">${securityPanel(context)}${troubleshootingPanel()}</aside></div>
      <footer class="settings-actions"><span>本页更改保存后生效。</span><div>${C.button("取消", "cancel-settings")}${C.button("保存设置", "save-settings", { kind: "primary", disabled: context.settingsSaving === true })}</div></footer>
    </section>`;
  }

  window.IssueGatePages = window.IssueGatePages || {};
  window.IssueGatePages.settings = Object.freeze({ title: "设置", sections, render, activeSection });
})();
