const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const HOME_URL = 'http://127.0.0.1:4173/#home';
const VIEWPORTS = [1440, 1024, 768, 390];

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: VIEWPORTS[1], height: 1000 } });
    await page.goto(HOME_URL);
    await page.locator('.home-rebuild').waitFor({ state: 'visible' });

    const homepage = page.locator('.home-rebuild');
    await assertVisible(homepage.locator('.home-rebuild-hero'));
    await assertVisible(homepage.locator('.home-rebuild-visual'));
    const heroHeading = homepage.locator('h1');
    await assertVisible(heroHeading);
    assert.equal((await heroHeading.innerText()).replace(/\s+/g, ''), '先看证据，再开始开发。',
      'The homepage headline should preserve the approved evidence-first wording');

    assert.equal(await page.locator('.home-reference-poster, .home-reference-hotspot').count(), 0,
      'The rebuilt homepage must use semantic content instead of the reference poster or hotspots');

    const evidenceCard = homepage.locator('.home-evidence-card');
    await assertVisible(evidenceCard);
    const evidenceText = (await evidenceCard.innerText()).trim();
    assert.match(evidenceText, /源证据|来源证据|source evidence/i,
      'The source evidence card should identify its evidence content');
    assert.equal(await evidenceCard.locator('.evidence-sheet').count(), 3,
      'The source evidence card should show three individually drawn evidence sheets');
    for (const label of ['源码', '文档', '历史 Issue']) {
      assert.ok(evidenceText.includes(label), `The source evidence card should show ${label}`);
    }

    const preflightCard = homepage.locator('.home-preflight-card');
    await assertVisible(preflightCard);
    const preflightText = (await preflightCard.innerText()).trim();
    assert.match(preflightText, /预检清单|准入清单|preflight/i,
      'The preflight card should identify its checklist');
    assert.ok(preflightText.length > 30, 'The preflight card should show actual checklist content');

    const caseRecord = homepage.locator('.home-case-record');
    await assertVisible(caseRecord);
    const caseText = await caseRecord.innerText();
    assert.match(caseText, /pandas-dev\s*\/\s*pandas/i, 'The decision record should name its repository');
    assert.match(caseText, /#58296/, 'The decision record should name issue #58296');

    const metrics = homepage.locator('.home-metrics');
    await assertVisible(metrics);
    const metricsText = await metrics.innerText();
    for (const [value, pattern] of [['22', /22/], ['92.9%', /92\.9%/], ['5/5', /5\s*\/\s*5/]]) {
      assert.match(metricsText, pattern, `Homepage metrics should include ${value}`);
    }

    const steps = homepage.locator('.home-three-steps');
    await assertVisible(steps);
    const stepItems = steps.locator(':scope > *');
    assert.equal(await stepItems.count(), 3, 'The process should contain exactly three real steps');
    for (const step of await stepItems.all()) {
      await assertVisible(step);
      assert.ok((await step.innerText()).trim().length >= 8, 'Each process step should contain meaningful text');
    }

    for (const mode of ['live', 'replay']) {
      const cta = homepage.locator(`a[data-mode="${mode}"][href="#demo"]`).first();
      await assertVisible(cta);
    }
    const finalCta = homepage.locator('.home-final-cta');
    await assertVisible(finalCta);

    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const layout = await page.evaluate(() => ({
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        homeWidth: document.querySelector('.home-rebuild').getBoundingClientRect().width,
      }));
      assert.equal(layout.documentWidth, layout.viewportWidth,
        `Homepage must not overflow horizontally at ${width}px`);
      assert.ok(layout.homeWidth > 0 && layout.homeWidth <= width,
        `Homepage must fit the ${width}px viewport`);

      if (width === 390) {
        const mobileRects = await page.evaluate(() => {
          const rect = selector => { const r = document.querySelector(selector)?.getBoundingClientRect(); return r && { width: r.width, height: r.height }; };
          return { hero: rect('.home-rebuild-hero'), visual: rect('.home-rebuild-visual'), record: rect('.home-case-record'), process: rect('.home-process') };
        });
        assert.ok(mobileRects.hero.height < 650, 'Mobile hero should stay close to the reference height');
        assert.ok(mobileRects.visual.height < 340, 'Mobile evidence visual should stay compact');
        assert.ok(mobileRects.record.height < 840, 'Mobile decision record should avoid excessive vertical stacking');
        assert.ok(mobileRects.process.height < 1800, 'Mobile process details should stay within a bounded stacked layout');
        assert.equal(await homepage.locator('.process-visual-stage').count(), 3,
          'Mobile process should keep all three readable evidence stages');
        const visualStyle = await page.evaluate(() => {
          const root = document.querySelector('.home-native');
          const visual = document.querySelector('.home-rebuild-visual');
          const card = document.querySelector('.home-preflight-card');
          const css = getComputedStyle(root);
          const visualCss = getComputedStyle(visual);
          const cardRect = card.getBoundingClientRect();
          return { background: css.backgroundColor, visualBackground: visualCss.backgroundImage, cardWidth: cardRect.width, viewport: innerWidth };
        });
        assert.equal(visualStyle.viewport, 390);
        assert.ok(visualStyle.cardWidth > 300, 'Mobile preflight card should span the reference visual width');
        assert.notEqual(visualStyle.visualBackground, 'none', 'The upper right evidence illustration needs a visible tonal background');
      }
      if (width === 1440) {
        const desktopTop = await page.evaluate(() => {
          const rect = selector => { const r = document.querySelector(selector)?.getBoundingClientRect(); return r && { x:r.x, y:r.y, width:r.width, height:r.height }; };
          return { nav: rect('.nav'), root: rect('.home-native'), hero: rect('.home-rebuild-hero'), visual: rect('.home-rebuild-visual'), card: rect('.home-preflight-card') };
        });
        assert.ok(desktopTop.nav.height <= 74, 'Desktop navigation should match the compact reference bar');
        assert.ok(desktopTop.root.width >= 1000, 'Desktop homepage should use the reference canvas width');
        assert.ok(desktopTop.visual.width > 450, 'Desktop evidence visual should retain the reference width');
        assert.ok(desktopTop.card.width >= 330, 'Desktop preflight card should retain the reference width');
      }

      if (width === 390) {
        await assertVisible(homepage.locator('.home-rebuild-hero'));
        await assertVisible(homepage.locator('.home-rebuild-visual'));
        assert.equal((await heroHeading.innerText()).replace(/\s+/g, ''), '先看证据，再开始开发。',
          'The homepage headline should remain available at the mobile viewport');
        assert.equal(await homepage.locator('img').count(), 0,
          'Mobile homepage content must remain semantic instead of falling back to an image');
      }
    }
  } finally {
    await browser.close();
  }
  console.log('Homepage semantic and responsive checks passed.');
})().catch(error => { console.error(error); process.exit(1); });

async function assertVisible(locator) {
  await locator.waitFor({ state: 'visible' });
  assert.equal(await locator.isVisible(), true, 'Expected homepage content to be visible');
}
