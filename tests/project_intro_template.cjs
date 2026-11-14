const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../portfolio/index.html'), 'utf8');
const aboutCss = fs.readFileSync(path.join(__dirname, '../portfolio/about-template.css'), 'utf8');
const referenceCss = aboutCss.slice(aboutCss.indexOf('Supplied 1.png reference'));
const refinementCss = aboutCss.slice(aboutCss.indexOf('User requested project introduction refinements'));
const about = html.match(/<section[^>]+id="about"[\s\S]*?<\/section>\s*<\/main>/)?.[0] || '';

assert.ok(about, 'project introduction section must exist');
assert.match(html, /href="styles\.css\?v=[^"]+"/, 'main stylesheet must be cache-busted after visual changes');
assert.match(html, /href="about-template\.css\?v=[^"]+"/, 'About page styles must be isolated in their own stylesheet');
assert.match(html, /src="about-template\.js\?v=[^"]+"/, 'About preview must read its frozen case data');

for (const selector of [
  'about-template-hero',
  'decision-workbench',
  'about-benefits',
  'about-insight',
  'about-mechanism',
  'about-design-stage',
  'about-boundary',
  'about-case',
  'about-footer',
]) {
  assert.match(about, new RegExp(`class="[^"]*${selector}[^"]*"`), `missing project template block: ${selector}`);
}

for (const phrase of [
  '先有证据，',
  '再做决定。',
  '在开始写代码之前，先确认问题、证据与开发条件。',
  '连接真实问题',
  '判断可以追溯',
  '保留开发边界',
  '能写，不代表',
  '现在就该写。',
  '让判断有依据，也有边界。',
  '开发准入检查',
  '找到相关代码',
  '有验收标准',
  '这份模板说明提交要求，不代表本案例测试已经通过。',
  '守住边界，',
  '不改代码',
  '完整判断，',
  '让每一步都有依据。',
  '让证据告诉我们，什么时候行动，什么时候停下。',
]) {
  assert.ok(about.includes(phrase), `missing project template copy: ${phrase}`);
}

assert.equal((about.match(/data-about-check=/g) || []).length, 5, 'mechanism preview must show five admission checks');
assert.equal((about.match(/data-about-count=/g) || []).length, 8, 'hero and case summary must show all four evidence counts');
assert.equal((about.match(/class="source-code-card" data-about-evidence=/g) || []).length, 2, 'mechanism preview must show two detailed evidence cards');
assert.match(about, /class="source-code-card" data-about-evidence="E06"[\s\S]*?href="https:\/\/github\.com\/pandas-dev\/pandas\/blob\/[^\"]+\/pandas\/core\/groupby\/ops\.py[^\"]*"[^>]*>pandas\/core\/groupby\/ops\.py/, 'E06 card must show its verified groupby source path and link');
assert.match(about, /class="source-code-card" data-about-evidence="E08"[\s\S]*?href="https:\/\/github\.com\/pandas-dev\/pandas\/blob\/[^\"]+\.github\/PULL_REQUEST_TEMPLATE\.md[^\"]*"[^>]*>\.github\/PULL_REQUEST_TEMPLATE\.md/, 'E08 card must show its verified document path and link');
assert.match(about, /data-line="777"[\s\S]*?def result_index_and_ids/,'E06 must use the real groupby excerpt and its verified starting line');
assert.match(about, /修复问题或新增功能时，需补充并通过测试/, 'the PR template summary must preserve its actual testing requirement');
assert.match(about, /提交前需通过代码检查/, 'the PR template summary must preserve its code-check requirement');
assert.match(about, /不代表本案例测试已经通过/, 'the PR template summary must distinguish requirements from results');
assert.equal((about.match(/class="evidence-summary-point"/g) || []).length, 3, 'the PR template preview must show three readable requirement summaries');
assert.equal((about.match(/class="source-copy-mark"/g) || []).length, 1, 'only the source excerpt should show a copy glyph');
assert.doesNotMatch(about, /显示真实路径与行号/, 'evidence preview should avoid implementation-focused captions');
assert.match(about, /完整判断，<em>让每一步都有依据。<\/em>/, 'the closing section title must remain on one desktop line');
assert.doesNotMatch(about, /class="[^"]*about-flow(?:\s|\")/, 'the redundant five-step flow section must be removed');
assert.match(about, /class="about-case-heading"[\s\S]*?<span>03<\/span>[\s\S]*?体验完整案例/, 'the complete case section must become section 03');
assert.doesNotMatch(about, /<span>04<\/span>/, 'the old section 04 label must be removed');
assert.match(aboutCss, /#about \.source-code\s*\{[^}]*font:\s*12px\//, 'source excerpts must stay readable at desktop width');
assert.match(aboutCss, /#about \.source-code\s*\{[^}]*white-space:\s*normal\s*;/, 'source line markup whitespace must not add blank vertical rows');
assert.match(aboutCss, /#about \.source-line-content\s*\{[^}]*white-space:\s*pre\s*;/, 'source code spacing must remain intact within each line');
assert.match(aboutCss, /#about \.about-design-stage \.evidence-preview-body\s*\{[^}]*min-height:\s*0\s*;[^}]*padding:\s*0\s*;/, 'the new evidence cards must not inherit the legacy summary panel height');
assert.match(aboutCss, /@media \(max-width: 1100px\)[\s\S]*?#about \.about-design-grid\s*\{[^}]*height:\s*auto\s*;/, 'the mechanism grid must grow to its content at tablet width');
assert.match(aboutCss, /@media \(max-width: 1100px\)[\s\S]*?#about \.about-design-stage\s*\{[^}]*height:\s*auto\s*;/, 'the mechanism preview must not inherit a fixed tablet height');
assert.match(aboutCss, /#about \.about-design-stage \.evidence-preview-body\s*\{[^}]*display:\s*grid\s*;[^}]*height:\s*auto\s*;/, 'the evidence cards must use their natural stacked height');
assert.match(aboutCss, /@media \(max-width: 1100px\)[\s\S]*?#about \.about-insight\s*\{[^}]*grid-template-columns:\s*120px/, 'the section label must keep enough width at tablet size');
assert.match(aboutCss, /@media \(max-width: 1100px\)[\s\S]*?#about \.about-insight > \.about-section-label\s*\{[^}]*white-space:\s*nowrap/, 'the section label must not split across lines at tablet size');
assert.equal((about.match(/data-mode="replay"[^>]*href="#demo"/g) || []).length >= 2, true, 'example CTAs must use the replay route');
assert.match(about, /data-mode="live"[^>]*href="#demo"/, 'online analysis CTA must use the live route');
assert.match(html, /先有证据，再生成。/, 'shared footer copy must remain untouched outside the About page');
assert.match(referenceCss, /body:has\(#about\.active\) \.nav-inner\s*\{[^}]*min-height:\s*72px/, 'the About reference header must be 72px tall without changing other routes');
assert.match(referenceCss, /body:has\(#about\.active\) \.nav-links a\s*\{[^}]*font-size:\s*15px/, 'the About navigation must use the shared readable type scale');
assert.match(referenceCss, /#about \.about-template-hero\s*\{[^}]*min-height:\s*660px/, 'the hero should reserve room for the preview without excessive vertical padding');
assert.match(referenceCss, /#about \.about-template-hero h1\s*\{[^}]*font-size:\s*66px/, 'the hero headline must use the recommended desktop type scale');
assert.match(referenceCss, /#about \.workbench-body\s*\{[^}]*grid-template-columns:\s*1\.15fr 1fr/, 'the desktop workbench must balance evidence and decision content');
assert.match(aboutCss, /#about \.about-section-heading\s*\{[^}]*border-bottom:\s*0\s*;/, 'the mechanism heading should not duplicate its section separator');
assert.match(about, /class="readiness-column"[\s\S]*?class="readiness-card"[\s\S]*?class="workbench-link"/, 'the full-judgment link must sit outside the bordered readiness card');
assert.match(referenceCss, /#about \.about-benefits\s*\{[^}]*min-height:\s*114px/, 'the three-feature strip must use the compact desktop rhythm');
assert.ok(refinementCss, 'requested project introduction refinement rules must exist');
assert.match(refinementCss, /body:has\(#about\.active\) \.nav \.logo-symbol::before\s*\{[^}]*top:\s*8px[^}]*height:\s*3px[^}]*transform:\s*none/, 'the About logo mark must use the short centered bar from the supplied reference');
assert.match(refinementCss, /#about \.decision-workbench \.workbench-window\s*\{[^}]*translate:\s*32px 0/, 'the About workbench must align its right edge with the feature divider');
assert.match(refinementCss, /#about \.workbench-window,[\s\S]*?#about \.workbench-backdrop-two\s*\{[^}]*box-shadow:\s*none/, 'the About workbench should not cast a heavy shadow below the preview');
assert.match(refinementCss, /#about \.workbench-backdrop-one,[\s\S]*?#about \.workbench-backdrop-two\s*\{[^}]*display:\s*none/, 'the purple backing sheets must be removed from the About preview');
assert.match(refinementCss, /#about \.about-insight\s*\{[^}]*padding:\s*34px 0/, 'the development insight row must use less vertical whitespace');
assert.match(refinementCss, /#about \.about-insight > h2\s*\{[^}]*font-size:\s*54px/, 'the development insight title must be larger');
assert.match(refinementCss, /#about \.about-insight-copy > p\s*\{[^}]*font-size:\s*24px/, 'the development insight explanation must be larger');
assert.match(refinementCss, /#about \.about-questions\s*\{[^}]*margin-top:\s*12px/, 'the development questions must sit closer to the explanation');
assert.match(refinementCss, /#about \.about-questions strong\s*\{[^}]*font-size:\s*22px/, 'the development questions must be larger');
assert.match(refinementCss, /#about \.about-questions small\s*\{[^}]*font-size:\s*18px/, 'the development question details must be larger');
assert.match(refinementCss, /#about \.admission-checklist strong\s*\{[^}]*font-size:\s*17px/, 'the admission diagram labels must be larger');
assert.match(refinementCss, /#about \.admission-checklist small\s*\{[^}]*font-size:\s*14px/, 'the admission diagram descriptions must be larger');
assert.match(refinementCss, /#about \.source-code-card-head strong\s*\{[^}]*font-size:\s*16px/, 'the evidence preview titles must be larger');
assert.match(refinementCss, /#about \.source-code-card-head a\s*\{[^}]*font-size:\s*14px/, 'the evidence preview paths must be larger');
assert.match(refinementCss, /#about \.source-code\s*\{[^}]*font-size:\s*13px/, 'the evidence preview code must be larger');
assert.match(refinementCss, /#about \.about-design-principles h3\s*\{[^}]*font-size:\s*22px/, 'the three mechanism principles must have larger titles');
assert.match(refinementCss, /#about \.about-design-principles p\s*\{[^}]*font-size:\s*17px/, 'the three mechanism principles must have larger descriptions');

console.log('Project introduction template structure passed.');
