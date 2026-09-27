// Real opt-in live acceptance: no mocked API, one actual analysis request.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const out=process.env.ISSUEGATE_QA_OUTPUT || path.join(__dirname,'../artifacts/ux-upgrade');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1600,height:1200},permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/#demo');
  await page.waitForFunction(()=>document.getElementById('backend-status').textContent.includes('已连接'));
  await page.waitForFunction(()=>!document.getElementById('model-select').disabled,{},{timeout:15000});
  const catalog=await (await context.request.get('http://127.0.0.1:8000/api/models')).json();
  fs.writeFileSync(path.join(out,'live-model-catalog.json'),JSON.stringify(catalog,null,2));
  console.log('Real model catalog:',catalog.source,catalog.models.map(m=>m.id).join(', '));
  await page.locator('#example-url').click();
  const responsePromise=page.waitForResponse(r=>r.url().endsWith('/api/analyze')&&r.request().method()==='POST',{timeout:610000});
  const start=Date.now();await page.locator('#analyze-btn').click();
  await page.screenshot({path:path.join(out,'live-loading.png'),fullPage:true});
  assert.equal(await page.locator('#analysis-results').isVisible(),false);
  console.log('Real Live request submitted for langgraph #8866.');
  const response=await responsePromise;const result=await response.json();
  fs.writeFileSync(path.join(out,'live-result.json'),JSON.stringify(result,null,2));
  const requestWallClockSeconds=(Date.now()-start)/1000;
  console.log('Live response:',response.status(),'seconds:',requestWallClockSeconds,'route:',result.route,'evidence:',result.evidence?.length);
  assert.equal(response.status(),200);await page.locator('#analysis-results').waitFor({state:'visible'});
  assert.equal(result.issue.number,8866);assert.ok(result.evidence.length>0);
  assert.ok(await page.locator('#reply-text').inputValue());
  fs.writeFileSync(path.join(out,'reply-zh.txt'),await page.locator('#reply-text').inputValue());
  await page.locator('#reply-language').selectOption('en');const reply=await page.locator('#reply-text').inputValue();
  fs.writeFileSync(path.join(out,'reply-en.txt'),reply);assert.match(reply,/Thank you/);
  await page.locator('#copy-reply').click();assert.equal((await page.evaluate(()=>navigator.clipboard.readText())).replace(/\r\n/g,'\n'),reply);
  await page.locator('#reply-language').selectOption('zh');
  for(const width of [1440,1600,1920]){
    await page.setViewportSize({width,height:1200});await page.evaluate(()=>scrollTo(0,0));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(out,`live-${width}.png`),fullPage:true});
  }
  const evidenceTabs=await page.locator('.ev-tab').count();for(let i=0;i<evidenceTabs;i++)await page.locator('.ev-tab').nth(i).click();
  await page.locator('#tab-all').click();await page.locator('.evidence-detail summary').first().click();
  assert.equal(await page.locator('.evidence-detail').first().getAttribute('open'),'');
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'live-verification.json'),JSON.stringify({status:response.status(),url:result.issue.url,model:result.model_used,mode:result.analysis_mode,route:result.route,evidence:result.evidence.length,requestWallClockSeconds,verificationElapsedSeconds:(Date.now()-start)/1000,replyLanguages:['zh','en'],copyVerified:true,tabsVerified:true,viewports:[1440,1600,1920],pageErrors:errors},null,2));
  console.log('Real Live acceptance passed.');await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
