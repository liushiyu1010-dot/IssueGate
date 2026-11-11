const {chromium} = require('playwright');
const assert = require('node:assert/strict');

const base = 'http://127.0.0.1:4173';
const issueUrl = 'https://api.github.com/repos/langchain-ai/langgraph/issues/8866';
const issue = {
  title: 'Support resilient agents',
  body: 'Please add support for resilient agents in the application workflow.',
};

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const context = await browser.newContext({viewport: {width: 1002, height: 768}});
    const page = await context.newPage();
    await page.addInitScript(() => { window.ISSUEGATE_API_BASE_URL = 'http://127.0.0.1:8001'; });
    await page.route(issueUrl, route => route.fulfill({
      status: 200,
      headers: {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'},
      json: issue,
    }));

    await page.goto(`${base}/#demo`);
    await page.locator('#url-input').fill('https://github.com/langchain-ai/langgraph/issues/8866');
    await page.locator('#analyze-btn').click();
    await page.locator('#analysis-results:not([hidden])').waitFor();

    const replayOnlySections = await page.evaluate(() => [
      getComputedStyle(document.querySelector('.replay-next-rail')).display,
      getComputedStyle(document.querySelector('.replay-template-cta')).display,
    ]);
    assert.deepEqual(replayOnlySections, ['none', 'none'], 'Replay closing sections must not appear in live rules results');

    await page.locator('.mode-btn[data-mode="replay"]').click();
    await page.waitForFunction(() => document.getElementById('demo').classList.contains('is-replay'));
    const geometry = await page.locator('.replay-template-cta').evaluate(node => {
      const box = node.getBoundingClientRect();
      const icon = node.querySelector('svg').getBoundingClientRect();
      return {ctaHeight: box.height, iconWidth: icon.width, iconHeight: icon.height};
    });
    assert.ok(geometry.ctaHeight < 180, `Replay footer grew unexpectedly: ${JSON.stringify(geometry)}`);
    assert.ok(geometry.iconWidth <= 32 && geometry.iconHeight <= 32, `Result footer icon exceeded its bounds: ${JSON.stringify(geometry)}`);

    await context.close();
    console.log('Offline rules result layout regression passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
