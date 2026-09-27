// Browser regression checks use labelled synthetic API fixtures, never benchmark results.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const output = process.env.ISSUEGATE_QA_OUTPUT || path.join(__dirname,'../artifacts/ux-upgrade');
const base = 'http://127.0.0.1:4173';
const normalize=text=>String(text||'').replace(/\s+/g,' ').trim();
const arrowChars=/[\u2190-\u21ff\u27a1\u27f6\u2b05-\u2b07]/;
const count=(text,pattern)=>[...String(text).matchAll(pattern)].length;
async function assertHomePresentation(page){
  const journeyRoot=page.locator('#home .flow');
  const journey=normalize(await journeyRoot.innerText());
  for(const label of ['提交 GitHub Issue','查找真实依据','判断信息是否足够','开发准入检查','告诉你下一步怎么办']){
    assert.match(journey,new RegExp(label),`Product Journey missing user-language step: ${label}`);
  }
  assert.equal(await journeyRoot.locator('.journey-stage').count(),3,'Product Journey must contain exactly three journey-stage nodes');
  const home=normalize(await page.locator('#home').innerText());
  assert.match(home,/这个 Issue 现在真的准备好开发了吗？/,'Product Journey missing the core readiness question');
  assert.match(journey,/needs_info|需要补充信息/,'Product Journey missing the needs_info outcome branch');
  assert.match(journey,/HITL|人工确认|需要人工处理|需要人工确认/,'Product Journey missing the HITL/manual-review outcome branch');
  assert.match(journey,/ready_for_coding|允许进入开发/,'Product Journey missing the ready_for_coding outcome branch');
  assert.doesNotMatch(journey,arrowChars,'Product Journey contains a visible Unicode arrow; use CSS connectors instead');

  const whyRoot=page.locator('#home .why');
  const why=normalize(await whyRoot.innerText());
  assert.match(why,/Coding Agent 最危险的问题.*在信息还不够的时候就开始写代码。/,'Why section missing the core value sentence');
  assert.match(why,/Issue (?:不完整|描述不完整)/,'Why section missing the incomplete-Issue scenario');
  assert.match(why,/相关代码\s*≠\s*修改依据/,'Why section missing the code-evidence scenario');
  assert.match(why,/模型建议\s*≠\s*开发许可/,'Why section missing the model-advice scenario');
  for(const marker of ['问题','风险','IssueGate']){
    assert.ok(count(why,new RegExp(marker,'g'))>=3,`Why section must expose three ${marker} scenario markers`);
  }
  const scenarios=whyRoot.locator('.why-scenario');
  assert.equal(await scenarios.count(),3,'Why section must contain exactly three why-scenario nodes');
  for(let i=0;i<3;i++){
    const scenario=normalize(await scenarios.nth(i).innerText());
    for(const marker of ['问题','风险','IssueGate 对策']){
      assert.match(scenario,new RegExp(marker),`Why scenario ${i+1} missing explicit ${marker} label`);
    }
  }
  const takeaway=whyRoot.locator('.why-takeaway');
  assert.equal(await takeaway.count(),1,'Why section must contain one why-takeaway flow');
  const takeawayText=normalize(await takeaway.innerText());
  for(const marker of ['模糊 Issue','真实证据','开发准入','安全进入开发']){
    assert.match(takeawayText,new RegExp(marker),`Why takeaway missing: ${marker}`);
  }
}
async function assertArchitecturePresentation(page){
  const board=page.locator('#architecture .arch-board');
  const architecture=normalize(await board.innerText());
  assert.match(architecture,/Agent Core/,'Architecture canvas missing the Agent Core label');
  for(const label of ['观察','规划','检索','评估','决策']){
    assert.match(architecture,new RegExp(label),`Architecture Agent Core missing pipeline stage: ${label}`);
  }
  for(const label of ['BM25','BGE-M3','Hybrid RRF','Evidence Snapshot']){
    assert.match(architecture,new RegExp(label),`Architecture RAG layer missing: ${label}`);
  }
  for(const [label,pattern] of [['GitHub Issue','GitHub Issue'],['评论','评论'],['文档','文档'],['源码','源码|源代码'],['历史 Issue','历史 Issue']]){
    assert.match(architecture,new RegExp(pattern),`Architecture source node missing: ${label}`);
  }
  for(const label of ['Safety','Admission','Guardrail','HITL']){
    assert.match(architecture,new RegExp(label),`Architecture safety/admission label missing: ${label}`);
  }
  assert.match(architecture,/需要人工处理|需要人工复核/,'Architecture missing the manual-handling primary output');
  assert.match(architecture,/允许进入开发|ready_for_coding/,'Architecture missing the allowed-development primary output');
  assert.equal(await board.locator('.architecture-gate').count(),1,'Architecture canvas must contain one architecture-gate');
  assert.ok(await board.locator('.architecture-branch').count()>=2,'Architecture canvas must contain at least two architecture-branch outputs');
}
const fixture = {
  issue:{repository:'test/repo',number:12,url:'https://github.com/test/repo/issues/12',title:'Synthetic regression fixture',body:'Test issue body'},
  route:'needs_info',conclusion:'需要补充环境与复现信息。',missing_information:['Python version','Minimal reproduction'],next_action:'request_more_info',
  evidence:[{id:'E1',kind:'current_issue',title:'Current issue',url:'https://github.com/test/repo/issues/12',excerpt:'Source excerpt\n'.repeat(40)},
    {id:'E2',kind:'code',title:'src/example.py',path:'src/example.py',url:'https://github.com/test/repo/blob/main/src/example.py',excerpt:'def example():\n    pass'},
    {id:'E3',kind:'discussion',title:'Comment',url:'https://github.com/test/repo/issues/12#issuecomment-1',excerpt:'Discussion'},
    {id:'E4',kind:'issue',title:'Related issue',url:'https://github.com/test/repo/issues/10',excerpt:'History'}],
  decision:{disposition:'needs_info',summary:'Need context'},maintenance_plan:null,
  tool_trace:[{tool:'fetch_issue'},{tool:'search_code',result_ids:['E2']}],eval_trace:[{sufficient_for_resolution:true,sufficient_for_coding:false}],
  tool_calls:2,replan_count:0,model_used:'deepseek-flash',analysis_mode:'deepseek',warnings:[],
};
async function main(){
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1100},permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const modelCatalog={models:[{id:'deepseek-flash',name:'DeepSeek Flash'},{id:'deepseek-v4-pro',name:'DeepSeek V4 Pro'}],default_model:'deepseek-flash',source:'verified',llm_enabled:true,message:'Synthetic catalog for UI regression'};
  await page.route('**/api/health',r=>r.fulfill({json:{status:'ok'}}));
  await page.route('**/api/models',r=>r.fulfill({json:modelCatalog}));
  let pending, submitted, calls=0;
  await page.route('**/api/analyze',r=>{pending=r;submitted=r.request().postDataJSON();calls++;});
  await page.goto(base+'/#demo');await page.waitForFunction(()=>!document.getElementById('model-select').disabled);
  assert.equal(await page.locator('#analysis-results').isVisible(),false,'initial state contains no fake result');
  await page.locator('#model-select').selectOption('deepseek-v4-pro');
  await page.locator('#url-input').fill(fixture.issue.url);await page.locator('#analyze-btn').click();
  await page.waitForFunction(()=>!document.getElementById('loading-panel').hidden);
  assert.equal(await page.locator('#analysis-results').isVisible(),false);
  assert.equal(await page.locator('#result-panel').textContent(),'');
  assert.equal(await page.locator('#analyze-btn').isDisabled(),true);
  await page.waitForTimeout(50);
  assert.equal(submitted.model,'deepseek-v4-pro');assert.equal(submitted.issue_url,fixture.issue.url);assert.equal('github_token' in submitted,false);
  await pending.fulfill({json:fixture});await page.locator('#analysis-results').waitFor({state:'visible'});
  assert.match(await page.locator('#result-panel').textContent(),/需要补充信息/);
  assert.match(await page.locator('#result-panel').textContent(),/本次请求耗时/);
  assert.match(await page.locator('#reply-text').inputValue(),/Python version/);
  await page.locator('#tab-code').click();assert.equal(await page.locator('.ev-item').count(),1);
  await page.locator('#tab-all').click();await page.locator('.evidence-detail summary').first().click();assert.equal(await page.locator('.evidence-detail').first().getAttribute('open'),'');
  await page.locator('#reply-language').selectOption('en');assert.match(await page.locator('#reply-text').inputValue(),/Thank you/);
  await page.locator('#reply-text').fill('Edited reply for clipboard regression');
  await page.locator('#copy-reply').click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Edited reply for clipboard regression');
  await page.locator('#reply-language').selectOption('zh');await page.locator('#reply-language').selectOption('en');
  assert.equal(await page.locator('#reply-text').inputValue(),'Edited reply for clipboard regression');assert.equal(calls,1,'language and clipboard never request analysis');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('blocked'))}}));
  await page.locator('#copy-reply').click();assert.match(await page.locator('#copy-status').textContent(),/已复制|Ctrl\+C/);
  await page.evaluate(()=>document.execCommand=()=>false);await page.locator('#copy-reply').click();assert.match(await page.locator('#copy-status').textContent(),/Ctrl\+C/);
  assert.equal(await page.locator('#reply-text').evaluate(e=>e.selectionEnd-e.selectionStart), 'Edited reply for clipboard regression'.length);
  // A fetch-only run must not claim planning or Hybrid Retrieval completed.
  await page.locator('#analyze-btn').click();await page.waitForTimeout(50);
  await pending.fulfill({json:{...fixture,tool_trace:[{tool:'fetch_issue'}],model_calls:[],eval_trace:[]}});
  await page.locator('#analysis-results').waitFor({state:'visible'});
  assert.equal(await page.locator('#timeline .tl-item').nth(1).evaluate(e=>e.classList.contains('waiting')),true,'planning without a record remains unknown');
  assert.equal(await page.locator('#timeline .tl-item').nth(2).evaluate(e=>e.classList.contains('waiting')),true,'fetch-only is not Hybrid Retrieval');
  // A second run must clear every old decision before any response arrives.
  await page.locator('#analyze-btn').click();await page.waitForTimeout(50);
  assert.equal(await page.locator('#analysis-results').isVisible(),false);assert.equal(await page.locator('#reply-text').inputValue(),'');
  assert.equal(await page.locator('#guardrail-panel').textContent(),'');
  await pending.fulfill({status:502,json:{detail:'Synthetic provider error'}});
  await page.waitForFunction(()=>document.getElementById('analysis-status').textContent.includes('分析失败'));
  assert.equal(await page.locator('#analysis-results').isVisible(),false);assert.equal(await page.locator('#evidence-panel').textContent(),'');
  await page.locator('#analysis-status [data-open-replay]').click();await page.locator('#analysis-results').waitFor({state:'visible'});
  const count=await page.locator('.case-chip').count();assert.ok(count>0);
  for(let i=0;i<count;i++){await page.locator('.case-chip').nth(i).click();assert.match(await page.locator('#result-panel').textContent(),/REPLAY/);}
  await page.locator('.mode-btn[data-mode=live]').click();assert.equal(await page.locator('#analysis-results').isVisible(),false);
  await page.locator('#analyze-btn').click();await page.waitForTimeout(50);const stale=pending;
  await page.locator('.mode-btn[data-mode=replay]').click();
  await stale.fulfill({json:fixture}).catch(()=>{});await page.waitForTimeout(100);
  assert.match(await page.locator('#result-panel').textContent(),/REPLAY/);assert.doesNotMatch(await page.locator('#issue-panel').textContent(),/Synthetic regression/);
  const sizes=[];
  for(const width of [1440,1600,1920,1366,1024,390]){
    await page.setViewportSize({width,height:1100});
    const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,container:document.getElementById('demo').getBoundingClientRect().width,font:getComputedStyle(document.body).fontSize}));
    assert.ok(geometry.scroll<=width,`overflow at ${width}: ${geometry.scroll}`);assert.equal(geometry.font,'16px');
    if(width>=1440)assert.ok(geometry.container>=1400,'wide workspace');
    sizes.push(geometry);await page.screenshot({path:path.join(output,`replay-${width}.png`),fullPage:true});
  }
  await page.setViewportSize({width:1440,height:1050});
  for(const section of ['home','evaluation','architecture','about']){
    await page.locator(`[data-nav=${section}]`).click();await page.locator('#'+section).waitFor({state:'visible'});
  }
  await assertHomePresentation(page);
  await page.locator('[data-nav=architecture]').click();
  await page.locator('#architecture').waitFor({state:'visible'});
  await assertArchitecturePresentation(page);
  assert.match(await page.locator('#evaluation').textContent(),/14 \/ 22/);
  // Offline and unavailable catalogs do not fabricate a result or models.
  await page.route('**/api/health',r=>r.abort());await page.route('**/api/models',r=>r.abort());
  await page.goto(base+'/#demo');await page.reload();await page.waitForFunction(()=>document.getElementById('backend-status').textContent.includes('未连接'));
  assert.match(await page.locator('#analysis-status').textContent(),/V5 Runtime 未连接/);assert.equal(await page.locator('#analysis-results').isVisible(),false);
  assert.equal(await page.locator('#model-select').isDisabled(),true);
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(output,'browser-regression.json'),JSON.stringify({passed:true,replayCases:count,viewports:sizes,pageErrors:errors,checks:['model mapping','loading','result reset','http error','stale response isolation','evidence tabs/details','bilingual replies','clipboard + fallback','offline','metrics text']},null,2));
  console.log('Browser regression passed; viewports:',sizes.map(s=>s.width).join(', '));await browser.close();
}
main().catch(e=>{console.error(e);process.exit(1);});
