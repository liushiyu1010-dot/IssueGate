const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = [
  fs.readFileSync(path.join(__dirname, '../portfolio/styles.css'), 'utf8'),
  fs.readFileSync(path.join(__dirname, '../portfolio/architecture-final.css'), 'utf8'),
].join('\n');
const html = fs.readFileSync(path.join(__dirname, '../portfolio/index.html'), 'utf8');

function assertCssIncludes(rule, message) {
  assert.ok(css.includes(rule), message);
}

test('architecture connector layer stays visible below node content', () => {
  assert.match(css, /#architecture \.arch-connectors\s*\{[^}]*z-index:\s*1;/s);
  assert.match(css, /#architecture \.arch-canvas \[data-arch-node\]\s*\{\s*z-index:\s*3;/s);
});

test('architecture canvas exposes the read-only rail and independent routing labels', () => {
  assert.match(html, /class="arch-canvas-rail"/);
  for (const lane of ['arch-route-evidence', 'arch-route-policy', 'arch-route-human']) {
    assert.match(html, new RegExp(`class="arch-route-label ${lane}"`), `${lane} should have its own route label`);
  }
  assert.match(html, /class="arch-canvas" role="img"/);
});

test('mobile architecture stacks nodes and hides desktop connector coordinates', () => {
  assert.match(css, /#architecture \.arch-connectors\s*\{\s*display:\s*none;/s);
  assert.match(css, /#architecture \.arch-canvas \[data-arch-node\], #architecture \.arch-source[^}]*position:\s*relative;/s);
});

test('focused architecture keeps opaque node surfaces above connector lines', () => {
  assertCssIncludes('#architecture .arch-canvas[data-focus] [data-arch-node]{opacity:1!important}',
    'Focusing a flow must not make inactive node surfaces translucent');
  assertCssIncludes('#architecture .arch-canvas[data-focus] .arch-evidence{background:#fffefa!important}',
    'Evidence panel must fully mask wires beneath its surface');
});

test('architecture connectors stop short of card borders and gate diamond', () => {
  assertCssIncludes('#architecture .arch-wire>path:nth-child(2){d:path("M206 227 H233")!important}',
    'First agent connector should leave visible clearance at both cards');
  assertCssIncludes('#architecture .arch-wire>path:nth-child(3){d:path("M434 227 H460")!important}',
    'Second agent connector should leave visible clearance at both cards');
  assertCssIncludes('#architecture .arch-wire>path:nth-child(7){d:path("M1106 413 H1115 V755 H700 V698 H638")!important}',
    'Admission connector should leave a clear port after the assessment edge and approach the diamond with clearance');
  assertCssIncludes('#architecture .arch-wire-branch>path:nth-child(1){d:path("M560 775 V792 H269 V808")!important}',
    'Outcome branch should leave the diamond and stop before the output card');
  assertCssIncludes('#architecture .arch-wire:not(.arch-wire-evidence):not(.arch-wire-branch)>path:nth-child(7)',
    'Tablet admission override must not replace the evidence return path');
});
