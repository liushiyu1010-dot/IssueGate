"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const clientRoot = path.resolve(__dirname, "..");
const uiRoot = path.join(clientRoot, "ui");
const scriptPaths = [
  "components.js", "store.js", "api.js", "pages/detail.js", "pages/workbench.js",
  "pages/history.js", "pages/favorites.js", "pages/usage.js", "pages/settings.js",
  "pages/help.js", "pages/assistant.js", "app.js",
];

function readUi(relativePath) {
  const file = path.join(uiRoot, relativePath);
  assert.ok(fs.existsSync(file), `Expected UI runtime file ${relativePath}`);
  return fs.readFileSync(file, "utf8");
}

function makeContext(overrides = {}) {
  const window = { location: { search: "" } };
  const context = { window, console, URL, URLSearchParams, fetch, queueMicrotask, ...overrides };
  vm.createContext(context);
  return context;
}

function loadPages(context) {
  for (const script of scriptPaths.slice(0, -1)) {
    vm.runInContext(readUi(script), context, { filename: script });
  }
  return context.window;
}

function settingsContext(section) {
  return {
    section,
    serviceReady: true,
    models: { models: [{ id: "server-returned-model", name: "服务端模型" }], default_model: "server-returned-model", source: "remote", llm_enabled: true, message: "上游目录返回" },
    embedding: { provider: "hash-lexical", status: "ready", ready: true, semantic_ready: false, retrieval: "BM25 + lexical hash (not semantic)", can_prepare: false },
    diagnostics: { service: "IssueGate Desktop", database_available: true, platform: "Windows", python_version: "3.x", retrieval: "BM25 + lexical hash (not semantic)", embedding: { provider: "hash-lexical", status: "ready", ready: true, semantic_ready: false } },
    analyses: [{ analysis_id: "snapshot-1" }],
    storeState: { favorites: ["evidence-1"], importedSnapshots: [{ localId: "local-import:one" }], preferences: { density: "comfortable", rememberWindowPosition: true, startupAssistant: false }, pinned: false, task: { status: "idle" } },
    windowPreferences: { available: true, assistant_on_top: false, remember_window_position: true, startup_assistant: false, hotkey_registered: true },
    systemMessage: "",
  };
}

test("runtime loads all 13-page help and assistant modules before the router", () => {
  const html = readUi("index.html");
  const paths = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g)].map((match) => match[1]);
  assert.deepEqual(paths, scriptPaths.map((script) => `./${script}`));
  const context = makeContext();
  const window = loadPages(context);
  vm.runInContext(readUi("app.js"), context, { filename: "app.js" });
  assert.deepEqual(JSON.parse(JSON.stringify(Object.keys(window.IssueGateApp.routes).sort())), [
    "assistant", "detail", "favorites", "help", "history", "settings", "usage", "workbench",
  ]);
  for (const route of ["settings", "help", "assistant"]) {
    assert.equal(typeof window.IssueGatePages[route].render, "function");
  }
  assert.match(readUi("app.js"), /URLSearchParams\(window\.location\?\.search[^)]*\)\.get\("window"\) === "assistant"/);
  const floatingContext = makeContext();
  floatingContext.window.location.search = "?window=assistant";
  loadPages(floatingContext);
  vm.runInContext(readUi("app.js"), floatingContext, { filename: "assistant-app.js" });
  assert.equal(floatingContext.window.IssueGateApp.isAssistantWindow, true);
});

test("settings exposes five saveable subpages with truthful semantic and lexical retrieval states", () => {
  const window = loadPages(makeContext());
  const settings = window.IssueGatePages.settings;
  assert.deepEqual(JSON.parse(JSON.stringify(settings.sections.map((item) => item.id))), ["model", "retrieval", "data", "appearance", "updates"]);
  const overview = settings.render(settingsContext("model"));
  for (const section of settings.sections) assert.match(overview, new RegExp(`data-settings-section=["']${section.id}["']`));
  assert.match(overview, /data-action=["']save-settings["']/);
  assert.match(overview, /data-action=["']cancel-settings["']/);
  assert.match(overview, /服务端模型/);
  assert.match(overview, /IssueGate 在线服务已连接/);
  assert.doesNotMatch(overview, /type=["']password["']|data-field=["']model-key["']|toggle-model-key|本机安全密钥库/);
  assert.match(overview, /settings-control-console\.png/);
  assert.match(overview, /settings-overview-grid/);
  assert.match(overview, /settings-workspace/);
  assert.match(overview, /security-vault\.png/);
  for (const label of ["默认模型", "服务端 BGE-M3", "在线服务", "数据存储"]) assert.match(overview, new RegExp(label));
  assert.match(overview, /GitHub 与 DeepSeek 凭据由 IssueGate 服务器安全管理/);
  assert.match(overview, /data-action=["']settings-section["'][^>]*data-settings-section=["']updates["']/);

  const retrieval = settings.render(settingsContext("retrieval"));
  assert.match(retrieval, /hash-lexical/);
  assert.match(retrieval, /ready/);
  assert.match(retrieval, /BM25 \+ lexical hash \(not semantic\)/);
  assert.match(retrieval, /词法/);
  assert.doesNotMatch(retrieval, /语义资源就绪/);
  assert.doesNotMatch(retrieval, /data-action=["']prepare-embedding["']/);

  const failedBge = settings.render({
    ...settingsContext("retrieval"),
    embedding: { provider: "bge-m3", status: "failed", ready: false, semantic_ready: false, can_prepare: true, downloaded_bytes: 268435456, total_bytes: 586777351, error: "模型下载失败，请检查网络后重试。" },
    diagnostics: { ...settingsContext("retrieval").diagnostics, retrieval: "BM25", embedding: { provider: "bge-m3", status: "failed", ready: false, semantic_ready: false } },
  });
  assert.match(failedBge, /BGE-M3/);
  assert.match(failedBge, /BGE-M3 未就绪/);
  assert.match(failedBge, /模型下载失败，请检查网络后重试/);
  assert.doesNotMatch(failedBge, /data-action=["']prepare-embedding["']/);

  const readyBge = settings.render({
    ...settingsContext("retrieval"),
    embedding: { provider: "bge-m3", status: "ready", ready: true, semantic_ready: true, retrieval: "BM25 + BGE-M3 (RRF)" },
    diagnostics: { ...settingsContext("retrieval").diagnostics, retrieval: "BM25 + BGE-M3 (RRF)" },
  });
  assert.match(readyBge, /语义资源就绪/);
  assert.match(readyBge, /BM25 \+ BGE-M3 \(RRF\)/);

  const data = settings.render(settingsContext("data"));
  assert.match(data, /database_available|SQLite/);
  assert.match(data, /<strong>1<\/strong>/);
  assert.match(data, /本地数据/);

  const appearance = settings.render(settingsContext("appearance"));
  assert.match(appearance, /Ctrl\s*\+\s*Shift\s*\+\s*G/);
  assert.match(appearance, /保持置顶/);
  assert.match(appearance, /记住窗口位置/);
  assert.match(appearance, /startupAssistant|启动.*助手/);

  const updates = settings.render(settingsContext("updates"));
  assert.match(updates, /自动更新.*未接入|尚未提供.*更新/);
  assert.match(updates, /SQLite/);
});

test("settings read server status and save only local preferences", async () => {
  const handlers = {};
  const root = {
    dataset: {}, innerHTML: "",
    addEventListener(name, handler) { handlers[name] = handler; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  const stored = new Map();
  const localStorage = { getItem: (key) => stored.get(key) || null, setItem: (key, value) => stored.set(key, String(value)) };
  const calls = [];
  let windowPreferences = { available: true, assistant_on_top: false, remember_window_position: true, startup_assistant: false };
  const catalog = { models: [{ id: "deepseek-flash", name: "DeepSeek Flash" }], default_model: "deepseek-flash", source: "remote", llm_enabled: true, message: "上游目录返回" };
  const payloadFor = (url, init = {}) => {
    if (url === "/assets/asset-manifest.json") return { schema_version: 1, assets: [], alternates: [] };
    if (url === "/api/desktop/remote/health") return { status: "ok", llm_enabled: true };
    if (url === "/api/desktop/remote/models") return catalog;
    if (url === "/api/desktop/remote/embedding-status") return { provider: "bge-m3", status: "ready", ready: true, semantic_ready: true };
    if (url === "/api/desktop/analyses") return { analyses: [], count: 0 };
    if (url === "/api/desktop/diagnostics") return { database_available: true, platform: "Windows" };
    if (url === "/api/desktop/window" && init.method === "PATCH") {
      windowPreferences = { ...windowPreferences, ...JSON.parse(init.body) };
      return windowPreferences;
    }
    if (url === "/api/desktop/window") return windowPreferences;
    return {};
  };
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const payload = payloadFor(url, init);
    return { ok: true, status: 200, text: async () => JSON.stringify(payload), json: async () => payload };
  };
  const document = { readyState: "complete", title: "", getElementById: (id) => id === "app-root" ? root : null };
  const context = makeContext({ document, localStorage, fetch: fetchImpl, AbortController });
  context.window.crypto = require("node:crypto").webcrypto;
  const window = loadPages(context);
  vm.runInContext(readUi("app.js"), context, { filename: "server-settings-app.js" });
  const click = async (action, data = {}) => {
    const button = { dataset: { action, ...data }, closest: () => button };
    handlers.click({ target: { closest: () => button } });
    await new Promise((resolve) => setImmediate(resolve));
  };
  const change = async (field, value) => {
    handlers.change({ target: { dataset: { field }, value, checked: false } });
    await new Promise((resolve) => setImmediate(resolve));
  };

  await new Promise((resolve) => setImmediate(resolve));
  await click("navigate", { route: "settings" });
  assert.match(root.innerHTML, /IssueGate 在线服务已连接/);
  assert.match(root.innerHTML, /服务端 BGE-M3/);
  assert.doesNotMatch(root.innerHTML, /type="password"|data-field="model-key"|toggle-model-key/);
  await change("settings-model", "deepseek-flash");
  await click("save-settings");

  assert.equal(JSON.parse(localStorage.getItem("issuegate.desktop.state.v1")).preferences.selectedModel, "deepseek-flash");
  assert.ok(calls.some((call) => call.url === "/api/desktop/remote/health"));
  assert.ok(calls.some((call) => call.url === "/api/desktop/remote/models"));
  assert.ok(calls.some((call) => call.url === "/api/desktop/remote/embedding-status"));
  assert.equal(calls.some((call) => call.url === "/api/desktop/key"), false);
  assert.equal(JSON.stringify(calls).includes("api_key"), false);
  assert.equal(window.IssueGateApp.isAssistantWindow, false);
  // Separate explicit analyses must have distinct upstream idempotency keys.
  await click("navigate", { route: "workbench" });
  handlers.input({ target: { dataset: { field: "issue-url" }, value: "https://github.com/acme/widget/issues/18" } });
  await click("start-analysis");
  await click("start-analysis");
  const analyses = calls.filter((call) => call.url === "/api/desktop/remote/analyze");
  assert.equal(analyses.length, 2);
  const keys = analyses.map((call) => call.init.headers?.["Idempotency-Key"]);
  assert.ok(keys.every((key) => typeof key === "string" && key.length >= 8));
  assert.notEqual(keys[0], keys[1]);
});

test("retrieval settings display server BGE-M3 status without a client-side download action", () => {
  const window = loadPages(makeContext());
  const settings = window.IssueGatePages.settings;
  const unavailable = settings.render({
    ...settingsContext("retrieval"),
    embedding: { provider: "bge-m3", status: "failed", ready: false, semantic_ready: false, error: "服务器模型暂不可用" },
  });
  assert.match(unavailable, /BGE-M3 未就绪/);
  assert.match(unavailable, /服务器模型暂不可用/);
  assert.doesNotMatch(unavailable, /data-action=["']prepare-embedding["']/);

  const ready = settings.render({
    ...settingsContext("retrieval"),
    embedding: { provider: "bge-m3", status: "ready", ready: true, semantic_ready: true, retrieval: "BM25 + BGE-M3 (RRF)" },
  });
  assert.match(ready, /语义资源就绪/);
  assert.match(ready, /BM25 \+ BGE-M3 \(RRF\)/);
});
test("favorite group dialogs create, rename, validate, and delete without removing favorites or notes", async () => {
  const handlers = {};
  const stored = new Map([["issuegate.desktop.state.v1", JSON.stringify({
    version: 1,
    favorites: ["snapshot-1"],
    favoriteGroups: { "snapshot-1": "review" },
    groups: [{ id: "review", name: "待复核" }],
    notes: { "analysis:snapshot-1": "Keep this note." },
  })]]);
  const localStorage = {
    getItem: (key) => stored.get(key) || null,
    setItem: (key, value) => stored.set(key, String(value)),
  };
  const root = {
    dataset: {},
    innerHTML: "",
    addEventListener(name, handler) { handlers[name] = handler; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  const payloadFor = (url) => {
    if (url === "/api/desktop/remote/health") return { status: "ok" };
    if (url === "/api/desktop/key") return { configured: false };
    if (url === "/api/desktop/window") return { available: false };
    if (url === "/api/desktop/remote/models") return { models: [], source: "fallback" };
    if (url === "/api/desktop/remote/embedding-status") return { status: "disabled", ready: false };
    if (url.startsWith("/api/desktop/analyses")) return { analyses: [], count: 0 };
    return {};
  };
  const fetchImpl = async (url) => {
    const payload = payloadFor(url);
    return { ok: true, status: 200, text: async () => JSON.stringify(payload), json: async () => payload };
  };
  const rootDocument = { readyState: "complete", title: "", getElementById: (id) => id === "app-root" ? root : null };
  const context = makeContext({ document: rootDocument, localStorage, fetch: fetchImpl });
  loadPages(context);
  vm.runInContext(readUi("app.js"), context, { filename: "app.js" });
  const click = async (action, data = {}) => {
    const button = { dataset: { action, ...data }, closest: (selector) => selector === "[data-action]" ? button : null };
    handlers.click({ target: { closest: (selector) => selector === "[data-action]" ? button : null } });
    await new Promise((resolve) => setImmediate(resolve));
  };
  const submit = (value) => {
    const field = { value };
    const form = { querySelector: (selector) => selector === '[name="name"]' ? field : null };
    handlers.submit({
      target: { closest: (selector) => selector === "#favorite-group-dialog-form" ? form : null },
      preventDefault() {},
    });
  };
  const state = () => JSON.parse(localStorage.getItem("issuegate.desktop.state.v1"));

  await click("navigate", { route: "favorites" });
  await click("create-favorite-group");
  assert.match(root.innerHTML, /id="favorite-group-dialog"/);
  submit("   ");
  assert.match(root.innerHTML, /请输入分组名称/);
  submit("Triage");
  assert.ok(state().groups.some((group) => group.name === "Triage"));

  await click("create-favorite-group");
  submit("triage");
  assert.match(root.innerHTML, /已有同名分组/);
  await click("cancel-favorite-group-dialog");
  await click("manage-favorite-groups");
  await click("rename-favorite-group", { groupId: "review" });
  submit("待处理");
  assert.ok(state().groups.some((group) => group.id === "review" && group.name === "待处理"));

  await click("delete-favorite-group", { groupId: "review" });
  assert.match(root.innerHTML, /该分组中的收藏会转为未分组/);
  await click("confirm-action");
  const finalState = state();
  assert.deepEqual(finalState.favorites, ["snapshot-1"]);
  assert.equal(Object.hasOwn(finalState.favoriteGroups, "snapshot-1"), false);
  assert.equal(finalState.notes["analysis:snapshot-1"], "Keep this note.");
  assert.ok(finalState.groups.some((group) => group.name === "Triage"));
});

test("help and floating assistant use the matching page assets and shared snapshot", () => {
  const window = loadPages(makeContext());
  const help = window.IssueGatePages.help.render({});
  assert.match(help, /src=["']\/assets\/help-hero\.png["']/);
  assert.match(help, /src=["']\/assets\/guide-assistant\.png["']/);
  assert.match(help, /服务端凭据由 IssueGate 管理/);
  assert.doesNotMatch(help, /密钥如何保存/);
  assert.match(help, /不.*发送|不会自动发送/);
  const launcher = window.IssueGatePages.assistant.launcherPage({
    storeState: { activeId: "demo:pandas:50296", task: { id: null, status: "idle", summary: "" } },
    windowPreferencesLoaded: true,
    windowPreferences: { available: true, assistant_visible: false, assistant_on_top: false, remember_window_position: true },
  });
  assert.match(launcher, /src=["']\/assets\/assistant\/assistant-window\.png["']/);
  assert.match(launcher, /src=["']\/assets\/assistant\/assistant-chat\.png["']/);
  assert.match(launcher, /data-action=["']toggle-assistant-preference["']/);
  assert.match(launcher, /aria-label=["']窗口置顶["'][^>]*aria-checked=["']false["']/);
  assert.doesNotMatch(launcher, /data-asset-page=["']13["']/);
  assert.doesNotMatch(launcher, /BUG: groupby sort issue|#50296/);

  const unavailableLauncher = window.IssueGatePages.assistant.launcherPage({ windowPreferencesLoaded: true, windowPreferences: { available: false } });
  assert.match(unavailableLauncher, /请在 Windows 桌面客户端中使用悬浮助手/);
  assert.match(unavailableLauncher, /由桌面端管理/);
  assert.match(unavailableLauncher, /data-action=["']show-assistant["'][^>]*disabled/);
  assert.doesNotMatch(unavailableLauncher, /role=["']switch["']/);

  const idle = window.IssueGatePages.assistant.render({
    isAssistantWindow: true,
    storeState: { activeId: "demo:pandas:50296", task: { id: null, status: "idle", summary: "" } },
  });
  assert.match(idle, /data-asset-page=["']12["']/);

  const assistant = window.IssueGatePages.assistant.render({
    isAssistantWindow: true,
    storeState: { activeId: "snapshot-1", task: { id: "snapshot-1", status: "complete", issueUrl: "https://github.com/acme/widget/issues/18", summary: "共享的分析摘要" } },
    record: { analysis_id: "snapshot-1", route: "needs_info", issue: { title: "现有快照标题", repository: "acme/widget", number: 18 } },
  });
  assert.doesNotMatch(assistant, /data-asset-page=["']12["']/);
  assert.match(assistant, /共享的分析摘要/);
  assert.match(assistant, /现有快照标题/);
  assert.match(assistant, /data-action=["']focus-existing-detail["']/);
  assert.doesNotMatch(assistant, /data-action=["']start-analysis["']/);
  assert.doesNotMatch(assistant, /data-action=["']paste-issue["']/);
});

test("assistant launcher opens once, reports failures, and saves host window preferences", async () => {
  const handlers = {};
  const root = {
    dataset: {}, innerHTML: "",
    addEventListener(name, handler) { handlers[name] = handler; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  const values = new Map();
  const localStorage = { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, String(value)) };
  const calls = [];
  let preferences = { available: true, assistant_on_top: false, remember_window_position: true, startup_assistant: false, assistant_visible: false };
  let showCalls = 0;
  let holdShow = false;
  let completeShow = null;
  let failNextShow = "";
  const response = (payload, status = 200) => ({
    ok: status < 400, status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  });
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (url === "/assets/asset-manifest.json") return response({ assets: [], alternates: [] });
    if (url === "/api/desktop/remote/health") return response({ status: "ok" });
    if (url === "/api/desktop/remote/models") return response({ models: [], source: "fallback" });
    if (url === "/api/desktop/key") return response({ configured: false });
    if (url === "/api/desktop/remote/embedding-status") return response({ status: "disabled", ready: false });
    if (url === "/api/desktop/analyses") return response({ analyses: [], count: 0 });
    if (url === "/api/desktop/diagnostics") return response({ database_available: true });
    if (url === "/api/desktop/window" && init.method === "PATCH") {
      preferences = { ...preferences, ...JSON.parse(init.body) };
      return response(preferences);
    }
    if (url === "/api/desktop/window") return response(preferences);
    if (url === "/api/desktop/window/assistant") {
      showCalls += 1;
      if (failNextShow) {
        const message = failNextShow;
        failNextShow = "";
        return response({ detail: message }, 503);
      }
      if (holdShow) {
        return new Promise((resolve) => {
          completeShow = () => {
            preferences = { ...preferences, assistant_visible: true };
            resolve(response({ shown: true }));
          };
        });
      }
      preferences = { ...preferences, assistant_visible: true };
      return response({ shown: true });
    }
    return response({});
  };
  const document = { readyState: "complete", title: "", documentElement: { dataset: {} }, getElementById: (id) => id === "app-root" ? root : null };
  const context = makeContext({ document, localStorage, fetch: fetchImpl });
  loadPages(context);
  vm.runInContext(readUi("app.js"), context, { filename: "assistant-launcher-app.js" });
  const click = async (action, data = {}) => {
    const button = { dataset: { action, ...data }, closest: () => button };
    handlers.click({ target: { closest: () => button } });
    await new Promise((resolve) => setImmediate(resolve));
  };
  const waitFor = async (condition, description) => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (condition()) return;
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.fail(`Timed out waiting for ${description}`);
  };

  await click("navigate", { route: "assistant" });
  await waitFor(() => root.innerHTML.includes("尚未打开"), "desktop window state");
  await click("toggle-assistant-preference", { preference: "assistant_on_top" });
  await waitFor(() => preferences.assistant_on_top === true && root.innerHTML.includes('aria-checked="true"'), "saved pin preference");
  await click("toggle-assistant-preference", { preference: "remember_window_position" });
  await waitFor(() => preferences.remember_window_position === false && root.innerHTML.includes("下次打开时使用桌面端默认位置"), "saved position preference");

  holdShow = true;
  await click("show-assistant");
  await waitFor(() => root.innerHTML.includes("打开中…"), "assistant opening state");
  assert.equal(showCalls, 1);
  await click("show-assistant");
  assert.equal(showCalls, 1, "a second click must not create or show another window while opening");
  holdShow = false;
  completeShow();
  await waitFor(() => root.innerHTML.includes("已打开") && root.innerHTML.includes("显示悬浮助手"), "confirmed assistant visibility");

  failNextShow = "窗口创建失败，请稍后重试。";
  await click("show-assistant");
  await waitFor(() => root.innerHTML.includes("窗口创建失败，请稍后重试。"), "real assistant error");
  assert.match(root.innerHTML, /重试打开/);
  await click("show-assistant");
  await waitFor(() => root.innerHTML.includes("已打开"), "successful assistant retry");
  assert.equal(showCalls, 3);
  assert.ok(calls.some((call) => call.url === "/api/desktop/window" && call.init.method === "PATCH" && JSON.parse(call.init.body).assistant_on_top === true));
  assert.ok(calls.some((call) => call.url === "/api/desktop/window" && call.init.method === "PATCH" && JSON.parse(call.init.body).remember_window_position === false));
  assert.equal(calls.some((call) => call.url === "/api/analyze"), false, "opening the launcher must not start an analysis");

  await click("open-assistant-help");
  assert.match(root.innerHTML, /class="page-view help-page ig-help"/);
  assert.match(root.innerHTML, /id="hp-guide-assistant"/);
});

test("window-to-window focus requests are transient and preferences reject secret-shaped fields", async () => {
  const channels = new Map();
  class FakeBroadcastChannel {
    constructor(name) { this.name = name; const peers = channels.get(name) || new Set(); peers.add(this); channels.set(name, peers); }
    postMessage(message) { for (const peer of channels.get(this.name) || []) if (peer !== this) queueMicrotask(() => peer.onmessage?.({ data: JSON.parse(JSON.stringify(message)) })); }
    close() { channels.get(this.name)?.delete(this); }
  }
  const data = new Map();
  const storage = { getItem: (key) => data.get(key) || null, setItem: (key, value) => data.set(key, String(value)) };
  const window = loadPages(makeContext({ localStorage: storage, BroadcastChannel: FakeBroadcastChannel }));
  const first = window.IssueGateStore.createStore({ storage, channelName: "assistant-focus-test" });
  const second = window.IssueGateStore.createStore({ storage, channelName: "assistant-focus-test" });
  const received = [];
  second.subscribeActions((message) => received.push(message));
  first.requestFocusDetail("snapshot-2");
  first.setPreference("apiKey", "secret-must-not-persist");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(JSON.parse(JSON.stringify(received)), [{ action: "focus-detail", id: "snapshot-2" }]);
  assert.equal(JSON.stringify(first.getState()).includes("secret-must-not-persist"), false);
  assert.equal(JSON.stringify([...data.values()]).includes("secret-must-not-persist"), false);
  first.close(); second.close();
});

test("desktop API keeps credentials server-side and exposes only the fixed remote analysis routes", async () => {
  const calls = [];
  const sample = { analysis_id: "snapshot-1", issue: { owner: "acme", repo: "widget", number: 18, url: "https://github.com/acme/widget/issues/18" } };
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const payload = url.endsWith("/remote/health") ? { status: "ok", llm_enabled: true }
      : url.endsWith("/remote/models") ? { models: [{ id: "deepseek-flash" }], default_model: "deepseek-flash", llm_enabled: true }
        : url.endsWith("/remote/embedding-status") ? { provider: "bge-m3", status: "ready", ready: true, semantic_ready: true }
          : url.endsWith("/remote/analyze") ? sample
            : url.endsWith("/api/desktop/window") ? { available: true, assistant_on_top: true }
              : url.endsWith("/api/desktop/diagnostics") ? { database_available: true }
                : url.endsWith("/api/desktop/window/main") ? { shown: true }
                  : {};
    return { ok: true, status: 200, text: async () => JSON.stringify(payload), json: async () => payload };
  };
  const context = makeContext({ fetch: fetchImpl });
  const window = loadPages(context);
  const api = window.IssueGateApi.createApi();

  assert.equal(typeof api.saveModelKey, "undefined");
  assert.equal(typeof api.getKeyStatus, "undefined");
  assert.equal(typeof api.clearModelKey, "undefined");
  assert.equal(typeof api.prepareEmbedding, "undefined");
  assert.equal(JSON.parse(JSON.stringify(await api.getHealth())).llm_enabled, true);
  assert.equal(JSON.parse(JSON.stringify(await api.getModels())).default_model, "deepseek-flash");
  assert.equal(JSON.parse(JSON.stringify(await api.getEmbeddingStatus())).provider, "bge-m3");
  assert.deepEqual(JSON.parse(JSON.stringify(api.getAnalysisReadiness({
    health: { status: "ok", llm_enabled: true },
    models: { models: [{ id: "deepseek-flash" }], llm_enabled: true },
    embedding: { provider: "bge-m3", status: "ready", ready: true },
  }))), { ready: true, message: "IssueGate 在线服务与 BGE-M3 语义模块已就绪" });
  assert.deepEqual(JSON.parse(JSON.stringify(await api.analyze({
    issueUrl: "https://github.com/acme/widget/issues/18",
    model: "deepseek-flash",
  }))), sample);
  await api.getWindowPreferences();
  await api.updateWindowPreferences({ assistant_on_top: true, startup_assistant: false });
  await api.showMain();
  await api.getDiagnostics();

  const analysisCall = calls.find((call) => call.url === "/api/desktop/remote/analyze");
  assert.deepEqual(JSON.parse(analysisCall.init.body), {
    issue_url: "https://github.com/acme/widget/issues/18",
    model: "deepseek-flash",
  });
  assert.ok(calls.some((call) => call.url === "/api/desktop/remote/health"));
  assert.ok(calls.some((call) => call.url === "/api/desktop/remote/models"));
  assert.ok(calls.some((call) => call.url === "/api/desktop/remote/embedding-status"));
  assert.equal(calls.some((call) => call.url === "/api/desktop/key" || call.url.startsWith("/api/embedding/")), false);
  assert.equal(JSON.stringify(calls).includes("api_key"), false);
  assert.ok(calls.some((call) => call.url === "/api/desktop/window" && call.init.method === "PATCH"));
  assert.ok(calls.some((call) => call.url === "/api/desktop/window/main" && call.init.method === "POST"));
});
test("replay page separates overview, evidence, and follow-up while preserving actual counts", () => {
  const window = loadPages(makeContext());
  const demo = window.IssueGatePages.detail.frozenExample;
  const base = { record: demo, storeState: { favorites: [], notes: {}, replyDrafts: {} } };
  const overview = window.IssueGatePages.detail.render(base);
  const evidence = window.IssueGatePages.detail.render({ ...base, detailView: "evidence" });
  const followup = window.IssueGatePages.detail.render({ ...base, detailView: "followup" });
  assert.deepEqual(JSON.parse(JSON.stringify(demo.evidenceGroups.map((group) => group.items.length))), [1, 3, 3, 2]);
  assert.match(overview, /结论概览[\s\S]*证据与依据 9[\s\S]*后续处理/);
  assert.match(overview, /data-view="overview"/);
  assert.match(overview, /data-action="focus-detail-note"/);
  assert.doesNotMatch(overview, /data-view="evidence"|data-view="followup"/);
  assert.match(evidence, /data-view="evidence"[\s\S]*EVIDENCE SOURCES[\s\S]*class="replay-card-count">9/);
  assert.match(evidence, /当前 Issue[\s\S]*补充信息请求[\s\S]*sorting\.py[\s\S]*PR template/);
  assert.equal((followup.match(/class="gate-number"/g) || []).length, 5);
  assert.match(followup, /gate-number">01/);
  assert.match(followup, /gate-number">02/);
  assert.match(followup, /gate-number">03/);
  assert.match(followup, /gate-number">04/);
  assert.match(followup, /gate-number">05/);
  assert.match(window.IssueGatePages.workbench.render({}), /当前版本暂不区分分析深度/);
});

test("replay keeps source excerpts distinct from saved source content", () => {
  const window = loadPages(makeContext());
  const record = {
    analysis_id: "snapshot-source",
    issue: { repository: "acme/widget", number: 18, title: "Source snapshot", url: "https://github.com/acme/widget/issues/18" },
    evidenceGroups: [{ id: "code", label: "源码", kind: "code", items: [
      { id: "SRC-1", title: "parser.py", path: "src/parser.py", kind: "code", excerpt: "parse_issue()" },
    ] }],
  };
  const html = window.IssueGatePages.detail.render({ record, detailView: "evidence", detailTab: "source", selectedEvidenceId: "SRC-1" });
  assert.match(html, /这条记录未保存来源正文/);
  assert.doesNotMatch(html, /<pre class="replay-code-block"><code>parse_issue\(\)<\/code><\/pre>/);
});

test("replay displays per-record note and reply save feedback", () => {
  const window = loadPages(makeContext());
  const record = window.IssueGatePages.detail.frozenExample;
  const html = window.IssueGatePages.detail.render({
    record,
    detailView: "followup",
    analysisNoteFeedback: { [record.analysis_id]: "已保存到本机。" },
    replyDraftFeedback: { [record.analysis_id]: "回复草稿已保存到本机。" },
    systemMessage: "上一条记录的状态提示。",
    storeState: { favorites: [], notes: {}, replyDrafts: {} },
  });
  assert.match(html, /已保存到本机。/);
  assert.match(html, /回复草稿已保存到本机。/);
  assert.doesNotMatch(html, /上一条记录的状态提示。/);
});

test("replay maps explicit false separately from null and missing checks", () => {
  const window = loadPages(makeContext());
  const record = {
    analysis_id: "gate-states",
    issue: { repository: "acme/widget", number: 19, title: "Gate states" },
    gateItems: [
      { title: "Passed", value: true },
      { title: "Pending", value: false },
      { title: "Unknown", value: null },
      { title: "Absent" },
    ],
  };
  const html = window.IssueGatePages.detail.render({ record, detailView: "followup" });
  assert.equal((html.match(/>已满足<\/span>/g) || []).length, 1);
  assert.equal((html.match(/>待补充<\/span>/g) || []).length, 1);
  assert.equal((html.match(/>未提供<\/span>/g) || []).length, 2);
});

test("follow-up keeps the saved final gate separate from model advice", () => {
  const window = loadPages(makeContext());
  const original = window.IssueGatePages.detail.frozenExample;
  const missingGate = { ...original, finalGate: undefined, route: "needs_info" };
  const overview = window.IssueGatePages.detail.render({ record: missingGate, detailView: "overview" });
  const followup = window.IssueGatePages.detail.render({ record: missingGate, detailView: "followup" });
  assert.match(overview, /需要补充信息/);
  assert.match(followup, /最终开发准入[\s\S]*未返回/);
  assert.match(followup, /缺少结果，不代表检查通过或不通过/);
  assert.doesNotMatch(followup, /模型建议[\s\S]*暂不放行/);
});

test("replay distinguishes an intentionally cleared saved reply from a missing draft", () => {
  const window = loadPages(makeContext());
  const record = window.IssueGatePages.detail.frozenExample;
  const html = window.IssueGatePages.detail.render({
    record,
    detailView: "followup",
    storeState: { favorites: [], notes: {}, replyDrafts: { [record.analysis_id]: "" } },
  });
  assert.match(html, /草稿已清空/);
  assert.match(html, /查看原始建议回复/);
});

test("evidence other filter only renders document evidence and history entry context", () => {
  const window = loadPages(makeContext());
  const record = window.IssueGatePages.detail.frozenExample;
  const html = window.IssueGatePages.detail.render({
    record, detailView: "evidence", evidenceType: "other", detailOrigin: "history",
  });
  assert.match(html, /分析记录 <span aria-hidden="true">\/<\/span> 判断详情/);
  assert.match(html, /data-filter="other" aria-pressed="true"/);
  assert.match(html, /PR template/);
  assert.doesNotMatch(html, /sorting\.py|当前 Issue/);
});
