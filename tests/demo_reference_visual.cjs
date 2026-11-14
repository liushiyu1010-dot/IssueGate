const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 900 } });
    await page.route('**/api/health', route => route.fulfill({ json: { status: 'ok' } }));
    await page.route('**/api/embedding-status', route => route.fulfill({ json: { status: 'disabled', ready: false, provider: 'none' } }));
    await page.route('**/api/models', route => route.fulfill({ json: {
      models: [
        { id: 'test-model', name: 'Test model', recommended: true },
        { id: 'test-model-2', name: 'Second model' }
      ],
      default_model: 'test-model', llm_enabled: true, source: 'verified'
    } }));
    await page.route('**/api/analyze', route => route.fulfill({ json: {
      issue: { repository: 'test/repo', number: 1, title: 'Test issue', url: 'https://github.com/test/repo/issues/1' },
      route: 'needs_info', conclusion: '需要补充信息', evidence: [], missing_information: [],
      next_action: 'request_more_info', decision: { disposition: 'needs_info', summary: 'Need context' },
      tool_trace: [], eval_trace: [], tool_calls: 0, replan_count: 0, warnings: []
    } }));
    console.log('smoke: routes');
    await page.goto('http://127.0.0.1:4173/#demo', { waitUntil: 'load' });
    console.log('smoke: loaded');
    assert.equal(await page.locator('.demo-reference-poster').evaluate(element => element.tagName), 'CANVAS',
      'The reference artwork and live service status must share one canvas layer');
    await page.waitForFunction(() => document.querySelector('.demo-reference-poster')?.dataset.ready === 'true');
    console.log('smoke: canvas ready');
    const initial = await page.evaluate(() => {
      const poster = document.querySelector('.demo-reference-poster').getBoundingClientRect();
      const nav = document.querySelector('.nav').getBoundingClientRect();
      return {
        pixelWidth: document.querySelector('.demo-reference-poster').width,
        pixelHeight: document.querySelector('.demo-reference-poster').height,
        top: poster.top, navBottom: nav.bottom, displayWidth: poster.width,
        overflow: document.documentElement.scrollWidth - innerWidth
      };
    });
    assert.equal(initial.pixelWidth, 1209);
    assert.equal(initial.pixelHeight, 1233);
    assert.ok(Math.abs(initial.top - initial.navBottom) < 1);
    assert.ok(initial.displayWidth > 0);
    assert.equal(initial.overflow, 0);
    assert.match(await page.locator('#embedding-status').textContent(), /关键词检索|检索状态暂不可用/,
      'The retrieval status should explain the active fallback instead of showing an empty state');
    await page.waitForFunction(() => {
      const node = document.getElementById('embedding-status');
      return node && /关键词检索/.test(node.textContent || '') && getComputedStyle(node).visibility === 'hidden';
    });
    await page.waitForFunction(() => {
      const node = document.getElementById('reference-backend-status');
      const canvas = document.querySelector('.demo-reference-poster');
      return node?.textContent === '服务状态：已连接'
        && canvas?.dataset.status === 'connected'
        && canvas?.getAttribute('aria-label')?.includes('服务状态：已连接')
        && getComputedStyle(node).visibility === 'visible';
    });
    const statusLayer = await page.evaluate(() => {
      const poster = document.querySelector('.demo-reference-poster');
      const status = document.getElementById('reference-backend-status');
      const statusBox = status.getBoundingClientRect();
      const context = poster.getContext('2d');
      const pixels = context.getImageData(560, 240, 116, 30).data;
      const source = new Image();
      source.src = poster.dataset.background;
      return new Promise(resolve => {
        source.onload = () => {
          const cleanCanvas = document.createElement('canvas');
          cleanCanvas.width = source.naturalWidth;
          cleanCanvas.height = source.naturalHeight;
          const cleanContext = cleanCanvas.getContext('2d');
          cleanContext.drawImage(source, 0, 0);
          const cleanPixels = cleanContext.getImageData(550, 240, 120, 30).data;
          const fieldPixels = cleanContext.getImageData(110, 338, 500, 36).data;
          const helperPixels = cleanContext.getImageData(55, 384, 490, 34).data;
          let darkSourcePixels = 0;
          let printedUrlPixels = 0;
          let printedHelperPixels = 0;
          for (let i = 0; i < cleanPixels.length; i += 4) {
            if (cleanPixels[i] < 235 && cleanPixels[i + 1] < 235 && cleanPixels[i + 2] < 235) darkSourcePixels++;
          }
          for (let i = 0; i < fieldPixels.length; i += 4) {
            if (fieldPixels[i] < 130 && fieldPixels[i + 1] < 130 && fieldPixels[i + 2] < 130) printedUrlPixels++;
          }
          for (let i = 0; i < helperPixels.length; i += 4) {
            if (helperPixels[i] < 150 && helperPixels[i + 1] < 150 && helperPixels[i + 2] < 150) printedHelperPixels++;
          }
          resolve({
            pixelHash: Array.from(pixels).reduce((hash, value) => Math.imul(hash ^ value, 16777619) >>> 0, 2166136261),
            darkSourcePixels,
            printedUrlPixels,
            printedHelperPixels,
            statusWidth: statusBox.width,
            statusHeight: statusBox.height,
            canvasCount: document.querySelectorAll('.demo-reference-poster').length,
            posterImages: document.querySelectorAll('#demo .demo-reference img').length,
          });
        };
      });
    });
    assert.equal(statusLayer.canvasCount, 1, 'The demo must use one visual reference canvas');
    assert.equal(statusLayer.posterImages, 0, 'A second image layer must not sit below the live status');
    assert.ok(statusLayer.darkSourcePixels < 4, 'The source artwork must not contain the old static status label');
    assert.ok(statusLayer.printedUrlPixels < 4, 'The reference artwork must leave the URL input text area clear');
    assert.ok(statusLayer.printedHelperPixels < 4, 'The reference artwork must leave the URL helper row clear');
    assert.equal(statusLayer.statusWidth, 1, 'The live status node must stay available only to assistive technology');
    assert.equal(statusLayer.statusHeight, 1, 'The live status node must not create another visible layer');
    const connectedStatusHash = statusLayer.pixelHash;
    const posterStatuses = await page.evaluate(() => Object.fromEntries(
      ['#reference-backend-status', '#reference-action-note', '#embedding-status'].map(selector => {
        const style = getComputedStyle(document.querySelector(selector));
        return [selector, {visibility: style.visibility, background: style.backgroundColor, boxShadow: style.boxShadow}];
      })
    ));
    assert.equal(posterStatuses['#reference-backend-status'].visibility, 'visible',
      'The live state must remain available to assistive technology');
    for (const selector of ['#reference-backend-status', '#reference-action-note', '#embedding-status']) {
      const style = posterStatuses[selector];
      if (selector !== '#reference-backend-status') {
        assert.equal(style.visibility, 'hidden', `${selector} must not add duplicate text over the poster`);
      }
      assert.equal(style.background, 'rgba(0, 0, 0, 0)', `${selector} must not add a box over the reference artwork`);
      assert.match(style.boxShadow, /none|rgba\(0, 0, 0, 0\)/, `${selector} must not add a shadow over the reference artwork`);
    }
    for (const selector of ['#url-format-status', '#model-hint']) {
      assert.equal(await page.locator(selector).evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)',
        `${selector} must not paint an opaque rectangle over the reference artwork`);
    }
    assert.equal(await page.locator('#model-select').evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)',
      'The model selector must preserve the reference artwork beneath its live text');
    assert.equal(await page.locator('#analyze-btn').evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)',
      'The analyze control must use the button already painted in the reference artwork');
    for (const selector of ['#example-url', '#refresh-backend']) {
      const control = page.locator(selector);
      await control.hover();
      let overlayStyle = await control.evaluate(element => {
        const style = getComputedStyle(element);
        return { opacity: style.opacity, color: style.color, background: style.backgroundColor, border: style.border, outline: style.outline, boxShadow: style.boxShadow };
      });
      assert.equal(overlayStyle.opacity, '0', `${selector} must stay visually transparent on hover`);
      assert.equal(overlayStyle.color, 'rgba(0, 0, 0, 0)', `${selector} must not paint a second text layer on hover`);
      assert.equal(overlayStyle.background, 'rgba(0, 0, 0, 0)', `${selector} must not paint a second background on hover`);
      assert.match(overlayStyle.border, /0px|none/, `${selector} must not paint a second border on hover`);
      assert.match(overlayStyle.outline, /0px|none/, `${selector} must not paint a focus outline over the artwork on hover`);
      assert.match(overlayStyle.boxShadow, /none|rgba\(0, 0, 0, 0\)/, `${selector} must not paint a shadow over the artwork on hover`);
      await control.focus();
      overlayStyle = await control.evaluate(element => {
        const style = getComputedStyle(element);
        return { opacity: style.opacity, color: style.color, background: style.backgroundColor, border: style.border, outline: style.outline, boxShadow: style.boxShadow };
      });
      assert.equal(overlayStyle.opacity, '0', `${selector} must stay visually transparent when focused`);
      assert.equal(overlayStyle.color, 'rgba(0, 0, 0, 0)', `${selector} must not paint duplicate text when focused`);
      assert.equal(overlayStyle.background, 'rgba(0, 0, 0, 0)', `${selector} must not paint duplicate background when focused`);
      assert.match(overlayStyle.outline, /0px|none/, `${selector} must not paint a duplicate focus outline`);
    }
    assert.equal(await page.locator('#url-input').inputValue(), '', 'A painted example URL must not be shown as the real submitted value');
    assert.equal(await page.locator('#url-input').getAttribute('placeholder'), '', 'The example URL must not appear inside the text field');
    assert.match(await page.locator('#url-format-status').textContent(), /^示例链接：https:\/\/github\.com\/langchain-ai\/langgraph\/issues\/8786$/,
      'The example URL should appear as small helper copy below the field');
    const idleUrlLayout = await page.evaluate(() => {
      const input = document.getElementById('url-input').getBoundingClientRect();
      const example = document.getElementById('url-format-status').getBoundingClientRect();
      const style = getComputedStyle(document.getElementById('url-format-status'));
      return { inputBottom: input.bottom, exampleTop: example.top, fontSize: parseFloat(style.fontSize), visibility: style.visibility };
    });
    assert.ok(idleUrlLayout.exampleTop >= idleUrlLayout.inputBottom, 'The sample URL must sit below the input box');
    assert.ok(idleUrlLayout.fontSize <= 12, 'The sample URL should remain visually secondary');
    assert.equal(idleUrlLayout.visibility, 'visible', 'The sample URL must be visible in the reference layout');
    console.log('smoke: initial');

    await page.locator('#url-input').click();
    assert.equal(await page.locator('#url-input').evaluate(input => document.activeElement === input), true);
    assert.equal(await page.locator('#demo').evaluate(element => element.classList.contains('demo-reference-dismissed')), false,
      'Editing must stay in the online-analysis workspace');
    assert.equal(await page.locator('.demo-reference-poster').isVisible(), true, 'Editing must keep the original online-analysis artwork');
    await page.locator('#url-input').fill('https://github.com/test/repo/issues/1');
    console.log('smoke: filled');
    assert.equal(await page.locator('.demo-reference-poster').isVisible(), true, 'Typing must keep the original online-analysis artwork');
    assert.notEqual(await page.locator('#url-input').evaluate(input => getComputedStyle(input).color), 'rgba(0, 0, 0, 0)', 'The entered URL must remain readable in place');
    assert.match(await page.locator('#reference-issue-repository').textContent(), /test\/repo/);
    assert.equal(await page.locator('#reference-issue-number').textContent(), '#1');
    assert.equal(await page.locator('#url-format-status').getAttribute('data-state'), 'valid');
    assert.match(await page.locator('#url-format-status').textContent(), /Issue 链接格式有效/);
    await page.locator('#model-select').selectOption('test-model-2');
    assert.equal(await page.locator('#model-select').inputValue(), 'test-model-2', 'Available models must remain selectable');
    assert.equal(await page.locator('.demo-reference-poster').isVisible(), true);
    const interactiveLayout = await page.evaluate(() => {
      const poster = document.querySelector('.demo-reference-poster').getBoundingClientRect();
      const demo = document.getElementById('demo').getBoundingClientRect();
      return { posterTop: poster.top, posterBottom: poster.bottom, posterWidth: poster.width, demoWidth: demo.width, scroll: document.documentElement.scrollWidth - innerWidth };
    });
    assert.ok(interactiveLayout.posterBottom > interactiveLayout.posterTop, 'The reference artwork must remain in the document flow while editing');
    assert.ok(Math.abs(interactiveLayout.demoWidth - interactiveLayout.posterWidth) < 1, 'The live workspace must preserve its desktop geometry while editing');
    assert.equal(interactiveLayout.scroll, 0, 'Editing must not create horizontal overflow');
    await page.locator('#analyze-btn').click();
    console.log('smoke: clicked');
    await page.locator('#analysis-results').waitFor({ state: 'visible' });
    console.log('smoke: result');
    assert.match(await page.locator('#result-panel').textContent(), /需要补充信息/);
    assert.equal(await page.locator('.demo-reference-poster').isVisible(), true,
      'A live result must keep the original online-analysis artwork visible');
    const resultLayout = await page.evaluate(() => {
      const poster = document.querySelector('.demo-reference-poster').getBoundingClientRect();
      const results = document.getElementById('analysis-results').getBoundingClientRect();
      return {
        posterBottom: poster.bottom,
        resultsTop: results.top,
        resultsWidth: results.width,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.ok(resultLayout.resultsTop >= resultLayout.posterBottom - 1, 'Live results must appear below the original online-analysis artwork');
    assert.ok(resultLayout.resultsWidth <= 1322 + 1, 'Live results should stay inside the semantic workspace width');
    assert.equal(resultLayout.overflow, 0, 'Live result layout must not create horizontal overflow');
    const resultAnalyzeButton = await page.locator('#analyze-btn').boundingBox();
    assert.ok(resultAnalyzeButton.height >= 48, `The analyze action must remain a full-size control after results render; got ${resultAnalyzeButton.height}px`);
    await page.locator('.mode-btn[data-mode="replay"]').click();
    assert.equal(await page.locator('#replay-banner').isVisible(), true, 'The replay mode must remain reachable after a live result');
    await page.locator('.mode-btn[data-mode="live"]').click();
    assert.equal(await page.locator('#analysis-results').isVisible(), false, 'Returning to live mode must clear the prior result');
    assert.equal(await page.locator('.demo-reference-poster').isVisible(), true, 'Returning to live mode must restore the online-analysis artwork');

    await page.reload({ waitUntil: 'load' });
    await page.locator('.case-selector .case-chip').first().waitFor({ state: 'attached' });
    await page.locator('.mode-btn[data-mode="replay"]').click();
    assert.equal(await page.locator('.demo-reference-poster').isVisible(), false);
    await page.locator('#replay-banner').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#replay-banner').isVisible(), true);
    assert.equal(await page.locator('#case-selector').isVisible(), true);
    assert.equal(await page.locator('#replay-story').isVisible(), true);
    await page.locator('.mode-btn[data-mode="live"]').click();
    assert.equal(await page.locator('.demo-reference-poster').isVisible(), true);
    assert.equal(await page.locator('#replay-banner').isVisible(), false);
    console.log('smoke: replay');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('http://127.0.0.1:4173/#demo', { waitUntil: 'load' });
    console.log('smoke: mobile loaded');
    assert.equal(await page.locator('.demo-reference-poster').evaluate(element => getComputedStyle(element).display), 'none');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);

    const offlinePage = await browser.newPage({ viewport: { width: 1024, height: 900 } });
    let serviceOnline = false;
    let analyzeFailure = 'network';
    let holdNextHealth = false;
    let releaseHeldHealth;
    await offlinePage.route('**/api/health', async route => {
      if (holdNextHealth) {
        holdNextHealth = false;
        await new Promise(resolve => { releaseHeldHealth = resolve; });
      }
      await route.fulfill({ json: { status: serviceOnline ? 'ok' : 'offline' } });
    });
    await offlinePage.route('**/api/models', route => route.fulfill({ json: serviceOnline ? {
      models: [{ id: 'ready-model', name: 'Ready model' }, { id: 'alternate-model', name: 'Alternate model' }],
      default_model: 'ready-model', llm_enabled: true, source: 'verified'
    } : { models: [], llm_enabled: false } }));
    await offlinePage.route('**/api/analyze', route => analyzeFailure === 'http'
      ? route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ detail: 'upstream unavailable' }) })
      : route.abort());
    await offlinePage.goto('http://127.0.0.1:4173/#demo', { waitUntil: 'load' });
    await offlinePage.waitForFunction(() => document.getElementById('backend-status').textContent.includes('未连接'));
    await offlinePage.waitForFunction(() => document.querySelector('.demo-reference-poster')?.dataset.ready === 'true');
    assert.equal(await offlinePage.locator('#reference-backend-status').textContent(), '服务状态：未连接',
      'The one-layer status must describe the disconnected service');
    assert.equal(await offlinePage.locator('#reference-backend-status').getAttribute('aria-label'), '服务状态：未连接');
    const disconnectedStatusHash = await offlinePage.locator('.demo-reference-poster').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(560, 240, 116, 30).data;
      return Array.from(pixels).reduce((hash, value) => Math.imul(hash ^ value, 16777619) >>> 0, 2166136261);
    });
    assert.notEqual(disconnectedStatusHash, connectedStatusHash,
      'A disconnected status must repaint the same canvas layer');
    const offlineNoteStyle = await offlinePage.locator('#reference-action-note').evaluate(node => getComputedStyle(node));
    assert.equal(offlineNoteStyle.visibility, 'hidden', 'The offline guidance must not paint a patch over the poster copy');
    assert.equal(offlineNoteStyle.backgroundColor, 'rgba(0, 0, 0, 0)', 'The offline guidance must not add a background box');
    assert.equal(await offlinePage.locator('#model-select').isDisabled(), true, 'The model selector stays locked while local rules mode remains available');
    assert.equal(await offlinePage.locator('#analyze-btn').isDisabled(), false, 'The analyze action must remain available to report the offline service state');
    await offlinePage.locator('#url-input').fill('https://github.com/test/repo/issues/2');
    await offlinePage.route('https://api.github.com/repos/test/repo/issues/2', route => route.fulfill({ json: { number: 2, title: 'Offline fixture', body: 'Short issue body' } }));
    await offlinePage.locator('#analyze-btn').click();
    await offlinePage.locator('#analysis-results').waitFor({ state: 'visible' });
    assert.match(await offlinePage.locator('#result-panel').textContent(), /本地规则模式/);
    const offlineAction = await offlinePage.locator('#analyze-btn').boundingBox();
    assert.ok(offlineAction && offlineAction.width >= 48, 'Offline analysis keeps a usable retry action');
    assert.equal(await offlinePage.locator('.demo-reference-poster').isVisible(), true, 'An offline response must keep the original online-analysis workspace');
    await offlinePage.setViewportSize({ width: 390, height: 844 });
    assert.ok((await offlinePage.locator('#analysis-results').boundingBox()).y >= 0, 'Mobile local rules results must remain in view');
    await offlinePage.setViewportSize({ width: 1024, height: 900 });
    serviceOnline = true;
    holdNextHealth = true;
    const heldHealthRequest = offlinePage.waitForRequest('**/api/health');
    await offlinePage.locator('#refresh-backend').click();
    await heldHealthRequest;
    assert.equal(await offlinePage.locator('#reference-backend-status').textContent(), '服务状态：检查中',
      'Manual refresh must immediately show that the service check is in progress');
    assert.equal(await offlinePage.locator('#reference-backend-status').getAttribute('aria-label'), '服务状态：检查中');
    releaseHeldHealth();
    await offlinePage.waitForFunction(() => document.getElementById('backend-status').textContent.includes('服务已连接'));
    await offlinePage.waitForFunction(() => document.getElementById('reference-backend-status').textContent === '服务状态：已连接');
    const reconnectedStatusHash = await offlinePage.locator('.demo-reference-poster').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(560, 240, 116, 30).data;
      return Array.from(pixels).reduce((hash, value) => Math.imul(hash ^ value, 16777619) >>> 0, 2166136261);
    });
    assert.equal(reconnectedStatusHash, connectedStatusHash,
      'The connected status must be painted in the same position and style after recovery');
    await offlinePage.waitForFunction(() => document.getElementById('analysis-status').hidden);
    assert.equal(await offlinePage.locator('#model-select').isDisabled(), false, 'A recovered model catalog should make the selection available');
    assert.match(await offlinePage.locator('#reference-action-note').textContent(), /可以开始分析/);
    serviceOnline = false;
    const disconnectedAnalyzeRequest = offlinePage.waitForRequest('**/api/analyze');
    await Promise.all([offlinePage.locator('#analyze-btn').click(), disconnectedAnalyzeRequest]);
    await offlinePage.locator('#analysis-results').waitFor({ state: 'visible' });
    await offlinePage.waitForFunction(() => document.getElementById('backend-status').textContent.includes('未连接'));
    await offlinePage.waitForFunction(() => document.getElementById('reference-backend-status').textContent === '服务状态：未连接');
    const disconnectedAgainHash = await offlinePage.locator('.demo-reference-poster').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(560, 240, 116, 30).data;
      return Array.from(pixels).reduce((hash, value) => Math.imul(hash ^ value, 16777619) >>> 0, 2166136261);
    });
    assert.equal(disconnectedAgainHash, disconnectedStatusHash,
      'A later disconnect must repaint the same disconnected state consistently');
    assert.match(await offlinePage.locator('#result-panel').textContent(), /本地规则模式/);
    assert.equal(await offlinePage.locator('.demo-reference-poster').isVisible(), true, 'A request-time disconnect must keep the original online-analysis workspace');
    assert.match(await offlinePage.locator('#reference-action-note').textContent(), /本地规则模式/);
    assert.match(await offlinePage.locator('#run-details').textContent(), /rules/);
    assert.match(await offlinePage.locator('#guardrail-panel').textContent(), /本地规则模式|未能读取/);

    serviceOnline = true;
    await offlinePage.locator('#refresh-backend').click();
    await offlinePage.waitForFunction(() => document.getElementById('backend-status').textContent.includes('服务已连接'));
    analyzeFailure = 'http';
    await offlinePage.locator('#analyze-btn').click();
    await offlinePage.waitForFunction(() => document.querySelector('#analysis-status strong')?.textContent === '分析失败');
    assert.match(await offlinePage.locator('#backend-status').textContent(), /服务已连接/, 'An HTTP error response must not be mistaken for a lost connection');
    assert.match(await offlinePage.locator('#reference-action-note').textContent(), /服务已连接/);
    await offlinePage.close();

    const racePage = await browser.newPage({ viewport: { width: 1024, height: 900 } });
    let raceServiceOnline = true;
    let releaseRaceModels;
    let raceModelsHeld = false;
    await racePage.route('**/api/health', route => route.fulfill({ json: {
      status: raceServiceOnline ? 'ok' : 'offline', embedding_status: 'pending'
    } }));
    await racePage.route('**/api/models', async route => {
      if (!raceServiceOnline) {
        raceModelsHeld = true;
        await new Promise(resolve => { releaseRaceModels = resolve; });
      }
      await route.fulfill({ json: raceServiceOnline ? {
        models: [{ id: 'race-model', name: 'Race model' }], default_model: 'race-model', llm_enabled: true
      } : { models: [], llm_enabled: false } });
    });
    await racePage.route('**/api/analyze', route => {
      raceServiceOnline = false;
      return route.abort();
    });
    await racePage.goto('http://127.0.0.1:4173/#demo', { waitUntil: 'load' });
    await racePage.waitForFunction(() => document.getElementById('backend-status').textContent.includes('服务已连接'));
    await racePage.locator('#url-input').fill('https://github.com/test/repo/issues/3');
    const raceAnalyzeRequest = racePage.waitForRequest('**/api/analyze');
    const raceModelCheck = racePage.waitForRequest('**/api/models');
    const raceModelResponse = racePage.waitForResponse('**/api/models');
    await Promise.all([racePage.locator('#analyze-btn').click(), raceAnalyzeRequest, raceModelCheck]);
    const overlappingModelCheck = racePage.waitForRequest('**/api/models').then(() => true);
    await racePage.locator('.mode-btn[data-mode="replay"]').evaluate(button => button.click());
    await racePage.locator('.mode-btn[data-mode="live"]').evaluate(button => button.click());
    assert.match(await racePage.locator('#workspace-mode-label').textContent(), /在线分析/);
    await racePage.waitForFunction(() => document.getElementById('backend-status').textContent.includes('未连接'));
    assert.equal(raceModelsHeld, true, 'The model catalog should still be pending while health reports the disconnected service');
    assert.equal(await racePage.locator('#reference-backend-status').textContent(), '服务状态：未连接',
      'The reference artwork must update as soon as health responds, without waiting for model details');
    releaseRaceModels();
    await raceModelResponse;
    assert.equal(await Promise.race([overlappingModelCheck, raceModelResponse.then(() => false)]), false,
      'A pending disconnect check must be shared with the polling timer');
    assert.match(await racePage.locator('#backend-status').textContent(), /未连接/,
      'A health poll overlapping a cancelled request must not leave stale connected state');
    assert.equal(await racePage.locator('.demo-reference-poster').isVisible(), true,
      'A slow disconnect check must keep the original online-analysis workspace');
    await racePage.close();
  } finally {
    await browser.close();
  }
  console.log('Online analysis reference visual checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
