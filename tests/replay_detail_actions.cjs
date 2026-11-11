const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const base = 'http://127.0.0.1:4173';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1163, height: 508 } });
    await page.goto(`${base}/?mode=replay#demo`, { waitUntil: 'domcontentloaded' });
    const actions = page.locator('#replay-evidence-detail .detail-actions');
    await actions.waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => [...document.styleSheets].some(sheet => sheet.href?.includes('replay-actions-v2'))), true,
      'Replay action styles must use a fresh cache version');

    for (const width of [1163, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 508 });
      const controls = await page.evaluate(() => {
        const root = document.querySelector('#replay-evidence-detail .detail-actions');
        return [...root.children].map(action => {
          const box = action.getBoundingClientRect();
          const label = action.querySelector('span').getBoundingClientRect();
          const icon = action.querySelector('svg');
          const iconBox = icon.getBoundingClientRect();
          return {
            width: box.width,
            height: box.height,
            appearance: getComputedStyle(action).appearance,
            labelCenterOffset: Math.abs((label.left + label.width / 2) - (box.left + box.width / 2)),
            labelIconGap: iconBox.left - label.right,
            iconAriaHidden: icon.getAttribute('aria-hidden'),
            iconPosition: getComputedStyle(icon).position,
            iconWidth: iconBox.width,
            iconRight: getComputedStyle(icon).right,
            iconRightInset: box.right - iconBox.right,
          };
        });
      });

      assert.equal(controls.length, 2, 'Evidence actions must contain a source link and an expand button');
      assert.ok(Math.abs(controls[0].width - controls[1].width) < 0.5, `Action widths differ at ${width}px`);
      assert.equal(controls[0].height, 40, `Action height at ${width}px`);
      assert.equal(controls[1].height, 40, `Action height at ${width}px`);
      for (const control of controls) {
        assert.equal(control.appearance, 'none', 'Native anchor/button appearance must be normalized');
        assert.ok(control.labelCenterOffset < 1, 'Action labels must remain centered');
        assert.equal(control.iconPosition, 'absolute', 'Icons must use a stable trailing position');
        assert.equal(control.iconWidth, 16, 'Action icons must share a fixed size');
        assert.ok(control.labelIconGap >= 8, 'Action labels must not collide with their icons');
        assert.equal(control.iconAriaHidden, 'true', 'Decorative icons must stay out of the accessible name');
      }
      assert.equal(controls[0].iconRight, '10px', 'Source icon must use the fixed trailing inset');
      assert.equal(controls[1].iconRight, '10px', 'Expand icon must use the same fixed trailing inset');
      assert.ok(Math.abs(controls[0].iconRightInset - controls[1].iconRightInset) < 0.5, 'Action icons must share the same visual inset');

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, `Evidence action layout overflows at ${width}px`);
    }

    const expand = page.locator('#replay-evidence-detail [data-expand-replay-evidence]');
    await expand.click();
    assert.equal(await expand.getAttribute('aria-expanded'), 'true');
    assert.equal(await expand.locator('span').textContent(), '收起完整内容');
    await page.waitForFunction(() => {
      const transform = getComputedStyle(document.querySelector('#replay-evidence-detail .detail-expand-icon')).transform;
      return transform !== 'none' && Math.abs(new DOMMatrix(transform).a + 1) < 0.01;
    });
    await expand.click();
    assert.equal(await expand.getAttribute('aria-expanded'), 'false');
    assert.equal(await expand.locator('span').textContent(), '展开完整内容');
    await page.waitForFunction(() => {
      const transform = getComputedStyle(document.querySelector('#replay-evidence-detail .detail-expand-icon')).transform;
      return transform === 'none' || Math.abs(new DOMMatrix(transform).a - 1) < 0.01;
    });
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
