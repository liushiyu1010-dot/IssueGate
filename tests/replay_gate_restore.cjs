const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const base = process.env.ISSUEGATE_BASE || 'http://127.0.0.1:4173';
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const debugPort = 9237;
const liveFixture = {
  issue: {repository: 'test/repo', number: 12, url: 'https://github.com/test/repo/issues/12', title: 'Synthetic result artwork fixture', body: 'Test issue body'},
  route: 'needs_info',
  missing_information: ['Python version', 'Minimal reproduction'],
  next_action: 'request_more_info',
  evidence: [
    {id: 'E7', kind: 'issue', title: 'Related issue 8568', url: 'https://github.com/langchain-ai/langgraph/issues/8568', repository: 'langchain-ai/langgraph', excerpt: 'A related report.', verified_duplicate: false},
    {id: 'E8', kind: 'issue', title: 'Historical issue without a relation decision', url: 'https://github.com/langchain-ai/langgraph/issues/8545', repository: 'langchain-ai/langgraph', excerpt: 'A historical report.', verified_duplicate: false},
    ...Array.from({length: 2}, (_, index) => ({id: `D${index + 1}`, kind: 'document', title: `Documentation ${index + 1}`, url: `https://github.com/langchain-ai/langgraph/blob/main/docs/guide-${index + 1}.md`, repository: 'langchain-ai/langgraph', path: `docs/guide-${index + 1}.md`, excerpt: 'Documentation evidence.'})),
    {id: 'E1', kind: 'current_issue', title: 'Current issue', url: 'https://github.com/test/repo/issues/12', repository: 'test/repo', excerpt: 'Issue excerpt'},
    ...Array.from({length: 3}, (_, index) => ({id: `D${index + 3}`, kind: 'document', title: `Documentation ${index + 3}`, url: `https://github.com/langchain-ai/langgraph/blob/main/docs/guide-${index + 3}.md`, repository: 'langchain-ai/langgraph', path: `docs/guide-${index + 3}.md`, excerpt: 'Documentation evidence.'})),
    ...Array.from({length: 3}, (_, index) => ({id: `E${index + 9}`, kind: 'issue', title: index === 2 ? 'Last hidden evidence record <script>alert(1)</script>' : `Historical issue ${index + 9}`, url: `https://github.com/langchain-ai/langgraph/issues/${7300 + index}`, repository: 'langchain-ai/langgraph', excerpt: 'A historical report.'}))
  ],
  possibly_related: [{issue_number: 8568, title: 'Related issue 8568', url: 'https://github.com/langchain-ai/langgraph/issues/8568', relation: 'possibly_related', relation_score: 0.81, evidence_id: 'E7', reason: '提供相似线索，相似不等于重复。', requires_human_review: true, verified_duplicate: false}],
  decision: {disposition: 'needs_info', summary: 'Need context'},
  maintenance_plan: null,
  tool_trace: [{tool: 'fetch_issue'}, {tool: 'search_code', result_ids: ['E2']}],
  eval_trace: [{sufficient_for_resolution: true, sufficient_for_coding: false}],
  tool_calls: 2,
  replan_count: 0,
  model_used: 'deepseek-flash',
  analysis_mode: 'deepseek',
  warnings: []
};

function waitForPage() {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = () => {
      const request = require('node:http').get(`http://127.0.0.1:${debugPort}/json`, response => {
        let body = '';
        response.on('data', chunk => { body += chunk; });
        response.on('end', () => {
          try {
            const page = JSON.parse(body).find(entry => entry.type === 'page');
            if (page?.webSocketDebuggerUrl) return resolve(page.webSocketDebuggerUrl);
          } catch {}
          if (Date.now() - started > 10000) return reject(new Error('Chrome CDP page did not start'));
          setTimeout(poll, 100);
        });
      });
      request.on('error', () => {
        if (Date.now() - started > 10000) reject(new Error('Chrome CDP endpoint did not start'));
        else setTimeout(poll, 100);
      });
    };
    poll();
  });
}

function command(socket, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++evaluate.nextId;
    const onMessage = event => {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      socket.removeEventListener('message', onMessage);
      if (message.error) return reject(new Error(message.error.message));
      resolve(message.result);
    };
    socket.addEventListener('message', onMessage);
    socket.send(JSON.stringify({id, method, params}));
  });
}
evaluate.nextId = 0;
async function evaluate(socket, expression) {
  const result = await command(socket, 'Runtime.evaluate', {expression, returnByValue: true});
  return result.result.value;
}

async function main() {
  assert.equal(fs.existsSync(chromePath), true, `Chrome executable not found: ${chromePath}`);
  const profile = fs.mkdtempSync(path.join('C:\\Temp\\', 'issuegate-replay-'));
  const browser = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
    `${base}/?mode=replay&cache=replay-gate-restore-test#demo`
  ], {stdio: 'ignore', windowsHide: true});
  try {
    const debuggerUrl = await waitForPage();
    const socket = new WebSocket(debuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, {once: true});
      socket.addEventListener('error', reject, {once: true});
    });
    await command(socket, 'Emulation.setDeviceMetricsOverride', {width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false});
    await new Promise(resolve => setTimeout(resolve, 700));
    const result = await evaluate(socket, `(() => ({
      rows: document.querySelectorAll('#guardrail-panel .check-item').length,
      labels: [...document.querySelectorAll('#guardrail-panel .check-copy strong')].map(node => node.textContent.trim()),
      legacyIcons: document.querySelectorAll('#guardrail-panel .replay-check-icon svg').length,
      onlineIcons: document.querySelectorAll('#guardrail-panel img[src*="assets/gate-reply"]').length,
      statusChips: document.querySelectorAll('#guardrail-panel .ig-gr-status').length,
      badge: getComputedStyle(document.querySelector('.admission-disclosure > summary .meta'),'::after').content,
      layout: (() => { const row=document.querySelector('#guardrail-panel .check-item'),icon=row.querySelector('.replay-check-icon').getBoundingClientRect(),label=row.querySelector('.check-copy').getBoundingClientRect(),status=row.querySelector(':scope > span:last-child').getBoundingClientRect(); return {iconTop:icon.top,labelTop:label.top,statusTop:status.top}; })()
    }))()`);
    assert.equal(result.rows, 5, 'Replay must render five admission checks');
    assert.deepEqual(result.labels, ['找到相关代码', '定位到受影响代码', '有明确实现步骤', '知道如何测试', '有验收标准']);
    assert.equal(result.legacyIcons, 5, 'Replay must render the original compact line icons');
    assert.equal(result.onlineIcons, 0, 'Replay must not render online gate artwork');
    assert.equal(result.statusChips, 0, 'Replay must keep the original status markup');
    assert.equal(result.badge, '"! 5 项硬性待补充"', 'Replay must keep its original five-item badge');
    assert.ok(Math.abs(result.layout.iconTop - result.layout.labelTop) < 2, 'Replay icon and label must stay on the same compact row');
    assert.ok(result.layout.statusTop > result.layout.labelTop, 'Replay status must stay beneath its checklist item');
    const replayReference = await evaluate(socket, `(() => ({
      descriptions: [...document.querySelectorAll('#guardrail-panel .check-copy small')].map(node => node.textContent.trim()),
      sourceFiles: [...document.querySelectorAll('#guardrail-panel .replay-source-chip')].map(node => node.textContent.trim()),
      statuses: [...document.querySelectorAll('#guardrail-panel .check-item > span:last-child')].map(node => node.textContent.trim()),
      note: document.querySelector('#guardrail-panel .replay-admission-note')?.textContent.trim(),
      replyHeading: document.querySelector('.reply-card h2')?.textContent.trim(),
      replyTabsHidden: document.querySelector('.replay-reply-tabs').hidden,
      previewHidden: document.querySelector('#reply-preview').hidden,
      draftHidden: document.querySelector('#reply-text').hidden,
      supplementHidden: document.querySelector('.replay-reply-supplement').hidden,
      replyActions: [...document.querySelectorAll('.reply-actions button')].map(node => node.textContent.trim())
    }))()`);
    assert.equal(replayReference.descriptions.length, 5, 'Replay must restore the five explanatory descriptions');
    assert.ok(replayReference.sourceFiles.includes('sorting.py') && replayReference.sourceFiles.includes('groupby/ops.py'), 'Replay must show the related source paths');
    assert.deepEqual(replayReference.statuses, Array(5).fill('待补充'), 'Replay must preserve the original pending labels');
    assert.match(replayReference.note || '', /模型建议与最终开发许可分开展示/, 'Replay must show the original purple decision note');
    assert.equal(replayReference.replyHeading, '建议如何回复', 'Replay must restore the original reply title');
    assert.equal(replayReference.replyTabsHidden, false, 'Replay must show the preview/edit tabs');
    assert.equal(replayReference.previewHidden, false, 'Replay must show the reply preview by default');
    assert.equal(replayReference.draftHidden, true, 'Replay must keep the editable draft hidden until requested');
    assert.equal(replayReference.supplementHidden, false, 'Replay must show the missing-information chips');
    assert.ok(replayReference.replyActions.some(label => label.includes('编辑内容')), 'Replay must keep its original edit action');
    if (process.env.ISSUEGATE_REPLAY_SCREENSHOT) {
      const screenshot = await command(socket, 'Page.captureScreenshot', {format: 'png', captureBeyondViewport: true});
      const screenshotPath = path.resolve(process.env.ISSUEGATE_REPLAY_SCREENSHOT);
      fs.mkdirSync(path.dirname(screenshotPath), {recursive: true});
      fs.writeFileSync(screenshotPath, Buffer.from(screenshot.data, 'base64'));
    }
    await command(socket, 'Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
    const mobile = await evaluate(socket, `(() => { const row=document.querySelector('#guardrail-panel .check-item'),label=row.querySelector('.check-copy').getBoundingClientRect(),status=row.querySelector(':scope > span:last-child').getBoundingClientRect(); return {scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,labelTop:label.top,statusTop:status.top}; })()`);
    assert.ok(mobile.scrollWidth <= mobile.clientWidth, 'Replay checklist must not overflow on mobile');
    assert.ok(mobile.statusTop > mobile.labelTop, 'Mobile replay status must remain beneath its checklist item');
    await command(socket, 'Emulation.setDeviceMetricsOverride', {width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false});

    await command(socket, 'Page.navigate', {url: `${base}/#demo`});
    await new Promise(resolve => setTimeout(resolve, 500));
    await evaluate(socket, `(() => {
      const fixture = ${JSON.stringify(liveFixture)};
      const catalog = {models: [{id: 'deepseek-flash', name: 'DeepSeek Flash', description: '速度快、成本低，适合日常 Issue 分诊', recommended: true}], default_model: 'deepseek-flash', source: 'verified', llm_enabled: true, message: 'CDP fixture'};
      const nativeFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : input?.url || '';
        if (url.includes('/api/health')) return Promise.resolve(new Response(JSON.stringify({status: 'ok'}), {headers: {'Content-Type': 'application/json'}}));
        if (url.includes('/api/models')) return Promise.resolve(new Response(JSON.stringify(catalog), {headers: {'Content-Type': 'application/json'}}));
        if (url.includes('/api/analyze')) return Promise.resolve(new Response(JSON.stringify(fixture), {status: 200, headers: {'Content-Type': 'application/json'}}));
        return nativeFetch(input, init);
      };
      return true;
    })()`);
    await evaluate(socket, `(() => { const input = document.querySelector('#url-input'); input.value = 'https://github.com/test/repo/issues/12'; input.dispatchEvent(new Event('input', {bubbles: true})); document.querySelector('#live-input').requestSubmit(); return true; })()`);
    let live = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 100));
      live = await evaluate(socket, `(() => ({
        visible: !document.querySelector('#analysis-results').hidden,
        github: document.querySelectorAll('#result-panel img.result-art[src*="result-github"]').length,
        missing: [...document.querySelectorAll('#result-panel img.missing-result-art')].map(image => image.getAttribute('src').split('/').pop()),
        svg: document.querySelectorAll('#result-panel svg.result-art').length,
        gateAssets: document.querySelectorAll('#guardrail-panel .ig-gr-check-icon > .ig-gr-icon img[src*="assets/gate-reply"]').length
      }))()`);
      if (live.visible) break;
    }
    if (!live.visible) {
      const diagnostics = await evaluate(socket, `(() => ({url: location.href, mode: document.querySelector('.mode-btn.active')?.dataset.mode, status: document.querySelector('#analysis-status')?.textContent, loading: document.querySelector('#loading-panel')?.hidden, input: document.querySelector('#url-input')?.value, resultText: document.querySelector('#result-panel')?.textContent}))()`);
      console.error('Live CDP diagnostics:', JSON.stringify(diagnostics));
    }
    assert.equal(live.visible, true, 'CDP live fixture must render the online result area');
    assert.equal(live.github, 1, 'Online result overview must use the supplied GitHub artwork');
    assert.deepEqual(live.missing, ['result-document.png', 'result-document.png'], 'Implementation gaps must use the supplied document artwork');
    assert.equal(live.svg, 0, 'Online result overview must not render replacement SVG artwork');
    assert.equal(live.gateAssets, 5, 'Online gate rows must keep their five supplied gate assets');
    const liveEvidence = await evaluate(socket, `(() => ({
      root: document.querySelector('#analysis-results .ig-evidence-list'),
      heading: document.querySelector('#analysis-results .ig-evidence-list .ig-ev-heading')?.textContent.trim(),
      caption: document.querySelector('#analysis-results .ig-evidence-list .ig-ev-caption')?.textContent.trim(),
      total: document.querySelector('#analysis-results .ig-evidence-list .ig-ev-total')?.textContent.trim(),
      filters: [...document.querySelectorAll('#analysis-results .ig-evidence-list .ig-ev-filter')].map(node => ({label: node.textContent.trim(), pressed: node.getAttribute('aria-pressed')})),
      rows: document.querySelectorAll('#analysis-results .ig-evidence-list .ig-ev-item').length,
      searchIcon: document.querySelectorAll('#analysis-results .ig-evidence-list img[src*="search-evidence.png"]').length,
      historyIcon: document.querySelectorAll('#analysis-results .ig-evidence-list img[src*="history-link.png"]').length,
      detailIcon: document.querySelectorAll('#analysis-results .ig-evidence-list img[src*="judgment-purpose.png"]').length,
      replayContentHidden: document.querySelector('#replay-evidence-content')?.hidden,
      replayTemplate: document.querySelectorAll('#replay-template').length,
      firstRowExpanded: document.querySelector('#analysis-results .ig-evidence-list .ig-ev-toggle')?.getAttribute('aria-expanded'),
      firstRowStatus: document.querySelector('#analysis-results .ig-evidence-list .ig-ev-status')?.textContent.trim(),
      pendingIcon: document.querySelectorAll('#analysis-results .ig-evidence-list img[src*="relation-pending.png"]').length,
      sourceIcon: document.querySelectorAll('#analysis-results .ig-evidence-list img[src*="external-link.png"]').length,
      legacyRows: document.querySelectorAll('#evidence-panel .ev-item').length,
      firstSource: document.querySelector('#analysis-results .ig-evidence-list .ig-ev-original a')?.href
    }))()`);
    assert.ok(liveEvidence.root, 'Online evidence must use the isolated evidence-list component');
    assert.equal(liveEvidence.heading, '本次判断依据');
    assert.equal(liveEvidence.caption, '来自真实仓库的可核对信息，为当前判断提供依据。');
    assert.equal(liveEvidence.total, '检索到 11 条依据');
    assert.deepEqual(liveEvidence.filters, [
      {label: '全部 11', pressed: 'true'},
      {label: '当前 Issue 1', pressed: 'false'},
      {label: '评论 0', pressed: 'false'},
      {label: '源码 0', pressed: 'false'},
      {label: '文档 5', pressed: 'false'},
      {label: '历史 Issue 5', pressed: 'false'}
    ]);
    assert.equal(liveEvidence.rows, 4, 'Online evidence must show four entries initially');
    assert.ok(liveEvidence.searchIcon > 0, 'Online evidence must use the supplied search artwork');
    assert.ok(liveEvidence.historyIcon > 0, 'Online evidence must use the supplied evidence artwork');
    assert.ok(liveEvidence.detailIcon > 0, 'Online evidence must use the supplied detail artwork');
    assert.ok(liveEvidence.pendingIcon > 0, 'Online evidence must use the supplied pending-relation artwork');
    assert.ok(liveEvidence.sourceIcon > 0, 'Online evidence must use the supplied external-link artwork');
    assert.equal(liveEvidence.replayContentHidden, true, 'Replay evidence UI must remain isolated from online mode');
    assert.equal(liveEvidence.replayTemplate, 1, 'Existing replay template must remain available');
    assert.equal(liveEvidence.firstRowExpanded, 'true', 'The first evidence row must be expanded initially');
    assert.match(liveEvidence.firstRowStatus, /关系待确认/);
    assert.equal(liveEvidence.firstSource, 'https://github.com/langchain-ai/langgraph/issues/8568');
    assert.equal(liveEvidence.legacyRows, 0, 'Online mode must not render the legacy evidence rows');
    if (process.env.ISSUEGATE_LIVE_INITIAL_SCREENSHOT) {
      const screenshot = await command(socket, 'Page.captureScreenshot', {format: 'png', captureBeyondViewport: true});
      const screenshotPath = path.resolve(process.env.ISSUEGATE_LIVE_INITIAL_SCREENSHOT);
      fs.mkdirSync(path.dirname(screenshotPath), {recursive: true});
      fs.writeFileSync(screenshotPath, Buffer.from(screenshot.data, 'base64'));
    }
    const liveEvidenceInteractions = await evaluate(socket, `(() => {
      const root = document.querySelector('#analysis-results .ig-evidence-list');
      const search = root.querySelector('.ig-ev-search input');
      const setSearch = value => { search.value = value; search.dispatchEvent(new Event('input', {bubbles: true})); };
      const state = () => ({
        rows: root.querySelectorAll('.ig-ev-item'),
        empty: root.querySelector('.ig-ev-empty')?.firstChild?.textContent.trim(),
        footer: root.querySelector('#online-evidence-footer-count')?.textContent.trim(),
        more: root.querySelector('.ig-ev-more'),
        clear: root.querySelector('.ig-ev-clear-search'),
        openBadges: [...root.querySelectorAll('.ig-ev-item')].map(row => row.querySelector('.ig-ev-status')?.textContent.trim() || ''),
        rawFields: root.querySelector('.ig-ev-code')?.textContent.trim() || '',
        unsafeTitleNodes: root.querySelectorAll('script').length,
        titleText: root.querySelector('.ig-ev-title')?.textContent.trim() || ''
      });
      root.querySelector('[data-filter="comments"]').click();
      const zeroFilter = state();
      root.querySelector('[data-filter="all"]').click();
      setSearch('no matching evidence');
      const noMatch = state();
      noMatch.clear?.click();
      setSearch('Last hidden evidence record');
      const hiddenMatch = state();
      setSearch('');
      const firstPage = state();
      firstPage.more?.click();
      const secondPage = state();
      root.querySelector('[data-filter="all"]').click();
      setSearch('E8');
      const falseWithoutRelation = state();
      setSearch('E7');
      const pendingRelation = state();
      const toggle = root.querySelector('.ig-ev-toggle');
      const expandedBefore = toggle?.getAttribute('aria-expanded');
      toggle?.click();
      const collapsedAfter = toggle?.getAttribute('aria-expanded');
      return {
        zeroFilter: {rows: zeroFilter.rows.length, empty: zeroFilter.empty, footer: zeroFilter.footer},
        noMatch: {rows: noMatch.rows.length, empty: noMatch.empty, clear: Boolean(noMatch.clear)},
        hiddenMatch: {rows: hiddenMatch.rows.length, titleText: hiddenMatch.titleText, unsafeTitleNodes: hiddenMatch.unsafeTitleNodes},
        firstPage: {rows: firstPage.rows.length, footer: firstPage.footer},
        secondPage: {rows: secondPage.rows.length, footer: secondPage.footer, more: Boolean(secondPage.more)},
        falseWithoutRelation: {rows: falseWithoutRelation.rows.length, badges: falseWithoutRelation.openBadges, rawFields: falseWithoutRelation.rawFields},
        pendingRelation: {rows: pendingRelation.rows.length, badges: pendingRelation.openBadges, rawFields: pendingRelation.rawFields},
        disclosure: {expandedBefore, collapsedAfter}
      };
    })()`);
    assert.deepEqual(liveEvidenceInteractions.zeroFilter, {rows: 0, empty: '暂无这类依据', footer: '已展示 0 条 · 匹配 0 条'});
    assert.deepEqual(liveEvidenceInteractions.noMatch, {rows: 0, empty: '没有找到匹配依据', clear: true});
    assert.equal(liveEvidenceInteractions.hiddenMatch.rows, 1, 'Search must include evidence outside the initial page');
    assert.equal(liveEvidenceInteractions.hiddenMatch.unsafeTitleNodes, 0, 'Evidence text must render safely');
    assert.ok(liveEvidenceInteractions.hiddenMatch.titleText.includes('<script>'));
    assert.deepEqual(liveEvidenceInteractions.firstPage, {rows: 4, footer: '已展示 4 条 · 共 11 条'});
    assert.deepEqual(liveEvidenceInteractions.secondPage, {rows: 8, footer: '已展示 8 条 · 共 11 条', more: true});
    assert.deepEqual(liveEvidenceInteractions.falseWithoutRelation, {rows: 1, badges: [''], rawFields: 'verified_duplicate: false'});
    assert.deepEqual(liveEvidenceInteractions.pendingRelation, {rows: 1, badges: ['关系待确认'], rawFields: 'verified_duplicate: falserelation: possibly_relatedrequires_human_review: truerelation_score: 0.81'});
    assert.deepEqual(liveEvidenceInteractions.disclosure, {expandedBefore: 'true', collapsedAfter: 'false'});
    const responsiveEvidence = {};
    for (const width of [390, 768, 1440]) {
      await command(socket, 'Emulation.setDeviceMetricsOverride', {width, height: 1000, deviceScaleFactor: 1, mobile: width < 760});
      responsiveEvidence[width] = await evaluate(socket, `(() => {
        const root=document.querySelector('#online-evidence-list'),row=root.querySelector('.ig-ev-item'),detail=root.querySelector('.ig-ev-detail');
        return {documentWidth:document.documentElement.scrollWidth,viewportWidth:document.documentElement.clientWidth,containerWidth:root.clientWidth,rowAreas:getComputedStyle(row).gridTemplateAreas,detailColumns:getComputedStyle(detail).gridTemplateColumns,filterWidth:root.querySelector('.ig-ev-filters').clientWidth,filterContentWidth:root.querySelector('.ig-ev-filters').scrollWidth};
      })()`);
      assert.ok(responsiveEvidence[width].documentWidth<=responsiveEvidence[width].viewportWidth, `Evidence layout must not overflow at ${width}px`);
    }
    assert.match(responsiveEvidence[390].rowAreas, /kind status/);
    assert.match(responsiveEvidence[390].detailColumns, /^minmax\(/);
    assert.match(responsiveEvidence[1440].rowAreas, /kind main status toggle/);
    if (process.env.ISSUEGATE_LIVE_SCREENSHOT) {
      const screenshot = await command(socket, 'Page.captureScreenshot', {format: 'png', captureBeyondViewport: true});
      const screenshotPath = path.resolve(process.env.ISSUEGATE_LIVE_SCREENSHOT);
      fs.mkdirSync(path.dirname(screenshotPath), {recursive: true});
      fs.writeFileSync(screenshotPath, Buffer.from(screenshot.data, 'base64'));
    }
    socket.close();
  } finally {
    browser.kill();
    await new Promise(resolve => browser.once('close', resolve));
    try { fs.rmSync(profile, {recursive: true, force: true, maxRetries: 20, retryDelay: 250}); } catch {}
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
