// Release layout checks: static pages and labelled API fixtures, no benchmark/LLM calls.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const out=process.env.ISSUEGATE_QA_OUTPUT || 'artifacts/final-polish';
const normalize=text=>String(text||'').replace(/\s+/g,' ').trim();
async function assertHomePresentation(page){
  const homepage=page.locator('#home .home-rebuild');
  assert.equal(await homepage.count(),1,'Homepage must expose one semantic home-rebuild root');
  await homepage.waitFor({state:'visible'});
  await homepage.locator('.home-rebuild-hero').waitFor({state:'visible'});
  await homepage.locator('.home-rebuild-visual').waitFor({state:'visible'});
  const heading=homepage.locator('h1').first();
  await heading.waitFor({state:'visible'});
  assert.match(normalize(await heading.innerText()),/先看证据，\s*再开始开发。/,'Homepage headline must be the approved evidence-first message');
  assert.equal(await page.locator('.home-reference-poster, .home-reference-hotspot').count(),0,'Homepage must not use a bitmap poster or hotspot overlay');
  assert.equal(await homepage.locator('img').count(),0,'Homepage must use semantic HTML and inline SVG instead of bitmap images');
  assert.ok(await homepage.locator('svg').count()>0,'Homepage visual should use inline SVG content');

  const evidence=homepage.locator('.home-evidence-card');
  await evidence.waitFor({state:'visible'});
  const evidenceText=normalize(await evidence.innerText());
  assert.match(evidenceText,/源证据|来源证据|source evidence/i,'Homepage evidence card must identify source evidence');
  assert.ok(await evidence.locator('.evidence-sheet').count()>=3,'Homepage evidence card must show multiple evidence sheets');
  for(const label of ['源码','文档','历史 Issue'])assert.match(evidenceText,new RegExp(label),`Homepage evidence card missing ${label}`);

  const preflight=homepage.locator('.home-preflight-card');
  await preflight.waitFor({state:'visible'});
  const preflightText=normalize(await preflight.innerText());
  assert.match(preflightText,/开发前检查|预检清单|准入清单|preflight/i,'Homepage must show the 开发前检查 card');
  assert.ok(preflightText.length>30,'Homepage preflight card must show actual checklist content');

  const caseRecord=homepage.locator('.home-case-record');
  await caseRecord.waitFor({state:'visible'});
  const caseText=normalize(await homepage.locator('.home-case').innerText());
  assert.match(caseText,/pandas-dev\s*\/\s*pandas/i,'Homepage decision record must name pandas-dev/pandas');
  assert.match(caseText,/#58296/,'Homepage decision record must name issue #58296');
  assert.match(caseText,/冻结|只读|frozen/i,'Homepage decision record must be identified as frozen');

  const metrics=homepage.locator('.home-metrics');
  await metrics.waitFor({state:'visible'});
  const metricsText=normalize(await metrics.innerText());
  assert.match(metricsText,/\b22\b/,'Homepage metrics must include 22');
  assert.match(metricsText,/92\.9%/,'Homepage metrics must include 92.9%');
  assert.match(metricsText,/5\s*\/\s*5/,'Homepage metrics must include 5/5');

  const steps=homepage.locator('.home-three-steps');
  await steps.waitFor({state:'visible'});
  const stepItems=steps.locator(':scope > *');
  assert.equal(await stepItems.count(),3,'Homepage process must contain exactly three steps');
  for(const step of await stepItems.all()){
    assert.ok(normalize(await step.innerText()).length>=8,'Each homepage process step must contain meaningful text');
  }

  for(const mode of ['live','replay']){
    const cta=homepage.locator(`a[data-mode="${mode}"][href="#demo"]`).first();
    await cta.waitFor({state:'visible'});
  }
  await homepage.locator('.home-final-cta').waitFor({state:'visible'});

  const originalViewport=page.viewportSize();
  try{
    for(const width of [1440,1024,768,390]){
      await page.setViewportSize({width,height:originalViewport?.height||1000});
      const layout=await page.evaluate(()=>{
        const root=document.querySelector('#home .home-rebuild');
        return {viewportWidth:innerWidth,documentWidth:document.documentElement.scrollWidth,homeWidth:root?.getBoundingClientRect().width||0};
      });
      assert.equal(layout.documentWidth,layout.viewportWidth,`Homepage must not overflow horizontally at ${width}px`);
      assert.ok(layout.homeWidth>0&&layout.homeWidth<=width,`Homepage must fit the ${width}px viewport`);
    }
  }finally{
    if(originalViewport)await page.setViewportSize(originalViewport);
  }
}
async function assertArchitecturePresentation(page){
  const board=page.locator('#architecture .arch-board');
  const architecture=normalize(await board.innerText());
  assert.match(architecture,/单智能体状态机/,'Architecture canvas missing the single-agent state-machine label');
  for(const label of ['观察','规划','检索','评估','决策']){
    assert.match(architecture,new RegExp(label),`Architecture Agent Core missing pipeline stage: ${label}`);
  }
  for(const label of ['BM25','BGE-M3','Hybrid RRF','证据快照']){
    assert.match(architecture,new RegExp(label),`Architecture RAG layer missing: ${label}`);
  }
  for(const [label,pattern] of [['GitHub Issue','GitHub Issue'],['评论','评论'],['文档','文档'],['源码','源码|源代码'],['历史 Issue','历史 Issue']]){
    assert.match(architecture,new RegExp(pattern),`Architecture source node missing: ${label}`);
  }
  for(const label of ['安全与准入','确定性准入规则','HITL']){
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
    assert.match(await page.locator('#workspace-mode-label').textContent(),/示例回放/);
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
