const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [width, height, tablet] of [[1440, 1000, false], [1024, 768, true], [901, 768, true]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto('http://127.0.0.1:4173/#architecture');
      await page.locator('#architecture').waitFor({ state: 'visible' });
      await page.locator('.agent-step:nth-child(1)').hover();

      const state = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const root = document.querySelector('.arch-canvas');
        const board = rect('.arch-board');
        const poster = rect('.arch-reference-poster');
        const canvas = rect('.arch-canvas');
        const wire = root.querySelector('.arch-wire:not(.arch-wire-evidence):not(.arch-wire-branch) path:nth-child(2)');
        const focusable = [...root.querySelectorAll('[data-arch-node]')].map(node => ({
          name: node.dataset.archNode || node.className,
          width: node.getBoundingClientRect().width,
          height: node.getBoundingClientRect().height,
        }));
        const style = getComputedStyle(document.querySelector('.arch-board'));
        return {
          focus: root.dataset.focus,
          overflow: document.documentElement.scrollWidth - innerWidth,
          board,
          poster,
          canvas,
          pointerEvents: style.pointerEvents,
          opacity: style.opacity,
          clip: style.clip,
          clipPath: style.clipPath,
          coreAnimation: getComputedStyle(wire).animationName,
          coreDash: getComputedStyle(wire).strokeDasharray,
          focusable,
        };
      });

      assert.equal(state.focus, 'agent');
      assert.equal(state.overflow, 0);
      assert.ok(state.poster.width > 0 && state.poster.height > 0, 'Desktop reference poster must render');
      assert.ok(Math.abs(state.board.width - state.poster.width) < 0.5, `Semantic board width must match poster: ${state.board.width} vs ${state.poster.width}`);
      assert.ok(Math.abs(state.board.height - state.poster.height) < 0.5, `Semantic board height must match poster: ${state.board.height} vs ${state.poster.height}`);
      assert.ok(Math.abs(state.board.x - state.poster.x) < 0.5, 'Semantic board must share the poster horizontal origin');
      assert.equal(state.pointerEvents, 'auto');
      assert.equal(state.opacity, '0');
      assert.equal(state.clip, 'auto');
      assert.equal(state.clipPath, 'none');
      assert.equal(state.coreAnimation, 'none');
      assert.equal(state.coreDash, 'none');
      assert.ok(state.canvas.width > 0 && state.canvas.height > 0, 'Transparent semantic canvas must retain measurable geometry');
      assert.ok(state.focusable.every(node => node.width > 0 && node.height > 0), `Architecture nodes must retain real hit areas: ${JSON.stringify(state.focusable)}`);
      await page.close();
    }

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto('http://127.0.0.1:4173/#architecture');
    await mobile.locator('#architecture').waitFor({ state: 'visible' });
    await mobile.locator('.agent-step:nth-child(1)').hover();
    const mobileState = await mobile.evaluate(() => {
      const track = document.querySelector('.arch-agent-track');
      const steps = [...track.querySelectorAll('.agent-step')].map(element => element.getBoundingClientRect());
      const connector = getComputedStyle(track.querySelector('.agent-step'), '::after');
      const canvas = document.querySelector('.arch-canvas').getBoundingClientRect();
      const coding = document.querySelector('.arch-coding').getBoundingClientRect();
      const footnote = document.querySelector('.arch-canvas-footnote').getBoundingClientRect();
      return {
        focus: document.querySelector('.arch-canvas').dataset.focus,
        overflow: document.documentElement.scrollWidth - innerWidth,
        connectors: getComputedStyle(document.querySelector('.arch-connectors')).display,
        gate: document.querySelector('.arch-gate').getBoundingClientRect().width,
        stepGaps: steps.slice(1).map((step, index) => step.top - steps[index].bottom),
        connectorHeight: connector.height,
        connectorBottom: connector.bottom,
        assessmentPortDisplay: getComputedStyle(document.querySelector('.arch-assessment'), '::after').display,
        canvasClearance: canvas.bottom - coding.bottom,
        footnoteClearance: footnote.top - coding.bottom,
      };
    });
    assert.equal(mobileState.focus, 'agent');
    assert.equal(mobileState.overflow, 0);
    assert.equal(mobileState.connectors, 'none');
    assert.equal(mobileState.gate, 136);
    assert.ok(mobileState.stepGaps.every(gap => gap >= 14), `Mobile agent cards touch: ${JSON.stringify(mobileState.stepGaps)}`);
    assert.equal(mobileState.connectorHeight, '11px');
    assert.equal(mobileState.connectorBottom, '-13px');
    assert.equal(mobileState.assessmentPortDisplay, 'none', 'Mobile layout should not show the desktop connector port without the SVG route');
    assert.ok(mobileState.canvasClearance >= 0, `Coding card extends beyond its canvas: ${mobileState.canvasClearance}px`);
    assert.ok(mobileState.footnoteClearance >= 24, `Footnote is too close to Coding card: ${mobileState.footnoteClearance}px`);
    await mobile.close();

    const reduced = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await reduced.emulateMedia({ reducedMotion: 'reduce' });
    await reduced.goto('http://127.0.0.1:4173/#architecture');
    await reduced.locator('.agent-step:nth-child(1)').hover();
    const reducedAnimation = await reduced.locator('.arch-wire:not(.arch-wire-evidence):not(.arch-wire-branch) path:nth-child(2)').evaluate(element => getComputedStyle(element).animationName);
    assert.equal(reducedAnimation, 'none');
    await reduced.close();
  } finally {
    await browser.close();
  }
  console.log('Architecture focus visual checks passed.');
})().catch(error => { console.error(error); process.exit(1); });
