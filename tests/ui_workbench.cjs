/* Run with Playwright available through NODE_PATH; start the local app on port 8010 first. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const base = process.env.ISSUEGATE_BASE_URL || 'http://127.0.0.1:8010';
async function assertOverviewLayout(page, width) {
  const layout = await page.evaluate(() => {
    const meta = document.getElementById('decisionSummary');
    const fields = [...meta.querySelectorAll('.detail-row')].map(row => {
      const label = row.querySelector('span');
      const value = row.querySelector('strong');
      const range = document.createRange();
      range.selectNodeContents(value);
      return {
        top:row.getBoundingClientRect().top, width:row.getBoundingClientRect().width,
        labelWidth:label.getBoundingClientRect().width,
        labelRight:label.getBoundingClientRect().right,
        valueLeft:value.getBoundingClientRect().left,
        alignment:getComputedStyle(value).textAlign,
        lines:[...range.getClientRects()].filter(rect => rect.width > 0).map(rect => ({left:rect.left, top:rect.top})),
      };
    });
    const aside = document.querySelector('.overview-aside');
    const asideStyle = getComputedStyle(aside);
    return {fields, metaWidth:meta.getBoundingClientRect().width,
      asideBackground:asideStyle.backgroundColor, asideBorder:parseFloat(asideStyle.borderLeftWidth),
      asideTop:aside.getBoundingClientRect().top, asideWidth:aside.getBoundingClientRect().width,
      mainBottom:document.querySelector('.overview-main').getBoundingClientRect().bottom,
      missingWidth:document.getElementById('missing').getBoundingClientRect().width};
  });
  assert.equal(layout.fields.length, 4, 'all decision metadata remain visible');
  for (const field of layout.fields) {
    assert.equal(field.alignment, 'left', `metadata content must align left at ${width}`);
    assert.ok(Math.abs(field.labelWidth - layout.fields[0].labelWidth) < 1, 'metadata labels have consistent widths');
    assert.ok(field.valueLeft > field.labelRight, 'metadata label and content have a clear gap');
  }
  const impact = layout.fields[3];
  assert.ok(Math.abs(impact.width - layout.metaWidth) < 1, 'impact scope occupies a full row');
  assert.ok(impact.lines.length > 1, 'impact fixture exercises multiple wrapped lines');
  assert.ok(impact.lines.every(line => Math.abs(line.left - impact.valueLeft) < 1), `impact lines start at the same left edge at ${width}`);
  if (width > 600) {
    assert.ok(layout.fields.slice(0, 3).every(field => Math.abs(field.top - layout.fields[0].top) < 1), 'three compact metadata fields share one row');
    assert.ok(impact.top > layout.fields[0].top, 'impact scope follows compact metadata');
  }
  assert.equal(layout.asideBackground, 'rgba(0, 0, 0, 0)', `overview information rail is transparent at ${width}`);
  if (width > 960) {
    assert.equal(layout.asideBorder, 1, 'desktop information rail has a fine vertical separator');
    assert.ok(layout.missingWidth >= 268, 'long pending information has enough reading width');
  } else {
    assert.equal(layout.asideBorder, 0, 'stacked information rail has no vertical separator');
    assert.ok(layout.asideTop >= layout.mainBottom, 'information rail stacks below main content');
  }
}
(async () => {
  fs.mkdirSync('artifacts', {recursive:true});
  const browser = await chromium.launch({headless:true, channel:'msedge'});
  try {
    const context = await browser.newContext({viewport:{width:1440,height:1100}, reducedMotion:'reduce'});
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => !document.getElementById('modelStatus').textContent.includes('正在检查'));
    await page.screenshot({path:'artifacts/ui-desktop.png',fullPage:true});
    await page.click('#demoBtn'); await page.waitForSelector('#result:not(.hidden)');
    assert.match(await page.locator('#modelExecution').textContent(), /未调用大模型/);
    await page.click('#tab-evidence'); await page.locator('#evidence summary').first().click();
    assert.ok(await page.locator('#evidence pre').first().isVisible());
    await page.click('#tab-plan'); assert.ok(await page.locator('#noPlan').isVisible());
    await page.click('#tab-execution'); await page.keyboard.press('Home');
    assert.equal(await page.locator('#tab-overview').getAttribute('aria-selected'), 'true');
    await page.click('#copyBtn'); await page.waitForSelector('#toast:not(.hidden)');
    await page.screenshot({path:'artifacts/ui-demo.png',fullPage:true});
    const demo = await (await page.request.post(`${base}/api/demo`)).json();
    const text = '先确认复现条件与源码分支，再应用剩余分页偏移；同步和异步路径需要覆盖相同的边界用例。';
    const fixture = {...demo, analysis_mode:'deepseek', model_used:'UI fixture · 非模型实测', model_latency_ms:67407, elapsed_ms:77016,
      route:'ready_for_coding', conclusion:text.repeat(5), reply_draft:text.repeat(10),
      decision:{disposition:'ready_for_coding',priority:'P2',evidence_sufficiency:'partial',maintainer_actions:['核验源码分支','实现最小修改','执行同步和异步回归'],impact_scope:['同步检索与异步检索路径：'+text.repeat(4),'分页偏移边界条件'],rationale:[{text:text.repeat(4),evidence_ids:['code-fixture']}]},
      missing_information:[text.repeat(3), '提供完整的最小复现步骤、预期结果与实际输出，以便逐项核验分页边界行为。'],
      maintenance_plan:{problem_mechanism:text.repeat(4),root_cause_hypotheses:[{description:text.repeat(3),verification:text,confidence:.7}],
        affected_code:[{path:'libs/checkpoint/langgraph/store/memory/__init__.py',symbol:'_batch_search',reason:text,commit_sha:'0123456789abcdef0123456789abcdef01234567'}],
        recommended_approach:text.repeat(3),alternative_approaches:[text],implementation_steps:Array(6).fill(text),test_plan:Array(5).fill(text),acceptance_criteria:[text],risks:[text],open_questions:[text],coding_agent_packet:{summary:text,steps:Array(8).fill(text)}},
      evidence:[{id:'code-fixture',kind:'code',title:'源码显示测试',url:'javascript:alert(1)',path:'libs/checkpoint/langgraph/store/memory/__init__.py',line_start:206,line_end:503,commit_sha:'0123456789abcdef',excerpt:'<img src=x onerror="window.injected=true">\n'+text.repeat(120)}],citation_ids:['code-fixture']};
    let requests = 0, release;
    await page.route('**/api/models', route => route.fulfill({json:{models:[{id:'deepseek-flash',name:'DeepSeek Flash'},{id:'deepseek-v4-pro',name:'DeepSeek V4 Pro'}],default_model:'deepseek-flash',llm_enabled:true,source:'remote',message:'浏览器交互测试模型目录'}}));
    await page.reload(); await page.waitForFunction(()=>!document.getElementById('modelSelect').disabled);
    await page.selectOption('#modelSelect','deepseek-v4-pro');
    await page.route('**/api/analyze', async route => {
      requests++; assert.equal(route.request().postDataJSON().model, 'deepseek-v4-pro');
      await new Promise(resolve=>{release=resolve}); await route.fulfill({json:fixture});
    });
    await page.fill('#issueUrl','https://github.com/langchain-ai/langgraph/issues/8871');
    await page.press('#issueUrl','Enter');
    await page.waitForFunction(()=>document.getElementById('analyzeBtn').disabled);
    assert.ok(await page.locator('#demoBtn').isDisabled()); assert.ok(await page.locator('#modelSelect').isDisabled());
    await page.waitForTimeout(1100); assert.match(await page.locator('#progressText').textContent(), /已等待/);
    assert.equal(requests,1); release(); await page.waitForSelector('#result:not(.hidden)');
    assert.equal(await page.locator('#elapsed').textContent(),'77.0 秒');
    assert.equal(await page.locator('#nextAction li').count(),3);
    assert.match(await page.locator('#nextAction').textContent(),/执行同步和异步回归/);
    assert.ok(await page.locator('#overviewPlan').isVisible());
    assert.equal(await page.locator('#planSteps li').count(),3);
    await page.click('#openPlanBtn');
    assert.equal(await page.locator('#tab-plan').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('#maintenancePlan').locator('ol li').count(),6);
    await page.click('#tab-overview');

    await assertOverviewLayout(page, 1440);
    await page.screenshot({path:'artifacts/ui-overview-desktop.png',fullPage:true});
    await page.click('#tab-plan'); assert.ok(await page.locator('#maintenancePlan').isVisible());
    assert.ok(!await page.locator('#noPlan').isVisible()); await page.click('#copyPacketBtn');
    await page.screenshot({path:'artifacts/ui-plan-desktop.png',fullPage:true});
    await page.click('#tab-evidence'); await page.locator('#evidence summary').click();
    assert.equal(await page.locator('#evidence a').getAttribute('href'),'#');
    assert.equal(await page.evaluate(()=>Boolean(window.injected)),false);
    assert.match(await page.locator('#evidence pre').textContent(), /<img/);
    for(const width of [390,768,1024]){
      await page.setViewportSize({width,height:844});
      for(const tab of ['overview','plan','evidence','execution']){
        await page.click(`#tab-${tab}`);
        assert.ok(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth), `overflow at ${width}/${tab}`);
        if (tab === 'overview') await assertOverviewLayout(page, width);
      }
    }
    await page.setViewportSize({width:390,height:844});await page.click('#tab-overview');
    await page.screenshot({path:'artifacts/ui-mobile.png',fullPage:true});
    await page.unroute('**/api/analyze');
    await page.route('**/api/analyze', route=>route.fulfill({status:502,json:{detail:'分析服务暂时不可用，请稍后重试。'}}));
    await page.click('#analyzeBtn');await page.waitForSelector('#error:not(.hidden)');
    assert.match(await page.locator('#error').textContent(),/暂时不可用/);
    assert.ok(!await page.locator('#analyzeBtn').isDisabled());
    await page.unroute('**/api/models');await page.route('**/api/models', route=>route.fulfill({status:503,json:{}}));
    await page.reload(); await page.waitForFunction(()=>document.getElementById('modelStatus').textContent.includes('暂时不可用'));
    assert.ok(await page.locator('#modelSelect').isDisabled());assert.equal(errors.length,0, errors.join('\n'));
    console.log('PASS: demo, form submission, selected model payload, busy guard, real wait display, tabs/keyboard, copy notices, long plan, evidence expansion/escaping, left-aligned multiline impact scope, transparent information rail, 390/768/1024 responsive layouts, server errors and model-catalog failure; no page errors. UI fixtures do not call DeepSeek.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
