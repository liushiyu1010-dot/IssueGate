"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const clientRoot = path.resolve(__dirname, "..");
const uiRoot = path.join(clientRoot, "ui");
const pageScripts = [
  "components.js",
  "store.js",
  "api.js",
  "pages/detail.js",
  "pages/workbench.js",
  "pages/history.js",
  "pages/favorites.js",
  "pages/usage.js",
  "pages/settings.js",
  "pages/help.js",
  "pages/assistant.js",
  "app.js",
];

function readUi(relativePath) {
  const file = path.join(uiRoot, relativePath);
  assert.ok(fs.existsSync(file), `Expected UI runtime file ${relativePath}`);
  return fs.readFileSync(file, "utf8");
}

function makeScriptContext(overrides = {}) {
  const window = { location: { search: "" } };
  const context = { window, console, URL, URLSearchParams, fetch, ...overrides };
  vm.createContext(context);
  return context;
}

function evaluatePageScripts(context) {
  for (const script of pageScripts.slice(0, -1)) {
    const source = readUi(script);
    vm.runInContext(source, context, { filename: script });
  }
  return context.window;
}

function normalized(value) {
  return JSON.parse(JSON.stringify(value));
}

test("render entry loads shared shell, state, API, all Task 3 pages, then app router", () => {
  const html = readUi("index.html");
  const scriptPaths = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g)].map((match) => match[1]);
  assert.deepEqual(scriptPaths, pageScripts.map((script) => `./${script}`));
  assert.match(html, /id=["']app-root["']/);
  assert.match(readUi("app.js"), /id="global-status"/);
});

test("desktop routes resolve to renderable pages and the frozen sample is explicit", () => {
  const context = makeScriptContext();
  const window = evaluatePageScripts(context);
  vm.runInContext(readUi("app.js"), context, { filename: "app.js" });
  const app = window.IssueGateApp;
  assert.deepEqual(normalized(Object.keys(app.routes).sort()), ["assistant", "detail", "favorites", "help", "history", "settings", "usage", "workbench"]);
  for (const route of Object.keys(app.routes)) {
    assert.equal(typeof window.IssueGatePages[route].render, "function", `${route} has a render entry`);
    assert.equal(typeof window.IssueGatePages[route].title, "string", `${route} has a title`);
  }
  const demo = window.IssueGatePages.detail.frozenExample;
  assert.equal(demo.issue.number, 50296);
  assert.equal(demo.issue.title, "BUG: groupby sort issue when using rolling");
  assert.deepEqual(normalized(demo.evidenceGroups.map((group) => group.items.length)), [1, 3, 3, 2]);
  assert.match(window.IssueGatePages.workbench.render({}), /data-action=["']open-frozen-example["']/);
});

test("workbench explains the frozen decision and renders live snapshot states truthfully", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const workbench = window.IssueGatePages.workbench;
  const frozen = workbench.render({});
  assert.match(frozen, /判断摘要/);
  assert.match(frozen, /已找到相关讨论与源码线索/);
  assert.match(frozen, /实现范围与可执行步骤/);
  assert.match(frozen, /复现与验证方式/);
  assert.match(frozen, /预期行为与验收条件/);

  const live = workbench.render({ analyses: [
    { analysis_id: "ready-1", title: "Ready change", repository: "acme/widget", issue_number: 1, analysis_mode: "quick", route: "ready_for_coding", evidence: [] },
    { analysis_id: "decline-1", title: "Declined change", repository: "acme/widget", issue_number: 2, analysis_mode: "quick", route: "decline", evidence: [{ id: "E01" }] },
  ] });
  assert.match(live, /class="badge badge-success[^>]*>建议进入开发评估<\/span>/);
  assert.match(live, /class="badge badge-danger[^>]*>不建议受理<\/span>/);
  assert.match(live, /证据/);
});

test("workbench uses the supplied desktop PNGs and does not require a client API key", () => {
  const context = makeScriptContext();
  const window = evaluatePageScripts(context);
  const markup = window.IssueGatePages.workbench.render({ serviceReady: true, keyConfigured: false });

  assert.match(markup, /assets\/workbench\/evidence-dossier\.png/);
  assert.match(markup, /<img class="github-mark-icon" src="\/assets\/workbench\/github-mark\.png" alt="" aria-hidden="true">/);
  assert.doesNotMatch(markup, /<span class="github-mark" aria-hidden="true">◉<\/span>pandas-dev\/pandas/);
  assert.match(markup, /assets\/workbench\/archive-empty\.png/);
  assert.match(markup, /分析偏好/);
  assert.match(markup, /class="advanced-options"[^>]*>[\s\S]*更多选项[\s\S]*id="model-select"/);
  assert.doesNotMatch(markup, /<details class="advanced-options"/);
  assert.doesNotMatch(markup, /<summary>更多选项/);
  assert.match(markup, /class="mode-copy"[\s\S]*快速分析/);
  assert.match(markup, /当前版本暂不区分分析深度/);
  assert.doesNotMatch(markup, /当前接口说明|\/api\/demo/);
  assert.match(markup, /IssueGate 在线服务已连接/);
  assert.doesNotMatch(markup, /配置 API Key/);
  assert.match(markup, /从第一条 Issue 开始/);
  assert.match(markup, /data-action=["']open-frozen-example["']/);
  assert.match(markup, /data-action=["']navigate["'][^>]*data-route=["']history["']/);

  const populated = window.IssueGatePages.workbench.render({ analyses: [
    { analysis_id: "local-1", title: "Local record", repository: "acme/widget", issue_number: 7, route: "needs_info", evidence: [] },
  ] });
  assert.match(populated, /Local record/);
  assert.doesNotMatch(populated, /从第一条 Issue 开始/);
});

test("running workbench changes only the existing footer analysis button", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const workbench = window.IssueGatePages.workbench;
  const running = workbench.render({
    issueUrl: "https://github.com/acme/widget/issues/7",
    serviceReady: true,
    keyConfigured: true,
    running: true,
  });
  const idle = workbench.render({
    issueUrl: "https://github.com/acme/widget/issues/7",
    serviceReady: true,
    keyConfigured: true,
  });
  const styles = readUi("styles.css");

  assert.match(idle, /<div class="workbench-grid">[\s\S]*<section class="panel intake-panel"[\s\S]*<aside class="panel frozen-card"[\s\S]*<section class="panel recent-panel"/);
  assert.match(running, /<div class="workbench-grid">[\s\S]*<section class="panel intake-panel"[\s\S]*<aside class="panel frozen-card"[\s\S]*<section class="panel recent-panel"/);
  assert.match(running, /class="mode-picker"/);
  assert.match(running, /class="advanced-options"/);
  assert.match(running, /class="wb-analysis-flow"/);
  assert.match(idle, /class="intake-footer"[\s\S]*class="button button-primary" type="button" data-action="start-analysis"[^>]*>开始分析/);
  assert.match(running, /class="intake-footer"[\s\S]*class="button button-primary" type="button" data-action="start-analysis" disabled aria-disabled="true">分析中…/);
  assert.match(running, /使用 IssueGate 在线服务，分析结果保存在本机/);
  assert.doesNotMatch(running, /analysis-progress|正在等待分析结果|is-analyzing|data-action="cancel-analysis"/);
  assert.doesNotMatch(styles, /\.workbench-grid\.is-analyzing|\.intake-panel\.is-analyzing/);
});

test("running workbench keeps the selected window layout without changing its geometry", () => {
  const styles = readUi("styles.css");
  const stableBlock = styles.split("/* Stable canvas contract:", 2)[1]?.split("/* Assistant launcher", 1)[0] || "";
  const canvasRule = stableBlock.match(/\.application \.workbench-page\[data-layout\]\s*\{([^}]*)\}/)?.[1] || "";

  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\]\s*\{[^}]*width:\s*1624px/);
  assert.match(canvasRule, /margin-inline:\s*0;/);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.workbench-grid\s*\{[^}]*grid-template-columns:\s*940px\s+660px/);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout="maximized"\]\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*1624px/s);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout="maximized"\] \.workbench-grid\s*\{[^}]*grid-template-columns:\s*minmax\(940px,\s*940fr\)\s+minmax\(660px,\s*660fr\)/s);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.intake-footer \[data-action="start-analysis"\]\s*\{[^}]*width:\s*120px;[^}]*flex:\s*0 0 120px/s);
  assert.doesNotMatch(stableBlock, /\.workbench-grid\.is-analyzing|\.intake-panel\.is-analyzing/);
});

test("workbench fills setup and frozen-example whitespace with useful guidance", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const markup = window.IssueGatePages.workbench.render({ serviceReady: true, keyConfigured: false });
  const styles = readUi("styles.css");

  assert.match(markup, /class="wb-analysis-flow"[^>]*aria-label="分析流程"/);
  assert.match(markup, /提取问题[\s\S]*整理 Issue 与讨论上下文/);
  assert.match(markup, /汇集证据[\s\S]*查看源码与项目文档线索/);
  assert.match(markup, /形成判断[\s\S]*说明建议与待补充信息/);
  assert.match(markup, /class="wb-gate-checks"[^>]*aria-label="开发准入待确认项"/);
  assert.match(markup, /定位受影响代码/);
  assert.match(markup, /有明确实现步骤/);
  assert.match(markup, /知道如何测试/);
  assert.match(markup, /有验收标准/);
  assert.match(styles, /\.workbench-page \.wb-analysis-flow\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(styles, /\.workbench-page \.wb-gate-checks ul\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(readUi("app.js"), /本地快照 · 先有证据，再生成结论/);
});

test("workbench avoids a divider under the flow card and leaves space before the example action", () => {
  const styles = readUi("styles.css");

  assert.match(styles, /\.workbench-page \.intake-footer\s*\{[^}]*border-top:\s*0(?:;|\s*})/s);
  assert.match(styles, /\.workbench-page \.wb-gate-checks\s*\{[^}]*margin-bottom:\s*(?:8|9|[1-9]\d+)px/s);
});

test("workbench scrolls the outer viewport and separates windowed from maximized canvas sizing", () => {
  const styles = readUi("styles.css");
  const stableLayout = styles.split("/* Stable canvas contract:", 2)[1]?.split("/* Assistant launcher", 1)[0] || "";
  assert.match(stableLayout, /\.application:has\(\.workbench-page\) \.main-content\s*\{[^}]*overflow:\s*auto;[^}]*overflow-x:\s*auto;[^}]*overflow-y:\s*auto/s);
  assert.match(stableLayout, /\.application \.workbench-page\[data-layout\]\s*\{[^}]*width:\s*1624px;[^}]*min-width:\s*1624px;[^}]*min-height:\s*880px/s);
  assert.match(stableLayout, /\.application \.workbench-page\[data-layout\] \.workbench-grid\s*\{[^}]*grid-template-columns:\s*940px\s+660px;[^}]*gap:\s*24px/s);
  assert.match(stableLayout, /\.application \.workbench-page\[data-layout="maximized"\]\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*1624px/s);
  assert.match(stableLayout, /\.application \.workbench-page\[data-layout="maximized"\] \.workbench-grid\s*\{[^}]*width:\s*100%;[^}]*grid-template-columns:\s*minmax\(940px,\s*940fr\)\s+minmax\(660px,\s*660fr\)/s);
  assert.match(stableLayout, /\.application \.workbench-page\[data-layout="maximized"\] \.recent-panel\s*\{[^}]*grid-template-columns:\s*197px\s+minmax\(1302px,\s*1fr\)/s);
  assert.match(stableLayout, /\.application \.workbench-page\[data-layout\] \.recent-panel\s*\{[^}]*margin-top:\s*24px[^}]*padding:\s*20px 24px/s);
  assert.match(styles, /\.application:has\(\.workbench-page\) \.sidebar-note\s*\{[^}]*flex:\s*0 0 auto[^}]*min-height:\s*0/s);
  assert.match(styles, /\.application:has\(\.workbench-page\) \.primary-navigation\s*\{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s);
  assert.doesNotMatch(styles, /\.application:has\(\.workbench-page\) \.sidebar-note\s*\{[^}]*flex:\s*0 0 62px/s);
});

test("recent analysis keeps the established 150px fixed-canvas card", () => {
  const styles = readUi("styles.css");
  const stableBlock = styles.split("/* Stable canvas contract:", 2)[1]?.split("/* Assistant launcher", 1)[0] || "";
  const recentRules = [...stableBlock.matchAll(/\.application \.workbench-page\[data-layout\] \.recent-panel\s*\{([^}]*)\}/g)];
  const recentRule = recentRules.map(([, body]) => body).join("\n");
  assert.match(recentRule, /min-height:\s*150px/);
  assert.match(recentRule, /margin-top:\s*24px/);
  assert.match(recentRule, /padding:\s*20px 24px/);
  const chipRules = [...styles.matchAll(/\.wb-recent-chip\s*\{([^}]*)\}/g)];
  assert.match(chipRules.at(-1)?.[1] || "", /line-height:\s*16px/);
  assert.match(styles, /\.wb-recent-empty, \.wb-recent-live\s*\{[^}]*align-items:\s*center/s);
  assert.match(styles, /\.wb-recent-live h2\s*\{[^}]*font-size:\s*20px[^}]*line-height:\s*28px/s);
  assert.match(styles, /\.wb-recent-copy strong\s*\{[^}]*font-size:\s*16px[^}]*line-height:\s*24px/s);
  assert.match(styles, /\.wb-recent-live \.github-mark-icon\s*\{[^}]*width:\s*28px[^}]*height:\s*28px/s);
  assert.match(styles, /\.wb-recent-actions \.button\s*\{[^}]*min-height:\s*40px[^}]*padding-inline:\s*16px/s);
});

test("fixed-canvas recent-analysis row matches the reference geometry", () => {
  const styles = readUi("styles.css");
  assert.match(styles, /\.application \.workbench-page\[data-layout\] \.recent-panel\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*197px\s+1302px;[^}]*column-gap:\s*24px/s);
  assert.match(styles, /\.application \.workbench-page\[data-layout\] \.wb-recent-row\s*\{[^}]*grid-template-columns:\s*42px\s+minmax\(0,\s*1fr\)\s+92px\s+230px\s+92px\s+64px;[^}]*gap:\s*14px;[^}]*padding:\s*14px\s+18px/s);
  assert.match(styles, /\.application \.workbench-page\[data-layout\] \.wb-recent-row \.github-mark-icon\s*\{[^}]*width:\s*42px;[^}]*height:\s*42px/s);
  assert.match(styles, /\.application \.workbench-page\[data-layout\] \.wb-recent-record-title\s*\{[^}]*font-size:\s*18px/s);
  assert.match(styles, /\.application \.workbench-page\[data-layout\] \.wb-recent-meta-line,\s*\.application \.workbench-page\[data-layout\] \.wb-recent-model\s*\{[^}]*font-size:\s*14px/s);
  assert.match(styles, /\.application \.workbench-page\[data-layout="maximized"\] \.recent-panel\s*\{[^}]*grid-template-columns:\s*197px\s+minmax\(1302px,\s*1fr\)/s);
});

test("fixed workbench canvas retains its own page height", () => {
  const styles = readUi("styles.css");
  const stableBlock = styles.split("/* Stable canvas contract:", 2)[1]?.split("/* Assistant launcher", 1)[0] || "";
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\]\s*\{[^}]*min-height:\s*880px/s);
  assert.match(stableBlock, /\.application:has\(\.workbench-page\) \.main-content\s*\{[^}]*display:\s*block;[^}]*padding:\s*10px 24px 8px/s);
});

test("window size cannot compress workbench panels or mode cards", () => {
  const styles = readUi("styles.css");
  const stableBlock = styles.split("/* Stable canvas contract:", 2)[1]?.split("/* Assistant launcher", 1)[0] || "";
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.intake-panel\s*\{[^}]*padding:\s*10px 16px 8px/s);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.mode-option\s*\{[^}]*min-height:\s*88px/s);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.wb-mode-art\s*\{[^}]*width:\s*42px[^}]*height:\s*42px/s);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.wb-example-art\s*\{[^}]*width:\s*220px[^}]*height:\s*136px/s);
});

test("clipboard errors cannot expand workbench cards over recent analysis", () => {
  const styles = readUi("styles.css");
  const finalLayout = styles.slice(styles.lastIndexOf("/* Final workbench boundary pass"));
  const gridRule = [...finalLayout.matchAll(/\.workbench-page \.workbench-grid\s*\{([^}]*)\}/g)]
    .map(([, body]) => body)
    .find((body) => /flex:\s*1 1 auto/.test(body)) || "";

  assert.match(gridRule, /grid-template-rows:\s*minmax\(0,\s*1fr\)/);
  assert.match(gridRule, /flex:\s*1 1 auto/);
  assert.match(finalLayout, /\.workbench-page \.intake-panel,\s*\.workbench-page \.frozen-card\s*\{[^}]*min-height:\s*0/s);
});

test("workbench vertical sizing does not depend on window height", () => {
  const styles = readUi("styles.css");
  const stableBlock = styles.split("/* Stable canvas contract:", 2)[1]?.split("/* Assistant launcher", 1)[0] || "";

  assert.doesNotMatch(styles, /@media\s*\([^)]*max-height|@media\s*\([^)]*min-height/);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.workbench-grid\s*\{[^}]*flex:\s*0 0 auto;[^}]*align-items:\s*start/s);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.wb-analysis-flow\s*\{[^}]*flex:\s*0 0 auto/s);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.wb-gate-checks\s*\{[^}]*flex:\s*0 0 auto/s);
  assert.match(stableBlock, /\.application \.workbench-page\[data-layout\] \.frozen-content\s*\{[^}]*flex:\s*0 0 auto/s);
});
test("invalid issue input uses a separate dialog instead of inserting an error row", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const html = window.IssueGatePages.workbench.render({
    issueUrl: "https://github.com/acme/widget/pulls/7",
    error: "请输入正确的 GitHub Issue 一手链接，或先填写链接再点击粘贴。",
  });
  const app = readUi("app.js");

  assert.doesNotMatch(html, /class="(?:inline-alert alert-danger|field-error)"/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(app, /<dialog class="notice-dialog" id="notice-dialog"/);
  assert.match(app, /noticeDialog\?\.showModal\?\.\(\)/);
  assert.match(app, /请输入正确的 GitHub Issue 一手链接/);
});

test("valid issue identity reuses the existing hint row and leaves the start action in the intake flow", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const html = window.IssueGatePages.workbench.render({
    issueUrl: "https://github.com/langchain-ai/langgraph/issues/8866",
    serviceReady: true,
    keyConfigured: true,
  });
  const hint = html.match(/<p class="field-hint[^\"]*" id="url-hint">([\s\S]*?)<\/p>/)?.[1] || "";

  assert.match(hint, /class="parsed-repository"/);
  assert.match(hint, /langchain-ai\/langgraph/);
  assert.match(hint, /Issue #8866/);
  assert.doesNotMatch(html, /<\/p>\s*<div class="parsed-repository"/);
  assert.match(html, /data-action="start-analysis"(?![^>]*disabled)/);
  assert.match(html, /class="intake-footer"[\s\S]*data-action="start-analysis"/);
});

test("short workbench viewports expose fixed-canvas overflow through scrolling", () => {
  const styles = readUi("styles.css");
  const stableLayout = styles.split("/* Stable canvas contract:", 2)[1]?.split("/* Assistant launcher", 1)[0] || "";
  assert.match(stableLayout, /\.application:has\(\.workbench-page\) \.main-content\s*\{[^}]*overflow-x:\s*auto;[^}]*overflow-y:\s*auto/s);
  assert.match(stableLayout, /\.application \.workbench-page\[data-layout\]\s*\{[^}]*width:\s*1624px;[^}]*min-width:\s*1624px/s);
  assert.doesNotMatch(stableLayout, /@media/);
  assert.match(styles, /\.statusbar\s*\{[^}]*grid-row:\s*2/s);
  assert.match(readUi("app.js"), /本地快照 · 先有证据，再生成结论/);
});

test("GitHub issue URL field uses the shared GitHub logo asset", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const markup = window.IssueGatePages.workbench.render({ issueUrl: "https://github.com/acme/widget/issues/7" });

  assert.match(markup, /<span class="url-prefix" aria-hidden="true"><img class="github-mark-icon url-prefix-logo" src="\/assets\/workbench\/github-mark\.png" alt="" aria-hidden="true"><\/span>/);
});

test("all repository identity rows use the supplied GitHub logo", () => {
  const context = makeScriptContext();
  const window = evaluatePageScripts(context);
  const workbench = window.IssueGatePages.workbench.render({ issueUrl: "https://github.com/acme/widget/issues/7" });
  const populatedWorkbench = window.IssueGatePages.workbench.render({ analyses: [
    { analysis_id: "local-1", title: "Local record", repository: "acme/widget", issue_number: 7, route: "needs_info", evidence: [] },
  ] });
  const detail = window.IssueGatePages.detail.render({ record: window.IssueGatePages.detail.frozenExample });
  const history = window.IssueGatePages.history.render({});
  const usage = window.IssueGatePages.usage.render({});
  const favorites = window.IssueGatePages.favorites.render({ storeState: { favorites: ["demo:pandas:50296"] } });
  const assistant = window.IssueGatePages.assistant.render({ isAssistantWindow: true, record: window.IssueGatePages.detail.frozenExample, storeState: { task: { id: "demo:pandas:50296", status: "example" } } });
  const githubLogo = /<img class="github-mark-icon" src="\/assets\/workbench\/github-mark\.png" alt="" aria-hidden="true">/g;
  assert.equal((workbench.match(githubLogo) || []).length, 2);
  assert.equal((populatedWorkbench.match(githubLogo) || []).length, 2);
  assert.equal((detail.match(githubLogo) || []).length, 1);
  assert.ok((history.match(githubLogo) || []).length <= 1);
  assert.ok((usage.match(githubLogo) || []).length >= 2);
  assert.ok((favorites.match(githubLogo) || []).length >= 2);
  assert.equal((assistant.match(githubLogo) || []).length, 1);
  for (const markup of [workbench, populatedWorkbench, detail, history, usage, favorites, assistant]) {
    assert.doesNotMatch(markup, /<span class="github-mark" aria-hidden="true">◉<\/span>/);
  }
});

test("sidebar navigation binds all supplied PNGs without changing real routes", () => {
  const app = readUi("app.js");
  const labels = ["工作台", "分析记录", "收藏夹", "示例回放", "用量与费用", "打开小助手", "设置", "帮助中心"];
  for (const label of labels) assert.match(app, new RegExp(label));
  for (let index = 1; index <= 8; index += 1) {
    assert.match(app, new RegExp(`0${index}-[a-z]+\\.png`));
  }
  assert.match(app, /09-local\.png/);
  assert.match(app, /data-action="navigate"/);
  assert.match(app, /aria-current="page"/);
});

test("store keeps the viewed snapshot separate from batch selection and syncs local edits", async () => {
  const channels = new Map();
  class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.listeners = new Set();
      const peers = channels.get(name) || new Set();
      peers.add(this);
      channels.set(name, peers);
    }
    postMessage(message) {
      for (const peer of channels.get(this.name) || []) {
        if (peer !== this) queueMicrotask(() => peer.onmessage?.({ data: normalized(message) }));
      }
    }
    close() { channels.get(this.name)?.delete(this); }
  }
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
  const context = makeScriptContext({ localStorage: storage, BroadcastChannel: FakeBroadcastChannel });
  const window = evaluatePageScripts(context);
  const first = window.IssueGateStore.createStore({ storage, channelName: "issuegate-test" });
  const second = window.IssueGateStore.createStore({ storage, channelName: "issuegate-test" });

  first.setActiveId("snapshot-1");
  assert.equal(first.getState().activeId, "snapshot-1");
  assert.deepEqual(normalized(first.getState().selectedIds), []);
  first.setSelectedIds(["snapshot-2"]);
  first.setFavorite("demo:evidence:E05", true);
  first.setNote("demo:evidence:E05", "复核路径后再确认修改位置");
  assert.equal(first.setReplyDraft("snapshot-1", "这条建议仍需人工核对。"), true);
  assert.equal(first.setReplyDraft("snapshot-1", ""), true);
  first.setPinned(true);
  first.setTask({ id: "snapshot-2", status: "running", issueUrl: "https://github.com/pandas-dev/pandas/issues/50296" });
  await new Promise((resolve) => setImmediate(resolve));

  const shared = normalized(second.getState());
  assert.equal(shared.activeId, "snapshot-1");
  assert.deepEqual(shared.selectedIds, ["snapshot-2"]);
  assert.ok(shared.favorites.includes("demo:evidence:E05"));
  assert.equal(shared.notes["demo:evidence:E05"], "复核路径后再确认修改位置");
  assert.equal(shared.replyDrafts["snapshot-1"], "");
  assert.equal(shared.pinned, true);
  assert.equal(shared.task.status, "running");
  assert.deepEqual(normalized(JSON.parse(storage.getItem("issuegate.desktop.state.v1"))), shared);
  first.close();
  second.close();
});

test("reply draft storage failure restores the last saved value", () => {
  let rejectWrites = false;
  const values = new Map();
  const storage = {
    getItem(key) { return values.get(key) || null; },
    setItem(key, value) {
      if (rejectWrites) throw new Error("storage unavailable");
      values.set(key, String(value));
    },
  };
  const window = evaluatePageScripts(makeScriptContext({ localStorage: storage }));
  const store = window.IssueGateStore.createStore({ storage });
  assert.equal(store.setReplyDraft("snapshot-1", "Saved reply"), true);
  rejectWrites = true;
  assert.equal(store.setReplyDraft("snapshot-1", "Unsaved edit"), false);
  assert.equal(store.getState().replyDrafts["snapshot-1"], "Saved reply");
});

test("favorites resolve real and imported snapshots with stable evidence note keys", () => {
  const context = makeScriptContext();
  const window = evaluatePageScripts(context);
  const snapshot = {
    analysis_id: "snapshot-1",
    issue: { owner: "acme", repo: "widget", number: 18, title: "Wrong button label", url: "https://github.com/acme/widget/issues/18" },
    route: "needs_info",
    evidence: [{ id: "E01", title: "src/parser.py", kind: "code", path: "src/parser.py", excerpt: "parse_issue()" }],
  };
  const imported = { localId: "local-import:one", filename: "imported.json", snapshot: { ...snapshot, analysis_id: "original-id" } };
  const favoriteIds = ["snapshot-1", "snapshot-1:evidence:E01", "local-import:one", "local-import:one:evidence:E01"];
  const favoriteContext = {
    analyses: [{ analysis_id: snapshot.analysis_id, issue: snapshot.issue, route: snapshot.route }],
    recordCache: { [snapshot.analysis_id]: snapshot },
    importedSnapshots: [imported],
    favoriteActiveId: "snapshot-1:evidence:E01",
    storeState: {
      favorites: favoriteIds,
      favoriteGroups: {},
      groups: [],
      notes: {
        "snapshot-1:evidence:E01": "复核真实证据",
        "local-import:one:evidence:E01": "复核导入证据",
      },
    },
  };
  const html = window.IssueGatePages.favorites.render(favoriteContext);
  assert.match(html, /Wrong button label/);
  assert.match(html, /src\/parser\.py/);
  assert.match(html, /data-note-key="snapshot-1:evidence:E01"/);
  assert.match(html, /复核真实证据/);
  const importedHtml = window.IssueGatePages.favorites.render({ ...favoriteContext, favoriteActiveId: "local-import:one:evidence:E01" });
  assert.match(importedHtml, /data-record-id="local-import:one"/);
  assert.match(importedHtml, /data-note-key="local-import:one:evidence:E01"/);
});

test("favorites render report summaries, saved notes, and context-aware detail actions", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const html = window.IssueGatePages.favorites.render({
    analyses: [{ analysis_id: "snapshot-2", title: "Slow groupby", repository: "acme/pandas", issue_number: 23, route: "needs_info" }],
    recordCache: {},
    importedSnapshots: [],
    favoriteActiveId: "snapshot-2",
    favoriteQuery: "reproduction",
    storeState: {
      favorites: ["snapshot-2"],
      favoriteGroups: { "snapshot-2": "review" },
      groups: [{ id: "review", name: "待复核" }],
      notes: { "analysis:snapshot-2": "Reproduction steps are still missing." },
    },
  });

  assert.match(html, /class="page-view favorites-page ig-favorites"/);
  assert.match(html, /Slow groupby/);
  assert.match(html, /acme\/pandas/);
  assert.match(html, /需要补充信息/);
  assert.match(html, /Reproduction steps are still missing\./);
  assert.match(html, /data-action="open-favorite-detail"[^>]*data-record-id="snapshot-2"/);
  assert.doesNotMatch(html, /favorite-source-tip/);
});

test("favorites use the supplied image assets and distinguish groups from favorite types", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const html = window.IssueGatePages.favorites.render({
    analyses: [],
    recordCache: {},
    importedSnapshots: [],
    storeState: {
      favorites: ["demo:evidence:E05", "demo:evidence:E08"],
      favoriteGroups: { "demo:evidence:E05": "docs", "demo:evidence:E08": "docs" },
      groups: [{ id: "docs", name: "源码线索" }],
      notes: {},
    },
  });

  assert.match(html, /assets\/favorites\/favorite-source\.png/);
  assert.match(html, /assets\/favorites\/favorite-document\.png/);
  assert.match(html, /favorite-group-icon/);
  assert.match(html, /源码线索/);
  assert.match(html, /相关源码/);
  assert.match(html, /项目文档/);
  assert.match(html, /内置示例/);
  assert.doesNotMatch(html, /favorite-kind[^>]*>⌘|favorite-kind[^>]*>▤/);
});

test("favorite group artwork uses review semantics but does not infer custom group type from its name", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const html = window.IssueGatePages.favorites.render({
    analyses: [],
    recordCache: {},
    importedSnapshots: [],
    storeState: {
      favorites: [],
      favoriteGroups: {},
      groups: [
        { id: "review", name: "待复核" },
        { id: "group-source-1", name: "源码线索" },
      ],
      notes: {},
    },
  });

  assert.match(html, /src="\/assets\/favorites\/group-review\.png"[^>]*data-group-icon="review"/);
  assert.match(html, /src="\/assets\/favorites\/group-folder\.png"[^>]*data-group-icon="group-source-1"/);
});

test("favorite group overflow control points toward available groups in either direction", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const direction = window.IssueGatePages.favorites.groupOverflowDirection;

  assert.equal(direction({ scrollWidth: 300, clientWidth: 300, scrollLeft: 0 }), "");
  assert.equal(direction({ scrollWidth: 600, clientWidth: 300, scrollLeft: 0 }), "next");
  assert.equal(direction({ scrollWidth: 600, clientWidth: 300, scrollLeft: 120 }), "next");
  assert.equal(direction({ scrollWidth: 600, clientWidth: 300, scrollLeft: 300 }), "previous");
  assert.equal(direction({ scrollWidth: 600, clientWidth: 300, scrollLeft: 299 }), "previous");
});

test("favorite list header explains how selection relates to the detail panel", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const html = window.IssueGatePages.favorites.render({
    analyses: [], recordCache: {}, importedSnapshots: [],
    storeState: { favorites: [], favoriteGroups: {}, groups: [], notes: {} },
  });

  assert.match(html, /fv-select-hint[^>]*>选择一项，查看右侧详情<\/span>/);
});

test("favorite search includes a record's saved note and keeps the selected result in sync", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const context = {
    analyses: [
      { analysis_id: "snapshot-a", title: "First report", repository: "acme/a", issue_number: 1 },
      { analysis_id: "snapshot-b", title: "Second report", repository: "acme/b", issue_number: 2 },
    ],
    recordCache: {},
    importedSnapshots: [],
    favoriteActiveId: "snapshot-a",
    favoriteQuery: "keep this",
    storeState: {
      favorites: ["snapshot-a", "snapshot-b"],
      favoriteGroups: {},
      groups: [{ id: "review", name: "待复核" }],
      notes: { "analysis:snapshot-b": "Keep this for the next review." },
    },
  };
  const html = window.IssueGatePages.favorites.render(context);

  assert.match(html, /匹配 1 项/);
  assert.match(html, /Second report/);
  assert.doesNotMatch(html, /First report/);
  assert.match(html, /data-favorite-id="snapshot-b"/);
});

test("new installs start without sample favorites and existing local favorites remain intact", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const storage = {
    value: null,
    getItem() { return this.value; },
    setItem(key, value) { this.value = value; },
  };
  const fresh = window.IssueGateStore.createStore({ storage, BroadcastChannel: null });
  assert.deepEqual(normalized(fresh.getState().favorites), []);

  storage.value = JSON.stringify({
    version: 1,
    favorites: ["snapshot-7", "snapshot-7:evidence:E01"],
    favoriteGroups: { "snapshot-7": "review" },
    groups: [{ id: "review", name: "待复核" }],
    notes: { "analysis:snapshot-7": "Keep this note." },
  });
  const existing = window.IssueGateStore.createStore({ storage, BroadcastChannel: null });
  assert.deepEqual(normalized(existing.getState().favorites), ["snapshot-7", "snapshot-7:evidence:E01"]);
  assert.equal(existing.getState().favoriteGroups["snapshot-7"], "review");
  assert.equal(existing.getState().notes["analysis:snapshot-7"], "Keep this note.");
});

test("favorite group changes keep stable assignments and never remove favorite records", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const storage = { getItem: () => null, setItem() {} };
  const store = window.IssueGateStore.createStore({ storage, BroadcastChannel: null });
  assert.equal(store.addGroup("review-queue", "待复核"), true);
  store.setFavorite("snapshot-9", true, "review-queue");
  store.setFavoriteGroupFilter("review-queue");
  assert.equal(store.renameGroup("review-queue", "复核队列"), true);
  assert.equal(store.getState().favoriteGroups["snapshot-9"], "review-queue");
  assert.equal(store.getState().favoriteGroup, "review-queue");
  assert.equal(store.getState().groups.find((group) => group.id === "review-queue").name, "复核队列");
  assert.equal(store.renameGroup("another", "复核队列"), false);
  assert.equal(store.removeGroup("review-queue"), true);
  assert.deepEqual(normalized(store.getState().favorites), ["snapshot-9"]);
  assert.equal(Object.hasOwn(store.getState().favoriteGroups, "snapshot-9"), false);
  assert.equal(store.getState().favoriteGroup, "all");
});

test("favorite note persistence failures return false without replacing saved content", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const storage = {
    getItem() { return JSON.stringify({ favorites: ["snapshot-4"], notes: { "analysis:snapshot-4": "Saved" } }); },
    setItem() { throw new Error("storage full"); },
  };
  const store = window.IssueGateStore.createStore({ storage, BroadcastChannel: null });
  assert.equal(store.setNote("analysis:snapshot-4", "Unsaved draft"), false);
  assert.equal(store.getState().notes["analysis:snapshot-4"], "Saved");
});

test("history filters reflect favorite and review state", () => {
  const context = makeScriptContext();
  const window = evaluatePageScripts(context);
  const records = [
    { analysis_id: "ready-1", issue: { number: 1, title: "Ready change", repository: "acme/widget" }, route: "ready_for_coding", evidence: [] },
    { analysis_id: "review-2", issue: { number: 2, title: "Needs details", repository: "acme/widget" }, route: "needs_info", evidence: [] },
  ];
  const render = (historyFilter) => window.IssueGatePages.history.render({
    historySource: "real", historyFilter, analyses: records, activeRecord: null,
    storeState: { activeId: "demo:pandas:50296", favorites: ["ready-1"], selectedIds: [], notes: {} },
  });
  const favorites = render("favorite");
  assert.match(favorites, /<strong>Ready change<\/strong>/);
  assert.doesNotMatch(favorites, /<strong>Needs details<\/strong>/);
  const reviews = render("review");
  assert.match(reviews, /<strong>Needs details<\/strong>/);
  assert.doesNotMatch(reviews, /<strong>Ready change<\/strong>/);
  const active = window.IssueGatePages.history.render({
    historySource: "real", historyFilter: "all", analyses: records, activeRecord: window.IssueGatePages.detail.frozenExample,
    storeState: { activeId: "ready-1", favorites: [], selectedIds: [], notes: {} },
  });
  assert.match(active, /<h3[^>]*>Ready change<\/h3>/);
  assert.doesNotMatch(active, /<h3[^>]*>BUG: groupby sort issue when using rolling<\/h3>/);
  const emptyReal = window.IssueGatePages.history.render({
    historySource: "real", historyFilter: "all", analyses: [], activeRecord: window.IssueGatePages.detail.frozenExample,
    storeState: { activeId: "demo:pandas:50296", favorites: [], selectedIds: [], notes: {} },
  });
  assert.match(emptyReal, /选择一条记录，查看当时的结论与依据。/);
  assert.doesNotMatch(emptyReal, /<h3[^>]*>BUG: groupby sort issue when using rolling<\/h3>/);
});

test("history records keep the list column bounded and independently scrollable", () => {
  const styles = readUi("styles.css");
  const recordsStyles = styles.slice(styles.lastIndexOf("/* Analysis records redesign"));
  const rule = (selector, position = -1) => {
    const matches = [...recordsStyles.matchAll(new RegExp(`${selector}\\s*\\{([^}]*)\\}`, "g"))];
    return matches.at(position)?.[1] || "";
  };

  const layout = rule("\\.ig-records-page \\.history-layout", 0);
  const listColumn = rule("\\.ig-records-page \\.history-list-column", 0);
  const listCard = rule("\\.ig-records-page \\.history-list-card", 0);
  const recordList = rule("\\.ig-records-page \\.history-record-list", 0);

  assert.match(layout, /align-items:\s*start/);
  assert.match(layout, /min-height:\s*0/);
  assert.match(listColumn, /display:\s*flex/);
  assert.match(listColumn, /min-height:\s*0/);
  assert.match(listCard, /display:\s*flex/);
  assert.match(listCard, /height:\s*100%/);
  assert.match(listCard, /flex:\s*1 1 auto/);
  assert.match(listCard, /flex-direction:\s*column/);
  assert.match(listCard, /overflow:\s*hidden/);
  assert.match(recordList, /min-height:\s*0/);
  assert.match(recordList, /flex:\s*1 1 auto/);
  assert.match(recordList, /overflow-y:\s*auto/);
  assert.match(recordList, /overscroll-behavior:\s*contain/);
  assert.match(recordList, /scrollbar-gutter:\s*stable/);
  assert.match(recordList, /scrollbar-width:\s*thin/);
  assert.match(recordsStyles, /history-record-list::\-webkit-scrollbar\s*\{[^}]*width:\s*10px/);

  const app = readUi("app.js");
  assert.match(app, /function syncHistoryLayout\(\)/);
  assert.match(app, /querySelector\("\.history-list-card"\)/);
  assert.match(app, /listCard\.style\.height/);
  assert.match(app, /listCard\.style\.flex/);
  assert.match(app, /detailCard\.getBoundingClientRect\(\)\.height/);
  assert.match(app, /const availableHeight = layout\.clientHeight/);
  assert.match(app, /Math\.min\(detailHeight, availableHeight\)/);
  assert.match(app, /matchMedia\("\(min-width: 1200px\)"\)/);

  const records = Array.from({ length: 177 }, (_, index) => ({
    analysis_id: `local-${index + 1}`,
    issue: { repository: "acme/widget", number: index + 1, title: `Issue ${index + 1}` },
    route: "needs_info",
    evidence: [],
  }));
  const window = evaluatePageScripts(makeScriptContext());
  const markup = window.IssueGatePages.history.render({
    historySource: "real",
    historyFilter: "all",
    analyses: records,
    storeState: { activeId: "local-1", favorites: [], selectedIds: [], notes: {} },
  });
  assert.equal((markup.match(/class="history-record-item/g) || []).length, 177);
  assert.match(markup, /class="history-layout"[\s\S]*class="history-list-column"[\s\S]*class="history-record-list"/);
  assert.doesNotMatch(markup, /class="history-purpose"/);
  assert.doesNotMatch(markup, /class="history-batch-footer"/);
});

test("history page removes the outer page scrollbar while preserving the list scrollbar", () => {
  const styles = readUi("styles.css");
  const recordsStyles = styles.slice(styles.lastIndexOf("/* Analysis records redesign"));
  const desktopBoundaryStart = recordsStyles.indexOf("@media (min-width:1200px)");
  const desktopBoundaryEnd = recordsStyles.indexOf("@media (max-width:1199px)", desktopBoundaryStart);
  const desktopBoundary = desktopBoundaryStart >= 0 ? recordsStyles.slice(desktopBoundaryStart, desktopBoundaryEnd) : "";

  assert.match(desktopBoundary, /html:has\(\.ig-records-page\),\s*body:has\(\.ig-records-page\)\s*\{[^}]*height:\s*100%;[^}]*overflow:\s*hidden/s);
  assert.match(desktopBoundary, /\.application:has\(\.ig-records-page\)\s*\{[^}]*height:\s*100vh;[^}]*min-height:\s*0/s);
  assert.match(desktopBoundary, /\.application:has\(\.ig-records-page\)\s+\.main-content\s*\{[^}]*min-height:\s*0;[^}]*overflow:\s*hidden/s);
  assert.match(desktopBoundary, /\.ig-records-page\s*\{[^}]*display:\s*flex;[^}]*min-height:\s*0/s);
  assert.match(desktopBoundary, /\.ig-records-page\s+\.history-layout\s*\{[^}]*min-height:\s*0;[^}]*overflow:\s*hidden/s);
  assert.match(desktopBoundary, /\.ig-records-page\s+\.history-detail-card\s*\{[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto/s);
  assert.match(recordsStyles, /\.ig-records-page \.history-record-list\s*\{[^}]*overflow-y:\s*auto/s);
});
test("history list keeps the left card focused on independently scrollable records", () => {
  const context = makeScriptContext();
  const window = evaluatePageScripts(context);
  const markup = window.IssueGatePages.history.render({
    historySource: "real",
    historyFilter: "all",
    analyses: [{
      analysis_id: "local-1",
      issue: { repository: "acme/widget", number: 1, title: "Issue 1" },
      route: "needs_info",
      evidence: [],
    }],
    storeState: { activeId: "local-1", favorites: [], selectedIds: [], notes: {} },
  });
  assert.match(markup, /class="history-record-list"[^>]*aria-label="记录列表，可滚动"/);
  assert.doesNotMatch(markup, /这里保存什么/);
  assert.doesNotMatch(markup, /导出所选/);
});

test("stable history canvas ends at the detail card and scrolls records inside the left card", () => {
  const styles = readUi("styles.css");
  const stableRules = styles.slice(styles.lastIndexOf("/* Page-owned viewport rules"));
  assert.match(stableRules, /\.application:has\(\.ig-records-page\) \.main-content\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(stableRules, /\.application:has\(\.ig-records-page\) \.ig-records-page \.history-layout\s*\{[^}]*align-items:\s*stretch/s);
  assert.match(stableRules, /\.application:has\(\.ig-records-page\) \.ig-records-page \.history-list-card\s*\{[^}]*height:\s*100%;[^}]*overflow:\s*hidden/s);
  assert.match(stableRules, /\.application:has\(\.ig-records-page\) \.ig-records-page \.history-record-list\s*\{[^}]*flex:\s*1 1 auto;[^}]*overflow-y:\s*auto/s);
  const app = readUi("app.js");
  const stableBranch = app.match(/if \(layout\.closest\("\[data-stable-canvas='true'\]"\)\) \{([\s\S]*?)\n      \}/)?.[1] || "";
  assert.match(stableBranch, /listCard\.style\.height\s*=\s*"0px"/);
  assert.match(stableBranch, /detailCard\.getBoundingClientRect\(\)\.height/);
  assert.match(stableBranch, /layout\.style\.height\s*=\s*`\$\{detailHeight\}px`/);
  assert.match(stableBranch, /listCard\.style\.height\s*=\s*"100%"/);
});

test("API layer uses the fixed desktop proxy routes and preserves missing usage as unknown", async (t) => {
  const captured = [];
  const sample = {
    analysis_id: "snapshot-1",
    issue: { owner: "pandas-dev", repo: "pandas", number: 50296, title: "BUG: groupby sort issue when using rolling", url: "https://github.com/pandas-dev/pandas/issues/50296" },
    category: "bug", route: "needs_info", confidence: 0.8, evidence: [], citation_ids: [],
    conclusion: "需要补充信息", next_action: "补充实现范围", reply_draft: "请补充复现步骤。", analysis_mode: "rules",
  };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : null;
    captured.push({ method: request.method, url: request.url, body, headers: request.headers });
    response.setHeader("content-type", "application/json; charset=utf-8");
    if (request.url === "/api/desktop/remote/health") {
      response.end(JSON.stringify({ status: "ok", llm_enabled: true }));
    } else if (request.url === "/api/desktop/remote/models") {
      response.end(JSON.stringify({ models: [{ id: "deepseek-flash", name: "DeepSeek Flash", description: "推荐", recommended: true }], default_model: "deepseek-flash", source: "remote", llm_enabled: true, message: "在线服务已就绪" }));
    } else if (request.url === "/api/desktop/analyses/snapshot-1") {
      response.end(JSON.stringify(sample));
    } else if (request.url.startsWith("/api/desktop/analyses")) {
      response.end(JSON.stringify({ analyses: [{ analysis_id: "snapshot-1", issue_url: sample.issue.url, repository: "pandas-dev/pandas", issue_number: 50296, title: sample.issue.title, route: sample.route, category: "bug", analysis_mode: "rules" }], count: 1 }));
    } else if (request.url === "/api/desktop/remote/analyze") {
      response.end(JSON.stringify(sample));
    } else if (request.url === "/api/desktop/analyses/snapshot-1") {
      response.end(JSON.stringify(sample));
    } else if (request.url === "/api/desktop/remote/embedding-status") {
      response.end(JSON.stringify({ status: "ready", ready: true, provider: "bge-m3" }));
    } else {
      response.statusCode = 404;
      response.end(JSON.stringify({ detail: "资源不存在" }));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());

  const context = makeScriptContext();
  const window = evaluatePageScripts(context);
  const api = window.IssueGateApi.createApi({ baseUrl: `http://127.0.0.1:${server.address().port}` });
  const [health, models, embedding, history] = await Promise.all([
    api.getHealth(), api.getModels(), api.getEmbeddingStatus(), api.listAnalyses(),
  ]);
  assert.equal(health.llm_enabled, true);
  assert.equal(models.default_model, "deepseek-flash");
  assert.equal(models.llm_enabled, true);
  assert.equal(embedding.provider, "bge-m3");
  assert.equal(embedding.ready, true);
  assert.equal(history.analyses[0].analysis_id, "snapshot-1");
  const snapshot = await api.getAnalysis("snapshot-1");
  assert.equal(snapshot.analysis_id, "snapshot-1");
  const result = await api.analyze({ issueUrl: sample.issue.url, model: "deepseek-flash", idempotencyKey: "desktop-request-123", mode: "deep" });
  assert.equal(result.analysis_id, "snapshot-1");
  assert.ok(captured.some((entry) => entry.url === "/api/desktop/analyses/snapshot-1"));
  const analyzeCall = captured.find((entry) => entry.url === "/api/desktop/remote/analyze");
  assert.deepEqual(analyzeCall.body, { issue_url: sample.issue.url, model: "deepseek-flash" });
  assert.equal(analyzeCall.headers["idempotency-key"], "desktop-request-123");
  assert.match(analyzeCall.headers["content-type"], /application\/json/);
  assert.ok(!captured.some((entry) => entry.url.startsWith("/api/demo")));
  assert.ok(!captured.some((entry) => entry.url === "/api/desktop/key"));
  assert.ok(!JSON.stringify(captured).includes("api_key"));
  assert.equal(sample.usage, undefined);
});

test("online analysis is ready only when the server BGE-M3 semantic module is ready", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const api = window.IssueGateApi.createApi();
  const health = { status: "ok", llm_enabled: true };
  const models = { models: [{ id: "deepseek-flash" }], llm_enabled: true };
  const readyEmbedding = { provider: "bge-m3", status: "ready", ready: true, semantic_ready: true };

  assert.deepEqual(normalized(api.getAnalysisReadiness({ health, models, embedding: readyEmbedding })), {
    ready: true,
    message: "IssueGate 在线服务与 BGE-M3 语义模块已就绪",
  });
  assert.deepEqual(normalized(api.getAnalysisReadiness({
    health, models, embedding: { provider: "bge-m3", status: "loading", ready: false },
  })), { ready: false, message: "服务器 BGE-M3 语义模块尚未就绪" });
  assert.deepEqual(normalized(api.getAnalysisReadiness({
    health, models, embedding: { provider: "hash-lexical", status: "ready", ready: true },
  })), { ready: false, message: "服务器当前未启用 BGE-M3 语义模块" });
  assert.deepEqual(normalized(api.getAnalysisReadiness({ health, models, embedding: { ...readyEmbedding, semantic_ready: false } })), {
    ready: false,
    message: "服务器 BGE-M3 语义模块尚未就绪",
  });
  assert.deepEqual(normalized(api.getAnalysisReadiness({ health: null, models, embedding: readyEmbedding })), {
    ready: false,
    message: "IssueGate 在线分析服务暂不可用",
  });
  assert.deepEqual(normalized(api.getAnalysisReadiness({
    health, models: { models: [], llm_enabled: true }, embedding: readyEmbedding,
  })), {
    ready: false,
    message: "IssueGate 在线模型当前未启用",
  });
  assert.deepEqual(normalized(api.getAnalysisReadiness({ health, models, embedding: null })), {
    ready: false,
    message: "无法读取服务器 BGE-M3 语义状态",
  });
});

test("workbench allows server-backed analysis without a configured client key", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const markup = window.IssueGatePages.workbench.render({
    issueUrl: "https://github.com/acme/widget/issues/18",
    serviceReady: true,
    keyConfigured: false,
  });

  assert.match(markup, /data-action="start-analysis"(?![^>]*disabled)>/);
  assert.match(markup, /使用 IssueGate 在线服务，分析结果保存在本机/);
  assert.doesNotMatch(markup, /配置 API Key|DeepSeek API Key|你自己的模型密钥/);
});

test("workbench reports BGE-M3 ready only for a ready BGE-M3 semantic provider", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const markup = window.IssueGatePages.workbench.render({
    serviceReady: false,
    embedding: { provider: "hash-lexical", status: "ready", ready: true, semantic_ready: false },
  });

  assert.match(markup, /服务端检索/);
  assert.doesNotMatch(markup, /BGE-M3 语义就绪/);
});

test("settings explains server-managed credentials and BGE-M3 without a key form", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const markup = window.IssueGatePages.settings.render({
    settingsSection: "model",
    serviceReady: true,
    models: { models: [{ id: "deepseek-flash", name: "DeepSeek Flash" }], default_model: "deepseek-flash", llm_enabled: true, message: "在线服务可用" },
    embedding: { status: "ready", ready: true, provider: "bge-m3", semantic_ready: true, retrieval: "BM25 + BGE-M3 (RRF)" },
    diagnostics: { database_available: true },
    analyses: [],
    storeState: { preferences: {} },
  });

  assert.match(markup, /GitHub 与 DeepSeek 凭据由 IssueGate 服务器安全管理/);
  assert.doesNotMatch(markup, /data-field="model-key"|移除已保存的 Key|prepare-embedding/);

  const retrieval = window.IssueGatePages.settings.render({
    settingsSection: "retrieval",
    embedding: { status: "ready", ready: true, provider: "bge-m3", semantic_ready: true, retrieval: "BM25 + BGE-M3 (RRF)" },
    diagnostics: { database_available: true },
    analyses: [],
    storeState: { preferences: {} },
  });
  assert.match(retrieval, /服务端 BGE-M3/);
  assert.match(retrieval, /issuegate\.eu\.cc/);
});

test("missing usage and pricing render as words, while paste access is click-only", () => {
  const context = makeScriptContext();
  const window = evaluatePageScripts(context);
  const usage = window.IssueGatePages.usage.render({ records: [] });
  assert.match(usage, /未返回/);
  assert.match(usage, /未核算/);
  assert.doesNotMatch(usage, /￥0(?:\.00)?|\$0(?:\.00)?/);
  const appSource = readUi("app.js");
  const workbench = window.IssueGatePages.workbench.render({});
  assert.match(workbench, /data-action=["']paste-issue["']/);
  assert.match(appSource, /case ["']paste-issue["'][\s\S]*?clipboard\.readText\(/);
  assert.doesNotMatch(appSource, /(?:DOMContentLoaded|pageshow)[\s\S]{0,300}clipboard\.readText\(/);
});

test("assistant launcher uses the supplied art and keeps the real-task preview empty by default", () => {
  const window = evaluatePageScripts(makeScriptContext());
  const markup = window.IssueGatePages.assistant.launcherPage({
    storeState: { activeId: "demo:pandas:50296", task: { id: null, status: "idle", summary: "" } },
    windowPreferencesLoaded: true,
    windowPreferences: { available: true, assistant_visible: false, assistant_on_top: false, remember_window_position: true },
  });

  for (const asset of [
    "assistant-window.png", "assistant-chat.png", "snapshot.png", "window-pin.png", "local-shield.png",
  ]) assert.ok(markup.includes(`/assets/assistant/${asset}`), `Missing assistant art ${asset}`);
  for (const copy of [
    "让任务摘要，一直在手边。", "把专注留给当前工作", "同一份快照", "专注当前任务", "记住你的习惯",
    "三步开始使用", "完成一次分析", "打开悬浮助手", "随时查看摘要", "使用帮助",
  ]) assert.ok(markup.includes(copy), `Missing assistant launcher copy ${copy}`);
  assert.match(markup, /任务摘要会显示在这里/);
  assert.match(markup, /role="switch"/);
  assert.doesNotMatch(markup, /BUG: groupby sort issue|#50296/);
  assert.doesNotMatch(markup, /PAGE 12|ASSISTANT WINDOW/);
});

