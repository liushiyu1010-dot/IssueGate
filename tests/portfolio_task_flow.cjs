const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = 'http://127.0.0.1:4173';
const output = process.env.ISSUEGATE_QA_OUTPUT || path.join(__dirname, '../.test-portfolio-task-flow');
fs.mkdirSync(output, {recursive:true});

const model = 'deepseek-v4-pro';
const fixture = {
  issue:{repository:'test/repo',number:12,url:'https://github.com/test/repo/issues/12',title:'Synthetic task fixture',body:'Test issue body'},
  route:'needs_info',conclusion:'需要补充环境与复现信息。',missing_information:['Python version'],next_action:'request_more_info',
  evidence:[{id:'E1',kind:'current_issue',title:'Current issue',url:'https://github.com/test/repo/issues/12',excerpt:'Test issue body'}],
  decision:{disposition:'needs_info',summary:'Need context'},maintenance_plan:null,
  tool_trace:[{tool:'fetch_issue'}],eval_trace:[{sufficient_for_resolution:true,sufficient_for_coding:false}],
  tool_calls:1,replan_count:0,model_used:model,analysis_mode:'deepseek',warnings:[],
  model_calls:[
    {stage:'retrieval',requested_model:model,returned_model:model,status:'succeeded',parse_status:'ok',elapsed_ms:900},
    {stage:'synthesis',requested_model:model,returned_model:model,status:'succeeded',parse_status:'ok',elapsed_ms:1400},
  ],
  embedding_provider:'bge-m3',semantic_query_count:1,vector_hit_count:2,retrieval_methods_used:['vector'],
};
const catalog = {models:[{id:'deepseek-flash',name:'DeepSeek Flash'},{id:model,name:'DeepSeek V4 Pro'}],default_model:'deepseek-flash',source:'remote',llm_enabled:true};
const task = (taskId,status,extra={})=>({task_id:taskId,status,stage:status==='succeeded'?'succeeded':'queued',model,diagnostics:{},...extra});

async function configure(page, {onTaskCreate,onPoll}={}) {
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(8000);
  await page.route('**/api/health',route=>route.fulfill({json:{status:'ok',embedding_status:'ready'}}));
  await page.route('**/api/models',route=>route.fulfill({json:catalog}));
  await page.route('**/api/analysis-tasks',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    await onTaskCreate(route);
  });
  await page.route('**/api/analysis-tasks/*',async route=>onPoll(route));
}

async function main() {
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1050}});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const requests=[];page.on('request',request=>{if(request.url().includes('/api/'))requests.push(request);});
  let submitted=null, idempotencyKey=null, taskGets=0, resolveFirstPoll;
  let firstPollSeen=new Promise(resolve=>{resolveFirstPoll=resolve;});
  await configure(page,{
    onTaskCreate:async route=>{
      submitted=route.request().postDataJSON();
      idempotencyKey=route.request().headers()['idempotency-key'];
      await route.fulfill({status:202,json:task('task-success','queued',{stage:'queued',poll_after_ms:10})});
    },
    onPoll:async route=>{
      taskGets++;
      resolveFirstPoll(route);
      await new Promise(()=>{});
    },
  });
  await page.goto(base+'/#home');
  await page.locator('#home h1').waitFor({state:'visible'});
  await page.locator('[data-nav="demo"]').click();
  await page.waitForFunction(()=>!document.getElementById('model-select').disabled);
  await page.locator('#model-select').selectOption(model);
  await page.locator('#url-input').fill(fixture.issue.url);
  const submittedRequestPromise=page.waitForRequest(request=>request.url().includes('/api/analyze')||request.url().includes('/api/analysis-tasks'),{timeout:5000});
  const firstPollRequestPromise=page.waitForRequest(request=>request.url().includes('/api/analysis-tasks/task-success'),{timeout:5000});
  await page.locator('#analyze-btn').click();
  const submittedRequest=await submittedRequestPromise;
  assert.equal(new URL(submittedRequest.url()).pathname,'/api/analysis-tasks','Live analysis must enqueue a background task instead of calling the legacy synchronous endpoint');
  assert.equal(submitted.issue_url,fixture.issue.url);
  assert.equal(submitted.model,model);
  assert.equal('github_token' in submitted,false);
  assert.ok(idempotencyKey&&idempotencyKey.length>=8,'Each task submission must include an idempotency key');
  await firstPollRequestPromise;
  const firstPoll=await firstPollSeen;
  assert.ok(taskGets>=1,'The browser polls the accepted analysis task');
  const progressNote=page.locator('#explain-flow-footnote');
  await progressNote.waitFor({state:'visible'});
  await page.waitForTimeout(1250);
  assert.equal(await progressNote.isVisible(),true,'The analysis progress stays visible while the task is running across timer ticks');
  assert.match(await progressNote.innerText(),/在线任务进度/,'The fixed progress area retains its current task stage');
  await firstPoll.fulfill({json:task('task-success','succeeded',{result:fixture,diagnostics:{embedding_provider:'bge-m3',semantic_query_count:1,vector_hit_count:2}})});
  await page.locator('#analysis-results').waitFor({state:'visible'});
  assert.match(await page.locator('#result-panel').innerText(),/暂时不建议直接进入开发/);
  const runDetails=await page.locator('#run-details').innerText();
  assert.match(runDetails,/DeepSeek 规划\s+成功/);
  assert.match(runDetails,/DeepSeek 合成\s+成功/);
  assert.match(runDetails,/BGE-M3 实际查询\s+1/);
  assert.match(runDetails,/BGE-M3 向量命中\s+2/);
  assert.deepEqual(await page.evaluate(()=>Object.values(localStorage)),['task-success'],'Only the acknowledged task ID is stored locally');
  process.stdout.write('success proof verified\n');

  const failedContext=await browser.newContext({viewport:{width:1440,height:1050}});
  const failedPage=await failedContext.newPage();
  await configure(failedPage,{
    onTaskCreate:route=>route.fulfill({status:202,json:task('task-failed','queued',{stage:'queued',poll_after_ms:10})}),
    onPoll:route=>route.fulfill({json:task('task-failed','failed',{stage:'failed',error_code:'deepseek_timeout',error_summary:'DeepSeek 请求超时。'})}),
  });
  await failedPage.goto(base+'/#demo');
  await failedPage.waitForFunction(()=>!document.getElementById('model-select').disabled);
  await failedPage.locator('#url-input').fill(fixture.issue.url);
  await failedPage.locator('#analyze-btn').click();
  await failedPage.waitForFunction(()=>document.getElementById('analysis-status').textContent.includes('deepseek_timeout'));
  assert.equal(await failedPage.locator('#analysis-results').isVisible(),false,'A failed DeepSeek task must not render as a successful online result');
  assert.ok(await failedPage.locator('#analysis-status button[type="submit"]').count(),'A failed task offers a fresh analysis action');
  process.stdout.write('explicit task failure verified\n');

  const incompleteContext=await browser.newContext({viewport:{width:1440,height:1050}});
  const incompletePage=await incompleteContext.newPage();
  const incomplete={...fixture,model_calls:[],semantic_query_count:0};
  await configure(incompletePage,{
    onTaskCreate:route=>route.fulfill({status:202,json:task('task-incomplete','queued',{stage:'queued',poll_after_ms:10})}),
    onPoll:route=>route.fulfill({json:task('task-incomplete','succeeded',{result:incomplete,diagnostics:{embedding_provider:'none',semantic_query_count:0,vector_hit_count:0}})}),
  });
  await incompletePage.goto(base+'/#demo');
  await incompletePage.waitForFunction(()=>!document.getElementById('model-select').disabled);
  await incompletePage.locator('#url-input').fill(fixture.issue.url);
  await incompletePage.locator('#analyze-btn').click();
  await incompletePage.waitForFunction(()=>document.getElementById('analysis-status').textContent.includes('analysis_proof_incomplete'));
  assert.equal(await incompletePage.locator('#analysis-results').isVisible(),false,'A nominal success without DeepSeek and BGE-M3 proof must be rejected');
  process.stdout.write('missing-proof rejection verified\n');

  const recoveryContext=await browser.newContext({viewport:{width:1440,height:1050}});
  const recoveryPage=await recoveryContext.newPage();
  let recoveryPosts=0,logicalTasks=0;const recoveryKeys=[],acceptedByKey=new Map();
  await configure(recoveryPage,{
    onTaskCreate:async route=>{
      recoveryPosts++;const key=route.request().headers()['idempotency-key'];recoveryKeys.push(key);
      if(!acceptedByKey.has(key)){logicalTasks++;acceptedByKey.set(key,'task-recovered');}
      if(recoveryPosts===1){await route.abort('failed');return;}
      await route.fulfill({status:202,json:task(acceptedByKey.get(key),'queued',{stage:'queued',poll_after_ms:10})});
    },
    onPoll:route=>route.fulfill({json:task('task-recovered','succeeded',{result:fixture,diagnostics:{embedding_provider:'bge-m3',semantic_query_count:1,vector_hit_count:2}})}),
  });
  await recoveryPage.goto(base+'/#demo');
  await recoveryPage.waitForFunction(()=>!document.getElementById('model-select').disabled);
  await recoveryPage.locator('#model-select').selectOption(model);
  await recoveryPage.locator('#url-input').fill(fixture.issue.url);
  await recoveryPage.locator('#analyze-btn').click();
  await recoveryPage.waitForFunction(()=>document.getElementById('analysis-status').textContent.includes('分析失败'));
  assert.ok(await recoveryPage.evaluate(()=>sessionStorage.getItem('issuegate:pending-analysis-submission')),'An uncertain submission keeps its original idempotency key');
  assert.deepEqual(await recoveryPage.evaluate(()=>Object.values(localStorage)),[],'An unacknowledged task ID is not invented');
  await recoveryPage.reload();
  const replayDeadline=Date.now()+5000;
  while(recoveryPosts<2&&Date.now()<replayDeadline)await recoveryPage.waitForTimeout(20);
  await recoveryPage.waitForTimeout(500);
  if(await recoveryPage.locator('#analysis-results').isHidden())process.stdout.write(JSON.stringify(await recoveryPage.evaluate(()=>({status:document.getElementById('analysis-status').innerText,resultsHidden:document.getElementById('analysis-results').hidden,storage:Object.values(localStorage),pending:sessionStorage.getItem('issuegate:pending-analysis-submission')}))));
  await recoveryPage.waitForFunction(()=>document.getElementById('analysis-results').hidden===false);
  assert.equal(recoveryPosts,2,'Refresh retries only the unacknowledged create request');
  assert.equal(logicalTasks,1,'Server idempotency leaves one logical analysis task after response loss');
  assert.equal(new Set(recoveryKeys).size,1,'Recovery reuses the original idempotency key');
  assert.deepEqual(await recoveryPage.evaluate(()=>Object.values(localStorage)),['task-recovered'],'Only the acknowledged task ID is stored');
  assert.equal(await recoveryPage.evaluate(()=>sessionStorage.getItem('issuegate:pending-analysis-submission')),null,'The pending request clears after a task ID arrives');
  process.stdout.write('idempotent refresh recovery verified\n');
  await failedContext.close();await incompleteContext.close();await recoveryContext.close();

  const resources=await page.evaluate(()=>({
    stylesheet:[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.href),
    scripts:[...document.scripts].map(script=>script.src),
    background:getComputedStyle(document.body).backgroundColor,
    title:document.title,
  }));
  assert.ok(resources.stylesheet.some(url=>url.includes('styles.css?v=20261104-online-analysis-v1')),'The restored current stylesheet has a new cache version');
  assert.ok(resources.scripts.some(url=>url.includes('app.js?v=20261104-progress-stable-v2')),'The corrected task client has a new cache version');
  assert.match(resources.title,/IssueGate/);
  const channels=resources.background.match(/\d+(?:\.\d+)?/g)?.map(Number)||[];
  assert.ok(channels.length>=3&&Math.min(...channels)>170,'The homepage keeps the recent light visual theme');
  await page.locator('[data-nav="download"]').click();
  await page.locator('#download.active').waitFor({state:'visible'});
  const release=await page.evaluate(()=>window.ISSUEGATE_DOWNLOAD_RELEASE);
  assert.equal(release.status,'verified','The light site must include its verified desktop-client release metadata');
  const downloadAction=page.locator('#release-action [data-download-action]');
  await page.waitForFunction(()=>document.querySelector('#release-action [data-download-action]')?.getAttribute('aria-disabled')==='false');
  assert.equal(await downloadAction.getAttribute('href'),release.url,'The current site download page must link to its desktop client');
  assert.equal(await downloadAction.getAttribute('download'),release.filename);
  const downloadResponse=await page.request.head(new URL(release.url,base).toString());
  assert.equal(downloadResponse.status(),200,'The desktop-client download must be served by the current site');
  assert.equal(Number(downloadResponse.headers()['content-length']),release.sizeBytes);
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(output,'task-flow.json'),JSON.stringify({passed:true,taskGets,model,idempotencyKeyPresent:Boolean(idempotencyKey),pageErrors:errors,resources},null,2));

  await context.close();
  await browser.close();
  process.stdout.write('Portfolio task flow passed.\n');
}

main().catch(error=>{console.error(error);process.exit(1);});
