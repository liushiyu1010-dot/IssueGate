const {chromium} = require('playwright');
const assert = require('node:assert/strict');

const headers = [
  {route: 'demo', selector: '#workspace-mode-label', english: 'ISSUE WORKSPACE', title: '在线分析'},
  {route: 'pricing', selector: '#pricing .page-kicker', english: 'PRICING & USAGE', title: '计费规则'},
  {route: 'architecture', selector: '#architecture .page-kicker', english: 'SYSTEM ARCHITECTURE', title: '系统架构'},
  {route: 'about', selector: '#about .page-kicker', english: 'ABOUT ISSUEGATE', title: '项目介绍'},
];

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
    const styles = [];

    for (const header of headers) {
      await page.goto(`http://127.0.0.1:4173/#${header.route}`);
      const kicker = page.locator(header.selector);
      assert.equal(await kicker.count(), 1, `${header.route} must have one page kicker`);
      assert.ok(await kicker.evaluate(element => element.classList.contains('page-kicker')), `${header.route} must use the shared page-kicker component`);

      const english = kicker.locator(':scope > .page-kicker-en');
      const divider = kicker.locator(':scope > .page-kicker-divider');
      const title = kicker.locator(':scope > .page-kicker-title');
      assert.equal(await english.count(), 1, `${header.route} must show its English label first`);
      assert.equal(await divider.count(), 1, `${header.route} must use the shared horizontal divider`);
      assert.equal(await title.count(), 1, `${header.route} must show its Chinese page label last`);
      assert.equal((await english.innerText()).trim(), header.english);
      assert.equal((await title.innerText()).trim(), header.title);
      if (header.route === 'architecture') {
        assert.equal(await page.locator('#architecture .arch-reference-poster').getAttribute('src'), 'assets/system-framework-reference-page-kicker.png', 'the visible architecture artwork must use the unified page kicker');
      }

      styles.push(await kicker.evaluate(element => {
        const english = getComputedStyle(element.querySelector('.page-kicker-en'));
        const divider = getComputedStyle(element.querySelector('.page-kicker-divider'));
        const title = getComputedStyle(element.querySelector('.page-kicker-title'));
        const kicker = getComputedStyle(element);
        return {
          gap: kicker.gap,
          marginBottom: kicker.marginBottom,
          englishFontSize: english.fontSize,
          englishLetterSpacing: english.letterSpacing,
          dividerWidth: divider.width,
          titleFontSize: title.fontSize,
          titleLetterSpacing: title.letterSpacing,
        };
      }));

      if (header.route === 'demo') {
        await page.locator('.mode-btn[data-mode="replay"]').click();
        assert.equal((await title.innerText()).trim(), '示例回放', 'switching analysis mode must preserve the English kicker');
        assert.equal((await english.innerText()).trim(), header.english);
        await page.locator('.mode-btn[data-mode="live"]').click();
      }
    }

    for (const style of styles.slice(1)) {
      assert.deepEqual(style, styles[0], 'all four page kickers must use the same typography, divider, and spacing');
    }
    await page.setViewportSize({width: 390, height: 844});
    for (const header of headers) {
      await page.goto(`http://127.0.0.1:4173/#${header.route}`);
      const box = await page.locator(header.selector).boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 390, `${header.route} kicker must fit on a mobile viewport`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
