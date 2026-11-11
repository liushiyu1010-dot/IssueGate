const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../portfolio/architecture-final.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../portfolio/index.html'), 'utf8');

assert.match(css, /ARCHITECTURE FLOW V2/,
  'the architecture diagram must expose the current flow contract');
assert.match(css, /#architecture \.arch-canvas\s*\{[^}]*height:\s*900px!important/s,
  'desktop architecture canvas should use the compact measured height');
assert.match(css, /#architecture \.arch-wire-evidence\s*\{[^}]*display:\s*none!important/s,
  'the decorative looping evidence wire should not render');
assert.match(css, /#architecture \.arch-wire,\s*#architecture \.arch-wire path\s*\{[^}]*animation:\s*none!important/s,
  'architecture connectors should remain static');
assert.match(css, /#architecture \.arch-wire-branch>path:nth-child\(1\)\s*\{\s*d:path\("M960 700 V728 H289 V730"\)!important/s,
  'the review branch should stop before the output card');
assert.match(css, /#architecture \.arch-wire-branch>path:nth-child\(2\)\s*\{\s*d:path\("M960 700 V728 H831 V730"\)!important/s,
  'the coding branch should stop before the output card');
assert.match(html, /viewbox="0 0 1120 900"/i,
  'the connector viewBox should match the compact canvas');

console.log('architecture flow contract is present');
