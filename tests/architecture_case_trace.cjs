const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'portfolio/index.html'), 'utf8');
const cases = JSON.parse(fs.readFileSync(path.join(root, 'portfolio/demo_cases.json'), 'utf8'));
const sample = cases.find(item => item.case_id === 'exp-f-pandas-50296');

assert.ok(sample, 'the frozen pandas case exists');
const trace = html.match(/<section[^>]*class="arch-real-trace"[^>]*>([\s\S]*?)<\/section>\s*<section[^>]*class="arch-stack"/);
assert.ok(trace, 'the system architecture includes the frozen case trace');
const traceHtml = trace[1];
const counts = sample.evidence.reduce((result, item) => {
  result[item.kind] = (result[item.kind] || 0) + 1;
  return result;
}, {});
const renderedCounts = [...traceHtml.matchAll(/<span\b(?=[^>]*data-evidence-kind="([^"]+)")(?=[^>]*data-count="(\d+)")[^>]*>/g)]
  .map(([, kind, count]) => [kind, Number(count)])
  .sort(([left], [right]) => left.localeCompare(right));
assert.deepEqual(
  renderedCounts,
  Object.entries(counts).sort(([left], [right]) => left.localeCompare(right)),
  'the evidence distribution matches the frozen sample',
);

for (const evidence of sample.evidence) {
  assert.ok(traceHtml.includes(`href="${evidence.url}"`), `the trace links frozen evidence ${evidence.id}`);
}

assert.equal(sample.guardrail.checklist.length, 5, 'the frozen case has five admission checks');
assert.ok(sample.guardrail.checklist.every(([, passed]) => passed === false), 'all five checks are blocked in the frozen run');
assert.match(traceHtml, /5\s*\/\s*5[^<]*未通过/, 'the visible gate result reports the five blocked checks');

console.log(`architecture case trace verified: ${sample.evidence.length} evidence items across ${Object.keys(counts).length} source types`);
