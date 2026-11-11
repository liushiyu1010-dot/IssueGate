const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const base = process.env.ISSUEGATE_UI_BASE || 'http://127.0.0.1:4173';
const modelCatalog = {
  models: [
    { id: 'deepseek-flash', name: 'DeepSeek Flash', description: 'Regression fixture', recommended: true },
    { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', description: 'Regression fixture' },
  ],
  default_model: 'deepseek-flash',
  source: 'verified',
  llm_enabled: true,
};

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pendingRoutes = [];
  const waiters = [];

  await page.route('**/api/health', route => route.fulfill({ json: { status: 'ok' } }));
  await page.route('**/api/models', route => route.fulfill({ json: modelCatalog }));
  await page.route('**/api/analyze', route => {
    const waiter = waiters.shift();
    if (waiter) waiter(route);
    else pendingRoutes.push(route);
  });

  const nextAnalyzeRequest = () => new Promise(resolve => {
    const route = pendingRoutes.shift();
    if (route) resolve(route);
    else waiters.push(resolve);
  });

  const submitAndRespond = async (status, payload) => {
    const request = nextAnalyzeRequest();
    await page.locator('#analyze-btn').click();
    const route = await request;
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(payload) });
  };

  try {
    await page.goto(`${base}/#demo`);
    await page.waitForFunction(() => !document.getElementById('model-select').disabled);
    const dialog = page.locator('#issue-validation-dialog');

    for (const invalidUrl of [
      'https://github.com/langchain-ai/langgraph/pull/8785',
      'not a GitHub Issue link',
    ]) {
      await page.locator('#url-input').fill(invalidUrl);
      await page.locator('#analyze-btn').click();
      await dialog.waitFor({ state: 'visible', timeout: 2500 });
      assert.match(await dialog.locator('#issue-validation-dialog-message').textContent(), /Issue 链接格式不正确/);
      assert.equal(await page.locator('#analysis-status.error').isVisible(), false, 'Format errors should not remain as an inline failure alert');
      await dialog.locator('#issue-validation-dialog-confirm').click();
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.activeElement.id === 'url-input');
    }

    await page.locator('#url-input').fill('https://github.com/langchain-ai/langgraph/issues/8785');
    await submitAndRespond(422, { error: '这个链接对应的是 Pull Request，不是 Issue。请粘贴真正的 GitHub Issue 链接。' });
    await dialog.waitFor({ state: 'visible', timeout: 2500 });
    assert.equal(await dialog.locator('#issue-validation-dialog-title').textContent(), '请求未通过校验');
    assert.match(await dialog.locator('#issue-validation-dialog-message').textContent(), /Pull Request.*不是 Issue/);
    assert.equal(await page.locator('#analysis-status.error').isVisible(), false, 'Pull request errors should be shown in the dialog only');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'issue-validation-dialog-confirm');
    const desktopBox = await dialog.boundingBox();
    assert.ok(desktopBox.width >= 300 && desktopBox.width <= 480, `Expected a compact dialog, got ${desktopBox.width}px`);
    assert.ok(Math.abs(desktopBox.x + desktopBox.width / 2 - 640) < 1, 'Dialog should be centered horizontally');
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), true, 'The user must confirm the validation message explicitly');
    await dialog.locator('#issue-validation-dialog-confirm').click();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement.id === 'url-input');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'url-input', 'Focus should return to the issue field after confirmation');

    await page.setViewportSize({ width: 390, height: 844 });
    await submitAndRespond(404, { error: 'GitHub 没有找到这个公开 Issue。请检查仓库地址和编号。' });
    await dialog.waitFor({ state: 'visible', timeout: 2500 });
    assert.match(await dialog.locator('#issue-validation-dialog-message').textContent(), /没有找到这个公开 Issue/);
    assert.equal(await page.locator('#analysis-status.error').isVisible(), false, 'Missing issues should be shown in the dialog only');
    const mobileBox = await dialog.boundingBox();
    assert.ok(mobileBox.width <= 358 && mobileBox.x >= 16, 'Dialog should fit inside a mobile viewport with safe side insets');
    assert.ok(Math.abs(mobileBox.x + mobileBox.width / 2 - 195) < 1, 'Dialog should stay centered on mobile');
    await dialog.locator('#issue-validation-dialog-confirm').click();
    await dialog.waitFor({ state: 'hidden' });

    await submitAndRespond(502, { error: '分析服务暂不可用' });
    await page.waitForFunction(() => document.getElementById('analysis-status').textContent.includes('分析失败'));
    assert.equal(await dialog.isVisible(), false, 'General service failures should keep using the persistent inline status');
    console.log('PASS: pull-request and missing-issue errors require explicit modal confirmation; modal fits desktop/mobile; generic errors stay inline.');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
