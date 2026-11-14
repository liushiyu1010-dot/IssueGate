// Browser smoke for the runtime ledger. Requires the portfolio preview on :4173.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

const base = 'http://127.0.0.1:4173';
const result = {
  analysis_id: 'runtime-pricing-fixture-1',
  issue: {owner: 'test', repo: 'pricing', number: 12, title: 'Synthetic pricing fixture', url: 'https://github.com/test/pricing/issues/12', body: 'A synthetic issue used only by the browser smoke test.'},
  route: 'needs_info', confidence: 0.8, missing_information: [], evidence: [], citation_ids: [],
  conclusion: 'Browser fixture result.', next_action: 'Review the issue.', reply_draft: 'Thanks for the report.',
  tool_calls: 1, elapsed_ms: 20, analysis_mode: 'deepseek', model_used: 'deepseek-flash',
  maintenance_plan: null, warnings: [], tool_trace: [], eval_trace: [], replan_count: 0,
  stop_reason: 'completed', decision: {disposition: 'needs_info', summary: 'Browser fixture result.'},
  model_calls: [{
    stage: 'synthesis', requested_model: 'deepseek-flash', returned_model: 'deepseek-flash',
    requested_at: '2026-10-04T02:00:00+00:00', prompt_tokens: 1000, completion_tokens: 100,
    prompt_cache_hit_tokens: 0, prompt_cache_miss_tokens: 1000, reasoning_tokens: 60,
  }],
};
const partialResult = {
  ...result,
  analysis_id: 'runtime-pricing-fixture-2',
  model_calls: [
    ...result.model_calls,
    {stage: 'retrieval', requested_model: 'deepseek-flash', returned_model: 'deepseek-flash', completion_tokens: 50},
  ],
};

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${base}/#home`);
    const firstVisitManual = page.locator('.pricing-manual-estimator');
    assert.equal(await firstVisitManual.evaluate(node => node.open), false);
    await page.locator('[data-nav="pricing"]').click();
    assert.equal(await firstVisitManual.evaluate(node => node.open), true, 'First visit to pricing must reveal the manual estimator');
    await firstVisitManual.locator('summary').click();
    assert.equal(await firstVisitManual.evaluate(node => node.open), false);
    await page.locator('[data-nav="home"]').click();
    await page.locator('[data-nav="pricing"]').click();
    assert.equal(await firstVisitManual.evaluate(node => node.open), false, 'Returning to pricing must preserve the user closing the estimator');
    const corsHeaders = {
      'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Expose-Headers': 'X-IssueGate-Result-Cache',
    };
    await page.route('**/api/health', route => route.fulfill({headers: corsHeaders, json: {status: 'ok'}}));
    await page.route('**/api/models', route => route.fulfill({headers: corsHeaders, json: {
      models: [
        {id: 'deepseek-flash', name: 'DeepSeek Flash', description: 'Browser fixture model', recommended: true},
        {id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', description: 'Browser fixture model'},
      ],
      default_model: 'deepseek-flash', source: 'verified', llm_enabled: true,
    }}));
    await page.route('**/api/embedding-status', route => route.fulfill({headers: corsHeaders, json: {status: 'ready'}}));
    let analyzeCalls = 0;
    await page.route('**/api/analyze', route => {
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({status: 204, headers: corsHeaders});
      }
      analyzeCalls += 1;
      return route.fulfill({
        status: 200,
        headers: {...corsHeaders, 'X-IssueGate-Result-Cache': analyzeCalls === 1 || analyzeCalls > 2 ? 'miss' : 'hit'},
        json: analyzeCalls > 2 ? partialResult : result,
      });
    });

    await page.goto(`${base}/#demo`);
    await page.waitForFunction(() => document.getElementById('model-select') && !document.getElementById('model-select').disabled);
    await page.locator('#url-input').fill('https://github.com/test/pricing/issues/12');
    await page.locator('#analyze-btn').click();
    await page.waitForFunction(() => document.getElementById('pricing-runtime-state')?.dataset.state === 'measured');
    assert.equal(await page.locator('#pricing-runtime-total').textContent(), '¥0.0014');
    assert.equal(await page.locator('#pricing-runtime-calls').textContent(), '1');
    const savedUsage = await page.evaluate(() => sessionStorage.getItem('issuegate.runtime-ledger.v1'));
    assert.ok(savedUsage);
    assert.ok(!savedUsage.includes(result.issue.url) && !savedUsage.includes(result.issue.body), 'Session storage must keep usage metadata only');

    await page.goto(`${base}/#pricing-estimator`);
    const manual = page.locator('.pricing-manual-estimator');
    await manual.locator('summary').click();
    const before = await page.locator('#pricing-total').textContent();
    await page.locator('#pricing-miss-input').fill('1000');
    assert.notEqual(await page.locator('#pricing-total').textContent(), before, 'Manual estimate must remain interactive');

    await page.goto(`${base}/#demo`);
    await page.waitForFunction(() => !document.getElementById('analyze-btn').disabled);
    await page.locator('#analyze-btn').click();
    await page.waitForFunction(() => document.getElementById('pricing-runtime-state')?.dataset.state === 'cache-reuse');
    assert.equal(await page.locator('#pricing-runtime-total').textContent(), '¥0.000');
    assert.equal(await page.locator('#pricing-runtime-session-total').textContent(), '¥0.0014');

    await page.locator('#analyze-btn').click();
    await page.waitForFunction(() => document.getElementById('pricing-runtime-state')?.dataset.state === 'partial');
    assert.equal(await page.locator('#pricing-runtime-total').textContent(), '≥ ¥0.0014');
    assert.equal(await page.locator('#pricing-runtime-session-total').textContent(), '≥ ¥0.0028');
    await page.goto(`${base}/#pricing-estimator`);
    await page.locator('.pricing-runtime-history summary').click();
    assert.equal(await page.locator('.pricing-runtime-history-row').count(), 2);
    assert.ok((await page.locator('.pricing-runtime-history-row').allTextContents()).some(text => text.includes('≥ ¥0.0014')));

    for (const width of [1440, 1280, 390]) {
      await page.setViewportSize({width, height: width === 390 ? 844 : 1000});
      await page.goto(`${base}/#pricing-estimator`);
      await page.locator('.pricing-runtime').waitFor();
      const geometry = await page.evaluate(() => ({
        viewport: innerWidth,
        document: document.documentElement.scrollWidth,
        ledger: Math.ceil(document.querySelector('.pricing-runtime').getBoundingClientRect().width),
        state: document.querySelector('#pricing-runtime-state').dataset.state,
        overflows: [...document.querySelectorAll('body *')].filter(element => {
          const box = element.getBoundingClientRect();
          return box.right > innerWidth + 1 || box.left < -1;
        }).slice(0, 12).map(element => ({tag: element.tagName, id: element.id, className: String(element.className).slice(0, 80), right: Math.round(element.getBoundingClientRect().right)})),
      }));
      assert.ok(geometry.document <= geometry.viewport, `Horizontal overflow at ${width}px: ${JSON.stringify(geometry)}`);
      assert.ok(geometry.ledger > 0 && geometry.ledger <= width, `Ledger exceeds viewport at ${width}px: ${JSON.stringify(geometry)}`);
      assert.equal(geometry.state, 'partial');
      if (width === 390) assert.equal(await page.getByRole('columnheader', {name: '参考费用'}).count(), 1);
      await page.screenshot({path: path.join(os.tmpdir(), `issuegate-pricing-${width}.png`), fullPage: true});
    }
    for (const width of [1440, 1280, 390]) {
      await page.setViewportSize({width, height: width === 390 ? 844 : 1000});
      for (const section of ['home', 'demo', 'architecture', 'about']) {
        await page.goto(`${base}/#${section}`);
        await page.locator(`#${section}.active`).waitFor();
        const pricingStyleImpact = await page.evaluate(async () => {
          const stylesheet = document.querySelector('link[href^="pricing.css"]');
          const withPricing = document.documentElement.scrollWidth;
          stylesheet.disabled = true;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const withoutPricing = document.documentElement.scrollWidth;
          stylesheet.disabled = false;
          return {withPricing, withoutPricing};
        });
        assert.equal(pricingStyleImpact.withPricing, pricingStyleImpact.withoutPricing, `Pricing styles changed ${section} layout at ${width}px`);
      }
    }
    await page.goto(`${base}/#evaluation`);
    await page.locator('#pricing.active').waitFor();

    const beforeReplayTotal = await page.locator('#pricing-runtime-session-total').textContent();
    await page.goto(`${base}/#demo`);
    await page.waitForFunction(() => document.querySelectorAll('#case-selector button').length > 0);
    await page.locator('.mode-btn[data-mode="replay"]').click();
    await page.waitForFunction(() => document.getElementById('pricing-runtime-state')?.dataset.state === 'replay');
    assert.equal(await page.locator('#pricing-runtime-total').textContent(), '不计入');
    assert.equal(await page.locator('#pricing-runtime-session-total').textContent(), beforeReplayTotal);

    const localContext = await browser.newContext({viewport: {width: 1280, height: 900}});
    const localPage = await localContext.newPage();
    await localPage.route('**/api/health', route => route.fulfill({status: 503, headers: corsHeaders, json: {status: 'offline'}}));
    await localPage.route('**/api/models', route => route.fulfill({status: 503, headers: corsHeaders, json: {detail: 'offline'}}));
    await localPage.route('**/api/embedding-status', route => route.fulfill({headers: corsHeaders, json: {status: 'unavailable'}}));
    await localPage.route('https://api.github.com/repos/test/pricing/issues/12', route => route.fulfill({json: {
      title: 'Offline local rules fixture', body: 'A short synthetic issue body for local rules mode.',
    }}));
    await localPage.goto(`${base}/#demo`);
    await localPage.waitForFunction(() => document.getElementById('backend-status')?.textContent.includes('未连接'));
    await localPage.locator('#url-input').fill('https://github.com/test/pricing/issues/12');
    await localPage.locator('#analyze-btn').click();
    await localPage.waitForFunction(() => document.getElementById('pricing-runtime-state')?.dataset.state === 'no-model');
    assert.equal(await localPage.locator('#pricing-runtime-total').textContent(), '¥0.000');
    assert.equal(await localPage.locator('#pricing-runtime-session-count-summary').textContent(), '0');
    await localContext.close();

    assert.deepEqual(errors, []);
    console.log('Runtime pricing browser smoke passed: live usage, cache reuse, partial totals, replay/local rules, manual estimate, privacy, accessibility, responsive layout, and unaffected routes verified.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
