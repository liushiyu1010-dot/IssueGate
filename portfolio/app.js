// Presentation only; decisions, retrieval and policies belong to the existing backend.
(function () {
  'use strict';
  const P = window.IssueGatePresentation;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Production is served by the same FastAPI process as the portfolio. The
  // local 4173 development override is provided by config.js.
  const API = (window.ISSUEGATE_API_BASE_URL || window.location.origin).replace(/\/$/, '');
  const label = r => P.routes[r] || r || '未返回';
  const link = (url, title) => P.safeUrl(url) ? `<a href="${esc(P.safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(title)} <span class="icon-external" aria-hidden="true"></span></a>` : esc(title);
  const sections = ['home','demo','evaluation','architecture','about'];
  let mode = 'live', cases = [], replayIndex = 0, result = null, evidenceTab = 'all';
  let controller = null, requestId = 0, timer = null, copyTimer = null, healthId = 0, embeddingTimer = null;
  let busy = false, attempted = false, connected = null, catalog = null, replyDrafts = {};
  function route() {
    const name = sections.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
    sections.forEach(s => $(s).classList.toggle('active', s === name));
    document.querySelectorAll('[data-nav]').forEach(a => {
      a.classList.toggle('active', a.dataset.nav === name);
      if (a.dataset.nav === name) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
    });
    window.scrollTo(0,0);
  }
  window.addEventListener('hashchange', route); route();
  document.querySelectorAll('[data-gh]').forEach(a => {
    if (P.safeUrl(window.ISSUEGATE_REPO_URL)) { a.hidden=false; a.href=P.safeUrl(window.ISSUEGATE_REPO_URL); a.target='_blank'; a.rel='noopener noreferrer'; }
    else { a.hidden=true; }
  });
  function status(title, detail='', error=false) {
    $('analysis-status').hidden=!title;
    $('analysis-status').classList.toggle('error',error);
    $('analysis-status').innerHTML=title ? `<div><strong>${esc(title)}</strong><p>${esc(detail)}</p>${title==='等待分析'?'<ol class="empty-steps"><li>粘贴 Issue</li><li>检索 Evidence</li><li>获取开发准入结果</li></ol>':''}</div><div class="status-actions">${error&&mode==='live'?'<button class="btn compact" type="submit" form="live-input">重新分析</button>':''}<button class="btn compact" type="button" data-open-replay>查看 Replay 示例 <span class="icon-arrow" aria-hidden="true"></span></button></div>` : '';
    $('analysis-status').querySelector('[data-open-replay]')?.addEventListener('click',()=>setMode('replay'));
  }
  function clearResults() {
    result=null; replyDrafts={}; evidenceTab='all'; $('analysis-results').hidden=true;
    ['issue-panel','timeline','evidence-panel','evidence-tabs','evidence-count','sufficiency-panel','guardrail-panel','result-panel','run-details','copy-status'].forEach(id=>$(id).replaceChildren());
    $('reply-text').value=''; $('reply-language').value='zh'; $('copy-reply').textContent='复制回复';
    clearTimeout(copyTimer); document.querySelector('.run-details').open=false;
    if(mode==='live')renderExplainFlow('idle');
  }
  function updateControls() {
    $('analyze-btn').disabled=busy;
    $('analyze-btn').innerHTML=busy?'分析中…':attempted?'再次分析 <span class="icon-external" aria-hidden="true"></span>':'开始分析 <span class="icon-external" aria-hidden="true"></span>';
    $('url-input').disabled=busy; $('model-select').disabled=busy || !catalog?.llm_enabled || catalog.models.length<=1;
    $('refresh-backend').disabled=busy; $('example-url').disabled=busy;
  }
  function idleStatus() {
    if(connected===false)status('还没有启动 IssueGate','双击项目文件夹中的“启动 IssueGate.cmd”即可自动启动；也可以先查看真实冻结案例。');
    else status('等待分析','粘贴公开 GitHub Issue URL，选择模型，然后开始分析。');
  }
  const explainLabels=['读取 Issue','查找相关信息','判断信息是否足够','执行开发准入检查','生成下一步'];
  function renderExplainFlow(state='idle', currentResult=null, original=null) {
    const steps=[...document.querySelectorAll('[data-explain-step]')], connectors=[...document.querySelectorAll('.explain-connector')];
    const done=new Set(), flowResult=state==='loading' ? P.flowSteps('loading',currentResult||{}) : P.flowSteps(state==='replay'?'response':'response',{...(currentResult||{}),timeline:original?.timeline || currentResult?.timeline}); let current=-1;
    flowResult.forEach(s=>{if(s.state==='complete'||s.state==='blocked')done.add(s.index);});
    current=state==='loading'?0:[...done].sort((a,b)=>a-b).at(-1) ?? -1;
    const stateLabel=state==='loading'?'正在执行分析流程':state==='response'?'分析完成':state==='replay'?'已加载冻结案例':'等待你开始分析';
    $('explain-flow-state').textContent=stateLabel;
    steps.forEach((step,i)=>{
      const classes=['explain-step']; if(done.has(i))classes.push('is-complete'); if(i===current && !done.has(i))classes.push('is-current'); if(state==='idle'&&i===0)classes.push('is-current');
      step.className=classes.join(' '); step.setAttribute('aria-label',`${String(i+1).padStart(2,'0')} ${explainLabels[i]} · ${done.has(i)?'已完成':i===current?'进行中':'等待'}`);
    });
    connectors.forEach((connector,i)=>connector.classList.toggle('is-complete',done.has(i)&&done.has(i+1)));
  }
  function renderReplayStory(demo) {
    const story=P.replayStory(demo);
    $('replay-story').innerHTML=`<div class="story-head"><div><span class="eyebrow">案例背景 · ${esc(story.capability)}</span><h2>先了解这次案例，再看判断结果</h2><p class="story-situation">${esc(story.situation)}</p></div><button type="button" class="btn compact story-action">开始查看判断 <span class="icon-arrow" aria-hidden="true"></span></button></div><div class="story-grid"><div><span class="meta">发生了什么？</span><p>${esc(story.situation)}</p></div><div><span class="meta">这次要判断什么？</span><p>${esc(story.question)}</p></div><div><span class="meta">IssueGate 找到了什么？</span><p>${esc(story.found)}</p></div><div><span class="meta">最终要看什么？</span><p>${esc(story.finalDetail)}</p></div></div><div class="story-result"><span class="meta">冻结案例最终路线</span><strong>${esc(story.final)}</strong><span class="route-en">${esc(story.route)}</span></div>`;
    $('replay-story').querySelector('.story-action').addEventListener('click',()=>{$('analysis-results').scrollIntoView({behavior:'smooth',block:'start'});});
  }
  function setMode(next) {
    if(next===mode)return;
    requestId++; controller?.abort(); controller=null; clearInterval(timer); busy=false;
    clearResults(); $('loading-panel').hidden=true; mode=next;
    $('live-input').hidden=mode!=='live'; $('case-selector').hidden=mode!=='replay'; $('replay-banner').hidden=mode!=='replay'; $('explain-flow').hidden=mode!=='live'; $('replay-story').hidden=mode!=='replay';
    document.querySelectorAll('.mode-btn').forEach(b=>{b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode));});
    $('workspace-mode-label').textContent=mode==='live'?'在线分析 / Live':'冻结案例 / Replay';
    $('demo-sub').textContent=mode==='live'?'粘贴公开 GitHub Issue，IssueGate 会先查找真实依据，再告诉你是否适合直接交给 Coding Agent。':'先看一个真实冻结案例：了解它遇到了什么问题、找到了什么依据，以及为什么得到这个结果。';
    if(mode==='replay'){if(cases.length)renderReplay(cases[replayIndex]);else status('示例尚未就绪','请稍后重试或返回在线分析。');}
    else {renderExplainFlow('idle');idleStatus();}
    updateControls();
  }
  document.querySelectorAll('[data-mode]').forEach(el=>el.addEventListener('click',()=>setMode(el.dataset.mode)));
  async function refreshBackend() {
    const id=++healthId; $('backend-status').textContent='○ Backend 检测中';
    $('backend-status').className='backend-status';
    const results=await Promise.allSettled([
      fetch(`${API}/api/health`,{signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)throw Error();return r.json();}),
      fetch(`${API}/api/models`,{signal:AbortSignal.timeout(10000)}).then(r=>{if(!r.ok)throw Error();return r.json();}),
    ]);
    if(id!==healthId)return;
    connected=results[0].status==='fulfilled' && results[0].value.status==='ok';
    $('backend-status').textContent=connected?'● Backend 已连接':'○ Backend Offline · 未连接';
    $('backend-status').className='backend-status '+(connected?'ok':'off');
    const embedding=results[0].status==='fulfilled' && results[0].value.embedding_status
      ? {status: results[0].value.embedding_status}
      : null;
    const embeddingNode=$('embedding-status');
    if (embeddingNode) {
      if (embedding?.status==='ready') {
        embeddingNode.textContent='语义检索已启用';
        clearInterval(embeddingTimer);
      } else if (embedding?.status==='failed') {
        embeddingNode.textContent='语义模型准备失败 · 当前使用快速关键词检索';
        clearInterval(embeddingTimer);
      } else if (embedding?.status==='disabled') {
        embeddingNode.textContent='当前使用快速关键词检索';
        clearInterval(embeddingTimer);
      } else if (!embedding) {
        embeddingNode.textContent='语义检索状态暂不可用';
        clearInterval(embeddingTimer);
      } else if (connected) {
        embeddingNode.textContent='语义模型准备中 · 当前使用快速关键词检索';
      } else {
        embeddingNode.textContent='公开 Issue · 只读分析';
      }
    }
    const old=$('model-select').value;
    catalog=results[1].status==='fulfilled' && Array.isArray(results[1].value.models)?results[1].value:null;
    if(catalog?.llm_enabled && catalog.models.length){
      $('model-select').innerHTML=catalog.models.map(m=>`<option value="${esc(m.id)}">${esc(m.name||m.id)}${m.id===catalog.default_model?' · 默认':''}</option>`).join('');
      $('model-select').value=catalog.models.some(m=>m.id===old)?old:catalog.default_model||catalog.models[0].id;
      if(!$('model-select').value)$('model-select').selectedIndex=0;
      $('model-hint').textContent=`${catalog.models.length===1?'当前模型 · Default Runtime':'模型来自 Backend 目录'}${catalog.source==='fallback'?' · 回退目录，账号可用性尚未验证。':' · 实际运行模型以结果为准。'}`;
    } else {
      $('model-select').innerHTML='<option value="">使用默认模型</option>';
      $('model-hint').textContent=catalog?'模型目录报告 LLM 未启用；本次使用后端默认配置，实际运行模式以返回结果为准。':'模型目录暂不可用，使用后端默认配置；可刷新连接重试。';
    }
    updateControls(); if(mode==='live'&&!busy&&!result&&!attempted)idleStatus();
  }
  $('refresh-backend').addEventListener('click',refreshBackend);
  embeddingTimer=setInterval(refreshBackend,3000);
  refreshBackend();
  $('example-url').addEventListener('click',()=>{$('url-input').value='https://github.com/langchain-ai/langgraph/issues/8866';$('url-input').focus();});
  const stages=[['读取问题','等待读取 Issue'],['查找相关信息','等待查找源码、文档和讨论'],['判断信息是否足够','等待充分性判断'],['执行开发准入检查','等待最终准入检查'],['生成下一步','等待生成回复方向']];
  function timeline(items,target=$('timeline')) {
    target.innerHTML=items.map((t,i)=>`<div class="tl-item ${esc(t.state)}"><span class="tl-number">${String(i+1).padStart(2,'0')}</span><div><div class="tl-title">${esc(t.title)} <span class="stage-state">${esc(({complete:'已完成',waiting:'等待结果',running:'进行中',blocked:'未通过'})[t.state]||'等待结果')}</span></div><div class="tl-detail">${esc(t.detail)}</div></div></div>`).join('');
  }
  function renderEvidence() {
    const entries=P.list(result.evidence);
    const tabs=[['all','全部'],['current','当前 Issue'],['comments','评论'],['docs','文档'],['code','源码'],['history','历史 Issue']];
    if(entries.some(e=>P.evidenceType(e,result.issue)==='other'))tabs.push(['other','其他']);
    const count=key=>entries.filter(e=>key==='all'||P.evidenceType(e,result.issue)===key).length;
    $('evidence-count').textContent=`检索到 ${entries.length} 条依据`;
    $('evidence-tabs').innerHTML=tabs.map(([key,title])=>`<button type="button" role="tab" id="tab-${key}" aria-selected="${key===evidenceTab}" aria-controls="evidence-panel" tabindex="${key===evidenceTab?0:-1}" data-tab="${key}" class="ev-tab ${key===evidenceTab?'active':''}">${title} <span>${count(key)}</span></button>`).join('');
    $('evidence-panel').setAttribute('aria-labelledby','tab-'+evidenceTab);
    const filtered=entries.filter(e=>evidenceTab==='all'||P.evidenceType(e,result.issue)===evidenceTab);
    $('evidence-panel').innerHTML=filtered.length?filtered.map(e=>`<article class="ev-item"><div class="ev-head"><span class="ev-kind">${esc(tabs.find(([k])=>k===P.evidenceType(e,result.issue))?.[1]||e.kind)}</span></div><h3 class="ev-title">${esc(e.title)}</h3><div class="ev-source">${link(e.url,e.path||e.url||'来源未返回')}</div><p class="evidence-why"><strong>为什么与当前判断有关？</strong>${esc(P.evidenceWhy(e,result.issue))}</p><details class="evidence-detail"><summary><span class="ev-excerpt">${esc(e.excerpt||'本次未返回摘要。')}</span><span class="expand-label"><span class="when-closed">展开详情</span><span class="when-open">收起详情</span></span></summary><span class="ev-id">Evidence ID: ${esc(e.id)}</span><div class="ev-full">${esc(e.excerpt||'本次未返回摘要。')}</div>${e.retrieval_method?`<p class="meta">检索方式：${esc(e.retrieval_method)}</p>`:''}</details></article>`).join(''):'<p class="note empty-evidence">此分类没有返回 Evidence。</p>';
    $('evidence-panel').scrollTop=0;
    $('evidence-tabs').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{evidenceTab=b.dataset.tab;renderEvidence();$('tab-'+evidenceTab).focus();}));
  }
  $('evidence-tabs').addEventListener('keydown',e=>{
    const buttons=[...$('evidence-tabs').querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
    if(i<0||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length].click();
  });
  function checkRow(name,value,yes='已具备',no='不充分') {
    return `<div class="check-item"><span>${esc(name)}</span><span class="${value===true?'ok':value===false?'warn':'unknown'}">${value===true?'✓ '+yes:value===false?'! '+no:'— 未返回'}</span></div>`;
  }
  function renderReply() {
    clearTimeout(copyTimer); $('copy-reply').textContent='复制回复';
    const language=$('reply-language').value;
    $('reply-text').value=replyDrafts[language]??P.reply(result,language);
    $('reply-note').textContent=language==='en'?'English template · Source facts retain their original wording. Editable; copy only.':'根据当前判断生成 · 可编辑后复制，不会自动发送。';
    $('copy-status').textContent='';
  }
  $('reply-text').addEventListener('input',()=>{replyDrafts[$('reply-language').value]=$('reply-text').value;clearTimeout(copyTimer);$('copy-reply').textContent='复制回复';$('copy-status').textContent='';});
  $('reply-language').addEventListener('change',renderReply);
  $('copy-reply').addEventListener('click',async()=>{
    const sourceResult=result,text=$('reply-text').value,language=$('reply-language').value;let copied=false;
    const isCurrent=()=>sourceResult===result && text===$('reply-text').value && language===$('reply-language').value;
    try{await navigator.clipboard.writeText(text);copied=true;}
    catch{if(!isCurrent())return;const field=$('reply-text');field.focus();field.select();try{copied=document.execCommand('copy');}catch{copied=false;}}
    if(!isCurrent())return;
    $('copy-reply').textContent=copied?'✓ 已复制':'复制回复';
    $('copy-status').textContent=copied?'已复制当前编辑内容。':'浏览器未允许自动复制，文本已选中，请按 Ctrl+C（Mac：⌘C）。';
    clearTimeout(copyTimer);copyTimer=setTimeout(()=>{$('copy-reply').textContent='复制回复';},1800);
  });
  function render(r,{replay=false,elapsed=null,original=null}={}) {
    result=r;$('result-panel').dataset.route=r.route;$('loading-panel').hidden=true;status('');$('analysis-results').hidden=false;
    const ready=r.route==='ready_for_coding',known=Object.hasOwn(P.routes,r.route);
    const routeInfo=P.routeExplanation(r.route,{...r,evidence:r.evidence,guardrail:r.guardrail,possibly_related:r.possibly_related});
    const admission=String(original?.guardrail?.admission || r.guardrail?.admission || '未返回').toUpperCase();
    const admissionKnown=['APPROVED','BLOCKED'].includes(admission);
    const last=P.list(r.eval_trace).at(-1),assessment=P.sufficiency(r),next=routeInfo.next;
    const missing=P.texts(r.missing_information);
    const admissionCopy=admission==='APPROVED'?'允许继续准备方案':admission==='BLOCKED'?'暂不放行':'等待结果';
    const whyLabel=ready?'为什么可以进入开发？':r.route==='docs_help'?'为什么先看文档？':r.route==='duplicate_review'?'为什么需要人工确认？':'为什么现在还不能进入开发？';
    $('result-panel').innerHTML=`<div class="summary-top"><span class="eyebrow">${replay?'REPLAY / 冻结记录':'LIVE / 本次分析结果'}</span><span class="meta">${elapsed===null?'示例运行':'本次请求耗时：'+elapsed.toFixed(1)+'s'}</span></div><div class="summary-main"><div><h2 class="result-route ${esc(r.route)}">${esc(routeInfo.headline)}</h2><span class="route-en">结果路线：${esc(label(r.route))} · ${esc(r.route)}</span></div><span class="admission ${admission==='APPROVED'?'approved':admission==='BLOCKED'?'blocked':''}">${esc(admissionCopy)}</span></div><div class="result-explanation"><div><span class="meta">发生了什么？</span><p>${esc(r.issue?.title||'Issue 标题未返回')} · ${esc(r.issue?.repository||[r.issue?.owner,r.issue?.repo].filter(Boolean).join('/')||'仓库未返回')} #${esc(r.issue?.number||'')}</p></div><div><span class="meta">${esc(whyLabel)}</span><p>${esc(routeInfo.detail)}</p></div></div>${missing.length?`<div class="missing-info"><span class="meta">还需要补充</span><ul>${missing.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></div>`:''}<div class="result-next-action"><span class="meta">下一步做什么？</span><strong>${esc(next)}</strong></div><div class="summary-facts"><span>最终结果 <b>${esc(admissionCopy)}</b></span><span>判断依据 <b>${P.list(r.evidence).length} 条</b></span><span>技术路线 <b>${esc(r.route||'未返回')}</b></span></div>`;
    const repository=r.issue?.repository || [r.issue?.owner,r.issue?.repo].filter(Boolean).join('/');
    $('issue-panel').innerHTML=`<p class="meta">${link(r.issue?.url,`${repository} #${r.issue?.number||''}`)}</p><h3 class="issue-title">${esc(r.issue?.title||'未返回标题')}</h3>${r.issue?.body?`<details class="issue-body"><summary>查看 Issue 正文</summary><p>${esc(r.issue.body)}</p></details>`:''}`;
    if(original){
      const source=P.list(original.timeline), find=name=>source.find(t=>String(t.step||'').toLowerCase().includes(name)), done=t=>t?.status==='completed', blocked=t=>t?.status==='blocked';
      const observe=find('observe'), plan=find('plan'), retrieve=find('retrieve'), assess=find('assessment'), decide=find('decision'), guard=find('guardrail');
      timeline([
        {title:'读取问题',detail:observe?.detail||'冻结记录未返回读取详情',state:done(observe)?'complete':'waiting'},
        {title:'查找相关信息',detail:[plan?.detail,retrieve?.detail].filter(Boolean).join('；')||'冻结记录未返回检索详情',state:done(plan)||done(retrieve)?'complete':'waiting'},
        {title:'判断信息是否足够',detail:assess?.detail||'冻结记录未返回充分性详情',state:done(assess)?'complete':'waiting'},
        {title:'执行开发准入检查',detail:guard?.detail||decide?.detail||'冻结记录未返回准入详情',state:blocked(guard)?'blocked':done(guard)||done(decide)?'complete':'waiting'},
        {title:'生成下一步',detail:routeInfo.next,state:known?'complete':'waiting'},
      ]);
    }
    else{
      const trace=P.list(r.tool_trace),tools=trace.map(t=>t.tool).filter(Boolean);
      const retrieved=trace.filter(t=>['history','docs','code','discussion','search_issues','search_docs','search_code','search_discussion'].includes(t.tool));
      timeline([
        {title:'读取问题',detail:r.issue?.title||'未返回 Issue',state:r.issue?'complete':'waiting'},
        {title:'查找相关信息',detail:retrieved.length?`找到 ${P.list(r.evidence).length} 条判断依据；${tools.join('、')}`:'未返回检索工具记录，不推断是否完成查找',state:retrieved.length?'complete':'waiting'},
        {title:'判断信息是否足够',detail:last?'已返回信息充分性判断':'未返回充分性判断',state:last?'complete':'waiting'},
        {title:'执行开发准入检查',detail:admissionKnown?admissionCopy:'未返回最终结果',state:admissionKnown?(admission==='BLOCKED'?'blocked':'complete'):'waiting'},
        {title:'生成下一步',detail:next,state:known?'complete':'waiting'},
      ]);
    }
    renderExplainFlow(replay?'replay':'response',r,original);
    renderEvidence();
    $('sufficiency-panel').innerHTML=[checkRow('问题是否解释清楚',assessment.resolution,'已说明','还不清楚'),checkRow('证据是否足以支持开发',assessment.coding,'充分','还不足'),checkRow('是否知道如何测试',assessment.testable,'已说明','不明确'),checkRow('是否有验收标准',assessment.acceptance,'已说明','不清晰')].join('')+'<p class="note">只根据本次返回的评估和方案字段展示；没有返回不等于自动判定失败。</p>';
    const plan=r.maintenance_plan;
    const checks=original?original.guardrail?.checklist||[]:[['Code Evidence',P.list(r.evidence).some(e=>e.kind==='code')],['Affected Code Grounded',assessment.target],['Implementation Steps',plan?P.texts(plan.implementation_steps).length>0:null],['Test Plan',assessment.testable],['Acceptance Criteria',assessment.acceptance]];
    const checkLabels={'Code Evidence':'找到相关代码','Affected Code Grounded':'定位到受影响代码','Implementation Steps':'有明确实现步骤','Test Plan':'知道如何测试','Acceptance Criteria':'有验收标准'};
    $('guardrail-panel').innerHTML=`<div class="gate-flow"><div><span class="meta">Agent 建议</span><strong>${replay?'冻结案例建议':'模型返回的建议'}</strong></div><span aria-hidden="true"></span><div><span class="meta">最终开发准入检查</span><strong>逐项核对证据和验证条件</strong></div><span aria-hidden="true"></span><div><span class="meta">最终结果</span><strong class="${admission==='APPROVED'?'ok':'warn'}">${esc(admissionCopy)}</strong></div></div><div class="checklist">${checks.map(([k,v])=>checkRow(checkLabels[k]||k,v)).join('')}</div><p class="note">${replay?'检查项来自冻结示例，保留原始结果。':'这里展示返回字段能支持的核对项，不把缺失字段推断成已执行。'}</p><p class="admission-note">模型建议 ≠ 最终开发许可。<br>只有最终开发准入检查通过，Issue 才能进入下一步。</p>${P.texts(r.warnings).length?`<details class="gate-warnings"><summary>查看 ${r.warnings.length} 条核验提示</summary><ul>${r.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>`:''}`;
    $('run-details').innerHTML=`<dl class="detail-grid"><dt>运行模式</dt><dd>${esc(replay?'Replay':r.analysis_mode||'未返回')}</dd><dt>实际模型</dt><dd>${esc(r.model_used||'未返回')}</dd><dt>Tool Calls</dt><dd>${esc(r.tool_calls??'未返回')}</dd><dt>Replans</dt><dd>${esc(r.replan_count??'未返回')}</dd><dt>stop_reason</dt><dd>${esc(r.stop_reason||'未返回')}</dd></dl><details class="technical-details"><summary>工具与评估记录</summary><pre>${esc(JSON.stringify({tool_trace:r.tool_trace||[],eval_trace:r.eval_trace||[]},null,2))}</pre></details>`;
    if(original)$('run-details').innerHTML+=`<p class="note">此示例的 Human Gold：${esc(original.gold_route)}；Agent 最终路线：${esc(original.agent_route)}。缺失字段不作推断。</p>`;
    renderReply();
  }
  function renderReplay(demo) {
    clearResults();status('');renderReplayStory(demo);$('replay-story').hidden=false;
    const issue={repository:demo.repository,number:demo.issue_number,title:demo.title,url:`https://github.com/${demo.repository}/issues/${demo.issue_number}`};
    render({issue,route:demo.agent_route,evidence:demo.evidence,next_action:demo.result?.next_action,tool_calls:demo.result?.tool_calls,replan_count:demo.result?.replans,missing_information:demo.result?.missing_information||[],ready_for_coding_eligible:demo.result?.ready_for_coding_eligible,related_candidate_expected:demo.result?.related_candidate_expected,possibly_related:demo.possibly_related,guardrail:demo.guardrail},{replay:true,original:demo});
    $('case-selector').querySelectorAll('button').forEach((b,i)=>b.classList.toggle('active',i===replayIndex));
  }
  fetch('demo_cases.json').then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
    cases=data;const names={ready_for_coding:'开发准入案例',needs_info:'信息不足',conflicting_evidence:'Evidence 冲突',related_candidate:'可能相关',overdevelopment_risk:'过早开发风险'};
    $('case-selector').innerHTML=cases.map((c,i)=>`<button type="button" class="case-chip" data-index="${i}">${esc(names[c.capability]||c.capability)}</button>`).join('');
    $('case-selector').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{replayIndex=Number(b.dataset.index);renderReplay(cases[replayIndex]);}));
    if(mode==='replay'&&cases.length)renderReplay(cases[replayIndex]);
    if(new URLSearchParams(location.search).get('mode')==='replay')setMode('replay');
  }).catch(()=>{if(mode==='replay')status('示例加载失败','请刷新页面后重试。',true);});
  $('live-input').addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    const id=++requestId;clearResults();$('loading-panel').hidden=true;attempted=true;
    const url=$('url-input').value.trim();
    if(!/^https:\/\/github\.com\/[^/\s?#]+\/[^/\s?#]+\/issues\/[1-9]\d*\/?$/.test(url)){
      status('请输入有效的 GitHub Issue URL','格式：https://github.com/owner/repository/issues/123',true);updateControls();$('url-input').focus();return;
    }
    const model=$('model-select').value||null;busy=true;updateControls();status('');$('loading-panel').hidden=false;
    timeline(stages.map(([name,detail])=>({title:name,detail,state:'waiting'})),$('loading-timeline'));
    const start=performance.now(),tick=()=>{$('request-timer').textContent=`本次请求耗时：${((performance.now()-start)/1000).toFixed(1)}s · 正在等待 Backend 返回`;};
    tick();timer=setInterval(tick,250);controller=new AbortController();const current=controller,timeout=setTimeout(()=>current.abort(),600000);
    try{
      const response=await fetch(`${API}/api/analyze`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({issue_url:url,model,demo:false}),signal:current.signal});
      if(!response.ok){const body=await response.json().catch(()=>({}));const message=typeof body.error==='string'?body.error:typeof body.detail==='string'?body.detail:response.statusText||'请求失败';throw Error(`HTTP ${response.status} · ${message}`);}
      const data=await response.json();if(id!==requestId||mode!=='live')return;
      if(!data.issue||!Object.hasOwn(P.routes,data.route)||!Array.isArray(data.evidence))throw Error('Backend 返回的数据不符合 AnalysisResult 格式。');
      render(data,{elapsed:(performance.now()-start)/1000});
    }catch(error){
      if(id!==requestId||mode!=='live')return;
      clearResults();$('loading-panel').hidden=true;status('分析失败',error.name==='AbortError'?'本次请求超时，请稍后重新分析。':error.message||'无法连接 Backend。',true);
    }finally{clearTimeout(timeout);if(id===requestId){clearInterval(timer);busy=false;controller=null;updateControls();}}
  });
  clearResults();idleStatus();updateControls();
})();
