// Browser regression checks use labelled synthetic API fixtures, never benchmark results.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const output = process.env.ISSUEGATE_QA_OUTPUT || path.join(__dirname,'../artifacts/ux-upgrade');
const base = 'http://127.0.0.1:4173';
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
  possibly_related:[{issue_number:10,url:'https://github.com/test/repo/issues/10',evidence_id:'E4'}],
};
async function main(){
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1100},permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const modelCatalog={models:[{id:'deepseek-flash',name:'DeepSeek Flash',description:'速度快、成本低，适合日常 Issue 分诊',recommended:true},{id:'deepseek-v4-pro',name:'DeepSeek V4 Pro',description:'适合复杂问题分析',recommended:false}],default_model:'deepseek-flash',source:'verified',llm_enabled:true,message:'Synthetic catalog for UI regression'};
  await page.route('**/api/health',r=>r.fulfill({json:{status:'ok'}}));
  await page.route('**/api/models',r=>r.fulfill({json:modelCatalog}));
  let pending, submitted, calls=0;
  await page.route('**/api/analyze',r=>{pending=r;submitted=r.request().postDataJSON();calls++;});
  await page.goto(base+'/#demo');await page.waitForFunction(()=>!document.getElementById('model-select').disabled);
  assert.equal(await page.locator('#model-select').isVisible(),true,'Model selection must be visible in the live analysis workspace');
  const initialReferenceSurface=await page.evaluate(()=>{
    const root=document.getElementById('demo');
    const selectors=['.demo-reference-input-state','.model-description','.model-hint','#analysis-status'];
    return {
      dismissed:root.classList.contains('demo-reference-dismissed'),
      hidden:selectors.every(selector=>getComputedStyle(document.querySelector(selector)).visibility==='hidden'),
      urlHelpVisibility:getComputedStyle(document.getElementById('url-format-status')).visibility,
      inputPaint:getComputedStyle(document.getElementById('url-input')).color,
      inputBackground:getComputedStyle(document.getElementById('url-input')).backgroundColor,
      selectPaint:getComputedStyle(document.getElementById('model-select')).color,
    };
  });
  assert.equal(initialReferenceSurface.dismissed,false,'Initial desktop view should keep the reference artwork active');
  assert.equal(initialReferenceSurface.hidden,true,'Non-status helper copy must not paint over the desktop reference artwork');
  assert.equal(initialReferenceSurface.urlHelpVisibility,'visible','The sample URL should be shown below the empty field');
  assert.match(await page.locator('#url-format-status').textContent(),/^示例链接：https:\/\/github\.com\/langchain-ai\/langgraph\/issues\/8786$/);
  await page.locator('#example-url').click();
  assert.equal(await page.locator('#url-input').inputValue(),'https://github.com/langchain-ai/langgraph/issues/8786','The live analysis example button should load LangGraph issue #8786');
  assert.equal(await page.locator('.demo-reference-poster').evaluate(element=>element.tagName),'CANVAS','The background and live connection status must share one canvas');
  await page.waitForFunction(()=>document.querySelector('.demo-reference-poster')?.dataset.ready==='true');
  assert.equal(await page.locator('#reference-backend-status').textContent(),'服务状态：已连接');
  assert.equal(await page.locator('#reference-backend-status').getAttribute('aria-label'),'服务状态：已连接');
  assert.match(await page.locator('#embedding-status').textContent(),/语义检索已启用|关键词检索/);
  for(const selector of ['#reference-backend-status','#reference-action-note','#embedding-status']){
    const style=await page.locator(selector).evaluate(element=>{
      const computed=getComputedStyle(element);
      return {visibility:computed.visibility,background:computed.backgroundColor,boxShadow:computed.boxShadow};
    });
    assert.equal(style.visibility,selector==='#reference-backend-status'?'visible':'hidden',`${selector} must remain available without adding visible poster text`);
    assert.equal(style.background,'rgba(0, 0, 0, 0)',`${selector} must stay transparent over the reference artwork`);
    assert.match(style.boxShadow,/none|rgba\(0, 0, 0, 0\)/,`${selector} must not add a shadow over the reference artwork`);
  }
  assert.match(initialReferenceSurface.inputPaint,/rgba?\(0, 0, 0, 0\)|transparent/,'The live URL input must stay visually transparent until interaction');
  assert.equal(initialReferenceSurface.inputBackground,'rgba(0, 0, 0, 0)','The URL field must remain transparent over the artwork');
  assert.match(initialReferenceSurface.selectPaint,/rgba?\(0, 0, 0, 0\)|transparent/,'The live model select must stay visually transparent until interaction');
  assert.match(await page.locator('#model-description').textContent(),/速度快、成本低/,'The selected model should show its catalog description');
  assert.match(await page.locator('#model-select option[value="deepseek-flash"]').innerText(),/推荐/,'The recommended model should be identified in the choices');
  await page.locator('#url-input').fill('https://github.com/test/repo/not-an-issue/12');
  assert.equal(await page.locator('#url-format-status').getAttribute('data-state'),'invalid','Invalid issue URLs should be explained before submission');
  await page.locator('#url-input').fill(fixture.issue.url);
  assert.equal(await page.locator('#url-format-status').getAttribute('data-state'),'valid','A public GitHub issue URL should receive immediate format feedback');
  assert.match(await page.locator('#url-format-status').textContent(),/提交后会核实.*公开 Issue/,'A syntactically valid URL must not be presented as an already verified issue');
  const typedInputStyle=await page.locator('#url-input').evaluate(element=>{const style=getComputedStyle(element);return {background:style.backgroundColor,backgroundImage:style.backgroundImage,color:style.color};});
  assert.equal(typedInputStyle.background,'rgba(0, 0, 0, 0)','Typed URL must stay transparent over the artwork');
  assert.equal(typedInputStyle.backgroundImage,'none','Typed URL must not add a background layer over the artwork');
  assert.match(typedInputStyle.color,/rgb\(48, 52, 59\)|#30343b/,'Typed URL must remain visible as characters');
  assert.equal(await page.locator('#analysis-results').isVisible(),false,'initial state contains no fake result');
  await page.locator('#model-select').selectOption('deepseek-v4-pro');
  assert.match(await page.locator('#model-description').textContent(),/适合复杂问题分析/,'Changing the model should update the model guidance');
  await page.locator('#url-input').fill(fixture.issue.url);await page.locator('#analyze-btn').click();
  assert.equal(await page.locator('#loading-panel').count(),0,'The redundant bottom progress panel must be removed from live analysis');
  await page.waitForFunction(()=>/^正在分析中：\d+ 秒$/.test(document.getElementById('explain-flow-state')?.textContent||''));
  const firstProgressLabel=await page.locator('#explain-flow-state').textContent();
  await page.waitForFunction(previous=>{
    const current=document.getElementById('explain-flow-state')?.textContent||'';
    return current!==previous&&/^正在分析中：\d+ 秒$/.test(current);
  },firstProgressLabel,{timeout:3000});
  assert.equal(await page.locator('#analysis-results').isVisible(),false);
  assert.equal(await page.locator('#result-panel').textContent(),'');
  assert.equal(await page.locator('#analyze-btn').isDisabled(),true);
  await page.waitForTimeout(50);
  assert.equal(submitted.model,'deepseek-v4-pro');assert.equal(submitted.issue_url,fixture.issue.url);assert.equal('github_token' in submitted,false);
  await pending.fulfill({json:fixture});await page.locator('#analysis-results').waitFor({state:'visible'});
  assert.equal(await page.locator('#explain-flow-state').textContent(),'分析完成','The online flow status should stop the timer after a response');
  assert.match(await page.locator('#result-panel').textContent(),/需要补充信息/);
  assert.equal(await page.locator('#analysis-results.ig-gate-reply').count(),1,'Online results must use the gate and reply visual scope');
  assert.equal(await page.locator('#analysis-results .ig-gr-layout').count(),1,'Online results must expose the two-column gate and reply layout');
  assert.equal(await page.locator('#result-panel .ig-gr-icon img[src*="gate-reply"]').count(),0,'Gate/reply PNG artwork must not be used in the result overview');
  assert.equal(await page.locator('#result-panel img.result-art[src*="result-github"]').count(),1,'Result overview must use the supplied GitHub artwork');
  assert.deepEqual(await page.locator('#result-panel img.missing-result-art').evaluateAll(images=>images.map(image=>image.getAttribute('src').split('/').pop())),['result-document.png','result-document.png'],'Missing information rows must use the supplied document artwork for implementation gaps');
  assert.equal(await page.locator('#result-panel svg.result-art').count(),0,'Result overview must not replace supplied artwork with inline SVG');
  const gateAssets=await page.locator('#guardrail-panel .check-item .ig-gr-icon img').evaluateAll(images=>images.map(image=>image.getAttribute('src').split('/').pop()));
  assert.deepEqual(gateAssets,['code-entry.png','locate-code.png','implementation-steps.png','test-plan.png','acceptance-check.png'],'Gate rows must use the five supplied assets in checklist order');
  const duplicateGateArtwork=await page.locator('#guardrail-panel .check-item').evaluateAll(rows=>rows.map(row=>getComputedStyle(row,'::before').backgroundImage));
  assert.ok(duplicateGateArtwork.every(background=>background==='none'),'Gate icons must render once from the supplied image elements');
  assert.equal(await page.locator('#guardrail-panel .check-copy').count(),5,'Every gate row must keep its label grouped in the checklist column');
  assert.equal(await page.locator('#guardrail-panel .ig-gr-status').filter({hasText:'未返回'}).count(),4,'Missing gate fields must remain visibly distinct from failures');
  assert.equal(await page.locator('#result-panel .missing-result-art').count(),2,'Result overview must retain its original compact line artwork');
  assert.equal(await page.locator('.ig-gr-reply .ig-gr-heading').count(),1,'Reply heading must use the scoped visual treatment');
  assert.equal(await page.locator('.ig-gr-reply .ig-gr-editor .replay-reply-tabs.ig-gr-toolbar').count(),1,'Preview/edit controls must form the reply editor toolbar');
  assert.equal(await page.locator('#reply-preview a.ig-gr-link').count(),1,'Related Issue links must be rendered from validated result data');
  assert.equal(await page.locator('#reply-preview a.ig-gr-link').getAttribute('href'),'https://github.com/test/repo/issues/10');
  assert.equal(await page.locator('#reply-preview .ig-gr-repo').textContent(),'test/repo');
  assert.equal(await page.locator('#guardrail-panel .ig-gr-icon img').evaluateAll(images=>images.every(image=>image.complete&&image.naturalWidth>0)),true,'Gate icon assets must load without broken images');
  const desktopColumns=await page.locator('.ig-gr-layout').evaluate(element=>{const gate=element.querySelector('.ig-gr-gate').getBoundingClientRect(),reply=element.querySelector('.ig-gr-reply').getBoundingClientRect();return {gateWidth:gate.width,replyWidth:reply.width,gateRight:gate.right,replyLeft:reply.left};});
  assert.ok(desktopColumns.gateWidth>0&&desktopColumns.replyWidth>desktopColumns.gateWidth&&desktopColumns.gateRight<=desktopColumns.replyLeft,'Desktop gate and reply must occupy the 42/58 two-column layout');
  for(const width of [768,390]){
    await page.setViewportSize({width,height:1100});
    const mobileLayout=await page.locator('.ig-gr-layout').evaluate(element=>{const gate=element.querySelector('.ig-gr-gate').getBoundingClientRect(),reply=element.querySelector('.ig-gr-reply').getBoundingClientRect();return {documentWidth:document.documentElement.scrollWidth,contentWidth:document.documentElement.clientWidth,gateBottom:gate.bottom,replyTop:reply.top};});
    assert.ok(mobileLayout.documentWidth<=mobileLayout.contentWidth,`Gate/reply layout must not overflow at ${width}px`);
    assert.ok(mobileLayout.replyTop>=mobileLayout.gateBottom,`Gate must stack above reply at ${width}px`);
  }
  await page.setViewportSize({width:1440,height:1100});
  assert.equal(await page.locator('#analysis-results .ig-gr-copy-inline').count(),1,'Reply toolbar must expose inline copy');
  assert.equal(await page.locator('#analysis-results img[src*="result-"]').count(),3,'Online result overview must load only the supplied result artwork');
  assert.equal(await page.locator('#analysis-results svg.result-art').count(),0,'Online result overview must not render replacement SVG artwork');
  assert.match(await page.locator('#result-panel').textContent(),/本次(?:请求)?耗时/);
  assert.match(await page.locator('#reply-text').inputValue(),/Python version/);
  await page.locator('#tab-code').click();assert.equal(await page.locator('.ev-item').count(),1);
  await page.locator('#tab-all').click();await page.locator('.evidence-detail summary').first().click();assert.equal(await page.locator('.evidence-detail').first().getAttribute('open'),'');
  await page.locator('#reply-language').selectOption('en');assert.match(await page.locator('#reply-text').inputValue(),/Thank you/);
  await page.locator('.ig-gr-tab[data-reply-mode="edit"]').click();
  assert.equal(await page.locator('.ig-gr-tab[data-reply-mode="edit"]').getAttribute('aria-pressed'),'true');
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
  await pending.fulfill({json:{...fixture,maintenance_plan:{implementation_steps:[],affected_code:[],test_plan:[],acceptance_criteria:[]},tool_trace:[{tool:'fetch_issue'}],model_calls:[],eval_trace:[]}});
  await page.locator('#analysis-results').waitFor({state:'visible'});
  assert.equal(await page.locator('#guardrail-panel .ig-gr-status--insufficient').count(),4,'False guard checks must be shown as insufficient');
  assert.equal(await page.locator('#guardrail-panel .ig-gr-status--insufficient .ig-gr-icon--insufficient-warning img').count(),4,'Insufficient checks must use the supplied warning icon');
  assert.equal(await page.locator('#timeline .tl-item').nth(1).evaluate(e=>e.classList.contains('waiting')),true,'planning without a record remains unknown');
  assert.equal(await page.locator('#timeline .tl-item').nth(2).evaluate(e=>e.classList.contains('waiting')),true,'fetch-only is not Hybrid Retrieval');
  // A second run must clear every old decision before any response arrives.
  await page.locator('#analyze-btn').click();await page.waitForTimeout(50);
  assert.equal(await page.locator('#analysis-results').isVisible(),false);assert.equal(await page.locator('#reply-text').inputValue(),'');
  assert.equal(await page.locator('#guardrail-panel').textContent(),'');
  await pending.fulfill({status:502,json:{detail:'Synthetic provider error'}});
  await page.waitForFunction(()=>document.getElementById('analysis-status').textContent.includes('分析失败'));
  assert.equal(await page.locator('#analysis-results').isVisible(),false);assert.equal(await page.locator('#evidence-panel').textContent(),'');
  assert.equal(await page.locator('.ig-gr-tab[data-reply-mode="preview"]').getAttribute('aria-pressed'),'true','A new analysis must reset the reply view to preview');
  assert.equal(await page.locator('.ig-gr-tab[data-reply-mode="edit"]').getAttribute('aria-pressed'),'false','A new analysis must clear the previous edit state');
  await page.locator('#analyze-btn').click();await page.waitForTimeout(50);
  await pending.fulfill({status:422,json:{error:'这个链接对应的是 Pull Request，不是 Issue。请粘贴真正的 GitHub Issue 链接。'}});
  await page.waitForFunction(()=>document.querySelector('#analysis-status > div > p')?.textContent.includes('Pull Request'));
  assert.match(await page.locator('#analysis-status > div > p').textContent(),/不是 Issue/,'Pull request links must show a clear target-type error in the main status');
  await page.locator('#analyze-btn').click();await page.waitForTimeout(50);
  await pending.fulfill({status:404,json:{error:'GitHub 没有找到这个公开 Issue。请检查链接和编号。'}});
  await page.waitForFunction(()=>document.querySelector('#analysis-status > div > p')?.textContent.includes('没有找到'));
  assert.match(await page.locator('#analysis-status > div > p').textContent(),/公开 Issue/,'Unknown issue numbers must show a clear not-found message in the main status');
  await page.locator('#analysis-status [data-open-replay]').click();await page.locator('#analysis-results').waitFor({state:'visible'});
  const count=await page.locator('.case-chip').count();assert.ok(count>0);
  for(let i=0;i<count;i++){await page.locator('.case-chip').nth(i).click();assert.match(await page.locator('#result-panel').textContent(),/示例回放/);}
  const replayGateRows=page.locator('#guardrail-panel .check-item');
  assert.equal(await replayGateRows.count(),5,'Example replay must keep the original five admission checks');
  assert.deepEqual(await page.locator('#guardrail-panel .check-copy strong').allTextContents(),['找到相关代码','定位到受影响代码','有明确实现步骤','知道如何测试','有验收标准'],'Example replay must keep the original check labels');
  assert.equal(await replayGateRows.locator('.replay-check-icon svg').count(),5,'Example replay must keep its original compact line icons');
  assert.equal(await page.locator('#guardrail-panel img[src*="assets/gate-reply"]').count(),0,'Online gate artwork must not replace replay icons');
  assert.equal(await replayGateRows.locator('.ig-gr-status').count(),0,'Example replay must keep the original status-chip markup');
  assert.equal(await page.locator('.admission-disclosure > summary .meta').evaluate(meta=>getComputedStyle(meta,'::after').content),'"! 5 项硬性待补充"','Example replay must keep its original five-item badge');
  const replayCheckLayout=await replayGateRows.first().evaluate(row=>{const icon=row.querySelector('.replay-check-icon').getBoundingClientRect(),label=row.querySelector('.check-copy').getBoundingClientRect(),status=row.querySelector(':scope > span:last-child').getBoundingClientRect();return {iconTop:icon.top,labelTop:label.top,statusTop:status.top};});
  assert.ok(Math.abs(replayCheckLayout.iconTop-replayCheckLayout.labelTop)<2,'Replay icon and label must stay on the same compact row');
  assert.ok(replayCheckLayout.statusTop>replayCheckLayout.labelTop,'Replay status must stay beneath its checklist item');
  await page.locator('.mode-btn[data-mode=live]').click();assert.equal(await page.locator('#analysis-results').isVisible(),false);
  await page.locator('#analyze-btn').click();await page.waitForTimeout(50);const stale=pending;
  await page.locator('.mode-btn[data-mode=replay]').click();
  await stale.fulfill({json:fixture}).catch(()=>{});await page.waitForTimeout(100);
  assert.match(await page.locator('#result-panel').textContent(),/示例回放/);assert.doesNotMatch(await page.locator('#issue-panel').textContent(),/Synthetic regression/);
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
  const fallbackCatalog={models:[{id:'deepseek-flash',name:'DeepSeek Flash',description:'速度快、成本低，适合日常 Issue 分诊',recommended:true},{id:'deepseek-v4-pro',name:'DeepSeek V4 Pro',description:'适合复杂问题分析'}],default_model:'deepseek-flash',source:'fallback',llm_enabled:false,message:'Synthetic fallback without provider key'};
  await page.unroute('**/api/models');
  await page.route('**/api/models',r=>r.fulfill({json:fallbackCatalog}));
  await page.goto(base+'/#demo');await page.reload();await page.waitForFunction(()=>document.querySelector('#model-select option[value="deepseek-flash"]')&&document.querySelector('#model-hint').textContent.includes('尚未启用'));
  assert.equal(await page.locator('#model-select').isDisabled(),true,'Fallback choices must stay visible but locked when the provider is not configured');
  assert.equal(await page.locator('#model-select option').count(),2,'The UI must show known fallback model candidates without calling them available');
  assert.match(await page.locator('#model-hint').textContent(),/服务端尚未启用大语言模型/);
  assert.match(await page.locator('#model-hint').textContent(),/仍可使用规则模式分析/,'A missing language model must explain that rules-mode analysis is still available');
  assert.equal(await page.locator('#analyze-btn').isDisabled(),false,'Analysis must remain available when the server falls back to rules mode');
  await page.locator('#url-input').fill(fixture.issue.url);
  await page.locator('#analyze-btn').click();await page.waitForTimeout(50);
  assert.equal(submitted.model,null,'Rules-mode analysis must not send an unavailable model choice');
  await pending.fulfill({json:{...fixture,model_used:null,analysis_mode:'rules'}});
  await page.locator('#analysis-results').waitFor({state:'visible'});
  assert.match(await page.locator('#run-details').textContent(),/rules/,'The returned rules-mode result must be rendered');
  // Offline service uses the browser-side deterministic rules fallback.
  await page.route('**/api/health',r=>r.abort());await page.route('**/api/models',r=>r.abort());
  await page.goto(base+'/#demo');await page.reload();await page.waitForFunction(()=>document.getElementById('backend-status').textContent.includes('未连接'));
  assert.match(await page.locator('#analysis-status').textContent(),/本地规则模式可用/);assert.equal(await page.locator('#analysis-results').isVisible(),false);
  assert.equal(await page.locator('#model-select').isDisabled(),false);
  await page.route('https://api.github.com/repos/test/repo/issues/12',r=>r.fulfill({json:{number:12,title:fixture.issue.title,body:'Short issue body'}}));
  await page.locator('#url-input').fill(fixture.issue.url);await page.locator('#analyze-btn').click();
  await page.locator('#analysis-results').waitFor({state:'visible'});
  assert.match(await page.locator('#result-panel').textContent(),/需要补充信息/);
  assert.match(await page.locator('#result-panel').textContent(),/本地规则模式/);
  assert.match(await page.locator('#run-details').textContent(),/rules/);
  assert.equal(await page.locator('.demo-reference-poster').isVisible(),true);
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(output,'browser-regression.json'),JSON.stringify({passed:true,replayCases:count,viewports:sizes,pageErrors:errors,checks:['model mapping','loading','result reset','http error','stale response isolation','evidence tabs/details','bilingual replies','clipboard + fallback','offline','metrics text']},null,2));
  console.log('Browser regression passed; viewports:',sizes.map(s=>s.width).join(', '));await browser.close();
}
main().catch(e=>{console.error(e);process.exit(1);});
