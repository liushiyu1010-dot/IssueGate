const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const clientRoot = path.resolve(__dirname, '..');
const portfolioDir = path.resolve(process.env.ISSUEGATE_PORTFOLIO_DIR ||
  path.join(clientRoot, 'website-release', '2026-10-21', 'portfolio'));
const filename = 'IssueGate-Desktop-v1.0.0-windows-x64.exe';
const releaseUrl = `/downloads/${filename}`;
const script = fs.readFileSync(path.join(portfolioDir, 'download.js'), 'utf8');
const downloadLabel = '\u4e0b\u8f7d Windows \u5ba2\u6237\u7aef';
const syntheticConfig = {
  filename,
  url: releaseUrl,
  mimeType: 'application/octet-stream',
  sizeBytes: 123456,
  sha256: 'a'.repeat(64),
  status: 'verified'
};

function runDownloadScript(config) {
  const anchors = Array.from({ length: 3 }, () => ({
    attributes: new Map([
      ['href', 'https://stale.invalid/old.zip'],
      ['download', 'old.zip'],
      ['aria-disabled', 'false']
    ]),
    setAttribute(name, value) { this.attributes.set(name, String(value)); },
    removeAttribute(name) { this.attributes.delete(name); },
    getAttribute(name) { return this.attributes.get(name) ?? null; }
  }));
  const downloadRoot = {
    querySelectorAll() { return []; },
    querySelector() { return null; },
    contains() { return true; }
  };
  vm.runInNewContext(script, {
    document: {
      getElementById(id) { return id === 'download' ? downloadRoot : null; },
      querySelectorAll(selector) { return selector === '[data-download-action]' ? anchors : []; },
      addEventListener() {}
    },
    window: {
      ISSUEGATE_DOWNLOAD_RELEASE: config,
      location: {
        href: 'https://issuegate.example/#download',
        origin: 'https://issuegate.example',
        protocol: 'https:'
      }
    },
    URL
  });
  return anchors;
}

function assertActive(anchors, config) {
  assert.equal(anchors.length, 3);
  for (const anchor of anchors) {
    assert.equal(anchor.getAttribute('href'), config.url);
    assert.equal(anchor.getAttribute('download'), config.filename);
    assert.equal(anchor.getAttribute('aria-disabled'), 'false');
    assert.equal(anchor.getAttribute('tabindex'), null);
  }
}

function assertInert(config, label) {
  for (const anchor of runDownloadScript(config)) {
    assert.equal(anchor.getAttribute('href'), null, `${label}: href`);
    assert.equal(anchor.getAttribute('download'), null, `${label}: download`);
    assert.equal(anchor.getAttribute('aria-disabled'), 'true', `${label}: aria-disabled`);
    assert.equal(anchor.getAttribute('tabindex'), '-1', `${label}: tabindex`);
  }
}

test('download gate activates all entries for a verified same-origin EXE', () => {
  assertActive(runDownloadScript(syntheticConfig), syntheticConfig);
});

test('download gate rejects missing, unsafe, ZIP and unverified metadata', () => {
  assertInert(undefined, 'missing config');
  assertInert({}, 'empty config');
  const invalidOverrides = [
    { status: 'unverified' },
    { status: null },
    { mimeType: 'application/zip' },
    { mimeType: 'application/x-msdownload' },
    { filename: 'source.zip', url: '/downloads/source.zip', mimeType: 'application/zip' },
    { filename: '../client.exe' },
    { filename: 'client.exe\n' },
    { filename: 'client.EXE', url: releaseUrl },
    { url: `https://other.example/downloads/${filename}` },
    { url: `https://issuegate.example${releaseUrl}` },
    { url: `//other.example/downloads/${filename}` },
    { url: `http://issuegate.example${releaseUrl}` },
    { url: `/downloads/${filename}?source=site` },
    { url: `/downloads/${filename}#file` },
    { url: '/downloads/other.exe' },
    { url: `/downloads/nested/${filename}` },
    { url: `/downloads/../downloads/${filename}` },
    { url: `/downloads/%2e%2e/downloads/${filename}` },
    { url: `/downloads/./${filename}` },
    { url: `/downloads/\\${filename}` },
    { url: `${releaseUrl}\n` },
    { url: '/downloads/%49ssueGate-Desktop-v1.0.0-windows-x64.exe' },
    { sizeBytes: null },
    { sizeBytes: '123456' },
    { sizeBytes: 0 },
    { sizeBytes: -1 },
    { sizeBytes: 1.5 },
    { sizeBytes: Infinity },
    { sizeBytes: NaN },
    { sizeBytes: Number.MAX_SAFE_INTEGER + 1 },
    { sha256: null },
    { sha256: 'a'.repeat(63) },
    { sha256: 'a'.repeat(65) },
    { sha256: 'g'.repeat(64) },
    { sha256: `${'a'.repeat(64)}\n` }
  ];
  for (const overrides of invalidOverrides) {
    assertInert({ ...syntheticConfig, ...overrides }, JSON.stringify(overrides));
  }
});

test('Windows actions retain three direct entries and concise runtime requirements', () => {
  const page = fs.readFileSync(path.join(portfolioDir, 'index.html'), 'utf8');
  const entries = [...page.matchAll(/<a\b[^>]*data-download-action[^>]*>([\s\S]*?)<\/a>/g)];
  assert.equal(entries.length, 3, 'header, hero and release card must remain direct download entries');
  for (const entry of entries) {
    assert.equal(entry[1].trim(), downloadLabel);
    assert.doesNotMatch(entry[0], /\bhref\s*=|\bdownload\s*=/, 'entries must start inert');
    assert.match(entry[0], /aria-disabled="true"/);
  }
  const downloadPage = page.slice(page.indexOf('id="download"'), page.indexOf('</main>', page.indexOf('id="download"')));
  assert.match(downloadPage, /Windows 10\/11 64\u4f4d/);
  assert.match(downloadPage, /EXE \u76f4\u63a5\u8fd0\u884c/);
  assert.match(downloadPage, /\u65e0\u9700 Python/);
  assert.match(downloadPage, /\u81ea\u5907\u6a21\u578b (?:API )?Key/);
  assert.match(downloadPage, /WebView2 Runtime/);
  assert.doesNotMatch(downloadPage, /\u4e0b\u8f7d\u5ba2\u6237\u7aef\u6e90\u7801|\u9700\u81ea\u884c\u6784\u5efa/);
  assert.doesNotMatch(script, /\bfetch\s*\(|URL\.createObjectURL|Blob\s*\(/,
    'downloads must continue to use native same-origin anchors');
});

test('published release metadata matches the verified Windows executable', () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(portfolioDir, 'download-release.js'), 'utf8'), context);
  const release = context.window.ISSUEGATE_DOWNLOAD_RELEASE;
  assert.equal(release.filename, filename);
  assert.equal(release.url, releaseUrl);
  assert.equal(release.mimeType, 'application/octet-stream');
  assert.equal(release.status, 'verified');
  assert.equal(release.platform, 'Windows');
  assert.equal(release.architecture, 'x64');
  assert.equal(release.version, '1.0.0');
  assert.ok(release.systemRequirements.some(value => /WebView2 Runtime/.test(value)));
  const executablePath = path.join(portfolioDir, 'downloads', filename);
  const bytes = fs.readFileSync(executablePath);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  assert.equal(release.sizeBytes, bytes.length);
  assert.equal(release.sha256, sha256);
  assert.equal(bytes.toString('ascii', 0, 2), 'MZ', 'download must have a Windows executable header');
  assert.ok(bytes.length >= 64);
  const peOffset = bytes.readUInt32LE(0x3c);
  assert.ok(peOffset >= 64 && peOffset + 6 <= bytes.length, 'executable must contain its PE header');
  assert.equal(bytes.toString('hex', peOffset, peOffset + 4), '50450000');
  assert.equal(bytes.readUInt16LE(peOffset + 4), 0x8664, 'published executable must target Windows x64');
  const sidecarPath = path.join(clientRoot, 'updated-release', '2026-10-21', filename.replace(/\.exe$/, '.json'));
  const sidecar = JSON.parse(fs.readFileSync(sidecarPath, 'utf8'));
  assert.equal(sidecar.filename, filename);
  assert.equal(sidecar.size_bytes, bytes.length);
  assert.equal(sidecar.sha256, sha256);
  assertActive(runDownloadScript(release), release);
});
