const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const releaseVersion = '1.2.0';
const releaseFilename = `IssueGate-Desktop-v${releaseVersion}-windows-x64.exe`;
const releaseUrl = `/downloads/${releaseFilename}`;
const executablePath = path.join(root, 'portfolio', 'downloads', releaseFilename);
assert.ok(fs.existsSync(executablePath), `the verified Windows EXE must be present in the website static downloads directory: ${releaseFilename}`);
const executableBytes = fs.readFileSync(executablePath);
const executableSize = executableBytes.length;
const executableSha256 = crypto.createHash('sha256').update(executableBytes).digest('hex');
assert.ok(Number.isSafeInteger(executableSize) && executableSize > 0, 'the published EXE must have a positive safe size');
assert.match(executableSha256, /^[a-f0-9]{64}$/i, 'the published EXE must have a 64-character SHA-256');
assert.equal(executableBytes.toString('ascii', 0, 2), 'MZ', 'the published file must have a Windows executable header');
const peOffset = executableBytes.readUInt32LE(0x3c);
assert.ok(peOffset >= 64 && peOffset + 6 <= executableBytes.length, 'the executable must contain its PE header');
assert.equal(executableBytes.toString('hex', peOffset, peOffset + 4), '50450000');
assert.equal(executableBytes.readUInt16LE(peOffset + 4), 0x8664, 'the published executable must target Windows x64');
const page = fs.readFileSync(path.join(root, 'portfolio', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'portfolio', 'download.css'), 'utf8');
const js = fs.readFileSync(path.join(root, 'portfolio', 'download.js'), 'utf8');
const release = fs.readFileSync(path.join(root, 'portfolio', 'download-release.js'), 'utf8');
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pageStart = page.indexOf('<section', page.indexOf('id="download"') - 100);
const mainEnd = page.indexOf('</main>', pageStart);
assert.ok(pageStart >= 0 && mainEnd > pageStart, 'the existing #download route must remain inside the portfolio page');
const downloadPage = page.slice(pageStart, mainEnd);
const allPageCode = `${downloadPage}\n${js}`;
assert.equal([...page.matchAll(/<main\b/gi)].length, 1, 'the portfolio must keep one main landmark without a nested download main');
assert.match(downloadPage, /<div class="dl-content">/, 'download content must use a div inside the existing main landmark');

assert.match(page, /<a[^>]+data-nav="download"[^>]+href="#download"/, 'the existing site navigation must retain the download route');
assert.match(page, /<a class="download-nav-cta"[^>]*data-download-action[^>]*>下载 Windows 客户端<\/a>/, 'the header CTA must be a direct download entry');
assert.match(js, /document\.addEventListener\('click'/, 'the header CTA must use the shared in-page scroll handler outside #download');
assert.match(page, /<span class="download-footer-tagline">先有证据，再决定下一步。<\/span>/, 'the download footer must use the supplied tagline');
assert.match(page, /<a class="download-footer-top" href="#download">回到顶部<\/a>/, 'the download footer must provide a return-to-top link');
assert.match(downloadPage, /class="[^"]*download-page[^"]*"[^>]+id="download"/, 'the existing route must own a dedicated page namespace');
assert.match(downloadPage, /让每一次判断，/);
assert.match(downloadPage, /在桌面继续。/);
assert.match(downloadPage, /BGE-M3 已内置/);
assert.match(downloadPage, /首次运行无需下载模型/);
assert.match(downloadPage, /自备模型 API Key/);
assert.match(downloadPage, /需 WebView2 Runtime/);
assert.doesNotMatch(downloadPage, /下载并安装客户端/);
assert.match(downloadPage, /客户端界面示意，以实际版本为准/);
const heroMarkup = downloadPage.match(/<figure class="dl-hero-visual">([\s\S]*?)<\/figure>/)?.[1] || '';
assert.match(heroMarkup, /client-01-workbench\.png/, 'the hero must use the full supplied workbench image');
assert.doesNotMatch(heroMarkup, /<figcaption\b/, 'the hero must stay aligned to the compact reference without an extra caption row');
assert.ok((downloadPage.match(/客户端界面示意，以实际版本为准。/g) || []).length >= 6, 'the detailed product previews must carry the supplied interface disclaimer');
assert.doesNotMatch(downloadPage, /href="#"|href=""/, 'download-page anchors must not use empty or fake destinations');

const areas = [...downloadPage.matchAll(/data-download-area="([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(areas, ['hero', 'benefits', 'records', 'workflow', 'management', 'download', 'faq'], 'sections must follow the compact V2 sequence');

const clientFiles = [
  'client-01-workbench.png', 'client-02-records.png', 'client-03-evidence.png', 'client-04-replay.png',
  'client-05-assistant.png', 'client-06-settings.png', 'client-07-usage.png', 'client-08-help.png'
];
const artFiles = ['art-evidence.png', 'art-assistant.png', 'art-privacy.png', 'art-download.png'];
for (const file of [...clientFiles, ...artFiles]) {
  const relative = `assets/download-v2/${file}`;
  assert.ok(allPageCode.includes(relative), `page or interaction must use the supplied V2 asset ${file}`);
  const imagePath = path.join(root, 'portfolio', relative);
  assert.ok(fs.existsSync(imagePath), `copied page asset must exist: ${relative}`);
  const png = fs.readFileSync(imagePath);
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', `${file} must be a valid PNG`);
  assert.ok(png.readUInt32BE(16) > 0 && png.readUInt32BE(20) > 0, `${file} must have nonzero dimensions`);
}

for (const file of clientFiles) {
  const relative = `assets/download-v2/${file}`;
  assert.match(allPageCode, new RegExp(relative.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `${file} must be mapped to the live product-image region`);
}
assert.match(downloadPage, /role="tablist"/);
assert.match(downloadPage, /role="tab"/);
assert.match(js, /ArrowRight/);
assert.match(js, /ArrowLeft/);
assert.match(js, /Home/);
assert.match(js, /End/);
assert.match(js, /aria-selected/);
assert.match(downloadPage, /<details\b/);
assert.match(downloadPage, /<summary\b/);
assert.match(downloadPage, /href="assets\/download-v2\/client-01-workbench\.png"[^>]*target="_blank"/, 'the hero preview must link to its full PNG');
const downloadEntries = [...page.matchAll(/<a\b[^>]*data-download-action[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0]);
assert.equal(downloadEntries.length, 3, 'header, hero, and release card must expose the three package entrypoints');
for (const entry of downloadEntries) {
  assert.match(entry, />下载 Windows 客户端<\/a>/, 'every package entry must use the Windows EXE download label');
  assert.doesNotMatch(entry, /\bhref\s*=|\bdownload\s*=/, 'download links stay inert until valid config is applied');
  assert.match(entry, /aria-disabled="true"/, 'download links start disabled for assistive technology');
}
assert.match(page, /data-download-action[^>]*>[\s\S]*?下载 Windows 客户端<\/a>[\s\S]*?<\/div>/, 'the release card must use an anchor instead of a disabled button');
assert.match(downloadPage, /<a class="dl-button dl-button-primary"[^>]*data-download-action[^>]*>下载 Windows 客户端<\/a>/, 'the hero primary CTA must download directly');
assert.match(downloadPage, /<a class="dl-button dl-button-secondary" href="#download-features" data-download-scroll="download-features">查看界面<\/a>/, 'the secondary CTA must retain its in-page scroll behavior');
assert.match(page, /data-download-scroll="download-features"/, 'only the secondary view CTA should keep the download scroll target');
assert.doesNotMatch(page, /class="download-nav-cta"[^>]*data-download-scroll/, 'the header package entry must not require scrolling before download');
assert.match(release, new RegExp(`version:\\s*'${escapeRegExp(releaseVersion)}'`), 'the centralized config must publish the desktop version');
assert.match(release, new RegExp(`url:\\s*'${escapeRegExp(releaseUrl)}'`), 'the centralized config must name the generated same-origin Windows EXE');
assert.match(release, new RegExp(`filename:\\s*'${escapeRegExp(releaseFilename)}'`));
assert.match(release, /mimeType:\s*'application\/octet-stream'/, 'the Windows EXE must use the binary MIME type');
assert.match(release, new RegExp(`sizeBytes:\\s*${executableSize}\\b`), 'the centralized config must publish the generated EXE size');
assert.match(release, new RegExp(`sha256:\\s*'${escapeRegExp(executableSha256)}'`), 'the centralized config must publish the generated EXE digest');
assert.match(release, /status:\s*'verified'/, 'download metadata must be verified before activating the package');
assert.match(release, /systemRequirements:/, 'release requirements must be centrally managed');
assert.match(page, /download-release\.js\?v=[^"']+/, 'release config must have a cache-busting version query');
assert.equal((`${page}\n${js}\n${release}`.match(new RegExp(escapeRegExp(releaseFilename), 'g')) || []).length, 2, 'the URL and matching filename must exist only in the central release config');
assert.doesNotMatch(js, /\bfetch\s*\(|URL\.createObjectURL|Blob\s*\(/, 'downloads must use native same-origin anchors without fetch or blob URLs');
assert.match(js, /candidate\.origin\s*===\s*window\.location\.origin/, 'only same-origin release URLs may activate');
assert.match(js, /application\/octet-stream/, 'the configured Windows EXE MIME expectation must be validated before activating links');

function runDownloadScript(config) {
  const anchors = Array.from({ length: 3 }, () => ({
    attributes: new Map([['aria-disabled', 'true'], ['tabindex', '-1']]),
    setAttribute(name, value) { this.attributes.set(name, String(value)); },
    removeAttribute(name) { this.attributes.delete(name); },
    getAttribute(name) { return this.attributes.get(name) ?? null; }
  }));
  const downloadRoot = {
    querySelectorAll(selector) { return selector === '[data-screen]' ? [] : []; },
    querySelector() { return null; },
    contains() { return true; }
  };
  const documentMock = {
    getElementById(id) { return id === 'download' ? downloadRoot : null; },
    querySelectorAll(selector) { return selector === '[data-download-action]' ? anchors : []; },
    addEventListener() {}
  };
  vm.runInNewContext(js, {
    document: documentMock,
    window: {
      ISSUEGATE_DOWNLOAD_RELEASE: config,
      location: { href: 'https://issuegate.example/#download', origin: 'https://issuegate.example', protocol: 'https:' }
    },
    URL
  });
  return anchors;
}
const releaseConfig = {};
vm.runInNewContext(release, { window: { ISSUEGATE_DOWNLOAD_RELEASE: null } });
const validConfigContext = { window: {} };
vm.runInNewContext(release, validConfigContext);
Object.assign(releaseConfig, validConfigContext.window.ISSUEGATE_DOWNLOAD_RELEASE);
assert.equal(releaseConfig.version, releaseVersion, 'runtime release version must match the generated EXE');
assert.equal(releaseConfig.url, releaseUrl, 'runtime release config URL must match the generated EXE');
assert.equal(releaseConfig.filename, releaseFilename, 'runtime release filename must match the generated EXE');
assert.equal(releaseConfig.sizeBytes, executableSize, 'runtime release size must match the generated EXE');
assert.equal(releaseConfig.sha256, executableSha256, 'runtime release digest must match the generated EXE');
assert.equal(releaseConfig.status, 'verified', 'runtime release config must be marked verified');
const unverifiedAnchors = runDownloadScript({ ...releaseConfig, sizeBytes: null, sha256: null, status: 'unverified' });
for (const anchor of unverifiedAnchors) {
  assert.equal(anchor.getAttribute('href'), null, 'unverified release metadata must leave every entry inert');
  assert.equal(anchor.getAttribute('download'), null);
  assert.equal(anchor.getAttribute('aria-disabled'), 'true');
}

const verifiedConfig = {
  ...releaseConfig
};
const activeAnchors = runDownloadScript(verifiedConfig);
for (const anchor of activeAnchors) {
  assert.equal(anchor.getAttribute('href'), releaseUrl, 'all entrypoints must use the same relative same-origin URL');
  assert.equal(anchor.getAttribute('download'), releaseFilename);
  assert.equal(anchor.getAttribute('aria-disabled'), 'false');
  assert.equal(anchor.getAttribute('tabindex'), null);
}

const invalidMetadataConfigs = [
  { status: 'verified', sizeBytes: null, sha256: executableSha256 },
  { status: 'verified', sizeBytes: 0, sha256: executableSha256 },
  { status: 'verified', sizeBytes: -1, sha256: executableSha256 },
  { status: 'verified', sizeBytes: 1.5, sha256: executableSha256 },
  { status: 'verified', sizeBytes: executableSize, sha256: null },
  { status: 'verified', sizeBytes: executableSize, sha256: 'a'.repeat(63) },
  { status: 'verified', sizeBytes: executableSize, sha256: 'a'.repeat(65) },
  { status: 'verified', sizeBytes: executableSize, sha256: 'g'.repeat(64) }
];
for (const overrides of invalidMetadataConfigs) {
  const anchors = runDownloadScript({ ...verifiedConfig, ...overrides });
  for (const anchor of anchors) {
    assert.equal(anchor.getAttribute('href'), null, `invalid verified metadata must leave entries inert: ${JSON.stringify(overrides)}`);
    assert.equal(anchor.getAttribute('download'), null);
    assert.equal(anchor.getAttribute('aria-disabled'), 'true');
  }
}
const invalidAnchors = runDownloadScript({ ...verifiedConfig, url: 'https://other.example/package.zip' });
for (const anchor of invalidAnchors) {
  assert.equal(anchor.getAttribute('href'), null, 'invalid or cross-origin config must leave the entry inert');
  assert.equal(anchor.getAttribute('download'), null);
  assert.equal(anchor.getAttribute('aria-disabled'), 'true');
}

const declarations = selector => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm'));
  assert.ok(match, `page CSS must define ${selector}`);
  return Object.fromEntries([...match[1].matchAll(/([\w-]+)\s*:\s*([^;]+)\s*;/g)].map(item => [item[1], item[2].trim()]));
};
assert.equal(declarations('.download-page').width, '100%');
assert.equal(declarations('.download-page').overflow, 'hidden');
assert.equal(declarations('#download.section').display, 'none', 'inactive routes must remain hidden');
assert.equal(declarations('#download.section.active').display, 'block', 'the active download route must be shown');
assert.equal(declarations('.download-nav-cta').display, 'none', 'the new navigation CTA must stay hidden on other routes');
assert.equal(declarations('#download .dl-button[aria-disabled="true"]').cursor, 'not-allowed', 'inert anchor CTAs must expose a disabled visual state');
assert.ok(!/body:has\(#download\.active\) > \.nav\b/.test(css), 'the download route must inherit the shared site navigation styles');
assert.equal(declarations('html:has(#download.active)')['overflow-y'], 'auto !important', 'the fixed-canvas route must retain normal vertical scrolling on touch portrait');
assert.doesNotMatch(css, /mobile-orientation-gate|请横屏观看/, 'the old portrait overlay must be removed from the download route');
assert.equal(declarations('body:has(#download.active) > .footer .download-footer-tagline').display, 'inline');
assert.equal(declarations('#download .dl-canvas').width, '1920px');
assert.equal(declarations('#download .dl-canvas')['min-width'], '1920px');
assert.equal(declarations('#download .dl-canvas')['max-width'], '1920px');
assert.equal(declarations('#download .dl-content').width, '1728px');
assert.equal(declarations('#download .dl-hero')['grid-template-columns'], '480px 1216px');
assert.equal(declarations('#download .dl-hero')['column-gap'], '32px');
assert.equal(declarations('#download .dl-records-grid')['grid-template-columns'], '1120px 584px');
assert.equal(declarations('#download .dl-workflow-grid')['grid-template-columns'], '852px 852px');
assert.equal(declarations('#download .dl-management-grid')['grid-template-columns'], '560px 560px 560px');
assert.equal(declarations('#download .dl-download-band')['scroll-margin-top'], '92px', 'anchor CTAs must leave the sticky 76px header clear');
assert.match(css, /@media\s*\(min-width:\s*1921px\)/, 'wide canvases must only be centered beyond the design width');
assert.doesNotMatch(css, /@media\s*\([^)]*(?:max-width|orientation)/i, 'the fixed design must not switch to responsive layouts');
assert.doesNotMatch(css, /(?:^|[;{\s])(?:zoom\s*:|transform\s*:\s*scale\s*\()/i, 'the fixed canvas must not be scaled');
assert.doesNotMatch(css, /(?:font-size|width|height|min-height|max-width)\s*:[^;]*(?:vw|vh|clamp\s*\()/i, 'the fixed canvas must not derive dimensions from the viewport');
assert.doesNotMatch(css, /assets\/download\/screens\//, 'old client captures must not leak into the V2 page styles');

console.log('PASS: IssueGate download V2 route, supplied PNG assets, fixed canvas, compact section sequence and page interactions');
