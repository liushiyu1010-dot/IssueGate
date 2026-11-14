const {chromium}=require('playwright');
const assert=require('node:assert/strict');

const base=process.env.ISSUEGATE_TEST_BASE||'http://127.0.0.1:4173';
const browserChannel=process.env.ISSUEGATE_BROWSER_CHANNEL||'chrome';
const useLiveApi=process.env.ISSUEGATE_USE_LIVE_API==='1';
const catalog={
  models:[{id:'deepseek-flash',name:'DeepSeek Flash',description:'在线模型',recommended:true}],
  default_model:'deepseek-flash',
  source:'verified',
  llm_enabled:true,
  message:'Synthetic compatibility fixture',
};

(async()=>{
  const browser=await chromium.launch({channel:browserChannel,headless:true});
  try{
    const page=await browser.newPage();
    const pageErrors=[];
    page.on('pageerror',error=>pageErrors.push(error.message));
    await page.addInitScript(()=>{
      Object.defineProperty(AbortSignal,'timeout',{value:undefined,configurable:true});
    });
    if(!useLiveApi){
      await page.route('**/api/health',route=>route.fulfill({json:{status:'ok',llm_enabled:true,embedding_status:'ready'}}));
      await page.route('**/api/models',route=>route.fulfill({json:catalog}));
      await page.route('**/api/embedding-status',route=>route.fulfill({json:{status:'ready',ready:true,provider:'bge-m3'}}));
    }

    await page.goto(`${base}/#demo`);
    await page.waitForFunction(()=>document.getElementById('backend-status')?.textContent.includes('已连接'),null,{timeout:5000});
    await page.waitForFunction(()=>document.querySelector('#model-select option')?.value==='deepseek-flash',null,{timeout:5000});
    assert.match(await page.locator('#embedding-status').textContent(),/语义检索已启用/);
    assert.match(await page.locator('#model-hint').textContent(),/模型目录/);
    assert.deepEqual(pageErrors,[],'The page must not throw browser compatibility errors');
  }finally{
    await browser.close();
  }
  console.log('Edge timeout API compatibility passed.');
})().catch(error=>{console.error(error);process.exit(1);});
