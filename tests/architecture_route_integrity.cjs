const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  try {
    await page.goto('http://127.0.0.1:4173/#architecture');
    await page.locator('#architecture').waitFor({ state: 'visible' });

    const architectureState = await page.evaluate(() => ({
      navVisible: getComputedStyle(document.querySelector('.nav')).display !== 'none',
      navLinks: [...document.querySelectorAll('[data-nav]')].map(link => ({
        name: link.dataset.nav,
        visible: getComputedStyle(link).display !== 'none',
        current: link.getAttribute('aria-current'),
      })),
      poster: (() => {
        const image = document.querySelector('.arch-reference-poster');
        const rect = image.getBoundingClientRect();
        return { visible: getComputedStyle(image).display !== 'none', width: rect.width, height: rect.height };
      })(),
    }));
    assert.equal(architectureState.navVisible, true, 'Architecture must keep the primary navigation visible');
    assert.deepEqual(architectureState.navLinks.map(link => link.name), ['home', 'demo', 'evaluation', 'architecture', 'about']);
    assert.ok(architectureState.navLinks.every(link => link.visible), 'Every primary navigation option must remain visible');
    assert.equal(architectureState.navLinks.find(link => link.name === 'architecture').current, 'page');
    assert.ok(architectureState.poster.visible && architectureState.poster.width > 0 && architectureState.poster.height > 0, 'Architecture reference map must render');

    for (const [name, visualSelector] of [
      ['home', '#home .hero-visual'],
      ['demo', '#demo .live-input'],
      ['evaluation', '#evaluation .evaluation-signal'],
      ['about', '#about .story-visual'],
    ]) {
      await page.locator(`[data-nav="${name}"]`).click();
      await page.locator(`#${name}`).waitFor({ state: 'visible' });
      assert.equal(await page.locator(`[data-nav="${name}"]`).getAttribute('aria-current'), 'page');
      assert.ok(await page.locator(visualSelector).evaluate(element => element.getBoundingClientRect().width > 0), `${name} visual must remain rendered`);
    }

    await page.locator('[data-nav="architecture"]').click();
    await page.locator('#architecture').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.nav').evaluate(element => getComputedStyle(element).display), 'block');
    console.log('Architecture route integrity checks passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
