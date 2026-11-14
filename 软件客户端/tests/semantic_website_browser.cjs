const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const clientRoot = path.resolve(__dirname, '..');
const output = path.join(clientRoot, '.tmp-tests', 'semantic-website');
fs.mkdirSync(output, { recursive: true });
process.env.TEMP = output;
process.env.TMP = output;
const { chromium } = require('playwright');
const appPath = path.join(clientRoot, 'semantic-release', 'portfolio', 'app.js');
const app = fs.readFileSync(appPath, 'utf8');
const index = fs.readFileSync(path.join(clientRoot, 'semantic-release', 'portfolio', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(clientRoot, 'semantic-release', 'portfolio', 'demo-reference.css'), 'utf8');
const readyLabel = '\u8bed\u4e49\u68c0\u7d22\u5df2\u542f\u7528';
const fixtureStates = [
  { name: 'ready', status: { provider: 'bge-m3', status: 'ready', ready: true }, text: readyLabel },
  { name: 'downloading', status: { provider: 'bge-m3', status: 'downloading', ready: false,
    downloaded_bytes: 64 * 1024 ** 2, total_bytes: 256 * 1024 ** 2 }, text: '25%' },
  { name: 'failed', status: { provider: 'bge-m3', status: 'failed', ready: false,
    error: 'Connection timed out while fetching BAAI/bge-m3 weights; please retry when the network is available.' }, text: 'Connection timed out' }
];

(async () => {
  const context = await chromium.launchPersistentContext(path.join(output, 'edge-profile'), {
    channel: 'msedge', headless: true, viewport: { width: 1920, height: 1080 },
    downloadsPath: output,
    args: [`--disk-cache-dir=${path.join(output, 'edge-cache')}`,
      `--crash-dumps-dir=${path.join(output, 'edge-crashes')}`]
  });
  try {
    let embedding = fixtureStates[0].status;
    let prepareCalls = 0;
    await context.route(url => url.pathname === '/' || url.pathname === '/index.html', route => route.fulfill({
      status: 200, contentType: 'text/html; charset=utf-8', body: index
    }));
    await context.route(url => url.pathname === '/app.js', route => route.fulfill({
      status: 200, contentType: 'text/javascript; charset=utf-8', body: app
    }));
    await context.route(url => url.pathname === '/demo-reference.css', route => route.fulfill({
      status: 200, contentType: 'text/css; charset=utf-8', body: css
    }));
    await context.route('**/api/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/api/embedding/prepare') {
        prepareCalls += 1;
        return route.fulfill({ status: 403, contentType: 'application/json',
          body: JSON.stringify({ detail: 'Semantic preparation is unavailable in production' }) });
      }
      const response = pathname === '/api/health'
        ? { status: 'ok', service: 'IssueGate', llm_enabled: false, embedding_status: 'ready' }
        : pathname === '/api/embedding-status' ? embedding
          : { models: [], llm_enabled: false };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
    });
    const page = context.pages()[0] || await context.newPage();
    const results = [];
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      for (const fixture of fixtureStates) {
        embedding = fixture.status;
        await page.goto('http://127.0.0.1:4173/#demo', { waitUntil: 'networkidle' });
        await page.waitForFunction(expected => document.getElementById('embedding-status')?.textContent.includes(expected), fixture.text);
        const geometry = await page.evaluate(() => {
          const node = document.getElementById('embedding-status');
          const heading = document.querySelector('.analysis-pane-heading h2');
          const runtime = node.closest('.runtime');
          const pane = node.closest('.demo-analysis-pane');
          const box = element => {
            const rect = element.getBoundingClientRect();
            return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width };
          };
          return { status: box(node), heading: box(heading), runtime: box(runtime), pane: box(pane),
            visible: getComputedStyle(node).visibility !== 'hidden',
            prepare: { hidden: document.getElementById('embedding-prepare').hidden,
              disabled: document.getElementById('embedding-prepare').disabled },
            pageWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth };
        });
        results.push({ viewport, state: fixture.name, geometry });
        await page.screenshot({ path: path.join(output, `synthetic-${viewport.width}-${fixture.name}.png`), fullPage: false });
        assert.ok(geometry.visible, 'Semantic status must be visible');
        assert.ok(geometry.status.left >= geometry.pane.left - 1 && geometry.status.right <= geometry.pane.right + 1,
          `${viewport.width} ${fixture.name}: status text escaped the analysis pane`);
        assert.equal(geometry.prepare.hidden, fixture.name === 'ready', 'Only BGE non-ready states expose preparation');
        assert.equal(geometry.prepare.disabled, fixture.name === 'downloading', 'Downloads cannot be restarted mid-flight');
        assert.ok(geometry.heading.bottom <= geometry.runtime.top || geometry.heading.right <= geometry.runtime.left,
          `${viewport.width} ${fixture.name}: status overlapped the heading`);
        assert.ok(geometry.pageWidth <= geometry.viewportWidth + 1,
          `${viewport.width} ${fixture.name}: status introduced horizontal overflow`);
        if (fixture.name === 'failed') {
          await page.locator('#embedding-prepare').click();
          await page.waitForFunction(() => document.getElementById('embedding-status')?.textContent.includes('Semantic preparation is unavailable in production'));
          const rejected = await page.evaluate(() => {
            const status = document.getElementById('embedding-status').getBoundingClientRect();
            const pane = document.querySelector('.demo-analysis-pane').getBoundingClientRect();
            return { left: status.left, right: status.right, paneLeft: pane.left, paneRight: pane.right };
          });
          assert.ok(rejected.left >= rejected.paneLeft - 1 && rejected.right <= rejected.paneRight + 1,
            `${viewport.width}: rejected preparation detail escaped the analysis pane`);
          await page.screenshot({ path: path.join(output, `synthetic-${viewport.width}-prepare-rejected.png`), fullPage: false });
          assert.ok(prepareCalls >= 1, 'Prepare and retry must call the backend endpoint');
        }
      }
    }
    fs.writeFileSync(path.join(output, 'geometry.json'), JSON.stringify(results, null, 2));
    console.log('6 synthetic browser states passed; screenshots and geometry are under the client directory.');
  } finally {
    await context.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
