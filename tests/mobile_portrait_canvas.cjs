const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'portfolio', 'index.html'), 'utf8');
const mobileCss = fs.readFileSync(path.join(root, 'portfolio', 'mobile-landscape.css'), 'utf8');
const downloadCss = fs.readFileSync(path.join(root, 'portfolio', 'download.css'), 'utf8');
const controllerPath = path.join(root, 'portfolio', 'mobile-viewport.js');

assert.ok(fs.existsSync(controllerPath), 'mobile portrait layout must have a viewport controller');
const controller = fs.readFileSync(controllerPath, 'utf8');

function createEnvironment({pointer = 'coarse', orientation = 'portrait-primary'} = {}) {
  const viewport = {
    content: 'width=device-width, initial-scale=1.0',
    getAttribute(name) { return name === 'content' ? this.content : null; },
    setAttribute(name, value) { if (name === 'content') this.content = value; },
  };
  const classes = new Set();
  const classList = {
    toggle(name, force) {
      if (force) classes.add(name);
      else classes.delete(name);
      return classes.has(name);
    },
    contains(name) { return classes.has(name); },
  };
  const orientationListeners = [];
  const windowListeners = new Map();
  const pointerListeners = [];
  const screenOrientation = {
    type: orientation,
    addEventListener(name, listener) {
      if (name === 'change') orientationListeners.push(listener);
    },
  };
  const pointerQuery = {
    matches: pointer === 'coarse',
    addEventListener(name, listener) {
      if (name === 'change') pointerListeners.push(listener);
    },
  };
  const document = {
    documentElement: {classList},
    querySelector(selector) {
      assert.equal(selector, 'meta[name="viewport"]');
      return viewport;
    },
  };
  const window = {
    matchMedia(query) {
      assert.equal(query, '(pointer: coarse)');
      return pointerQuery;
    },
    addEventListener(name, listener) {
      windowListeners.set(name, listener);
    },
  };

  vm.runInNewContext(controller, {document, window, screen: {orientation: screenOrientation}});
  return {
    viewport,
    hasCanvasClass: () => classList.contains('ig-fixed-portrait-canvas'),
    rotate(type) {
      screenOrientation.type = type;
      for (const listener of orientationListeners) listener();
      windowListeners.get('orientationchange')?.();
    },
  };
}

const portraitPhone = createEnvironment();
assert.equal(portraitPhone.viewport.content, 'width=1440, initial-scale=1.0');
assert.equal(portraitPhone.hasCanvasClass(), true);

portraitPhone.rotate('landscape-primary');
assert.equal(portraitPhone.viewport.content, 'width=device-width, initial-scale=1.0');
assert.equal(portraitPhone.hasCanvasClass(), false);

portraitPhone.rotate('portrait-primary');
assert.equal(portraitPhone.viewport.content, 'width=1440, initial-scale=1.0');
assert.equal(portraitPhone.hasCanvasClass(), true);

const desktop = createEnvironment({pointer: 'fine'});
assert.equal(desktop.viewport.content, 'width=device-width, initial-scale=1.0');
assert.equal(desktop.hasCanvasClass(), false);

const controllerTag = '<script src="mobile-viewport.js?v=20261027-portrait-canvas-v1"></script>';
assert.ok(html.includes(controllerTag), 'the viewport controller must load on the page');
assert.ok(html.indexOf(controllerTag) < html.indexOf('<link href="styles.css'), 'the viewport must be set before page styles load');
assert.doesNotMatch(html, /mobile-orientation-gate|请横屏观看/, 'the orientation gate must be removed');
assert.doesNotMatch(mobileCss, /mobile-orientation-gate|orientation:\s*portrait/, 'portrait rules must not block the page');
assert.match(downloadCss, /html\.ig-fixed-portrait-canvas:has\(#download\.active\)[\s\S]*?overflow-x:\s*auto\s*!important/, 'the download page must allow horizontal panning on a fixed portrait canvas');
assert.match(downloadCss, /html\.ig-fixed-portrait-canvas:has\(#download\.active\)\s+#download\.active\s*\{[^}]*overflow:\s*visible\s*!important/s, 'the fixed-width download canvas must not be clipped by its route container on phones');

console.log('Mobile portrait canvas contract passed.');
