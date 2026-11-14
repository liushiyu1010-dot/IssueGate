// Regression check: clicking visual copy must not leave a browser text caret.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
    await page.goto('http://127.0.0.1:4173/#pricing-estimator');
    await page.locator('#pricing h1').click({position: {x: 90, y: 20}});

    const selection = await page.evaluate(() => ({
      staticTextCaret: getComputedStyle(document.querySelector('#pricing h1')).caretColor,
      controlCaret: getComputedStyle(document.querySelector('#pricing-miss-input')).caretColor,
      staticTextSelection: getComputedStyle(document.querySelector('#pricing h1')).userSelect,
      controlSelection: getComputedStyle(document.querySelector('#pricing-miss-input')).userSelect,
      staticTextCursor: getComputedStyle(document.querySelector('#pricing h1')).cursor,
      inputCursor: getComputedStyle(document.querySelector('#pricing-miss-input')).cursor,
      selectCursor: getComputedStyle(document.querySelector('#pricing-period-select')).cursor,
      linkCursor: getComputedStyle(document.querySelector('.nav-links a')).cursor,
      buttonCursor: getComputedStyle(document.querySelector('#pricing-reset')).cursor,
      linkChildCursor: getComputedStyle(document.querySelector('#home .cta .btn.primary .icon-arrow')).cursor,
      disclosureChildCursor: getComputedStyle(document.querySelector('.pricing-manual-estimator>summary span')).cursor,
    }));
    assert.equal(selection.staticTextCaret, 'rgba(0, 0, 0, 0)', 'static page copy must use a transparent caret');
    assert.notEqual(selection.controlCaret, 'rgba(0, 0, 0, 0)', 'form controls must keep a visible editing caret');
    assert.equal(selection.staticTextSelection, 'none', 'static page copy must not be selectable');
    assert.notEqual(selection.controlSelection, 'none', 'form controls must remain text-selectable');
    assert.equal(selection.staticTextCursor, 'default', 'static page copy must use the normal pointer instead of an I-beam');
    assert.equal(selection.inputCursor, 'text', 'editable text inputs must retain the I-beam cursor');
    assert.equal(selection.selectCursor, 'pointer', 'select controls must use the interactive pointer');
    assert.equal(selection.linkCursor, 'pointer', 'links must retain the interactive pointer');
    assert.equal(selection.buttonCursor, 'pointer', 'buttons must retain the interactive pointer');
    assert.equal(selection.linkChildCursor, 'pointer', 'link content must inherit the interactive pointer');
    assert.equal(selection.disclosureChildCursor, 'pointer', 'disclosure content must inherit the interactive pointer');

    for (const selector of ['.pricing-bill-head', '.pricing-bill-tabs span', '.pricing-principles strong', '.pricing-table th', '.pricing-runtime-state']) {
      await page.locator(selector).first().click();
      assert.equal(await page.evaluate(() => getSelection()?.rangeCount || 0), 0, `${selector} must not create a text caret`);
    }

    await page.locator('.pricing-manual-estimator summary').click();
    const input = page.locator('#pricing-miss-input');
    await input.fill('1234');
    assert.equal(await input.inputValue(), '1234', 'pricing controls must remain editable');
    assert.notEqual(await input.evaluate(element => getComputedStyle(element).userSelect), 'none', 'form controls must remain text-selectable');

    const routeTargets = {
      home: ['#home h1', '#home .why-lead'],
      demo: ['#demo h1', '#demo .workspace-head h1'],
      pricing: ['#pricing h1', '#pricing .pricing-bill-head'],
      architecture: ['#architecture h1', '#architecture .arch-board h2'],
      about: ['#about h1', '#about .about-insight-title h2'],
    };
    for (const [route, selectors] of Object.entries(routeTargets)) {
      await page.goto(`http://127.0.0.1:4173/#${route}`);
      for (const selector of selectors) {
        const target = page.locator(selector).first();
        await page.evaluate(() => window.getSelection()?.removeAllRanges());
        const result = await target.evaluate(element => ({
          rangeCount: window.getSelection()?.rangeCount || 0,
          userSelect: getComputedStyle(element).userSelect,
          caretColor: getComputedStyle(element).caretColor,
          cursor: getComputedStyle(element).cursor,
        }));
        assert.equal(result.rangeCount, 0, `${route} ${selector} must not create a text caret`);
        assert.equal(result.userSelect, 'none', `${route} ${selector} must disable selection`);
        assert.equal(result.caretColor, 'rgba(0, 0, 0, 0)', `${route} ${selector} must hide the caret`);
        assert.equal(result.cursor, 'default', `${route} ${selector} must use the normal pointer`);
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
