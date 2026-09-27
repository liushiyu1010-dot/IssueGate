// Release layout checks: static pages and labelled API fixtures, no benchmark/LLM calls.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const out=process.env.ISSUEGATE_QA_OUTPUT || 'artifacts/final-polish';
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
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage();const errors=[],checks=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/health',r=>r.fulfill({json:{status:'ok'}}));
  await page.route('**/api/models',r=>r.fulfill({json:{models:[{id:'test-only-model',name:'QA fixture model'}],default_model:'test-only-model',llm_enabled:true,source:'verified'}}));
  const prefix=process.env.QA_BEFORE?'before':'after';
  for(const [width,height] of [[1920,1080],[1600,900],[1440,900],[1366,768],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});
    for(const name of ['home','demo','evaluation','architecture','about']){
      await page.goto('http://127.0.0.1:4173/#'+name);await page.locator('#'+name).waitFor({state:'visible'});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      if(width===1920&&name==='home')await assertHomePresentation(page);
      if(width===1920&&name==='architecture')await assertArchitecturePresentation(page);
      const geometry=await page.evaluate(name=>{
        const el=document.getElementById(name),positions=selector=>[...el.querySelectorAll(selector)].map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width}});
        return {name,width:innerWidth,scroll:document.documentElement.scrollWidth,scrollY,container:el.getBoundingClientRect().width,agents:positions('.agent-step'),evolution:positions('.evo-card'),githubVisible:[...document.querySelectorAll('[data-gh]')].some(e=>e.getBoundingClientRect().width>0),titleFont:getComputedStyle(el.querySelector('h1')).fontSize};
      },name);
      checks.push(geometry);
      if([1920,1600,1440,1366].includes(width))await page.screenshot({path:`${out}/${prefix}-${name}-${width}.png`,fullPage:true});
    }
  }
  fs.writeFileSync(`${out}/${prefix}-layout.json`,JSON.stringify(checks,null,2));
  const failures=[];
  for(const c of checks){
    if(c.scroll>c.width)failures.push(`overflow ${c.name} ${c.width}: ${c.scroll}`);
    if(c.scrollY>16)failures.push(`page heading obscured on hash navigation ${c.name}`);
    if(c.githubVisible)failures.push('empty GitHub visible');
    if(c.width>=1024&&c.agents.length&&new Set(c.agents.map(a=>Math.round(a.y))).size!==1)failures.push(`Agent Core not horizontal ${c.width}`);
    if(c.width>=1024&&c.evolution.length&&new Set(c.evolution.map(a=>Math.round(a.y))).size!==2)failures.push(`Story not 3x2 ${c.width}`);
  }
  await page.goto('http://127.0.0.1:4173/#demo');
  await page.waitForFunction(()=>document.getElementById('model-hint').textContent.includes('模型'));
  if(!await page.locator('#model-select').isDisabled())failures.push('single model still looks selectable');
  if(!process.env.QA_BEFORE){
    await page.locator('.mode-btn[data-mode=replay]').click();
    await page.locator('#analysis-results').waitFor({state:'visible'});
    assert.match(await page.locator('#workspace-mode-label').textContent(),/FROZEN REPLAY|冻结案例 \/ Replay/);
    for(const [width,height] of [[1920,1080],[1600,900],[1440,900],[1366,768],[1024,768],[390,844]]){
      await page.setViewportSize({width,height});
      const layout=await page.evaluate(()=>{
        const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right}};
        return {summary:rect('#result-panel'),support:rect('.result-support'),reply:rect('.reply-card'),evidence:rect('.evidence-card'),details:rect('.run-details'),scroll:document.documentElement.scrollWidth};
      });
      assert.ok(layout.summary.bottom<=layout.support.top,'result precedes admission');
      assert.ok(layout.support.top<=layout.reply.top+1,'admission precedes or accompanies reply');
      assert.ok(layout.reply.bottom<=layout.evidence.top,'reply precedes evidence');
      assert.ok(layout.evidence.bottom<=layout.details.top,'technical details last');
      assert.ok(layout.scroll<=width);
      if(width>=1024)assert.ok(layout.support.bottom<=layout.evidence.top,'admission checks finish before evidence');
      await page.screenshot({path:`${out}/${prefix}-replay-${width}.png`,fullPage:true});
    }
    assert.match(await page.locator('#evaluation').textContent(),/63\.6%/);
    assert.match(await page.locator('#evaluation').textContent(),/14 \/ 22/);
    assert.match(await page.locator('#evaluation').textContent(),/0 \/ 5/);
  }
  assert.deepEqual(errors,[]);await browser.close();assert.deepEqual(failures,[]);
  console.log('Release layout passed: 5 pages x 6 viewports, desktop architecture/story and hidden GitHub.');
})().catch(e=>{console.error(e);process.exit(1)});
