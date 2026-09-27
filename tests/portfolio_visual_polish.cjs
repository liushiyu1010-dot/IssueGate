const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto('http://127.0.0.1:4173/#home');
  await page.locator('#home').waitFor({ state: 'visible' });
  const home = await page.evaluate(() => ({
    nodes: document.querySelectorAll('.home-signal-rail .home-signal-node').length,
    links: document.querySelectorAll('.home-signal-rail .home-signal-link').length,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    title: document.querySelector('#home h1')?.textContent.replace(/\s+/g, ' ').trim(),
    badge: document.querySelector('.product-category')?.textContent.replace(/\s+/g, ' ').trim(),
    evidence: [...document.querySelectorAll('.hero-evidence-node')].map(node => node.getAttribute('class')),
    result: document.querySelector('.hero-ready-card')?.textContent.replace(/\s+/g, ' ').trim(),
    illustration: document.querySelector('.hero-visual')?.getAttribute('aria-label'),
  }));
  assert.equal(home.nodes, 4, 'Home signal rail should have four state nodes');
  assert.equal(home.links, 3, 'Home signal rail should connect each state node');
  assert.ok(home.overflow <= 1, `Home has horizontal overflow: ${home.overflow}px`);
  assert.match(home.title, /这个 Issue，真的准备好开发了吗？/);
  assert.match(home.badge, /AI DEVELOPER TOOL.*GitHub Issue Intelligence/);
  assert.deepEqual(home.evidence, ['hero-evidence-node history', 'hero-evidence-node code', 'hero-evidence-node context']);
  assert.match(home.result, /READY.*Evidence 87%.*Human approval required/);
  assert.match(home.illustration, /History|Issue/);
  assert.equal(await page.locator('.hero-visual-gate').count(), 0, 'Hero should not use the old flowchart gate');

  for (const [width, maxVisualWidth, stacked] of [[1200, 620, false], [768, 500, true], [390, 390, true]]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => {
      const copy = document.querySelector('.hero-copy').getBoundingClientRect();
      const visual = document.querySelector('.hero-visual').getBoundingClientRect();
      const accent = document.querySelector('#home h1 span');
      const range = document.createRange();
      range.selectNodeContents(accent);
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        visualWidth: visual.width,
        stacked: visual.top >= copy.bottom - 2,
        accentLines: range.getClientRects().length,
      };
    });
    assert.ok(layout.overflow <= 1, `Hero has horizontal overflow at ${width}px: ${layout.overflow}px`);
    assert.ok(layout.visualWidth <= maxVisualWidth, `Hero visual is too wide at ${width}px: ${layout.visualWidth}px`);
    assert.equal(layout.stacked, stacked, `Hero breakpoint layout is wrong at ${width}px`);
    if (width === 390) assert.equal(layout.accentLines, 1, 'Mobile headline phrase should stay together on one line');
  }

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
  assert.match(architecture.gatePath || '', /V587$/, 'Gate connector should stop outside the diamond');
  assert.ok(architecture.branchPaths.every(path => /V787$/.test(path || '')), 'Branch arrow tips should stop before output rules');

  await page.goto('http://127.0.0.1:4173/#about');
  await page.locator('#about').waitFor({ state: 'visible' });
  const conclusion = await page.evaluate(() => ({
    fontSize: parseFloat(getComputedStyle(document.querySelector('.story-conclusion blockquote')).fontSize),
    lineHeight: getComputedStyle(document.querySelector('.story-conclusion blockquote')).lineHeight,
  }));
  assert.ok(conclusion.fontSize <= 30, `Story conclusion is too large: ${conclusion.fontSize}px`);
  assert.notEqual(conclusion.lineHeight, 'normal', 'Story conclusion needs a controlled line height');

  await page.goto('http://127.0.0.1:4173/#home');
  await page.locator('#home').waitFor({ state: 'visible' });
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await page.evaluate(() => ({
    homeRail: document.querySelector('.home-signal-rail')?.getBoundingClientRect().height || 0,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  assert.ok(mobile.homeRail > 0, 'Mobile home signal rail should remain visible');
  assert.ok(mobile.overflow <= 1, `Mobile project story has horizontal overflow: ${mobile.overflow}px`);

  await page.goto('http://127.0.0.1:4173/?mode=replay#demo');
  await page.locator('#replay-story').waitFor({ state: 'visible' });
  assert.ok(await page.locator('#case-selector .case-chip').count() > 0, 'Launcher replay URL should open a ready-to-view case');

  await browser.close();
  console.log('Portfolio visual polish checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
