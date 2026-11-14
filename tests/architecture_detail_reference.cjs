const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await desktop.goto('http://127.0.0.1:4173/#architecture');
    await desktop.locator('#architecture').waitFor({ state: 'visible' });
    await desktop.locator('.arch-detail-reference').waitFor({ state: 'visible' });
    await desktop.locator('.arch-detail-reference').evaluate(async image => {
      if (!image.complete) await new Promise((resolve, reject) => {
        image.addEventListener('load', resolve, { once: true });
        image.addEventListener('error', reject, { once: true });
      });
      if (image.decode) await image.decode();
    });
    const desktopState = await desktop.evaluate(() => {
      const poster = document.querySelector('.arch-reference-poster').getBoundingClientRect();
      const detail = document.querySelector('.arch-detail-reference');
      const rect = detail.getBoundingClientRect();
      return {
        posterBottom: poster.bottom,
        posterLeft: poster.left,
        posterWidth: poster.width,
        detailTop: rect.top,
        detailLeft: rect.left,
        width: rect.width,
        height: rect.height,
        naturalWidth: detail.naturalWidth,
        naturalHeight: detail.naturalHeight,
        overflow: document.documentElement.scrollWidth - innerWidth,
        nav: getComputedStyle(document.querySelector('.nav')).display,
      };
    });
    assert.ok(desktopState.detailTop >= desktopState.posterBottom, 'Detail reference must follow the main architecture map');
    assert.ok(Math.abs(desktopState.detailLeft - desktopState.posterLeft) < 0.5, 'Detail reference must align with the main map left edge');
    assert.ok(Math.abs(desktopState.width - desktopState.posterWidth) < 0.5, 'Detail reference must match the main map width');
    assert.equal(desktopState.naturalWidth, 1199, 'Detail reference must use the supplied illustration');
    assert.equal(desktopState.naturalHeight, 1312, 'Detail reference must preserve the supplied illustration height');
    assert.ok(desktopState.width > 0 && desktopState.height > 0, 'Detail reference must render');
    assert.equal(desktopState.overflow, 0, 'Desktop architecture detail must not overflow');
    assert.equal(desktopState.nav, 'block', 'Architecture detail must keep navigation visible');
    await desktop.close();

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto('http://127.0.0.1:4173/#architecture');
    await mobile.locator('#architecture').waitFor({ state: 'visible' });
    const mobileState = await mobile.evaluate(() => ({
      detailDisplay: getComputedStyle(document.querySelector('.arch-detail-reference')).display,
      traceWidth: document.querySelector('.arch-real-trace').getBoundingClientRect().width,
      stackWidth: document.querySelector('.arch-stack').getBoundingClientRect().width,
      overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    assert.equal(mobileState.detailDisplay, 'none', 'Mobile should keep the readable semantic trace instead of shrinking the long poster');
    assert.ok(mobileState.traceWidth > 0 && mobileState.stackWidth > 0, 'Mobile trace and engineering notes must remain available');
    assert.equal(mobileState.overflow, 0, 'Mobile architecture detail must not overflow');
    await mobile.close();
  } finally {
    await browser.close();
  }
  console.log('Architecture detail reference checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
