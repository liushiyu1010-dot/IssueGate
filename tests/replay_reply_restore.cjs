const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const base = process.env.ISSUEGATE_BASE || 'http://127.0.0.1:8000';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
    await page.goto(`${base}/?mode=replay&cache=replay-reply-restore-test#demo`, { waitUntil: 'networkidle' });
    await page.locator('#analysis-results').waitFor({ state: 'visible' });
    await page.locator('#reply-text').waitFor({ state: 'visible' });

    assert.equal(await page.locator('.reply-card h2').textContent(), '下一步怎么回复？');
    assert.equal(await page.locator('.replay-reply-tabs').isVisible(), false);
    assert.equal(await page.locator('.reply-preview').isVisible(), false);
    assert.equal(await page.locator('.replay-reply-supplement').isVisible(), false);
    assert.equal(await page.locator('#reply-text').isVisible(), true);

    const liveStyles = await page.evaluate(async () => fetch('styles.css?v=20261011-results-art-v3').then(response => response.text()));
    assert.match(liveStyles, /#demo:not\(\.is-replay\) #analysis-results \.replay-reply-tabs/);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
