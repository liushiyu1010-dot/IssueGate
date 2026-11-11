const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://127.0.0.1:4173/#architecture');
  await page.locator('#architecture').waitFor({ state: 'visible' });
  const architecture = await page.evaluate(() => ({
    legend: document.querySelectorAll('#architecture .arch-canvas-legend span').length,
    diagramRole: document.querySelector('#architecture .arch-canvas')?.getAttribute('role'),
    diagramLabel: document.querySelector('#architecture .arch-canvas')?.getAttribute('aria-label'),
  }));
  assert.equal(architecture.legend, 5, 'Architecture canvas needs a five-part visual legend');
  assert.equal(architecture.diagramRole, 'img', 'Architecture canvas needs an image-like semantic role');
  assert.match(architecture.diagramLabel || '', /输入.*Agent.*Evidence.*Policy.*输出/);
  const arrowStyle = await page.evaluate(() => {
    const markerPath = document.querySelector('#architecture #arch-arrow-neutral path');
    const wire = document.querySelector('#architecture .arch-wire');
    return {
      fill: markerPath ? getComputedStyle(markerPath).fill : '',
      strokeWidth: wire ? getComputedStyle(wire).strokeWidth : '',
      linecap: wire ? getComputedStyle(wire).strokeLinecap : '',
    };
  });
  assert.notEqual(arrowStyle.fill, 'none', 'Architecture arrowheads should be filled and readable');
  assert.equal(arrowStyle.linecap, 'round', 'Architecture connectors should use rounded line caps');

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileArchitecture = await page.evaluate(() => {
    const canvas = document.querySelector('#architecture .arch-canvas');
    const nodes = ['.arch-source','.arch-agent','.arch-evidence','.arch-assessment','.arch-gate','.arch-review','.arch-coding'];
    const positions = nodes.map(selector => {
      const rect = canvas.querySelector(selector)?.getBoundingClientRect();
      return { selector, top: rect?.top || 0, height: rect?.height || 0 };
    });
    return {
      width: canvas.getBoundingClientRect().width,
      connectors: getComputedStyle(canvas.querySelector('.arch-connectors')).display,
      overflow: document.documentElement.scrollWidth - innerWidth,
      positions,
    };
  });
  assert.ok(mobileArchitecture.width > 0, 'Mobile architecture needs a visible diagram canvas');
  assert.equal(mobileArchitecture.connectors, 'none', 'Mobile layout should use its stacked reading order instead of desktop coordinates');
  assert.equal(mobileArchitecture.overflow, 0, 'Mobile architecture must fit the viewport');
  assert.ok(mobileArchitecture.positions.every(node => node.height > 0), 'Every mobile architecture layer should remain visible');
  assert.ok(mobileArchitecture.positions.every((node, index, list) => !index || node.top >= list[index - 1].top), 'Mobile architecture layers should stay in reading order');

  await page.goto('http://127.0.0.1:4173/#about');
  await page.locator('#about').waitFor({ state: 'visible' });
  const story = await page.evaluate(() => {
    const visual = document.querySelector('#about .story-visual');
    const svg = visual?.querySelector('svg');
    const rect = visual?.getBoundingClientRect();
    return { visual: Boolean(visual), svg: Boolean(svg), width: rect?.width || 0, title: svg?.querySelector('title')?.textContent || '' };
  });
  assert.equal(story.visual, true, 'Project story needs a visual decision map');
  assert.equal(story.svg, true, 'Project story decision map must be an inline SVG');
  assert.ok(story.width > 0, 'Project story decision map must render');
  assert.match(story.title, /开发准入/);
  const storyType = await page.evaluate(() => ({
    label: parseFloat(getComputedStyle(document.querySelector('#about .story-map-label')).fontSize),
    kicker: parseFloat(getComputedStyle(document.querySelector('#about .story-map-kicker')).fontSize),
  }));
  assert.ok(storyType.label <= 13, `Desktop story map labels are too large: ${storyType.label}px`);
  assert.ok(storyType.kicker <= 10, `Desktop story map kickers are too large: ${storyType.kicker}px`);
  const mobileStory = await page.evaluate(() => {
    const visual = document.querySelector('#about .story-visual-map-mobile');
    const rect = visual?.getBoundingClientRect();
    return { width: rect?.width || 0, height: rect?.height || 0 };
  });
  assert.ok(mobileStory.width > 0 && mobileStory.height > 0, 'Mobile project story needs a readable decision map');
  await browser.close();
  console.log('Architecture and story visual checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
