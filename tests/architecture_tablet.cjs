const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  await page.goto('http://127.0.0.1:4173/#architecture');
  await page.locator('#architecture').waitFor({ state: 'visible' });
  const metrics = await page.evaluate(() => {
    const assessment = document.querySelector('.arch-assessment');
    const description = document.querySelector('.agent-step p');
    const canvas = document.querySelector('.arch-canvas');
    return {
      assessmentWidth: assessment.getBoundingClientRect().width,
      descriptionFont: getComputedStyle(description).fontSize,
      canvasHeight: canvas.getBoundingClientRect().height,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
  assert.ok(metrics.assessmentWidth >= 176, `tablet assessment is too narrow: ${metrics.assessmentWidth}`);
  assert.equal(metrics.descriptionFont, '12px', 'tablet Agent descriptions must remain readable');
  assert.ok(metrics.canvasHeight <= 930, `tablet canvas should not grow: ${metrics.canvasHeight}`);
  assert.ok(metrics.scrollWidth <= 1024, `tablet layout overflows: ${metrics.scrollWidth}`);
  await browser.close();
  console.log('Architecture tablet checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
