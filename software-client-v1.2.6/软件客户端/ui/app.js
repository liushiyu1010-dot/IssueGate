(() => {
  "use strict";

  const routes = Object.freeze({
    workbench: { title: "工作台", page: "workbench" },
    history: { title: "分析记录", page: "history" },
    favorites: { title: "收藏夹", page: "favorites" },
    detail: { title: "示例回放与判断详情", page: "detail" },
    usage: { title: "用量与费用", page: "usage" },
    assistant: { title: "打开小助手", page: "assistant" },
    settings: { title: "设置", page: "settings" },
    help: { title: "帮助中心", page: "help" },
  });
  const nav = [
    ["workbench", "工作台", "01-workbench.png"], ["history", "分析记录", "02-history.png"], ["favorites", "收藏夹", "03-favorites.png"],
    ["detail", "示例回放", "04-replay.png"], ["usage", "用量与费用", "05-billing.png"],
    ["assistant", "打开小助手", "06-assistant.png"], ["settings", "设置", "07-settings.png"], ["help", "帮助中心", "08-help.png"],
  ];

  const isAssistantWindow = typeof window !== "undefined" && new URLSearchParams(window.location?.search || "").get("window") === "assistant";
  const initialWindowLayout = () => {
    if (isAssistantWindow) return "windowed";
    const value = typeof window !== "undefined" && (window.IssueGateWindowLayout || document.documentElement?.dataset.windowLayout);
    return value === "windowed" ? "windowed" : "maximized";
  };
  window.IssueGateApp = Object.freeze({ routes, start, isAssistantWindow });

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
  }

  function start() {
    const root = document.getElementById("app-root");
    if (!root || root.dataset.started === "true") return;
    root.dataset.started = "true";

    const C = window.IssueGateComponents;
    const api = window.IssueGateApi.createApi();
    const store = window.IssueGateStore.createStore();
    const demo = window.IssueGatePages.detail.frozenExample;
    const context = {
      route: "workbench", issueUrl: "", mode: "quick", selectedModel: "", models: null,
      serviceReady: false, serviceError: "正在检查 IssueGate 在线服务…", serviceHealth: null, embedding: null,
      diagnostics: null, windowPreferences: { available: false }, windowPreferencesLoaded: false,
      assistantActionLoading: false, assistantActionError: "", assistantPreferenceSaving: false, assistantPreferenceError: "",
      settingsSection: "model", settingsDraft: null,
      settingsSaving: false,
      analyses: [], activeRecord: demo, recordCache: { [demo.analysis_id]: demo }, recordLoading: "",
      error: "", noticeTitle: "操作未完成", systemMessage: "", running: false, abortController: null, historySource: "real",
      historyFilter: "all", historyQuery: "", historyExpandedGroups: {}, historyNoteDraftId: "", favoriteActiveId: "",
      favoriteQuery: "", favoriteType: "all", favoriteSource: "all", favoriteNoteDrafts: {}, favoriteNoteFeedback: {}, favoriteSelectedIds: [], favoriteArrangeMode: false, favoriteManageGroups: false, favoriteBatchGroup: "", favoriteLoadError: store.getLoadError(),
      selectedEvidenceId: "E01", showAllEvidence: false, evidenceQuery: "", evidenceType: "all", detailTab: "judgment",
      detailView: "overview", detailOrigin: "replay", detailTitleExpanded: false,
      windowLayout: initialWindowLayout(),
      replyMode: "preview", replyBuffer: "", replyDraftId: "", replyDraftBuffers: {}, replyDraftFeedback: {},
      analysisNoteDraft: "", analysisNoteDraftId: "", analysisNoteDrafts: {}, analysisNoteFeedback: {},
      historyNoteDraft: "", favoriteNoteDraft: "", favoriteNoteDraftId: "",
      selectedUsageId: demo.analysis_id, usageRange: "all", usageQuery: "", usageModel: "all", usageSource: "all", usagePage: 1, usagePageSize: 5, usageDrawerId: "", confirmation: null,
      helpQuery: "", helpSearchResults: [], helpSearchIndex: -1, helpSearchOpen: false, helpExpandedFaq: {}, helpHighlightId: "",
    };
    let currentRoute = isAssistantWindow ? "assistant" : context.route;
    let renderQueued = false;
    let historyLayoutObserver = null;
    let historyLayoutFrame = null;
    let favoriteGroupResizeObserver = null;
    let embeddingPollTimer = null;
    let embeddingPollInFlight = false;
    const favoriteLoads = new Set();
    const favoriteLoadErrors = new Set();

    function setMessage(message) {
      context.systemMessage = String(message || "");
      render();
    }

    function showNotice(message, title = "操作未完成") {
      context.noticeTitle = title;
      context.error = String(message || "");
      render();
    }

    function applicationShell(pageMarkup, state) {
      if (isAssistantWindow) {
        return `<div class="assistant-application" data-density="${C.esc(state.preferences?.density || "comfortable")}">${pageMarkup}<footer class="assistant-statusbar" id="global-status" aria-live="polite">${C.esc(context.systemMessage || (context.serviceReady ? "本机服务已连接" : context.serviceError))}</footer></div>`;
      }
      const selectedRoute = currentRoute === "detail" ? "detail" : currentRoute;
      const navigation = nav.map(([id, label, icon], index) => {
        const active = id === selectedRoute || (id === "detail" && currentRoute === "detail");
        const separator = index === 5 ? `<span class="navigation-divider" aria-hidden="true"></span><p class="sidebar-kicker sidebar-personal">个人</p>` : "";
        return `${separator}<button class="nav-item${active ? " is-active" : ""}" type="button" data-action="navigate" data-route="${id}"${active ? ' aria-current="page"' : ""} title="${label}"><img class="nav-icon" src="/assets/icons/sidebar/${icon}" alt="" aria-hidden="true"><span class="nav-label">${label}</span></button>`;
      }).join("");
      const task = state.task || {};
      const localStatus = context.serviceReady ? "本地服务已连接" : context.serviceError || "本地服务待连接";
      const footerStatus = currentRoute === "workbench" ? "本地快照 · 先有证据，再生成结论" : localStatus;
      return `<div class="application stable-canvas" data-density="${C.esc(state.preferences?.density || "comfortable")}" data-layout="${C.esc(context.windowLayout)}">
        <div class="workspace-frame"><aside class="sidebar" aria-label="主导航"><div class="sidebar-brand"><span class="ig-brand-logo ig-brand-mask" role="img" aria-label="IssueGate"></span><span><small>证据驱动的 Issue 分诊</small></span></div><p class="sidebar-kicker">工作区</p><nav class="primary-navigation" aria-label="页面">${navigation}</nav><div class="sidebar-note"><img class="sidebar-note-icon" src="/assets/icons/sidebar/09-local.png" alt="" aria-hidden="true"><div><span class="sidebar-note-label">运行方式</span><strong>本机优先</strong><span>快照、收藏与备注保存在本机</span></div></div></aside>
          <main class="main-content" id="main-content" data-stable-canvas="true" tabindex="-1">${pageMarkup}</main>
        </div>
        <footer class="statusbar" id="global-status" aria-label="应用状态" aria-live="polite"><span><span class="status-dot${context.serviceReady ? " is-ready" : ""}" aria-hidden="true"></span>${C.esc(context.systemMessage || footerStatus)}</span><span>${task.status === "running" ? "分析任务正在运行" : task.id ? `共享任务：${C.esc(task.status || "idle")}` : "本地保存 · 先有证据，再生成结论"}</span></footer>
        <dialog class="confirmation-dialog" id="confirm-dialog" aria-labelledby="confirm-title"><form method="dialog"><p class="eyebrow">LOCAL DATA ACTION</p><h2 id="confirm-title">${C.esc(context.confirmation?.title || "确认操作")}</h2><p>${C.esc(context.confirmation?.message || "")}</p><div class="dialog-actions"><button class="button button-secondary" value="cancel" data-action="cancel-confirm">取消</button><button class="button button-danger" type="button" data-action="confirm-action">${C.esc(context.confirmation?.confirmLabel || "确认")}</button></div></form></dialog>
        <dialog class="notice-dialog" id="notice-dialog" aria-labelledby="notice-title" aria-describedby="notice-message"><form method="dialog"><p class="eyebrow">ISSUEGATE 提示</p><h2 id="notice-title">${C.esc(context.noticeTitle || "操作未完成")}</h2><p id="notice-message">${C.esc(context.error || "")}</p><div class="dialog-actions"><button class="button button-primary" type="submit" autofocus>知道了</button></div></form></dialog>
      </div>`;
    }

    function openFavoriteGroupDialog(mode, group = null) {
      context.favoriteGroupDialog = { mode, groupId: group?.id || "", name: group?.name || "", error: "" };
      render();
    }

    function handleFavoriteGroupSubmit(event, form) {
      event.preventDefault();
      const dialog = context.favoriteGroupDialog;
      if (!dialog) return;
      const field = form.querySelector('[name="name"]');
      const name = String(field?.value ?? dialog.name ?? "").trim();
      const groups = store.getState().groups;
      const existing = groups.find((item) => item.id === dialog.groupId);
      const duplicate = groups.some((item) => item.id !== dialog.groupId && item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
      let saved = false;

      if (!name) dialog.error = "请输入分组名称。";
      else if (name.length > 40) dialog.error = "分组名称最多 40 个字符。";
      else if (duplicate) dialog.error = "已有同名分组，请换一个名称。";
      else if (dialog.mode === "rename" && !existing) dialog.error = "该分组已不存在，请刷新后重试。";
      else if (dialog.mode !== "rename" && groups.length >= 30) dialog.error = "最多可创建 30 个分组。";
      else {
        const groupId = dialog.mode === "rename" ? dialog.groupId : `group-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        saved = dialog.mode === "rename" ? store.renameGroup(groupId, name) : store.addGroup(groupId, name);
        if (!saved) dialog.error = "无法保存分组更改，请检查本机存储后重试。";
      }

      if (!saved) {
        dialog.name = field?.value ?? name;
        render();
        return;
      }

      context.favoriteGroupDialog = null;
      context.systemMessage = dialog.mode === "rename" ? "分组名称已更新。" : "收藏分组已创建。";
      render();
    }

    function pageContext(state) {
      const cachedRecord = resolveRecord(state.activeId);
      const activeRecord = cachedRecord || (context.activeRecord && context.activeRecord.analysis_id === state.activeId ? context.activeRecord : null);
      return {
        ...context,
        storeState: state,
        analyses: context.analyses,
        recordCache: context.recordCache,
        importedSnapshots: state.importedSnapshots,
        activeRecord,
        record: activeRecord,
        isAssistantWindow,
        settingsSection: context.settingsSection,
        settingsDraft: context.settingsDraft,
        settingsSaving: context.settingsSaving,
        windowPreferences: context.windowPreferences,
        windowPreferencesLoaded: context.windowPreferencesLoaded,
        assistantActionLoading: context.assistantActionLoading,
        assistantActionError: context.assistantActionError,
        assistantPreferenceSaving: context.assistantPreferenceSaving,
        assistantPreferenceError: context.assistantPreferenceError,
        diagnostics: context.diagnostics,
        serviceReady: context.serviceReady,
        serviceError: context.serviceError,
        windowLayout: context.windowLayout,
      };
    }

    function routeMarkup(state) {
      if (currentRoute === "favorites") ensureFavoriteEvidenceRecords(state);
      if (routes[currentRoute]) return window.IssueGatePages[routes[currentRoute].page].render(pageContext(state));
      return `<section class="page-view"><p class="breadcrumb">个人</p><h1>页面不存在</h1></section>`;
    }

    function clearHistoryLayoutObserver() {
      historyLayoutObserver?.disconnect();
      historyLayoutObserver = null;
    }

    function syncFavoriteGroupOverflow() {
      const scroller = root.querySelector(".fv-group-scroll");
      const button = root.querySelector(".fv-group-next");
      if (!scroller || !button) return;

      const direction = window.IssueGatePages.favorites.groupOverflowDirection(scroller);
      button.hidden = !direction;
      if (!direction) return;
      button.dataset.direction = direction;
      const label = direction === "next" ? "查看更多分组" : "返回前面的分组";
      button.setAttribute("aria-label", label);
      button.title = label;
    }

    function bindFavoriteGroupOverflow() {
      favoriteGroupResizeObserver?.disconnect();
      favoriteGroupResizeObserver = null;
      const scroller = root.querySelector(".fv-group-scroll");
      if (!scroller) return;

      scroller.addEventListener("scroll", syncFavoriteGroupOverflow, { passive: true });
      syncFavoriteGroupOverflow();
      if (typeof ResizeObserver === "function") {
        favoriteGroupResizeObserver = new ResizeObserver(syncFavoriteGroupOverflow);
        favoriteGroupResizeObserver.observe(scroller);
      }
    }

    function isDesktopHistoryLayout() {
      // The desktop shell uses a stable canvas.  Its visible viewport may get
      // shorter, but history cards must keep their intrinsic dimensions
      // instead of being rewritten to the current window height.
      if (root.querySelector(".application.stable-canvas")) return false;
      return typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 1200px)").matches;
    }

    function syncHistoryLayout() {
      const layout = root.querySelector(".ig-records-page .history-layout");
      const listColumn = layout?.querySelector(".history-list-column");
      const listCard = layout?.querySelector(".history-list-card");
      const detailCard = layout?.querySelector(".history-detail-card");
      if (!layout || !listColumn || !listCard || !detailCard) return;

      // On the stable desktop canvas, the detail card defines the records row.
      // Collapse the list while measuring so its many entries cannot increase
      // the row's intrinsic height, then give the list the measured detail
      // height and let its own scroller show the remaining records.
      if (layout.closest("[data-stable-canvas='true']")) {
        layout.style.height = "";
        listColumn.style.height = "";
        listCard.style.height = "0px";
        listCard.style.flex = "0 0 0";
        clearHistoryLayoutObserver();
        const detailHeight = Math.ceil(detailCard.getBoundingClientRect().height);
        if (!detailHeight) {
          listCard.style.height = "";
          listCard.style.flex = "";
          return;
        }
        layout.style.height = `${detailHeight}px`;
        listColumn.style.height = `${detailHeight}px`;
        listCard.style.height = "100%";
        listCard.style.flex = "1 1 auto";
        if (typeof ResizeObserver === "function") {
          historyLayoutObserver = new ResizeObserver(() => scheduleHistoryLayoutSync());
          historyLayoutObserver.observe(detailCard);
        }
        return;
      }

      layout.style.height = "";
      listColumn.style.height = "";
      listCard.style.height = "";
      listCard.style.flex = "";
      clearHistoryLayoutObserver();
      if (!isDesktopHistoryLayout()) return;

      // The records page owns the viewport on desktop. Keep the shared row
      // inside the space left below its header and filter controls so the
      // page itself never needs a second scrollbar.
      const availableHeight = layout.clientHeight;

      // Remove the long list from the grid's intrinsic height calculation,
      // then use the detail card's natural height as the shared row height.
      listCard.style.height = "0px";
      listCard.style.flex = "0 0 0";
      const detailHeight = Math.ceil(detailCard.getBoundingClientRect().height);
      if (!detailHeight) {
        listCard.style.height = "";
        return;
      }
      const boundedHeight = availableHeight > 0 ? Math.min(detailHeight, availableHeight) : detailHeight;
      layout.style.height = `${boundedHeight}px`;
      listColumn.style.height = `${boundedHeight}px`;
      listCard.style.height = "100%";
      listCard.style.flex = "1 1 auto";

      if (typeof ResizeObserver === "function") {
        historyLayoutObserver = new ResizeObserver(() => scheduleHistoryLayoutSync());
        historyLayoutObserver.observe(detailCard);
      }
    }

    function scheduleHistoryLayoutSync() {
      if (historyLayoutFrame !== null) return;
      const callback = () => {
        historyLayoutFrame = null;
        syncHistoryLayout();
      };
      historyLayoutFrame = typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame(callback)
        : typeof window.setTimeout === "function"
          ? window.setTimeout(callback, 0)
          : null;
    }

    function render(restoreFocus = null) {
      const state = store.getState();
      clearHistoryLayoutObserver();
      favoriteGroupResizeObserver?.disconnect();
      favoriteGroupResizeObserver = null;
      document.title = isAssistantWindow ? "IssueGate · 悬浮助手" : `IssueGate · ${routes[currentRoute]?.title || currentRoute}`;
      root.innerHTML = applicationShell(routeMarkup(state), state);
      // Help pages may render their initial result list from the query alone.
      // Keep Esc/close semantics authoritative at the app shell level so a
      // closed local search never leaves a stale overlay in the DOM.
      if (currentRoute === "help" && context.helpQuery.trim() && !context.helpSearchOpen) {
        root.querySelector("[data-help-search-results]")?.remove();
        root.querySelector('[data-field="help-search"]')?.setAttribute("aria-expanded", "false");
      }
      const confirmDialog = root.querySelector("#confirm-dialog");
      confirmDialog?.addEventListener("cancel", () => { context.confirmation = null; });
      if (context.confirmation) confirmDialog?.showModal?.();
      const favoriteGroupDialog = root.querySelector("#favorite-group-dialog");
      favoriteGroupDialog?.addEventListener("cancel", () => { context.favoriteGroupDialog = null; });
      if (context.favoriteGroupDialog) {
        favoriteGroupDialog?.showModal?.();
        root.querySelector('[data-field="favorite-group-name"]')?.focus();
      }
      const noticeDialog = root.querySelector("#notice-dialog");
      const clearNotice = () => { context.error = ""; context.noticeTitle = "操作未完成"; };
      noticeDialog?.addEventListener("cancel", clearNotice);
      noticeDialog?.addEventListener("close", clearNotice);
      if (context.error) noticeDialog?.showModal?.();
      if (restoreFocus?.field) {
        const field = root.querySelector(`[data-field="${restoreFocus.field}"]`);
        field?.focus();
        if (typeof restoreFocus.start === "number" && field?.setSelectionRange) field.setSelectionRange(restoreFocus.start, restoreFocus.end ?? restoreFocus.start);
      }
      bindAssets(root);
      bindFavoriteGroupOverflow();
      ensureActiveRecord(state);
      scheduleHistoryLayoutSync();
    }

    window.addEventListener?.("resize", () => {
      scheduleHistoryLayoutSync();
      syncFavoriteGroupOverflow();
    }, { passive: true });

    window.addEventListener?.("issuegate-window-layout", (event) => {
      const requested = event?.detail?.layout || window.IssueGateWindowLayout || document.documentElement?.dataset.windowLayout;
      const next = requested === "windowed" ? "windowed" : "maximized";
      if (context.windowLayout === next) return;
      context.windowLayout = next;
      render();
    });

    let assetManifestPromise;
    function bindAssets(scope) {
      if (!assetManifestPromise) assetManifestPromise = fetch("/assets/asset-manifest.json", { headers: { Accept: "application/json" } }).then((response) => {
        if (!response.ok) throw new Error("资产清单不可用");
        return response.json();
      });
      assetManifestPromise.then((manifest) => {
        for (const image of scope.querySelectorAll("img[data-asset-page][data-asset-slot]")) {
          const asset = manifest.assets?.find((item) => item.page === image.dataset.assetPage && item.slot === image.dataset.assetSlot)
            || manifest.alternates?.find((item) => item.page === image.dataset.assetPage && item.slot === image.dataset.assetSlot);
          if (!asset?.webp || asset.webp.startsWith("/") || asset.webp.split("/").includes("..")) { image.hidden = true; continue; }
          image.src = `/assets/${asset.webp.split("/").map(encodeURIComponent).join("/")}`;
        }
      }).catch(() => scope.querySelectorAll("img[data-asset-page]").forEach((image) => { image.hidden = true; }));
    }

    const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

    function detailRecordId(fallback = "", target = null) {
      const targetId = target?.closest?.("[data-record-id]")?.dataset.recordId;
      const noteId = root.querySelector('[data-field="analysis-note"]')?.closest?.("[data-record-id]")?.dataset.recordId;
      const replyId = root.querySelector('[data-field="reply-draft"]')?.closest?.("[data-record-id]")?.dataset.recordId;
      const pageId = root.querySelector(".detail-page[data-record-id], .replay-page[data-record-id]")?.dataset.recordId;
      return String(targetId || noteId || replyId || pageId || fallback || store.getState().activeId || context.activeRecord?.analysis_id || "");
    }

    function captureDetailDrafts() {
      const id = detailRecordId();
      if (!id) return;
      const note = root.querySelector('[data-field="analysis-note"]');
      if (note) {
        context.analysisNoteDrafts = { ...context.analysisNoteDrafts, [id]: String(note.value ?? "") };
        context.analysisNoteDraftId = id;
        context.analysisNoteDraft = String(note.value ?? "");
      }
      const reply = root.querySelector('[data-field="reply-draft"]');
      if (reply) {
        context.replyDraftBuffers = { ...context.replyDraftBuffers, [id]: String(reply.value ?? "") };
        context.replyBuffer = String(reply.value ?? "");
      }
    }

    function syncDetailDraftState(id, record = resolveRecord(id)) {
      if (!id) return;
      const saved = store.getState();
      const noteKey = `analysis:${id}`;
      if (!hasOwn(context.analysisNoteDrafts, id)) {
        context.analysisNoteDrafts = {
          ...context.analysisNoteDrafts,
          [id]: typeof saved.notes?.[noteKey] === "string" ? saved.notes[noteKey] : "",
        };
      }
      context.analysisNoteDraftId = id;
      context.analysisNoteDraft = context.analysisNoteDrafts[id] ?? "";
      if (!hasOwn(context.replyDraftBuffers, id)) {
        const value = hasOwn(saved.replyDrafts, id)
          ? saved.replyDrafts[id]
          : typeof record?.reply_draft === "string" ? record.reply_draft : "";
        context.replyDraftBuffers = { ...context.replyDraftBuffers, [id]: value };
      }
      context.replyDraftId = hasOwn(context.replyDraftBuffers, id) ? id : "";
      context.replyBuffer = hasOwn(context.replyDraftBuffers, id) ? context.replyDraftBuffers[id] : "";
    }

    function detailRecord(id = detailRecordId()) {
      if (!id) return null;
      return resolveRecord(id)
        || (context.activeRecord?.analysis_id === id ? context.activeRecord : null)
        || (id === demo.analysis_id ? demo : null);
    }

    function visibleReplyDraft(id, record = resolveRecord(id)) {
      const editor = root.querySelector('[data-field="reply-draft"]');
      if (editor) return String(editor.value ?? "");
      if (context.replyDraftId === id && typeof context.replyBuffer === "string") return context.replyBuffer;
      const saved = store.getState().replyDrafts || {};
      if (hasOwn(saved, id)) return saved[id];
      if (hasOwn(context.replyDraftBuffers, id)) return context.replyDraftBuffers[id];
      return typeof record?.reply_draft === "string" ? record.reply_draft : "";
    }

    function replyDraftStorageMatches(id, value) {
      try {
        const storage = window.localStorage;
        const raw = storage?.getItem(window.IssueGateStore.STORAGE_KEY);
        if (!raw) return false;
        const saved = JSON.parse(raw);
        return saved?.replyDrafts?.[id] === String(value ?? "").slice(0, 12000);
      } catch { return false; }
    }

    function persistReplyDraft(id, value) {
      const normalized = String(value ?? "").slice(0, 12000);
      if (!id) return false;
      context.replyDraftBuffers = { ...context.replyDraftBuffers, [id]: normalized };
      context.replyBuffer = normalized;
      context.replyDraftId = id;
      store.setReplyDraft(id, normalized);
      const saved = store.getState().replyDrafts?.[id] === normalized && replyDraftStorageMatches(id, normalized);
      context.replyDraftFeedback = {
        ...context.replyDraftFeedback,
        [id]: saved ? "回复草稿已保存到本机。" : "草稿仍在当前页面中，但未能写入本机存储；请重试。",
      };
      return saved;
    }

    function resetDetailUiState(id, record) {
      captureDetailDrafts();
      context.selectedEvidenceId = "";
      context.showAllEvidence = false;
      context.evidenceQuery = "";
      context.evidenceType = "all";
      context.detailTab = "judgment";
      context.detailView = "overview";
      context.detailTitleExpanded = false;
      context.replyMode = "preview";
      context.replyDraftFeedback = { ...context.replyDraftFeedback, [id]: "" };
      context.analysisNoteFeedback = { ...context.analysisNoteFeedback, [id]: "" };
      syncDetailDraftState(id, record);
    }

    function focusDetailField(selectors, view = "followup") {
      context.detailView = view;
      render();
      const field = selectors.map((selector) => root.querySelector(selector)).find(Boolean);
      field?.focus?.({ preventScroll: true });
      field?.scrollIntoView?.({ block: "nearest" });
    }

    function ensureActiveRecord(state = store.getState()) {
      const id = state.activeId;
      if (!id || id === demo.analysis_id || state.importedSnapshots.some((item) => item.localId === id) || context.recordCache[id] || context.recordLoading === id) return;
      if (!context.analyses.some((item) => item.analysis_id === id)) return;
      context.recordLoading = id;
      api.getAnalysis(id).then((record) => {
        context.recordCache[id] = record;
        context.activeRecord = record;
        syncDetailDraftState(id, record);
      }).catch((error) => {
        context.recordCache[id] = null;
        context.systemMessage = error.message;
      }).finally(() => {
        context.recordLoading = "";
        render();
      });
    }

    function ensureFavoriteEvidenceRecords(state) {
      const records = context.analyses.map((item) => item.analysis_id).filter(Boolean);
      for (const favoriteId of state.favorites || []) {
        const recordId = records.filter((id) => favoriteId.startsWith(`${id}:evidence:`)).sort((a, b) => b.length - a.length)[0];
        if (!recordId || context.recordCache[recordId] || favoriteLoads.has(recordId) || favoriteLoadErrors.has(recordId)) continue;
        favoriteLoads.add(recordId);
        api.getAnalysis(recordId).then((record) => { context.recordCache[recordId] = record; })
          .catch((error) => { favoriteLoadErrors.add(recordId); context.recordError = error.message; })
          .finally(() => { favoriteLoads.delete(recordId); render(); });
      }
    }

    function resolveRecord(id) {
      if (!id || id === demo.analysis_id) return demo;
      const imported = store.getState().importedSnapshots.find((item) => item.localId === id);
      return imported ? { ...imported.snapshot, analysis_id: id, source: "local-import", isImported: true } : context.recordCache[id] || null;
    }

    function openRecord(id, detail = true, origin = "") {
      if (!id) return;
      captureDetailDrafts();
      store.setActiveId(id);
      context.activeRecord = resolveRecord(id);
      if (detail) {
        currentRoute = "detail";
        context.detailOrigin = origin === "history" || origin === "replay"
          ? origin
          : id === demo.analysis_id ? "replay" : "history";
        resetDetailUiState(id, context.activeRecord);
      } else if (origin === "history" || origin === "replay") {
        context.detailOrigin = origin;
        syncDetailDraftState(id, context.activeRecord);
      }
      render();
      if (!context.activeRecord && context.analyses.some((record) => record.analysis_id === id)) {
        api.getAnalysis(id).then((record) => {
          context.recordCache[id] = record;
          context.activeRecord = record;
          syncDetailDraftState(id, record);
          render();
        })
          .catch((error) => setMessage(error.message));
      }
    }

    function navigate(route) {
      if (!routes[route]) return;
      currentRoute = route;
      context.error = "";
      if (route === "settings") beginSettingsDraft();
      if (route === "detail") {
        const activeId = store.getState().activeId;
        context.activeRecord = resolveRecord(activeId) || demo;
        context.detailOrigin = "replay";
        syncDetailDraftState(activeId || demo.analysis_id, context.activeRecord);
      }
      render();
      document.getElementById("main-content")?.focus({ preventScroll: true });
      if (route === "settings" && context.settingsSection === "retrieval") void refreshEmbeddingStatus();
    }

    function scheduleEmbeddingPoll() {
      if (embeddingPollTimer !== null || typeof window.setTimeout !== "function") return;
      embeddingPollTimer = window.setTimeout(async () => {
        embeddingPollTimer = null;
        await refreshEmbeddingStatus();
      }, 1200);
    }

    function updateEmbeddingPollSchedule() {
      if (context.embedding?.provider === "bge-m3" && ["loading", "downloading"].includes(context.embedding.status)) {
        scheduleEmbeddingPoll();
      } else if (embeddingPollTimer !== null) {
        window.clearTimeout?.(embeddingPollTimer);
        embeddingPollTimer = null;
      }
    }

    async function refreshEmbeddingStatus() {
      if (embeddingPollInFlight) return;
      embeddingPollInFlight = true;
      const wasServiceReady = context.serviceReady;
      try {
        context.embedding = await api.getEmbeddingStatus();
        const readiness = api.getAnalysisReadiness({
          health: context.serviceHealth,
          models: context.models,
          embedding: context.embedding,
        });
        context.serviceReady = readiness.ready;
        context.serviceError = readiness.message;
        context.embeddingError = "";
        updateEmbeddingPollSchedule();
        if (currentRoute === "settings" || (currentRoute === "workbench" && wasServiceReady !== context.serviceReady)) render();
      } catch (error) {
        context.embedding = null;
        context.embeddingError = error.message;
        context.serviceReady = false;
        context.serviceError = "无法读取服务器 BGE-M3 语义状态";
        updateEmbeddingPollSchedule();
        if (currentRoute === "settings" || (currentRoute === "workbench" && wasServiceReady)) render();
      } finally {
        embeddingPollInFlight = false;
      }
    }

    function refreshAnalyses() {
      return api.listAnalyses().then((payload) => {
        context.analyses = Array.isArray(payload.analyses) ? payload.analyses : [];
        for (const record of context.analyses) {
          if (!record.analysis_id) continue;
          if (!(record.analysis_id in context.recordCache)) context.recordCache[record.analysis_id] = null;
          favoriteLoadErrors.delete(record.analysis_id);
        }
        return context.analyses;
      });
    }

    function beginSettingsDraft() {
      const saved = store.getState();
      const preferences = saved.preferences || {};
      const native = context.windowPreferences || {};
      context.settingsDraft = {
        selectedModel: context.selectedModel || preferences.selectedModel || context.models?.default_model || "",
        density: preferences.density || "comfortable",
        assistantOnTop: native.available === true ? native.assistant_on_top === true : saved.pinned === true,
        rememberWindowPosition: native.available === true ? native.remember_window_position === true : preferences.rememberWindowPosition !== false,
        startupAssistant: native.available === true ? native.startup_assistant === true : preferences.startupAssistant === true,
      };
    }

    async function saveSettings() {
      if (!context.settingsDraft || context.settingsSaving) return;
      const draft = { ...context.settingsDraft };
      const native = context.windowPreferences || { available: false };
      const current = {
        assistant_on_top: native.assistant_on_top === true,
        remember_window_position: native.remember_window_position !== false,
        startup_assistant: native.startup_assistant === true,
      };
      const next = {
        assistant_on_top: draft.assistantOnTop === true,
        remember_window_position: draft.rememberWindowPosition !== false,
        startup_assistant: draft.startupAssistant === true,
      };
      const windowChanged = Object.keys(next).some((key) => next[key] !== current[key]);
      if (windowChanged && native.available !== true) {
        context.systemMessage = "桌面窗口桥接不可用；窗口偏好尚未保存。请从 Windows 桌面客户端打开此设置。";
        render();
        return;
      }
      context.settingsSaving = true;
      context.systemMessage = "正在保存本机设置…";
      render();
      try {
        if (windowChanged) context.windowPreferences = await api.updateWindowPreferences(next);
        store.setPreference("selectedModel", String(draft.selectedModel || ""));
        store.setPreference("density", draft.density === "compact" ? "compact" : "comfortable");
        store.setPreference("rememberWindowPosition", next.remember_window_position);
        store.setPreference("startupAssistant", next.startup_assistant);
        store.setPinned(next.assistant_on_top);
        context.selectedModel = draft.selectedModel || context.models?.default_model || "";
        context.settingsDraft = null;
        context.systemMessage = "模型偏好与窗口设置已保存到本机；服务端密钥由 IssueGate 管理。";
      } catch (error) {
        context.systemMessage = `保存失败：${error.message}`;
      } finally {
        context.settingsSaving = false;
        render();
      }
    }

    async function refreshDiagnostics() {
      const results = await Promise.allSettled([api.getDiagnostics(), api.getWindowPreferences(), api.getHealth(), api.getModels(), api.getEmbeddingStatus()]);
      const [diagnostics, windows, health, models, embedding] = results;
      if (diagnostics.status === "fulfilled") context.diagnostics = diagnostics.value;
      if (windows.status === "fulfilled") context.windowPreferences = windows.value;
      context.serviceHealth = health.status === "fulfilled" ? health.value : null;
      context.models = models.status === "fulfilled" ? models.value : null;
      context.embedding = embedding.status === "fulfilled" ? embedding.value : null;
      updateEmbeddingPollSchedule();
      context.embeddingError = embedding.status === "fulfilled" ? "" : embedding.reason?.message || "语义状态不可用";
      const readiness = api.getAnalysisReadiness({ health: context.serviceHealth, models: context.models, embedding: context.embedding });
      context.serviceReady = readiness.ready;
      context.serviceError = readiness.message;
      context.systemMessage = diagnostics.status === "fulfilled" ? "本机与在线服务诊断已刷新。" : `本机诊断不可用：${diagnostics.reason?.message || "本地服务未返回"}`;
      render();
    }

    async function refreshService() {
      const tasks = await Promise.allSettled([api.getHealth(), api.getModels(), api.getEmbeddingStatus(), refreshAnalyses(), api.getDiagnostics(), api.getWindowPreferences()]);
      const [health, models, embedding, records, diagnostics, windows] = tasks;
      context.serviceHealth = health.status === "fulfilled" ? health.value : null;
      context.models = models.status === "fulfilled" ? models.value : null;
      context.embedding = embedding.status === "fulfilled" ? embedding.value : null;
      updateEmbeddingPollSchedule();
      context.embeddingError = embedding.status === "fulfilled" ? "" : embedding.reason?.message || "语义状态不可用";
      const readiness = api.getAnalysisReadiness({ health: context.serviceHealth, models: context.models, embedding: context.embedding });
      context.serviceReady = readiness.ready;
      context.serviceError = readiness.message;
      context.diagnostics = diagnostics.status === "fulfilled" ? diagnostics.value : null;
      context.windowPreferences = windows.status === "fulfilled" ? windows.value : { available: false };
      context.windowPreferencesLoaded = true;
      if (records.status === "rejected") context.recordError = records.reason.message;
      const saved = store.getState();
      if (context.windowPreferences.available === true) {
        if (saved.pinned !== context.windowPreferences.assistant_on_top) store.setPinned(context.windowPreferences.assistant_on_top);
        if (saved.preferences.rememberWindowPosition !== context.windowPreferences.remember_window_position) store.setPreference("rememberWindowPosition", context.windowPreferences.remember_window_position);
        if (saved.preferences.startupAssistant !== context.windowPreferences.startup_assistant) store.setPreference("startupAssistant", context.windowPreferences.startup_assistant);
      }
      const preferredModel = saved.preferences.selectedModel;
      if (!context.selectedModel && context.models?.default_model) {
        context.selectedModel = context.models.models?.some((item) => item.id === preferredModel) ? preferredModel : context.models.default_model;
      }
      if (currentRoute === "settings" && !context.settingsDraft) beginSettingsDraft();
      if (context.historySource === "real" && context.analyses[0] && (!store.getState().activeId || store.getState().activeId === demo.analysis_id)) {
        const firstId = context.analyses[0].analysis_id;
        store.setActiveId(firstId);
        context.activeRecord = context.recordCache[firstId] || null;
        context.detailOrigin = "history";
        syncDetailDraftState(firstId, context.activeRecord);
      }
      render();
    }

    function downloadFile(filename, content, type = "application/json") {
      const blob = new Blob([content], { type: `${type};charset=utf-8` });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = filename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function exportRecord(id) {
      if (id === demo.analysis_id) {
        downloadFile("issuegate-frozen-pandas-50296.json", JSON.stringify(demo, null, 2));
        return;
      }
      const imported = store.getState().importedSnapshots.find((item) => item.localId === id);
      if (imported) {
        downloadFile(`issuegate-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`, JSON.stringify(imported.snapshot, null, 2));
        return;
      }
      const snapshot = await api.exportAnalysis(id);
      downloadFile(`issuegate-analysis-${id}.json`, JSON.stringify(snapshot, null, 2));
    }

    async function startAnalysis() {
      if (context.running) return;
      const parsed = window.IssueGatePages.workbench.parseIssueUrl(context.issueUrl);
      if (!parsed) { showNotice("请输入正确的 GitHub Issue 一手链接，例如：https://github.com/owner/repo/issues/123。", "请检查 GitHub Issue 链接"); return; }
      if (!context.serviceReady) { showNotice(context.serviceError || "IssueGate 在线分析服务不可用。", "在线服务暂不可用"); return; }
      context.error = "";
      context.running = true;
      context.abortController = new AbortController();
      store.setTask({ id: null, status: "running", marker: context.mode, issueUrl: parsed.url, route: "", summary: "" });
      render();
      try {
        const result = await api.analyze({ issueUrl: parsed.url, model: context.selectedModel || context.models?.default_model, signal: context.abortController.signal, idempotencyKey: window.crypto?.randomUUID?.(), mode: context.mode });
        if (!result.analysis_id) throw new Error("服务返回结果但没有 SQLite 快照 ID，无法进入本地记录。");
        context.recordCache[result.analysis_id] = result;
        context.activeRecord = result;
        context.analyses = await refreshAnalyses();
        store.setActiveId(result.analysis_id);
        store.setTask({ id: result.analysis_id, status: "complete", marker: context.mode, issueUrl: parsed.url, route: result.route || "", summary: result.conclusion || result.next_action || "" });
        context.running = false;
        context.abortController = null;
        context.detailOrigin = "history";
        currentRoute = "detail";
        resetDetailUiState(result.analysis_id, result);
        setMessage("分析完成，结果已保存在本机 SQLite。");
      } catch (error) {
        context.running = false;
        context.abortController = null;
        if (error.name === "AbortError") {
          store.setTask({ status: "cancelled", marker: context.mode, issueUrl: parsed.url });
          context.error = "分析已取消；尚未返回的内容没有保存为快照。";
        } else {
          store.setTask({ status: "failed", marker: context.mode, issueUrl: parsed.url });
          context.noticeTitle = "分析暂未完成";
          context.error = error.message;
        }
        render();
      }
    }

    function cleanSensitive(value) {
      if (Array.isArray(value)) return value.map(cleanSensitive);
      if (!value || typeof value !== "object") return value;
      return Object.fromEntries(Object.entries(value).filter(([key]) => !/^(api[_-]?key|github[_-]?token|authorization|access[_-]?token)$/i.test(key)).map(([key, item]) => [key, cleanSensitive(item)]));
    }

    async function importSnapshot(file) {
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { context.systemMessage = "导入失败：快照文件超过 2 MB 限制。"; render(); return; }
      try {
        const snapshot = cleanSensitive(JSON.parse(await file.text()));
        if (!snapshot?.issue?.url || !snapshot.issue?.owner || !snapshot.issue?.repo || !(Number(snapshot.issue.number) > 0)
          || !snapshot.route || !Array.isArray(snapshot.evidence) || typeof snapshot.reply_draft !== "string") {
          throw new Error("缺少 issue、route、evidence 或 reply_draft 字段。");
        }
        const localId = `local-import:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        store.addImportedSnapshot(localId, snapshot, file.name);
        store.setActiveId(localId);
        context.activeRecord = { ...snapshot, analysis_id: localId, source: "local-import", isImported: true };
        context.recordCache[localId] = context.activeRecord;
        context.historySource = "real";
        context.systemMessage = "快照已作为本机导入数据保存；没有写入后端 SQLite。";
      } catch (error) {
        context.systemMessage = `导入失败：${error instanceof SyntaxError ? "文件不是有效 JSON。" : error.message}`;
      }
      render();
    }

    async function deleteSelected() {
      const selected = [...store.getState().selectedIds];
      if (!selected.length) return;
      const failed = [];
      for (const id of selected) {
        try {
          if (id.startsWith("local-import:")) store.removeImportedSnapshot(id);
          else await api.deleteAnalysis(id);
          delete context.recordCache[id];
        } catch (error) { failed.push({ id, error: error.message }); }
      }
      store.setSelectedIds(failed.map((item) => item.id));
      context.confirmation = null;
      if (store.getState().activeId && selected.includes(store.getState().activeId) && !failed.some((item) => item.id === store.getState().activeId)) {
        store.setActiveId(demo.analysis_id);
        context.activeRecord = demo;
      }
      try { await refreshAnalyses(); } catch (error) { context.recordError = error.message; }
      context.systemMessage = failed.length ? `已完成部分删除；${failed.length} 条未删除：${failed.map((item) => item.error).join("；")}` : `已删除 ${selected.length} 条本机数据。`;
      render();
    }

    // Help search is intentionally local to the rendered help page. The page
    // can expose its verified catalog through `entries`/`searchEntries`; the
    // DOM fallback keeps this handler compatible with simple static cards and
    // avoids coupling the app shell to help copy.
    function helpSearchEntries() {
      const page = window.IssueGatePages?.help;
      const exported = page?.searchEntries || page?.entries || page?.content?.entries;
      if (Array.isArray(exported) && exported.length) {
        return exported.map((entry) => {
          const keywords = Array.isArray(entry?.keywords)
            ? entry.keywords
            : entry?.keywords
              ? [entry.keywords]
              : [];
          const body = entry?.body || entry?.answer || entry?.description || entry?.summary || "";
          const title = entry?.title || entry?.label || entry?.id || "";
          const summary = entry?.summary || body;
          const domEntry = [...root.querySelectorAll("[data-help-id], [id]")]
            .find((element) => String(element.dataset.helpId || element.id || "") === String(entry?.id || ""));
          return {
            id: String(entry?.id || ""),
            title: String(title),
            summary: String(summary),
            kind: String(entry?.kind || ""),
            searchText: [title, summary, body, ...keywords, domEntry?.textContent || ""].join(" "),
          };
        }).filter((entry) => entry.id);
      }

      return [...root.querySelectorAll("[data-help-id]")].map((element) => {
        const titleElement = element.querySelector("[data-help-title], h2, h3, h4, [role='heading'], summary, button");
        const summaryElement = element.querySelector("[data-help-summary], .help-card-summary, .help-summary, p:not(.eyebrow)");
        const title = element.dataset.helpTitle || titleElement?.textContent || element.dataset.helpId || "";
        const summary = element.dataset.helpSummary || summaryElement?.textContent || "";
        const searchText = element.dataset.helpSearchText || element.textContent || "";
        return {
          id: String(element.dataset.helpId || ""),
          title: String(title).trim(),
          summary: String(summary).trim(),
          kind: String(element.dataset.helpKind || ""),
          searchText,
        };
      }).filter((entry) => entry.id);
    }

    function updateHelpSearch(query) {
      const normalized = String(query || "").trim();
      if (!normalized) {
        context.helpSearchResults = [];
        context.helpSearchIndex = -1;
        context.helpSearchOpen = false;
        return;
      }
      const terms = normalized.toLocaleLowerCase().split(/\s+/).filter(Boolean);
      const results = helpSearchEntries().filter((entry) => {
        const haystack = String(entry.searchText || `${entry.title} ${entry.summary}`).toLocaleLowerCase();
        return terms.every((term) => haystack.includes(term));
      }).map(({ id, title, summary, kind }) => ({ id, title, summary, kind }));
      context.helpSearchResults = results;
      context.helpSearchIndex = results.length ? 0 : -1;
      context.helpSearchOpen = true;
    }

    function helpTarget(id) {
      const targetId = String(id || "");
      if (!targetId) return null;
      return [...root.querySelectorAll("[data-help-id]")].find((element) => String(element.dataset.helpId || "") === targetId)
        || [...root.querySelectorAll("[data-help-target]")].find((element) => String(element.dataset.helpTarget || "") === targetId)
        || [...root.querySelectorAll("[id]")].find((element) => String(element.id || "") === targetId)
        || (targetId === "help-diagnostics-model" ? root.querySelector('[data-settings-section="model"]') : null)
        || (targetId === "help-diagnostics-retrieval" ? root.querySelector('[data-settings-section="retrieval"]') : null)
        || (targetId === "help-diagnostics-updates" ? root.querySelector('[data-settings-section="updates"]') : null)
        || null;
    }

    function helpSearchFocus(field = root.querySelector('[data-field="help-search"]')) {
      if (!field) return null;
      return {
        field: "help-search",
        start: typeof field.selectionStart === "number" ? field.selectionStart : String(field.value || "").length,
        end: typeof field.selectionEnd === "number" ? field.selectionEnd : String(field.value || "").length,
      };
    }

    function jumpToHelpEntry(id) {
      const targetId = String(id || "");
      if (!targetId) return;
      const target = helpTarget(targetId);
      const isFaq = target?.dataset.helpKind === "faq" || target?.tagName === "DETAILS" || /(?:^|[-_:])faq(?:[-_:]|$)/i.test(targetId);
      if (isFaq) context.helpExpandedFaq = { ...(context.helpExpandedFaq || {}), [targetId]: true };
      context.helpSearchOpen = false;
      context.helpSearchIndex = -1;
      context.helpHighlightId = targetId;
      render();
      const scroll = () => {
        const current = helpTarget(targetId);
        if (current?.tagName === "DETAILS") current.open = true;
        current?.classList?.add("is-search-highlight");
        current?.scrollIntoView?.({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth", block: "center" });
        const focusable = current?.querySelector?.("[data-help-focus]");
        if (focusable) focusable.focus?.({ preventScroll: true });
        else root.querySelector('[data-field="help-search"]')?.focus?.();
      };
      if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(scroll);
      else window.setTimeout?.(scroll, 0);
      window.setTimeout?.(() => {
        if (currentRoute !== "help" || context.helpHighlightId !== targetId) return;
        context.helpHighlightId = "";
        render();
      }, 1800);
    }

    function toggleHelpFaq(button) {
      const id = String(button?.dataset.helpFaqId || button?.dataset.helpId || "");
      if (!id) return;
      const map = context.helpExpandedFaq || {};
      const current = Object.prototype.hasOwnProperty.call(map, id)
        ? Boolean(map[id])
        : button?.getAttribute?.("aria-expanded") === "true";
      context.helpExpandedFaq = { ...map, [id]: !current };
      render();
    }

    function clearHelpSearch({ focus = true } = {}) {
      context.helpQuery = "";
      context.helpSearchResults = [];
      context.helpSearchIndex = -1;
      context.helpSearchOpen = false;
      context.helpHighlightId = "";
      render(focus ? { field: "help-search", start: 0, end: 0 } : null);
    }

    function handleKeydown(event) {
      const field = event.target?.dataset?.field;
      if (event.key === "Escape" && currentRoute === "help" && context.helpSearchOpen) {
        event.preventDefault();
        context.helpSearchOpen = false;
        context.helpSearchIndex = -1;
        render({ field: "help-search", start: context.helpQuery.length, end: context.helpQuery.length });
        return;
      }
      if (field !== "help-search") return;
      const results = context.helpSearchResults || [];
      const value = String(event.target?.value || context.helpQuery || "");
      const restore = helpSearchFocus(event.target);
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && context.helpSearchOpen && results.length) {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const current = Number.isInteger(context.helpSearchIndex) ? context.helpSearchIndex : 0;
        context.helpSearchIndex = (current + direction + results.length) % results.length;
        render(restore);
      } else if (event.key === "Enter" && context.helpSearchOpen && results.length) {
        event.preventDefault();
        const index = Math.max(0, Math.min(results.length - 1, Number(context.helpSearchIndex) || 0));
        jumpToHelpEntry(results[index]?.id);
      } else if (value.trim() && event.key === "Enter" && context.helpSearchOpen && !results.length) {
        event.preventDefault();
      }
    }

    async function handleClick(event) {
      if (currentRoute === "help" && context.helpSearchOpen && !event.target.closest?.(".hp-search-wrap")) {
        context.helpSearchOpen = false;
        context.helpSearchIndex = -1;
        render({ field: "help-search", start: context.helpQuery.length, end: context.helpQuery.length });
        return;
      }
      const summary = event.target.closest?.("summary");
      if (currentRoute === "help" && summary) {
        const details = summary.closest?.("details[data-help-id], details[id]");
        const faqId = details?.dataset.helpId || details?.id || "";
        if (details && faqId) {
          // Native <details>/<summary> handles the visual toggle. Remember
          // the resulting state so a later search render does not reset it.
          window.setTimeout?.(() => {
            context.helpExpandedFaq = { ...(context.helpExpandedFaq || {}), [faqId]: details.open === true };
          }, 0);
        }
        return;
      }
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      const id = button.dataset.recordId || button.dataset.favoriteId || "";
      switch (action) {
        case "navigate": navigate(button.dataset.route); break;
        case "help-search-result":
        case "hp-search-result":
          jumpToHelpEntry(button.dataset.helpId || button.dataset.helpTarget);
          break;
        case "clear-help-search":
        case "hp-search-clear":
          clearHelpSearch();
          break;
        case "close-help-search":
        case "hp-search-close":
          context.helpSearchOpen = false;
          context.helpSearchIndex = -1;
          render(helpSearchFocus());
          break;
        case "toggle-help-faq": toggleHelpFaq(button); break;
        case "settings-section":
          context.settingsSection = button.dataset.settingsSection || "model";
          if (currentRoute !== "settings") {
            currentRoute = "settings";
            beginSettingsDraft();
          }
          if (!context.settingsDraft) beginSettingsDraft();
          render();
          if (context.settingsSection === "retrieval") void refreshEmbeddingStatus();
          break;
        case "save-settings": await saveSettings(); break;
        case "cancel-settings":
          context.settingsDraft = null;
          context.systemMessage = "未保存的设置已取消。";
          render();
          break;
        case "refresh-diagnostics": await refreshDiagnostics(); break;
        case "check-updates": setMessage("当前客户端尚未提供自动更新服务；请通过 IssueGate 发布渠道获取更新。"); break;
        case "open-data-directory":
        case "open-storage-folder":
          try { await api.openDataDirectory(); context.systemMessage = "已打开本机数据文件夹。"; }
          catch (error) { context.systemMessage = error.message; }
          render();
          break;
        case "show-assistant":
          if (context.assistantActionLoading) break;
          if (context.windowPreferencesLoaded !== true || context.windowPreferences?.available !== true) {
            context.systemMessage = context.windowPreferencesLoaded ? "请在 Windows 桌面客户端中打开悬浮助手。" : "桌面窗口状态尚未确认，请稍后重试。";
            render();
            break;
          }
          context.assistantActionLoading = true;
          context.assistantActionError = "";
          render();
          try {
            const result = await api.showAssistant();
            if (result?.shown !== true) throw new Error("桌面端未确认悬浮助手已显示。");
            context.windowPreferences = { ...context.windowPreferences, assistant_visible: true };
            try {
              const refreshed = await api.getWindowPreferences();
              if (refreshed?.available === true) context.windowPreferences = refreshed;
            } catch { /* A confirmed show result remains authoritative if a follow-up read fails. */ }
            context.systemMessage = "已显示悬浮助手。";
          } catch (error) {
            context.assistantActionError = error.message || "打开悬浮助手失败，请重试。";
            context.systemMessage = `打开悬浮助手失败：${context.assistantActionError}`;
          } finally {
            context.assistantActionLoading = false;
            render();
          }
          break;
        case "hide-assistant":
          try { await api.hideAssistant(); }
          catch (error) { context.systemMessage = error.message; render(); }
          break;
        case "show-main":
          try { await api.showMain(); context.systemMessage = "已聚焦 IssueGate 主窗口。"; }
          catch (error) { context.systemMessage = error.message; render(); }
          break;
        case "focus-existing-detail":
          try {
            await api.showMain();
            store.requestFocusDetail(button.dataset.recordId || store.getState().activeId);
            context.systemMessage = "已请求主窗口打开当前快照。";
          } catch (error) { context.systemMessage = error.message; }
          render();
          break;
        case "toggle-assistant-pin":
          try {
            const assistantOnTop = !store.getState().pinned;
            context.windowPreferences = await api.updateWindowPreferences({ assistant_on_top: assistantOnTop });
            store.setPinned(assistantOnTop);
            context.systemMessage = assistantOnTop ? "悬浮助手已置顶。" : "悬浮助手已取消置顶。";
          } catch (error) { context.systemMessage = error.message; }
          render();
          break;
        case "toggle-assistant-preference": {
          const key = button.dataset.preference;
          if (!["assistant_on_top", "remember_window_position"].includes(key) || context.assistantPreferenceSaving) break;
          if (context.windowPreferences?.available !== true) {
            context.assistantPreferenceError = "请在 Windows 桌面客户端中查看或调整窗口偏好。";
            render();
            break;
          }
          const nextValue = context.windowPreferences[key] !== true;
          context.assistantPreferenceSaving = true;
          context.assistantPreferenceError = "";
          render();
          try {
            const updated = await api.updateWindowPreferences({ [key]: nextValue });
            if (updated?.available !== true || updated[key] !== nextValue) throw new Error("桌面端未确认窗口偏好已保存。");
            context.windowPreferences = updated;
            if (key === "assistant_on_top") store.setPinned(updated.assistant_on_top === true);
            if (key === "remember_window_position") store.setPreference("rememberWindowPosition", updated.remember_window_position === true);
            context.systemMessage = key === "assistant_on_top"
              ? updated.assistant_on_top ? "悬浮助手已置顶。" : "悬浮助手已取消置顶。"
              : updated.remember_window_position ? "窗口位置将在下次打开时恢复。" : "窗口位置记忆已关闭。";
          } catch (error) {
            context.assistantPreferenceError = error.message || "保存窗口偏好失败，请重试。";
            context.systemMessage = `窗口偏好未保存：${context.assistantPreferenceError}`;
          } finally {
            context.assistantPreferenceSaving = false;
            render();
          }
          break;
        }
        case "open-assistant-help":
          currentRoute = "help";
          context.helpQuery = "";
          context.helpSearchResults = [];
          context.helpSearchOpen = false;
          render();
          jumpToHelpEntry("hp-guide-assistant");
          break;
        case "paste-issue":
          try {
            if (!window.navigator?.clipboard?.readText) {
              showNotice("当前无法读取剪贴板。请先复制有效的 GitHub Issue 一手链接，或直接在输入框中粘贴。", "无法读取剪贴板");
              break;
            }
            const clipboardText = String(await window.navigator.clipboard.readText() || "").trim();
            const parsed = window.IssueGatePages.workbench.parseIssueUrl(clipboardText);
            if (!parsed) {
              const message = clipboardText
                ? "剪贴板内容不是有效的 GitHub Issue 一手链接。请复制 https://github.com/owner/repo/issues/123 格式的链接后重试。"
                : "剪贴板为空。请先复制 GitHub Issue 一手链接，再点击粘贴；也可以直接在输入框中粘贴。";
              showNotice(message, "请提供有效的 GitHub Issue 链接");
              break;
            }
            context.issueUrl = parsed.url;
            context.error = "";
            render({ field: "issue-url", start: context.issueUrl.length });
          } catch (error) { showNotice(`无法读取剪贴板。请检查剪贴板权限，或直接在输入框中粘贴链接。${error?.message ? `（${error.message}）` : ""}`, "无法读取剪贴板"); }
          break;
        case "choose-mode": context.mode = button.dataset.mode === "deep" ? "deep" : "quick"; render(); break;
        case "start-analysis": await startAnalysis(); break;
        case "cancel-analysis": context.abortController?.abort(); break;
        case "open-frozen-example":
          store.setActiveId(demo.analysis_id);
          store.setTask({ id: demo.analysis_id, status: "example", issueUrl: demo.issue.url, route: demo.route, summary: demo.conclusion });
          context.activeRecord = demo;
          context.detailOrigin = "replay";
          currentRoute = "detail";
          resetDetailUiState(demo.analysis_id, demo);
          render(); break;
        case "view-record": {
          const fromHistory = Boolean(button.closest(".history-page"));
          openRecord(id, !fromHistory, fromHistory ? "history" : "replay");
          break;
        }
        case "open-history-detail": openRecord(id || store.getState().activeId, true, "history"); break;
        case "history-source-example":
          context.historySource = "example";
          context.recordError = "";
          store.setActiveId(demo.analysis_id);
          context.activeRecord = demo;
          context.detailOrigin = "history";
          syncDetailDraftState(demo.analysis_id, demo);
          render(); break;
        case "retry-history": context.recordError = ""; refreshAnalyses().then(() => render()).catch((error) => { context.recordError = error.message || "分析记录读取失败"; render(); }); break;
        case "toggle-history-evidence": { const groupId = button.dataset.groupId; context.historyExpandedGroups = { ...(context.historyExpandedGroups || {}), [groupId]: !(context.historyExpandedGroups || {})[groupId] }; render(); break; }
        case "clear-history-filters": context.historyQuery = ""; context.historyFilter = "all"; render(); break;
        case "toggle-record-favorite": {
          const next = !store.getState().favorites.includes(id);
          store.setFavorite(id, next);
          break;
        }
        case "toggle-evidence-favorite": {
          const favoriteId = button.dataset.favoriteId;
          store.setFavorite(favoriteId, !store.getState().favorites.includes(favoriteId));
          break;
        }
        case "select-evidence":
          context.selectedEvidenceId = button.dataset.evidenceId || "";
          context.detailView = "evidence";
          context.detailTab = "source";
          render(); break;
        case "select-history-evidence":
          context.selectedEvidenceId = button.dataset.evidenceId;
          {
            const recordId = button.dataset.recordId || store.getState().activeId || demo.analysis_id;
            store.setActiveId(recordId);
            context.activeRecord = detailRecord(recordId);
            syncDetailDraftState(recordId, context.activeRecord);
          }
          context.detailOrigin = "history";
          currentRoute = "detail"; context.detailView = "evidence"; context.detailTab = "source"; render(); break;
        case "toggle-all-evidence": context.showAllEvidence = !context.showAllEvidence; render(); break;
        case "detail-main-tab": {
          const tab = button.dataset.tab;
          if (["overview", "evidence", "followup"].includes(tab)) context.detailView = tab;
          render(); break;
        }
        case "detail-evidence-filter": {
          const filter = button.dataset.filter;
          context.evidenceType = ["all", "issue", "source", "other"].includes(filter) ? filter : "all";
          context.detailView = "evidence";
          render(); break;
        }
        case "detail-tab":
          context.detailTab = button.dataset.tab || "judgment";
          context.detailView = "evidence";
          render(); break;
        case "toggle-detail-title": context.detailTitleExpanded = !context.detailTitleExpanded; render(); break;
        case "save-analysis-note": {
          const record = detailRecord() || demo;
          const noteId = id || record.analysis_id || record.id || store.getState().activeId;
          const field = root.querySelector('[data-field="analysis-note"]');
          const value = field ? String(field.value ?? "") : (context.analysisNoteDraftId === noteId ? context.analysisNoteDraft : (context.analysisNoteDrafts[noteId] || ""));
          context.analysisNoteDrafts = { ...context.analysisNoteDrafts, [noteId]: value };
          context.analysisNoteDraftId = noteId;
          context.analysisNoteDraft = value;
          const saved = noteId ? store.setNote(`analysis:${noteId}`, value) : false;
          context.analysisNoteFeedback = { ...context.analysisNoteFeedback, [noteId]: saved ? "已保存到本机。" : "保存失败，你的输入仍保留；请重试。" };
          context.systemMessage = saved ? "本机复核备注已保存。" : "备注保存失败，你的输入仍保留。";
          render(); break;
        }
        case "save-history-note": {
          const noteId = button.dataset.recordId || store.getState().activeId;
          if (!noteId) { context.systemMessage = "备注保存失败，请先选择一条记录。"; render(); break; }
          const saved = store.setNote(`analysis:${noteId}`, context.historyNoteDraft);
          context.historyNoteDraftId = noteId;
          context.systemMessage = saved ? "备注已保存" : "备注保存失败，请重试。"; render(); break;
        }
        case "focus-analysis-note":
          context.detailView = "followup";
          focusDetailField(['[data-field="analysis-note"]', "#analysis-note", "#detail-note"]);
          break;
        case "focus-checklist":
          context.detailView = "followup";
          focusDetailField(['[data-detail-section="checklist"]', '[data-section="detail-checklist"]', '[data-focus="checklist"]', "#detail-checklist", "#gate-heading"]);
          break;
        case "toggle-reply-mode":
          context.replyMode = context.replyMode === "edit" ? "preview" : "edit";
          syncDetailDraftState(detailRecordId(), detailRecord());
          render(); break;
        case "save-reply-draft": {
          const replyId = id || detailRecordId();
          const record = detailRecord(replyId);
          const value = visibleReplyDraft(replyId, record);
          const saved = persistReplyDraft(replyId, value);
          context.replyMode = "preview";
          context.systemMessage = saved ? "回复草稿已保存到本机。" : "回复草稿保存失败；当前输入仍保留，请重试。";
          render(); break;
        }
        case "cancel-reply-draft": {
          const replyId = id || detailRecordId();
          const record = detailRecord(replyId);
          const saved = store.getState().replyDrafts || {};
          const value = hasOwn(saved, replyId) ? saved[replyId] : (typeof record?.reply_draft === "string" ? record.reply_draft : "");
          context.replyDraftBuffers = { ...context.replyDraftBuffers, [replyId]: value };
          context.replyBuffer = value;
          context.replyDraftId = replyId;
          context.replyMode = "preview";
          context.replyDraftFeedback = { ...context.replyDraftFeedback, [replyId]: "编辑已取消，已恢复上次保存的草稿。" };
          render(); break;
        }
        case "copy-reply": {
          const replyId = id || detailRecordId();
          const record = detailRecord(replyId);
          const value = visibleReplyDraft(replyId, record);
          try {
            if (!window.navigator?.clipboard?.writeText) throw new Error("剪贴板写入不可用，请手动选择并复制回复。");
            await window.navigator.clipboard.writeText(value);
            context.systemMessage = "建议回复已复制；请自行检查并发送。";
          } catch (error) {
            context.systemMessage = "复制失败，请选择回复正文后按 Ctrl+C 手动复制。";
            context.noticeTitle = "复制回复失败";
            context.error = `无法写入剪贴板。请选择回复正文后手动复制。${error?.message ? `（${error.message}）` : ""}`;
          }
          render(); break;
        }
        case "toggle-favorite": {
          const saved = store.setFavorite(id, false);
          if (!saved) { context.systemMessage = "取消收藏失败，收藏关系仍保留。"; render(); break; }
          context.favoriteSelectedIds = context.favoriteSelectedIds.filter((favoriteId) => favoriteId !== id);
          const next = store.getState().favorites.find((favoriteId) => favoriteId !== id) || "";
          context.favoriteActiveId = next;
          render(); break;
        }
        case "select-favorite":
          context.favoriteActiveId = id;
          render(); break;
        case "favorite-group-filter":
          if (!store.setFavoriteGroupFilter(button.dataset.group || "all")) context.systemMessage = "收藏分组筛选未能保存。";
          render(); break;
        case "save-favorite-note": {
          const key = button.dataset.noteKey;
          const favoriteId = button.dataset.favoriteId || "";
          const note = Object.hasOwn(context.favoriteNoteDrafts, favoriteId)
            ? context.favoriteNoteDrafts[favoriteId]
            : context.favoriteNoteDraftId === favoriteId ? context.favoriteNoteDraft : store.getState().notes[key] || "";
          const saved = store.setNote(key, note);
          context.favoriteNoteFeedback = { ...context.favoriteNoteFeedback, [favoriteId]: saved ? "备注已保存到本机。" : "保存失败，输入仍保留，请重试。" };
          if (saved) context.favoriteNoteDrafts = { ...context.favoriteNoteDrafts, [favoriteId]: note };
          render(); break;
        }
        case "create-favorite-group": {
          openFavoriteGroupDialog("create"); break;
        }
        case "manage-favorite-groups": context.favoriteManageGroups = !context.favoriteManageGroups; render(); break;
        case "cancel-favorite-group-dialog": context.favoriteGroupDialog = null; render(); break;
        case "rename-favorite-group": {
          const groupId = button.dataset.groupId || "";
          const group = store.getState().groups.find((item) => item.id === groupId);
          if (!group) break;
          openFavoriteGroupDialog("rename", group); break;
        }
        case "delete-favorite-group": {
          const groupId = button.dataset.groupId || "";
          const group = store.getState().groups.find((item) => item.id === groupId);
          if (!group) break;
          context.confirmation = {
            action: "delete-favorite-group", groupId,
            title: `删除收藏分组“${group.name}”？`,
            message: "该分组中的收藏会转为未分组；收藏内容、关联报告和备注都会保留。",
            confirmLabel: "删除分组",
          };
          render(); break;
        }
        case "sort-favorites":
          context.favoriteArrangeMode = !context.favoriteArrangeMode;
          if (!context.favoriteArrangeMode) context.favoriteSelectedIds = [];
          render(); break;
        case "select-visible-favorites": {
          const visibleIds = [...root.querySelectorAll("[data-favorite-row]")].map((item) => item.dataset.favoriteRow);
          const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((favoriteId) => context.favoriteSelectedIds.includes(favoriteId));
          context.favoriteSelectedIds = allVisibleSelected
            ? context.favoriteSelectedIds.filter((favoriteId) => !visibleIds.includes(favoriteId))
            : [...new Set([...context.favoriteSelectedIds, ...visibleIds])];
          render(); break;
        }
        case "move-selected-favorites": {
          const groupId = context.favoriteBatchGroup || "";
          const saved = store.moveFavoriteGroups(context.favoriteSelectedIds, groupId);
          context.systemMessage = saved ? "所选收藏的分组已更新。" : "移动失败，收藏分组未更改。";
          if (saved) context.favoriteSelectedIds = [];
          render(); break;
        }
        case "remove-selected-favorites": {
          const selectedIds = [...context.favoriteSelectedIds];
          let removed = 0;
          for (const favoriteId of selectedIds) if (store.setFavorite(favoriteId, false)) removed += 1;
          context.favoriteSelectedIds = selectedIds.filter((favoriteId) => store.getState().favorites.includes(favoriteId));
          context.systemMessage = removed === selectedIds.length ? `已取消 ${removed} 条收藏，关联报告仍保留。` : `已取消 ${removed} 条收藏；其余项目保存失败。`;
          render(); break;
        }
        case "scroll-favorite-groups": {
          const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth";
          const direction = button.dataset.direction === "previous" ? -1 : 1;
          root.querySelector(".fv-group-scroll")?.scrollBy?.({ left: 240 * direction, behavior });
          break;
        }
        case "jump-favorite-detail":
          root.querySelector("#favorite-detail")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
          break;
        case "clear-favorite-filters":
          context.favoriteQuery = "";
          context.favoriteType = "all";
          context.favoriteSource = "all";
          store.setFavoriteGroupFilter("all");
          render({ field: "favorite-query", start: 0 }); break;
        case "retry-favorites":
          context.favoriteLoadError = !store.reload();
          render(); break;
        case "open-favorite-example": openRecord(demo.analysis_id, true, "replay"); break;
        case "copy-favorite-path": {
          const path = button.dataset.favoritePath || "";
          try {
            if (!path || !window.navigator?.clipboard?.writeText) throw new Error("剪贴板不可用，请手动选择路径复制。");
            await window.navigator.clipboard.writeText(path);
            context.systemMessage = "已复制收藏中的路径。";
          } catch (error) { context.systemMessage = error.message; }
          render(); break;
        }
        case "copy-evidence-path": {
          const path = button.dataset.path || button.dataset.evidencePath || "";
          try {
            if (!path || !window.navigator?.clipboard?.writeText) throw new Error("剪贴板写入不可用，请手动选择完整路径复制。");
            await window.navigator.clipboard.writeText(path);
            context.systemMessage = "证据完整路径已复制。";
          } catch (error) {
            context.systemMessage = "复制路径失败，请选择完整路径后按 Ctrl+C 手动复制。";
            context.noticeTitle = "复制路径失败";
            context.error = `无法写入剪贴板。请手动选择完整路径复制。${error?.message ? `（${error.message}）` : ""}`;
          }
          render(); break;
        }
        case "open-favorite-detail": {
          const favoriteId = button.dataset.favoriteId;
          if (button.dataset.evidenceId) context.selectedEvidenceId = button.dataset.evidenceId;
          const recordId = button.dataset.recordId || (favoriteId === demo.analysis_id || favoriteId.startsWith("demo:evidence:") ? demo.analysis_id : favoriteId);
          openRecord(recordId, true, recordId === demo.analysis_id ? "replay" : "history");
          break;
        }
        case "export-current-snapshot":
        case "save-current-snapshot":
          try { await exportRecord(id || store.getState().activeId); context.systemMessage = "快照 JSON 已导出。"; }
          catch (error) { context.systemMessage = `导出失败：${error.message}`; }
          render(); break;
        case "choose-import-file": root.querySelector('[data-field="import-file"]')?.click(); break;
        case "export-selected":
          for (const selectedId of store.getState().selectedIds) {
            try { await exportRecord(selectedId); } catch (error) { context.systemMessage = `导出 ${selectedId} 失败：${error.message}`; }
          }
          if (store.getState().selectedIds.length) context.systemMessage = `已开始导出 ${store.getState().selectedIds.length} 条快照。`;
          render(); break;
        case "confirm-delete-selected": {
          const count = store.getState().selectedIds.length;
          if (!count) break;
          context.confirmation = { title: `删除 ${count} 条本机数据？`, message: "此操作会删除所选 SQLite 快照及其关联审核记录，无法撤销；本机导入文件也会从客户端移除。收藏和备注不会删除。", confirmLabel: `删除 ${count} 条` };
          render(); break;
        }
        case "cancel-confirm": context.confirmation = null; render(); break;
        case "confirm-action":
          if (context.confirmation?.action === "delete-favorite-group") {
            const saved = store.removeGroup(context.confirmation.groupId);
            context.confirmation = null;
            context.systemMessage = saved ? "分组已删除，收藏内容仍保留。" : "删除分组失败，现有关系未更改。";
            render();
          } else await deleteSelected();
          break;
        case "history-filter": context.historyFilter = button.dataset.filter; render(); break;
        case "history-view": context.historyView = button.dataset.view; render(); break;
        case "open-settings": navigate("settings"); break;
        case "select-usage": context.selectedUsageId = id; render(); break;
        case "open-usage-drawer":
          context.usageDrawerId = id;
          context.usageReturnFocusId = id;
          render();
          window.requestAnimationFrame?.(() => root.querySelector(".ub-drawer .ub-close-button")?.focus());
          break;
        case "close-usage-drawer": {
          const returnId = context.usageReturnFocusId;
          context.usageDrawerId = "";
          render();
          window.requestAnimationFrame?.(() => [...root.querySelectorAll('button[data-action="open-usage-drawer"]')].find((item) => item.dataset.recordId === returnId)?.focus());
          break;
        }
        case "view-usage-analysis":
          if (!id || id === demo.analysis_id) break;
          context.usageDrawerId = "";
          openRecord(id, true, "history");
          break;
        case "usage-range": context.usageRange = button.dataset.range; context.usagePage = 1; render(); break;
        case "usage-page-prev": context.usagePage = Math.max(1, (Number(context.usagePage) || 1) - 1); render(); break;
        case "usage-page-next": context.usagePage = (Number(context.usagePage) || 1) + 1; render(); break;
        case "clear-usage-filters": context.usageQuery = ""; context.usageModel = "all"; context.usageSource = "all"; context.usageRange = "all"; context.usagePage = 1; render(); break;
        case "export-usage": {
          const exportRows = window.IssueGatePages.usage.recordsForExport(context);
          const lines = [["稳定标识", "关联 Issue", "记录来源", "输入用量", "输出用量", "估算费用"], ...exportRows];
          downloadFile("issuegate-usage.csv", lines.map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n"), "text/csv");
          break;
        }
        case "open-billing-info": window.open?.("https://api-docs.deepseek.com/quick_start/pricing", "_blank", "noopener"); break;
        default: break;
      }
    }

    function handleInput(event) {
      const field = event.target.dataset.field;
      if (!field) return;
      const value = event.target.value;
      if (field === "help-search") {
        context.helpQuery = String(value ?? "");
        updateHelpSearch(context.helpQuery);
        render({ field, start: event.target.selectionStart, end: event.target.selectionEnd });
      }
      else if (field === "issue-url") { context.issueUrl = value; context.error = ""; context.noticeTitle = "操作未完成"; render({ field, start: event.target.selectionStart, end: event.target.selectionEnd }); }
      else if (field === "model") { context.selectedModel = value; store.setPreference("selectedModel", value); }
      else if (field === "settings-model" && context.settingsDraft) {
        context.settingsDraft.selectedModel = value;
      }
      else if (field === "history-query") { context.historyQuery = value; render({ field, start: event.target.selectionStart, end: event.target.selectionEnd }); }
      else if (field === "favorite-query") { context.favoriteQuery = value; render({ field, start: event.target.selectionStart, end: event.target.selectionEnd }); }
      else if (field === "evidence-search") { context.evidenceQuery = value; context.detailView = "evidence"; render({ field, start: event.target.selectionStart, end: event.target.selectionEnd }); }
      else if (field === "usage-query") { context.usageQuery = value; context.usagePage = 1; render({ field, start: event.target.selectionStart, end: event.target.selectionEnd }); }
      else if (field === "history-note") { context.historyNoteDraft = value; context.historyNoteDraftId = event.target.dataset.noteId || ""; }
      else if (field === "analysis-note") {
        const id = detailRecordId(event.target.dataset.recordId || "", event.target);
        context.analysisNoteDraftId = id;
        context.analysisNoteDraft = value;
        context.analysisNoteDrafts = { ...context.analysisNoteDrafts, [id]: value };
        context.analysisNoteFeedback = { ...context.analysisNoteFeedback, [id]: "" };
      }
      else if (field === "favorite-note") {
        const favoriteId = event.target.dataset.favoriteId || "";
        context.favoriteNoteDraft = value;
        context.favoriteNoteDraftId = favoriteId;
        context.favoriteNoteDrafts = { ...context.favoriteNoteDrafts, [favoriteId]: value };
        context.favoriteNoteFeedback = { ...context.favoriteNoteFeedback, [favoriteId]: "" };
      }
      else if (field === "favorite-group-name" && context.favoriteGroupDialog) {
        context.favoriteGroupDialog.name = value;
        context.favoriteGroupDialog.error = "";
        event.target.removeAttribute?.("aria-invalid");
        const error = root.querySelector(".fv-dialog-error");
        if (error) error.textContent = "";
      }
      else if (field === "reply-draft") {
        const id = detailRecordId(event.target.dataset.recordId || "", event.target);
        context.replyDraftId = id;
        context.replyBuffer = value;
        context.replyDraftBuffers = { ...context.replyDraftBuffers, [id]: value };
        context.replyDraftFeedback = { ...context.replyDraftFeedback, [id]: "" };
      }
    }

    function handleSubmit(event) {
      const form = event.target.closest?.("#favorite-group-dialog-form");
      if (form) handleFavoriteGroupSubmit(event, form);
    }

    async function handleChange(event) {
      const target = event.target;
      const field = target.dataset.field;
      if (field === "history-source") {
        context.historySource = target.value;
        if (target.value === "example") {
          store.setActiveId(demo.analysis_id);
          context.activeRecord = demo;
          context.detailOrigin = "history";
          syncDetailDraftState(demo.analysis_id, demo);
        } else if (context.analyses[0] && (!context.analyses.some((record) => record.analysis_id === store.getState().activeId) || store.getState().activeId === demo.analysis_id)) {
          store.setActiveId(context.analyses[0].analysis_id);
          context.activeRecord = context.recordCache[context.analyses[0].analysis_id] || null;
          context.detailOrigin = "history";
          syncDetailDraftState(context.analyses[0].analysis_id, context.activeRecord);
        } else if (!context.analyses.length) {
          store.setActiveId(null);
          context.activeRecord = null;
        }
        render();
      } else if (field === "favorite-group") {
        const saved = store.setFavoriteGroup(target.dataset.favoriteId, target.value);
        context.systemMessage = saved ? "收藏分组已更新。" : "分组更改失败，现有收藏关系未更改。";
        render();
      } else if (field === "favorite-type") {
        context.favoriteType = target.value; render();
      } else if (field === "favorite-source") {
        context.favoriteSource = target.value; render();
      } else if (field === "evidence-filter" || field === "detail-evidence-filter") {
        context.evidenceType = ["all", "issue", "source", "other"].includes(target.value) ? target.value : "all";
        context.detailView = "evidence";
        render();
      } else if (field === "favorite-batch-group") {
        context.favoriteBatchGroup = target.value;
      } else if (field === "history-filter") {
        context.historyFilter = target.value; render();
      } else if (field === "usage-model") {
        context.usageModel = target.value; context.usagePage = 1; context.usageDrawerId = ""; render();
      } else if (field === "usage-source") {
        context.usageSource = target.value; context.usagePage = 1; context.usageDrawerId = ""; render();
      } else if (field === "usage-page-size") {
        context.usagePageSize = Number(target.value) || 5; context.usagePage = 1; render();
      } else if (field === "settings-model") {
        if (context.settingsDraft) context.settingsDraft.selectedModel = target.value;
        render({ field });
      } else if (field === "settings-density") {
        if (context.settingsDraft) context.settingsDraft.density = target.value;
        render();
      } else if (field === "assistant-on-top" || field === "remember-window-position" || field === "startup-assistant") {
        if (context.settingsDraft) {
          const property = field === "assistant-on-top" ? "assistantOnTop" : field === "remember-window-position" ? "rememberWindowPosition" : "startupAssistant";
          context.settingsDraft[property] = target.checked === true;
        }
      } else if (field === "toggle-selection" && target.dataset.recordId) {
        store.toggleSelected(target.dataset.recordId);
      } else if (field === "favorite-batch-item" && target.dataset.favoriteId) {
        const favoriteId = target.dataset.favoriteId;
        const selected = new Set(context.favoriteSelectedIds);
        if (target.checked) selected.add(favoriteId); else selected.delete(favoriteId);
        context.favoriteSelectedIds = [...selected];
        render();
      } else if (field === "import-file") {
        await importSnapshot(target.files?.[0]);
        target.value = "";
      }
    }

    root.addEventListener("click", (event) => { void handleClick(event); });
    root.addEventListener("keydown", handleKeydown);
    root.addEventListener("submit", handleSubmit);
    root.addEventListener("input", handleInput);
    root.addEventListener("change", (event) => { void handleChange(event); });
    store.subscribe(() => {
      if (renderQueued) return;
      renderQueued = true;
      queueMicrotask(() => { renderQueued = false; render(); });
    });
    store.subscribeActions((message) => {
      if (!isAssistantWindow && message.action === "focus-detail") openRecord(message.id, true);
    });
    render();
    void refreshService();
  }
})();

