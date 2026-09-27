const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function openAbout(browser, reducedMotion = 'no-preference') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/#about');
  await page.locator('#about').waitFor({ state: 'visible' });
  await page.waitForTimeout(180);
  return { context, page };
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const normal = await openAbout(browser);
  const normalState = await normal.page.evaluate(() => ({
    scriptReady: document.documentElement.classList.contains('about-motion-supported'),
    motionReady: document.documentElement.classList.contains('motion-ready'),
    heroVisible: document.querySelector('#about .story-header')?.classList.contains('is-visible'),
    mapVisible: document.querySelector('#about .story-visual')?.classList.contains('is-visible'),
    wireAnimation: getComputedStyle(document.querySelector('#about .story-map-wire path')).animationName,
  }));
  assert.equal(normalState.scriptReady, true, 'About motion module should initialize');
  assert.equal(normalState.motionReady, true, 'Normal mode should enable subtle motion');
  assert.equal(normalState.heroVisible, true, 'About hero should reveal on entry');
  assert.equal(normalState.mapVisible, true, 'About visual map should reveal on entry');
  assert.notEqual(normalState.wireAnimation, 'none', 'About connectors should draw once');

  await normal.page.locator('.story-step').nth(2).scrollIntoViewIfNeeded();
  await normal.page.waitForTimeout(220);
  const timelineState = await normal.page.evaluate(() => ({
    readingNodes: document.querySelectorAll('#about .story-step.is-reading').length,
    progress: getComputedStyle(document.querySelector('#about .story-timeline')).getPropertyValue('--timeline-progress').trim(),
    insight: document.querySelector('#about .story-evaluation')?.classList.contains('is-visible'),
  }));
  assert.ok(timelineState.readingNodes >= 1, 'Timeline should activate nodes as they enter reading position');
  assert.notEqual(timelineState.progress, '0%', 'Timeline progress should advance during reading');
  await normal.page.locator('.story-evaluation').scrollIntoViewIfNeeded();
  await normal.page.waitForTimeout(220);
  const insightState = await normal.page.evaluate(() => document.querySelector('#about .story-evaluation')?.classList.contains('is-visible'));
  assert.equal(insightState, true, 'Safety-autonomy insight should reveal in view');
  await normal.context.close();

  const reduced = await openAbout(browser, 'reduce');
  const reducedState = await reduced.page.evaluate(() => ({
    reduced: document.documentElement.classList.contains('motion-reduced'),
    headerOpacity: getComputedStyle(document.querySelector('#about .story-header')).opacity,
    timelineProgress: getComputedStyle(document.querySelector('#about .story-timeline')).getPropertyValue('--timeline-progress').trim(),
    allStepsVisible: document.querySelectorAll('#about .story-step.is-reading').length,
  }));
  assert.equal(reducedState.reduced, true, 'Reduced motion mode should be detected');
  assert.equal(reducedState.headerOpacity, '1', 'Reduced motion must keep content visible');
  assert.equal(reducedState.timelineProgress, '100%', 'Reduced motion should show the complete timeline');
  assert.equal(reducedState.allStepsVisible, 6, 'Reduced motion should keep every timeline node readable');
  await reduced.context.close();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto('http://127.0.0.1:4173/#about');
  await mobile.locator('#about').waitFor({ state: 'visible' });
  const mobileState = await mobile.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    verticalTimeline: getComputedStyle(document.querySelector('#about .story-timeline')).position,
  }));
  assert.ok(mobileState.overflow <= 1, `About motion introduced horizontal overflow: ${mobileState.overflow}px`);
  assert.equal(mobileState.verticalTimeline, 'relative', 'Mobile timeline should remain vertical');

  await browser.close();
  console.log('About motion checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
