const assert = require('node:assert/strict');
const {chromium} = require('playwright');
(async () => {
  const browser = await chromium.launch({headless:true, channel:'msedge'});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:900}});
    const errors=[]; page.on('pageerror', e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:8017/');
    await page.locator('#demoBtn').click();
    await page.locator('[data-review-id]').first().waitFor();
    await page.locator('.review-reason textarea').first().fill('人工复核：不同触发条件');
    await page.locator('[data-decision="rejected_duplicate"]').first().click();
    await page.getByText('已人工确认非重复', {exact:true}).waitFor();
    await page.reload();
    await page.getByText('已人工确认非重复', {exact:true}).waitFor();
    await page.locator('[data-decision="confirmed_duplicate"]').first().click();
    await page.getByText('已人工确认重复', {exact:true}).waitFor();
    assert.equal(await page.locator('#routeBadge').textContent(), '关联问题复核');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({path:'artifacts/v4-human-review-mobile.png', fullPage:true});
    assert.deepEqual(errors, []);
    console.log('PASS: reject, persist/reload, correct to confirmed, mobile overflow, no page errors');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
