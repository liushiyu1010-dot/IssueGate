const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = [
  fs.readFileSync(path.join(__dirname, '../portfolio/styles.css'), 'utf8'),
  fs.readFileSync(path.join(__dirname, '../portfolio/architecture-final.css'), 'utf8'),
].join('\n');
const html = fs.readFileSync(path.join(__dirname, '../portfolio/index.html'), 'utf8');

test('homepage visual has restrained contour and evidence motion hooks', () => {
  assert.match(css, /@keyframes\s+paper-trace-drift/);
  assert.match(css, /@keyframes\s+hero-wire-trace/);
  assert.match(css, /#home\s+\.hero-visual-diagram\s+\.hero-wire[^\{]*\{/);
  assert.match(html, /class="hero-canvas-contours"/);
});

test('motion respects reduced-motion preferences', () => {
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*paper-trace-drift/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*hero-wire-trace/);
});

test('line motion remains attached to the existing information hierarchy', () => {
  assert.match(css, /\.home-signal-link::after/);
  assert.match(css, /#about\s+\.story-map-wire/);
  assert.match(css, /#architecture\s+\.arch-wire-evidence/);
});

test('hovering the agent flow traces the core route and respects reduced motion', () => {
  assert.ok(css.includes('#architecture .arch-canvas[data-focus="agent"] .arch-wire:not(.arch-wire-evidence):not(.arch-wire-branch) path:nth-child(n+2):nth-child(-n+5)'),
    'Focus motion should follow the four observation-to-decision connectors');
  assert.match(css, /@keyframes\s+architecture-agent-trace/);
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce)') &&
    css.slice(css.lastIndexOf('@media (prefers-reduced-motion:reduce)')).includes('animation:none!important'),
  'The agent trace must stop when reduced motion is requested');
});
