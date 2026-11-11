const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const helper = path.join(__dirname, '../portfolio/presentation.js');
const context = {globalThis: {}, URL};
if (fs.existsSync(helper)) vm.runInNewContext(fs.readFileSync(helper, 'utf8'), context);
const p = context.globalThis.IssueGatePresentation;
test('presentation helper exists', () => assert.ok(p, 'route-aware reply presentation is missing'));
test('needs_info asks only for returned gaps, in both language templates', () => {
  const r = {route:'needs_info', missing_information:['Python version'], evidence:[]};
  assert.match(p.reply(r,'zh'), /Python version/);
  assert.match(p.reply(r,'en'), /Thank you/);
  assert.doesNotMatch(p.reply(r,'en'), /fixed|root cause|duplicate/i);
});
test('incomplete result does not invent a complete reply', () => {
  assert.match(p.reply({route:'needs_info'},'zh'), /不足以生成完整建议回复/);
  assert.equal(p.sufficiency({}).resolution, null);
});
test('possibly-related candidates need a matching evidence URL, never imply duplicate', () => {
  const r={route:'needs_info', possibly_related:[{issue_number:9,evidence_id:'E1',url:'https://github.com/a/b/issues/9'},{issue_number:99,evidence_id:'missing'}],evidence:[{id:'E1',kind:'issue',url:'https://github.com/a/b/issues/9'}]};
  const text=p.reply(r,'en');
  assert.match(text, /possibly related/);
  assert.match(text, /#9\b/);
  assert.doesNotMatch(text, /#99|confirmed duplicate/);
});
test('ready reply includes only grounded paths and makes no fix promise', () => {
  const r={route:'ready_for_coding', evidence:[{id:'C1',kind:'code',path:'src/a.py',url:'https://github.com/a/b/blob/main/src/a.py'}], maintenance_plan:{affected_code:[{path:'src/a.py',evidence_id:'C1'},{path:'invented.py',evidence_id:'missing'}]}};
  const text=p.reply(r,'en');
  assert.match(text,/src\/a.py/);
  assert.doesNotMatch(text,/invented.py|will fix|will merge/);
});
test('docs reply includes cited documents, not every retrieved document', () => {
  const r={route:'docs_help',citation_ids:['D1'], evidence:[{id:'D1',kind:'document',title:'Usage',url:'https://example.com/usage'},{id:'D2',kind:'document',title:'Unrelated',url:'https://example.com/no'}]};
  assert.match(p.reply(r,'en'),/https:\/\/example.com\/usage/);
  assert.doesNotMatch(p.reply(r,'en'),/Unrelated/);
});
test('current issue and historical issue are separate tabs including replay alias', () => {
  const issue={url:'https://github.com/a/b/issues/2'};
  assert.equal(p.evidenceType({kind:'issue',url:issue.url},issue),'current');
  assert.equal(p.evidenceType({kind:'issue',url:'https://github.com/a/b/issues/3'},issue),'history');
  assert.equal(p.evidenceType({kind:'discussion'},issue),'comments');
});
test('unsafe URLs never become clickable sources',()=>assert.equal(p.safeUrl('javascript:alert(1)'),''));
test('a related candidate never replaces the final needs_info route',()=>{
  const info=p.routeExplanation('needs_info',{possibly_related:[{issue_number:9}],related_candidate_expected:true});
  assert.match(info.headline,/信息不足/);
  assert.match(info.detail,/信息还不足/);
  assert.match(info.detail,/相似不等于重复/);
  assert.match(info.next,/补充缺失信息/);
});
test('frozen eligibility and plan hints never authorize coding in the reply',()=>{
  const r={route:'needs_info',next_action:'prepare_implementation_plan',ready_for_coding_eligible:true,guardrail:{admission:'BLOCKED'}};
  assert.match(p.reply(r,'zh'),/最终.*未.*放行|未获得开发许可/);
  assert.match(p.reply(r,'zh'),/模型建议不等于最终开发许可/);
});
test('historical replay evidence is explained as a clue, not a duplicate',()=>{
  assert.equal(p.evidenceType({kind:'historical'}),'history');
  assert.match(p.evidenceWhy({kind:'historical'}),/相似不等于重复/);
});
test('blocked alone never invents missing tests or a source location',()=>{
  const info=p.routeExplanation('needs_info',{guardrail:{admission:'BLOCKED'}});
  assert.doesNotMatch(info.detail+info.next,/已经找到|补齐实现目标、测试方式和验收条件/);
  assert.match(p.routeExplanation('docs_help').next,/文档/);
});
test('flow state is grounded in returned records and stays pending during a request',()=>{
  const pending=p.flowSteps('loading',{});
  assert.equal(pending.filter(s=>s.state==='complete').length,0);
  assert.equal(pending.filter(s=>s.state==='running').length,1);
  const partial=p.flowSteps('response',{issue:{title:'Fixture'},route:'needs_info',tool_trace:[{tool:'search_code',error:'failed'}],eval_trace:[]});
  assert.equal(partial[1].state,'waiting');
  assert.equal(partial[2].state,'waiting');
  assert.equal(partial[3].state,'blocked');
});
test('replay explains frozen assessment without treating code hits as coding sufficiency',()=>{
  const original=JSON.parse(fs.readFileSync(path.join(__dirname,'../portfolio/demo_cases.json'),'utf8'))[0];
  const r={route:original.agent_route,evidence:original.evidence,eval_trace:[{sufficient_for_resolution:true,sufficient_for_coding:false}],maintenance_plan:null};
  assert.equal(p.sufficiency(r).resolution,true);
  assert.equal(p.sufficiency(r).coding,false);
  assert.match(p.replayStory(original).situation,/groupby sort/i);
  assert.match(p.routeExplanation(r.route,{...original.result,evidence:r.evidence,guardrail:original.guardrail}).detail,/没有放行|未放行/);
});
