const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const normalize = text => String(text || '').replace(/\s+/g, ' ').trim();

async function assertHomePresentation(page) {
  const homepage = page.locator('#home .home-rebuild');
  assert.equal(await homepage.count(), 1, 'Homepage must expose one semantic home-rebuild root');
  await homepage.waitFor({ state: 'visible' });
  await homepage.locator('.home-rebuild-hero').waitFor({ state: 'visible' });
  await homepage.locator('.home-rebuild-visual').waitFor({ state: 'visible' });
  const heading = homepage.locator('h1').first();
  await heading.waitFor({ state: 'visible' });
  assert.match(normalize(await heading.innerText()), /先看证据，\s*再开始开发。/,
    'Homepage headline must be the approved evidence-first message');
  assert.equal(await page.locator('.home-reference-poster, .home-reference-hotspot').count(), 0,
    'Homepage must not use a bitmap poster or hotspot overlay');
  assert.equal(await homepage.locator('img').count(), 0,
    'Homepage must use semantic HTML and inline SVG instead of bitmap images');
  assert.ok(await homepage.locator('svg').count() > 0, 'Homepage visual should use inline SVG content');

  const evidence = homepage.locator('.home-evidence-card');
  await evidence.waitFor({ state: 'visible' });
  const evidenceText = normalize(await evidence.innerText());
  assert.match(evidenceText, /源证据|来源证据|source evidence/i, 'Homepage evidence card must identify source evidence');
  assert.ok(await evidence.locator('.evidence-sheet').count() >= 3, 'Homepage evidence card must show multiple evidence sheets');
  for (const label of ['源码', '文档', '历史 Issue']) {
    assert.match(evidenceText, new RegExp(label), `Homepage evidence card missing ${label}`);
  }

  const preflight = homepage.locator('.home-preflight-card');
  await preflight.waitFor({ state: 'visible' });
  const preflightText = normalize(await preflight.innerText());
  assert.match(preflightText, /开发前检查/, 'Homepage must show the 开发前检查 card');
  assert.ok(preflightText.length > 30, 'Homepage preflight card must show actual checklist content');

  const caseRecord = homepage.locator('.home-case-record');
  await caseRecord.waitFor({ state: 'visible' });
  const caseText = normalize(await homepage.locator('.home-case').innerText());
  assert.match(caseText, /pandas-dev\s*\/\s*pandas/i, 'Decision record must name pandas-dev/pandas');
  assert.match(caseText, /#58296/, 'Decision record must name issue #58296');
  assert.match(caseText, /冻结|只读|frozen/i, 'Homepage case must be identified as a frozen decision record');

  const metrics = homepage.locator('.home-metrics');
  await metrics.waitFor({ state: 'visible' });
  const metricsText = normalize(await metrics.innerText());
  assert.match(metricsText, /\b22\b/, 'Homepage metrics must include 22');
  assert.match(metricsText, /92\.9%/, 'Homepage metrics must include 92.9%');
  assert.match(metricsText, /5\s*\/\s*5/, 'Homepage metrics must include 5/5');

  const steps = homepage.locator('.home-three-steps');
  await steps.waitFor({ state: 'visible' });
  const stepItems = steps.locator(':scope > *');
  assert.equal(await stepItems.count(), 3, 'Homepage process must contain exactly three steps');
  for (const step of await stepItems.all()) {
    assert.ok(normalize(await step.innerText()).length >= 8, 'Each homepage process step must contain meaningful text');
  }

  for (const mode of ['live', 'replay']) {
    await homepage.locator(`a[data-mode="${mode}"][href="#demo"]`).first().waitFor({ state: 'visible' });
  }
  await homepage.locator('.home-final-cta').waitFor({ state: 'visible' });

  const originalViewport = page.viewportSize();
  try {
    for (const width of [1440, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: originalViewport?.height || 900 });
      const layout = await page.evaluate(() => {
        const root = document.querySelector('#home .home-rebuild');
        return {
          viewportWidth: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          homeWidth: root?.getBoundingClientRect().width || 0,
        };
      });
      assert.equal(layout.documentWidth, layout.viewportWidth, `Homepage must not overflow horizontally at ${width}px`);
      assert.ok(layout.homeWidth > 0 && layout.homeWidth <= width, `Homepage must fit the ${width}px viewport`);
      if (width === 390) {
        assert.match(normalize(await heading.innerText()), /先看证据，\s*再开始开发。/,
          'Mobile homepage headline must stay visible');
      }
    }
  } finally {
    if (originalViewport) await page.setViewportSize(originalViewport);
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto('http://127.0.0.1:4173/#home');
  await page.locator('#home').waitFor({ state: 'visible' });
  await assertHomePresentation(page);

  await page.goto('http://127.0.0.1:4173/#evaluation');
  await page.locator('#evaluation').waitFor({ state: 'visible' });
  const evaluation = await page.evaluate(() => ({
    signal: Boolean(document.querySelector('.evaluation-signal')),
    text: document.querySelector('.evaluation-signal')?.textContent || '',
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  assert.equal(evaluation.signal, true, 'Evaluation needs a decision signal band');
  assert.match(evaluation.text, /63\.6%/);
  assert.match(evaluation.text, /0 \/ 5/);
  assert.match(evaluation.text, /0 \/ 4/);
  assert.ok(evaluation.overflow <= 1, `Evaluation has horizontal overflow: ${evaluation.overflow}px`);

  await page.goto('http://127.0.0.1:4173/#architecture');
  await page.locator('#architecture').waitFor({ state: 'visible' });
  const architecture = await page.evaluate(() => ({
    markerWidth: document.querySelector('#arch-arrow-neutral')?.getAttribute('markerWidth'),
    gatePath: document.querySelector('.arch-wire:not(.arch-wire-evidence):not(.arch-wire-branch) path:nth-child(7)')?.getAttribute('d'),
    branchPaths: [...document.querySelectorAll('.arch-wire-branch path')].map(path => path.getAttribute('d')),
  }));
  assert.equal(architecture.markerWidth, '6', 'Architecture markers should stay compact');
  assert.match(architecture.gatePath || '', /H625$/, 'Gate connector should enter the diamond from the right edge');
  assert.ok(architecture.branchPaths.every(path => /V787$/.test(path || '')), 'Branch arrow tips should stop before output rules');

  await page.goto('http://127.0.0.1:4173/#about');
  await page.locator('#about').waitFor({ state: 'visible' });
  const conclusion = await page.evaluate(() => ({
    fontSize: parseFloat(getComputedStyle(document.querySelector('.story-conclusion blockquote')).fontSize),
    lineHeight: getComputedStyle(document.querySelector('.story-conclusion blockquote')).lineHeight,
  }));
  assert.ok(conclusion.fontSize <= 30, `Story conclusion is too large: ${conclusion.fontSize}px`);
  assert.notEqual(conclusion.lineHeight, 'normal', 'Story conclusion needs a controlled line height');

  await page.goto('http://127.0.0.1:4173/?mode=replay#demo');
  await page.locator('#replay-story').waitFor({ state: 'visible' });
  assert.ok(await page.locator('#case-selector .case-chip').count() > 0, 'Launcher replay URL should open a ready-to-view case');

  await browser.close();
  console.log('Portfolio visual polish checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
