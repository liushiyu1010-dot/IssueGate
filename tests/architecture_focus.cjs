const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '../portfolio/architecture-focus.js');
const htmlPath = path.join(__dirname, '../portfolio/index.html');
const cssPath = path.join(__dirname, '../portfolio/styles.css');
const source = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, 'utf8') : '';
const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const context = { globalThis: {} };
vm.runInNewContext(source, context, { filename: scriptPath });
const focus = context.globalThis.IssueGateArchitectureFocus;

function fixture() {
  const handlers = {};
  const root = {
    dataset: {},
    addEventListener(type, handler) {
      (handlers[type] ||= []).push(handler);
    },
    contains(target) {
      return target === this || target?.root === this;
    },
    hasAttribute(name) {
      return name === 'data-focus' && Object.hasOwn(this.dataset, 'focus');
    },
    removeAttribute(name) {
      if (name === 'data-focus') delete this.dataset.focus;
    },
    dispatch(type, event) {
      for (const handler of handlers[type] || []) handler(event);
    },
    handlerCount(type) {
      return handlers[type]?.length || 0;
    },
  };
  const node = name => ({
    root,
    dataset: { archNode: name },
    closest(selector) {
      return selector === '[data-arch-node]' ? this : null;
    },
  });
  return { root, node };
}

test('architecture focus interaction can be bound to the full diagram', () => {
  assert.equal(typeof focus?.bind, 'function', 'the architecture diagram focus behavior is missing');
  const { root } = fixture();
  focus.bind(root);
  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout', 'keydown']) {
    assert.equal(root.handlerCount(event), 1, `diagram should bind one ${event} handler`);
  }
});

test('pointer hover highlights a node, follows connected nodes, then clears', () => {
  const { root, node } = fixture();
  focus.bind(root);
  const evidence = node('evidence');
  const gate = node('gate');
  root.dispatch('pointerover', { target: evidence, relatedTarget: null });
  assert.equal(root.dataset.focus, 'evidence');
  root.dispatch('pointerout', { target: evidence, relatedTarget: gate });
  assert.equal(root.dataset.focus, 'gate');
  root.dispatch('pointerout', { target: gate, relatedTarget: null });
  assert.equal(Object.hasOwn(root.dataset, 'focus'), false);
});

test('keyboard focus shares the diagram highlight and Escape removes it', () => {
  const { root, node } = fixture();
  focus.bind(root);
  const agent = node('agent');
  let prevented = false;
  root.dispatch('focusin', { target: agent });
  assert.equal(root.dataset.focus, 'agent');
  root.dispatch('keydown', { key: 'Escape', preventDefault() { prevented = true; } });
  assert.equal(Object.hasOwn(root.dataset, 'focus'), false);
  assert.equal(prevented, true);
});

test('binding the same diagram twice does not duplicate event handlers', () => {
  const { root } = fixture();
  focus.bind(root);
  focus.bind(root);
  assert.equal(root.handlerCount('pointerover'), 1);
  assert.equal(root.handlerCount('focusin'), 1);
});

test('the architecture focus script is loaded and each main layer is keyboard reachable', () => {
  assert.match(html, /<script src="architecture-focus\.js"><\/script>/);
  for (const [className, nodeName] of [
    ['arch-source', 'input'],
    ['arch-agent', 'agent'],
    ['arch-evidence', 'evidence'],
    ['arch-assessment', 'assessment'],
    ['arch-gate', 'gate'],
    ['arch-review', 'review'],
    ['arch-coding', 'coding'],
  ]) {
    const selector = new RegExp(`<[^>]+class="[^"]*\\b${className}\\b[^"]*"[^>]*data-arch-node="${nodeName}"[^>]*tabindex="0"`);
    assert.match(html, selector, `${className} should be keyboard reachable`);
  }
});

test('the page palette stays warm and has no forced dark override', () => {
  assert.match(css, /--bg:\s*#F6F4EF;/);
  assert.doesNotMatch(css, /--bg:\s*#24282D\s*!important;/, 'an old forced dark theme overrides the paper palette');
});
