const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appPath = process.env.ISSUEGATE_SEMANTIC_APP ||
  path.resolve(__dirname, '../semantic-release/portfolio/app.js');
const source = fs.readFileSync(appPath, 'utf8');
const helperStart = source.indexOf('  let embeddingPreparePending=');
const refreshStart = source.indexOf('  async function refreshBackend(');
const refreshEnd = source.indexOf("  $('refresh-backend').addEventListener", refreshStart);
assert.ok(refreshStart >= 0 && refreshEnd > refreshStart, 'Backend refresh must be present');
const refreshSource = source.slice(helperStart >= 0 ? helperStart : refreshStart, refreshEnd);
const semanticReady = '\u8bed\u4e49\u68c0\u7d22\u5df2\u542f\u7528';
const keywordSearch = /\u5173\u952e\u8bcd\u68c0\u7d22/;

function createRefreshHarness(embedding, options = {}) {
  let fixture = embedding;
  const nodes = new Map();
  const clearedIntervals = [];
  const getNode = id => {
    if (!nodes.has(id)) nodes.set(id, {
      textContent: '', className: '', innerHTML: '', value: '', dataset: {},
      hidden: id === 'embedding-prepare', disabled: false,
      querySelector() { return null; },
      addEventListener(type, handler) { this[`on${type}`] = handler; }
    });
    return nodes.get(id);
  };
  const context = vm.createContext({
    API: 'http://backend.test', connected: null, healthId: 0,
    healthRefresh: null, healthRefreshForced: false, embeddingTimer: 123,
    busy: false, result: null, attempted: false, mode: 'replay', catalog: null,
    $: getNode, AbortSignal, esc: String,
    setReferenceBackendStatus() {}, updateModelDetails() {}, updateControls() {},
    updateBackendConnection(health) { context.connected = health?.status === 'ok'; },
    clearInterval(id) { clearedIntervals.push(id); },
    async fetch(url, request = {}) {
      if (url.endsWith('/api/embedding/prepare')) {
        context.prepareRequest = { url, method: request.method };
        if (options.prepareResponse) return options.prepareResponse;
        return { ok: true, status: 200, json: async () => ({ provider: 'bge-m3', status: 'loading' }) };
      }
      if (url.endsWith('/api/health')) {
        if (options.offline) throw Error('offline');
        return { ok: true, json: async () => ({
          status: 'ok', service: 'IssueGate', llm_enabled: false,
          embedding_status: options.healthStatus || fixture?.status || 'disabled'
        }) };
      }
      if (url.endsWith('/api/models')) return { ok: true, json: async () => ({ models: [], llm_enabled: false }) };
      if (url.endsWith('/api/embedding-status')) {
        if (fixture === null) throw Error('status unavailable');
        return { ok: true, json: async () => fixture };
      }
      throw Error(`Unexpected URL: ${url}`);
    }
  });
  vm.runInContext(refreshSource, context, { filename: appPath });
  return {
    async refresh(next = fixture) { fixture = next; await context.refreshBackend(); },
    async prepare() { await context.prepareEmbedding(); },
    get text() { return getNode('embedding-status').textContent; },
    get prepareButton() { return getNode('embedding-prepare'); },
    get prepareRequest() { return context.prepareRequest; },
    clearedIntervals
  };
}

test('lexical hash ready never claims semantic search is enabled', async () => {
  const harness = createRefreshHarness({ provider: 'hash-lexical', status: 'ready', ready: true });
  await harness.refresh();
  assert.notEqual(harness.text, semanticReady);
  assert.match(harness.text, keywordSearch);
});

test('semantic readiness requires the real BGE provider and both readiness fields', async () => {
  const cases = [
    [{ provider: 'bge-m3', status: 'ready', ready: true }, true],
    [{ provider: 'bge-m3', status: 'ready', ready: false }, false],
    [{ provider: 'bge-m3', status: 'ready', ready: 'true' }, false],
    [{ provider: 'bge-m3', status: 'loading', ready: true }, false],
    [{ provider: 'other', status: 'ready', ready: true }, false],
    [{ status: 'ready', ready: true }, false],
    [null, false]
  ];
  for (const [embedding, expected] of cases) {
    const harness = createRefreshHarness(embedding, { healthStatus: 'ready' });
    await harness.refresh();
    assert.equal(harness.text === semanticReady, expected, JSON.stringify(embedding));
  }
});

test('download progress uses backend bytes and reports unknown totals honestly', async () => {
  const harness = createRefreshHarness({
    provider: 'bge-m3', status: 'downloading', ready: false,
    downloaded_bytes: 64 * 1024 ** 2, total_bytes: 256 * 1024 ** 2
  }, { healthStatus: 'ready' });
  await harness.refresh();
  assert.match(harness.text, /64\.0\s*\/\s*256\.0 MiB/);
  assert.match(harness.text, /25%/);
  assert.match(harness.text, keywordSearch);
  await harness.refresh({ provider: 'bge-m3', status: 'downloading', ready: false,
    downloaded_bytes: 64 * 1024 ** 2, total_bytes: null });
  assert.match(harness.text, /64\.0 MiB/);
  assert.doesNotMatch(harness.text, /\d+%/);
  await harness.refresh({ provider: 'bge-m3', status: 'downloading', ready: false,
    downloaded_bytes: 0, total_bytes: 256 * 1024 ** 2 });
  assert.match(harness.text, /0\.0\s*\/\s*256\.0 MiB/);
  assert.match(harness.text, /0%/);
});

test('invalid byte counters never produce invented progress', async () => {
  for (const downloaded_bytes of [NaN, Infinity, -1, '100']) {
    const harness = createRefreshHarness({ provider: 'bge-m3', status: 'loading', ready: false,
      downloaded_bytes, total_bytes: 200 });
    await harness.refresh();
    assert.doesNotMatch(harness.text, /NaN|Infinity|MiB|\d+%/);
  }
});

test('backend errors are shown as a short readable summary', async () => {
  const harness = createRefreshHarness({ provider: 'bge-m3', status: 'failed', ready: false,
    error: 'Download failed:\n  connection timed out <retry>' });
  await harness.refresh();
  assert.match(harness.text, /Download failed: connection timed out <retry>/);
  assert.doesNotMatch(harness.text, /\n/);
  assert.match(harness.text, keywordSearch);
  await harness.refresh({ provider: 'bge-m3', status: 'failed', ready: false, error: 'x'.repeat(500) });
  assert.ok(harness.text.length < 200, 'Long backend errors must remain a summary');
});

test('ready and failed states keep polling so later retry transitions update the page', async () => {
  const harness = createRefreshHarness({ provider: 'bge-m3', status: 'ready', ready: true });
  await harness.refresh();
  assert.equal(harness.text, semanticReady);
  await harness.refresh({ provider: 'bge-m3', status: 'failed', ready: false, error: 'offline model' });
  assert.match(harness.text, /offline model/);
  await harness.refresh({ provider: 'bge-m3', status: 'loading', ready: false });
  assert.match(harness.text, keywordSearch);
  await harness.refresh({ provider: 'bge-m3', status: 'ready', ready: true });
  assert.equal(harness.text, semanticReady);
  assert.deepEqual(harness.clearedIntervals, []);
});

test('a disconnected backend cannot display stale semantic readiness', async () => {
  const harness = createRefreshHarness({ provider: 'bge-m3', status: 'ready', ready: true }, { offline: true });
  await harness.refresh();
  assert.notEqual(harness.text, semanticReady);
  assert.match(harness.text, /\u672a\u8fde\u63a5/);
});

test('prepare control is available for BGE readiness and retry, not lexical fallback', async () => {
  const harness = createRefreshHarness({ provider: 'bge-m3', status: 'failed', ready: false,
    can_prepare: true, status_details: { error: 'Weights are unavailable' } });
  await harness.refresh();
  assert.equal(harness.prepareButton.hidden, false);
  assert.equal(harness.prepareButton.disabled, false);
  assert.equal(harness.prepareButton.textContent, '重试语义模型');
  assert.match(harness.text, /Weights are unavailable/);
  await harness.refresh({ provider: 'bge-m3', status: 'loading', ready: false, can_prepare: false });
  assert.equal(harness.prepareButton.hidden, false);
  assert.equal(harness.prepareButton.disabled, true);
  await harness.refresh({ provider: 'bge-m3', status: 'ready', ready: true, can_prepare: false });
  assert.equal(harness.prepareButton.hidden, true);
  await harness.refresh({ provider: 'hash-lexical', status: 'ready', ready: true });
  assert.equal(harness.prepareButton.hidden, true);
});

test('prepare and retry POST to the real endpoint and show production rejection details', async () => {
  const harness = createRefreshHarness({ provider: 'bge-m3', status: 'failed', ready: false, can_prepare: true }, {
    prepareResponse: { ok: false, status: 403, json: async () => ({ detail: 'Semantic preparation is unavailable in production' }) }
  });
  await harness.refresh();
  await harness.prepare();
  assert.deepEqual(harness.prepareRequest, { url: 'http://backend.test/api/embedding/prepare', method: 'POST' });
  assert.match(harness.text, /Semantic preparation is unavailable in production/);
  assert.equal(harness.prepareButton.disabled, false);
});
