// Presentation only; decisions, retrieval and policies belong to the existing backend.
(function () {
  'use strict';
  const P = window.IssueGatePresentation;
  const $ = id => document.getElementById(id);
  const demo = $('demo');
  const replayTemplate = $('replay-template');
  const replayCaseNav = $('replay-case-nav');
  if (replayCaseNav && $('case-selector')) replayCaseNav.appendChild($('case-selector'));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const resultArtSources = {
    github: 'assets/result-github.png',
    link: 'assets/result-link.png',
    document: 'assets/result-document.png',
    book: 'assets/result-book.png'
  };
  const resultArtImg = (kind, alt='') => `<img class="result-art result-art-${kind}" src="${resultArtSources[kind]||resultArtSources.document}" alt="${esc(alt)}">`;
  const gateReplyIcon = (kind, size = 24) => `<span class="ig-gr-icon ig-gr-icon--${kind}" aria-hidden="true"><img src="assets/gate-reply/${kind}.png" alt="" width="${size}" height="${size}"></span>`;
  const runtimeIcon = (kind, size = 24) => `<span class="ig-rt-icon ig-rt-icon--${kind}" aria-hidden="true"><img src="assets/runtime/${kind}.png" alt="" width="${size}" height="${size}"></span>`;
  const missingResultIcon = kind => `<img class="missing-result-art" src="${resultArtSources[kind]||resultArtSources.document}" alt="">`;
  // Production is served by the same FastAPI process as the portfolio. The
  // local 4173 development override is provided by config.js.
  const API = (window.ISSUEGATE_API_BASE_URL || window.location.origin).replace(/\/$/, '');
  async function fetchWithTimeout(url, timeoutMs, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {...options, signal: controller.signal});
    } finally {
      clearTimeout(timeout);
    }
  }
  const label = r => P.routes[r] || r || '未返回';
  const link = (url, title) => P.safeUrl(url) ? `<a href="${esc(P.safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(title)} <span class="icon-external" aria-hidden="true"></span></a>` : esc(title);
  const sections = ['home','demo','pricing','architecture','about','download'];
  const routeAliases = { evaluation: 'pricing' };
  const pricingAnchors = new Set(['pricing-estimator','model-pricing','pricing-notes']);
  const replayRequested = new URLSearchParams(location.search).get('mode') === 'replay';
  const TASK_STORAGE_KEY = 'issuegate:last-analysis-task';
  const PENDING_SUBMISSION_KEY = 'issuegate:pending-analysis-submission';
  const INTERNAL_PAGE_NAV_KEY = 'issuegate:internal-page-navigation';
  let mode = 'live', cases = [], replayIndex = 0, result = null, evidenceTab = 'all', evidenceQuery = '', evidenceVisibleLimit = 4, evidenceOpenIds = new Set(), evidenceInitialized = false, replyMode = 'preview', replayCasesPromise = null, activeReplayCase = null;
  let controller = null, requestId = 0, analysisTimer = null, copyTimer = null, healthId = 0, healthRefresh = null, healthRefreshForced = false, embeddingTimer = null;
  let busy = false, attempted = false, connected = null, catalog = null, replyDrafts = {}, activeIdempotencyKey = null, activeTaskTiming = null;
  let pricingEntered = false;
  const iconSvg = kind => {
    const paths = {
      issue: '<path d="M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 16h5"/>',
      warning: '<path d="M12 3.5 21 20H3z"/><path d="M12 9v5M12 17.2v.1"/>',
      branch: '<circle cx="7" cy="6" r="2"/><circle cx="17" cy="18" r="2"/><circle cx="17" cy="6" r="2"/><path d="M9 6h5a3 3 0 0 1 3 3v7M9 6v8a3 3 0 0 0 3 3h3"/>',
      link: '<path d="m9.5 14.5-2 2a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0M14.5 9.5l2-2a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0M8 12h8"/>',
      comment: '<path d="M4 5.5h16v11H9l-4 3v-3H4z"/><path d="M8 10h8M8 13h5"/>',
      code: '<path d="m9 7-5 5 5 5M15 7l5 5-5 5M13 5l-2 14"/>',
      doc: '<path d="M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 16h6"/>',
      book: '<path d="M4 5.5c3-.8 5.7-.2 8 1.4v13c-2.3-1.6-5-2.2-8-1.4zM20 5.5c-3-.8-5.7-.2-8 1.4v13c2.3-1.6 5-2.2 8-1.4z"/>',
      target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2M22 12h-2M12 22v-2M2 12h2"/>',
      steps: '<circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/><path d="M9 6h11M9 12h11M9 18h11"/>',
      test: '<path d="M6 3.5h8l4 4v13H6zM14 3.5v4h4"/><circle cx="13.5" cy="14" r="2.5"/><path d="m15.5 16 2 2M8.5 11h3"/>',
      acceptance: '<path d="M6 3.5h12v17H6zM9 8h6"/><path d="m9 14 2 2 4-4"/>'
    };
    return `<svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">${paths[kind]||paths.doc}</svg>`;
  };
  const replayGateIcons = {'Code Evidence':'code','Affected Code Grounded':'target','Implementation Steps':'steps','Test Plan':'test','Acceptance Criteria':'acceptance'};
  const caseIcon = capability => ({ready_for_coding:'issue',needs_info:'warning',conflicting_evidence:'branch',related_candidate:'link',overdevelopment_risk:'warning'}[capability]||'doc');
  function route() {
    const rawName = location.hash.slice(1);
    const name = sections.includes(rawName) ? rawName : (routeAliases[rawName] || (pricingAnchors.has(rawName) ? 'pricing' : 'home'));
    sections.forEach(s => $(s).classList.toggle('active', s === name));
    document.querySelectorAll('[data-nav]').forEach(a => {
      a.classList.toggle('active', a.dataset.nav === name);
      if (a.dataset.nav === name) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
    });
    if (name === 'pricing' && !pricingEntered) {
      const manualEstimator = document.querySelector('.pricing-manual-estimator');
      if (manualEstimator) manualEstimator.open = true;
      pricingEntered = true;
    }
    if (pricingAnchors.has(rawName)) requestAnimationFrame(() => $(rawName)?.scrollIntoView({block:'start'}));
    else window.scrollTo(0,0);
  }
  window.addEventListener('hashchange', route); route();
  demo.classList.toggle('is-replay', mode==='replay');
  $('analysis-results').classList.toggle('ig-gate-reply',mode==='live');
  document.querySelector('.run-details')?.classList.toggle('ig-runtime-details',mode==='live');
  document.querySelector('.run-details')?.classList.toggle('ig-rt-disclosure',mode==='live');
  if(replayTemplate) replayTemplate.hidden=mode!=='replay';
  syncEvidenceMode();
  document.querySelectorAll('[data-gh]').forEach(a => {
    if (P.safeUrl(window.ISSUEGATE_REPO_URL)) { a.hidden=false; a.href=P.safeUrl(window.ISSUEGATE_REPO_URL); a.target='_blank'; a.rel='noopener noreferrer'; }
    else { a.hidden=true; }
  });
  const issueValidationDialog = $('issue-validation-dialog');
  const issueValidationConfirm = $('issue-validation-dialog-confirm');
  function showIssueValidationDialog(message) {
    if (!issueValidationDialog || !issueValidationConfirm) return;
    $('issue-validation-dialog-message').textContent = message;
    if (!issueValidationDialog.open) issueValidationDialog.showModal();
    issueValidationConfirm.focus({ preventScroll: true });
  }
  issueValidationDialog?.addEventListener('cancel', event => event.preventDefault());
  issueValidationConfirm?.addEventListener('click', () => {
    if (issueValidationDialog?.open) issueValidationDialog.close('confirm');
  });
  issueValidationDialog?.addEventListener('close', () => $('url-input').focus({ preventScroll: true }));
  function status(title, detail='', error=false, technicalDetail='', taskDiagnostics=null) {
    $('analysis-status').hidden=!title;
    $('analysis-status').classList.toggle('error',error);
    const retryLabel=loadPendingSubmission()?'恢复同一提交':'重新分析';
    const timing=taskDiagnostics?taskTimingMarkup(taskDiagnostics,{stage:taskDiagnostics.last_execution_stage,status:'failed',heading:true}):'';
    $('analysis-status').innerHTML=title ? `<div><strong>${esc(title)}</strong><p>${esc(detail)}</p>${timing}${technicalDetail?`<details class="technical-details"><summary>查看技术信息</summary><pre>${esc(technicalDetail)}</pre></details>`:''}</div><div class="status-actions">${error&&mode==='live'?`<button class="btn compact" type="submit" form="live-input">${retryLabel}</button>`:''}<button class="btn compact" type="button" data-open-replay>查看示例回放 <span class="icon-arrow" aria-hidden="true"></span></button></div>` : '';
    $('analysis-status').querySelector('[data-open-replay]')?.addEventListener('click',()=>setMode('replay'));
  }
  function clearResults() {
    result=null; replyDrafts={}; activeReplayCase=null; evidenceTab='all'; evidenceQuery=''; evidenceVisibleLimit=4; evidenceOpenIds=new Set(); evidenceInitialized=false; replyMode='preview'; $('analysis-results').hidden=true;
    activeTaskTiming=null;
    const timingNode=$('analysis-task-timings');if(timingNode){timingNode.replaceChildren();timingNode.hidden=true;}
    ['issue-panel','timeline','evidence-panel','evidence-tabs','evidence-count','sufficiency-panel','guardrail-panel','result-panel','run-details','copy-status'].forEach(id=>$(id).replaceChildren());
    $('reply-text').value=''; $('reply-language').value='zh'; $('copy-reply').textContent='复制回复'; $('reply-preview').replaceChildren();
    $('online-evidence-items').replaceChildren(); $('online-evidence-filters').replaceChildren(); $('online-evidence-search').value=''; $('online-evidence-total').textContent=''; $('online-evidence-footer-count').textContent='';
    document.querySelectorAll('[data-reply-mode]').forEach(button=>{const active=button.dataset.replyMode==='preview';button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
    document.querySelector('.replay-evidence-search input').value='';
    clearTimeout(copyTimer); document.querySelector('.run-details').open=false;
    if(mode==='live')renderExplainFlow('idle');
  }
  function updateControls() {
    $('analyze-btn').disabled=busy;
    demo.classList.toggle('demo-live-action-updated', attempted || busy);
    $('analyze-btn').innerHTML=busy?'分析中…':attempted?'再次分析 <span class="icon-external" aria-hidden="true"></span>':'开始分析 <span class="icon-external" aria-hidden="true"></span>';
    $('url-input').disabled=busy; $('model-select').disabled=busy || Boolean(catalog && (!catalog.llm_enabled || catalog.models.length<=1));
    $('refresh-backend').disabled=busy; $('example-url').disabled=busy;
    $('analyze-btn').title=connected===false?'IssueGate 服务未连接。点击后会给出连接状态；服务启动后可重新分析。':'开始分析这个公开 GitHub Issue。';
    const cancelButton=$('cancel-analysis-task');
    if(cancelButton)cancelButton.hidden=!busy;
  }
  function updateModelDetails() {
    const selected=catalog?.models?.find(model=>model.id===$('model-select').value)||null;
    $('model-description').textContent=selected?.description||(!catalog&&connected===false?'本地规则模式：只检查公开 Issue 内容，不调用大语言模型。':!catalog?'服务端默认模型：模型目录暂时不可用。':'使用服务端当前配置的默认模型。');
    const state=$('model-selection-state');
    state.textContent=!catalog?(connected===false?'本地规则模式':'服务默认模型'):!catalog.llm_enabled?'规则模式':selected?.recommended?'推荐配置':selected?.id===catalog?.default_model?'服务默认配置':'自定义选择';
    state.classList.toggle('recommended',Boolean(selected?.recommended));
  }
  function updateIssueUrlState() {
    const value=$('url-input').value.trim();
    const match=value.match(/^https:\/\/github\.com\/([^/\s?#]+)\/([^/\s?#]+)\/issues\/([1-9]\d*)\/?$/);
    const valid=Boolean(match);
    const feedback=$('url-format-status');
    feedback.dataset.state=value?(valid?'valid':'invalid'):'idle';
    feedback.textContent=!value?'示例链接：https://github.com/langchain-ai/langgraph/issues/8786':valid?'链接格式正确；提交后会核实它是否为公开 Issue。':'链接格式不完整，请使用 github.com/组织/仓库/issues/编号。';
    $('url-input').setAttribute('aria-invalid',String(Boolean(value&&!valid)));
    $('reference-issue-state').textContent=!value?'等待输入':valid?'格式正确，待核实':'链接格式待检查';
    $('reference-issue-repository').textContent=valid?`${match[1]}/${match[2]}`:value?'请检查 GitHub Issue 地址':'粘贴公开 Issue 链接';
    $('reference-issue-number').textContent=valid?`#${match[3]}`:'—';
    return valid;
  }
  function localRulesResult(url, payload, fetchError='') {
    const parsed=url.match(/^https:\/\/github\.com\/([^/\s?#]+)\/([^/\s?#]+)\/issues\/([1-9]\d*)\/?$/);
    const owner=parsed?.[1]||'未知组织', repo=parsed?.[2]||'未知仓库', number=Number(parsed?.[3]||0);
    const title=typeof payload?.title==='string'&&payload.title.trim()?payload.title.trim():`GitHub Issue #${number}`;
    const body=typeof payload?.body==='string'?payload.body.trim():'';
    const missing=[];
    if(!body||body.length<80)missing.push('补充问题背景、复现步骤和预期行为');
    if(!/(repro|steps|复现|步骤|重现)/i.test(body))missing.push('补充可重复的复现步骤');
    if(!/(expected|actual|预期|实际|应该)/i.test(body))missing.push('补充预期行为与实际行为');
    missing.push('连接 IssueGate 服务后检索源码、文档和历史 Issue');
    const issue={repository:`${owner}/${repo}`,number,title,body,url};
    const evidence=[{id:'LOCAL-ISSUE',kind:'current_issue',title:'当前 Issue（本地规则检查）',url,excerpt:body||'仅验证了公开 Issue 地址，未读取到正文。'}];
    const warning=fetchError
      ? `本地规则模式未能读取 GitHub Issue 正文（${fetchError}）。`
      : '本地规则模式仅检查公开 Issue 内容，未执行仓库代码、文档和历史 Issue 检索。';
    const conclusion='当前只能完成本地规则检查，信息和仓库证据不足以安全进入开发阶段。';
    return {issue,category:'bug',route:'needs_info',confidence:0.25,missing_information:[...new Set(missing)],related_issues:[],possibly_related:[],evidence,citation_ids:['LOCAL-ISSUE'],conclusion,next_action:'连接 IssueGate 服务后重新分析，或先补充 Issue 的复现与预期信息。',reply_draft:'感谢反馈。当前已完成本地规则检查，但还无法读取仓库证据。请补充复现步骤、预期行为和实际行为，并连接 IssueGate 服务后重新分析。',tool_calls:0,elapsed_ms:0,analysis_mode:'rules',model_used:null,maintenance_plan:null,warnings:[warning],tool_trace:[],eval_trace:[],replan_count:0,stop_reason:'local_rules_only',decision:{disposition:'needs_info',summary:conclusion}};
  }
  async function runLocalRules(url,id) {
    const start=performance.now();
    busy=true;renderExplainFlow('loading');startExplainFlowClock(start);updateControls();status('');
    try {
      const parsed=url.match(/^https:\/\/github\.com\/([^/\s?#]+)\/([^/\s?#]+)\/issues\/([1-9]\d*)\/?$/);
      let payload=null, fetchError='';
      try {
        const response=await fetchWithTimeout(`https://api.github.com/repos/${parsed[1]}/${parsed[2]}/issues/${parsed[3]}`,12000,{headers:{Accept:'application/vnd.github+json'}});
        if(response.status===404){const error=new Error('GitHub 没有找到这个公开 Issue。请检查仓库地址和编号。');error.responseStatus=404;throw error;}
        if(!response.ok)throw Error(`GitHub HTTP ${response.status}`);
        payload=await response.json();
        if(payload?.pull_request){const error=new Error('这个链接对应的是 Pull Request，不是 Issue。请粘贴真正的 GitHub Issue 链接。');error.responseStatus=422;throw error;}
      } catch(error) { if([404,422].includes(error?.responseStatus))throw error;fetchError=error?.message||'网络不可用'; }
      if(id!==requestId||mode!=='live')return;
      const data=localRulesResult(url,payload,fetchError);
      data.elapsed_ms=Math.round(performance.now()-start);
      render(data,{elapsed:(performance.now()-start)/1000});
    } catch(error) {
      if(id!==requestId||mode!=='live')return;
      clearResults();renderExplainFlow('error');
      const targetError=error.responseStatus===404||error.responseStatus===422;
      const detail=targetError?error.message:'请检查 Issue 链接格式或稍后重试。';
      if(targetError){
        status('');
        showIssueValidationDialog(detail);
      }else{
        status('本地规则检查失败',detail,true,error.message||'未知错误');
      }
    } finally {
      if(id===requestId){busy=false;stopExplainFlowClock();updateControls();}
    }
  }
  function idleStatus() {
    if(connected===false){status('本地规则模式可用','后端未连接，将只检查公开 Issue 内容；连接服务后可继续检索仓库证据。');$('reference-action-note').textContent='本地规则模式 · 可继续检查 Issue';$('reference-action-note').dataset.state='rules';}
    else status('');
  }
  function renderExplainFlow(state='idle',elapsedSeconds=0) {
    const stateLabels={idle:'等待开始分析',loading:`正在分析中：${Math.floor(Math.max(0,elapsedSeconds))} 秒`,response:'分析完成',replay:'已加载冻结案例',error:'分析未完成'};
    $('explain-flow-state').textContent=stateLabels[state]||stateLabels.idle;
    $('explain-flow-footnote').hidden=state!=='loading';
  }
  function startExplainFlowClock(start) {
    stopExplainFlowClock();
    const tick=()=>{if(mode==='live'&&busy){renderExplainFlow('loading',(performance.now()-start)/1000);refreshTaskTiming();}};
    tick();analysisTimer=setInterval(tick,1000);
  }
  function stopExplainFlowClock() {
    clearInterval(analysisTimer);analysisTimer=null;
  }
  function clearTaskId() {
    try{window.localStorage.removeItem(TASK_STORAGE_KEY);}catch{}
  }
  function clearActiveTaskStorage() {
    clearPendingSubmission();clearTaskId();
  }
  function sendTaskCancellation(idempotencyKey,taskId,keepalive=true,unloading=false) {
    const url=idempotencyKey?`${API}/api/analysis-tasks/cancel`:`${API}/api/analysis-tasks/${encodeURIComponent(taskId||'')}/cancel`;
    const body=idempotencyKey?JSON.stringify({idempotency_key:idempotencyKey}):undefined;
    if(unloading&&typeof navigator.sendBeacon==='function'){
      const beaconUrl=idempotencyKey?`${url}?idempotency_key=${encodeURIComponent(idempotencyKey)}`:url;
      if(navigator.sendBeacon(beaconUrl))return Promise.resolve(true);
    }
    return fetch(url,{method:'POST',...(body?{body}:{}),keepalive}).catch(()=>null);
  }
  async function cancelActiveTask({unloading=false}={}) {
    const submission=loadPendingSubmission();
    const idempotencyKey=activeIdempotencyKey||submission?.idempotency_key;
    const taskId=loadTaskId();
    if(!idempotencyKey&&!taskId)return;
    if(idempotencyKey||taskId)void sendTaskCancellation(idempotencyKey,taskId,true,unloading);
    requestId++;controller?.abort();controller=null;stopExplainFlowClock();busy=false;activeTaskTiming=null;
    activeIdempotencyKey=null;clearActiveTaskStorage();updateControls();
    if(!unloading){$('explain-flow-footnote').hidden=false;$('explain-flow-footnote').textContent='在线任务进度 · 已取消';status('分析已取消','已请求服务器停止本次分析，当前结果不会保存为成功。');}
  }
  function installTaskLifecycleHandlers() {
    const progress=$('explain-flow-footnote');
    if(!progress)return;
    let timingNode=$('analysis-task-timings');
    if(!timingNode){
      timingNode=document.createElement('div');timingNode.id='analysis-task-timings';
      timingNode.className='task-timings';timingNode.setAttribute('aria-label','后台分析阶段耗时');
      timingNode.setAttribute('aria-live','off');timingNode.hidden=true;
      progress.insertAdjacentElement('afterend',timingNode);
    }
    if(!document.getElementById('issuegate-task-timing-style')){
      const style=document.createElement('style');style.id='issuegate-task-timing-style';
      style.textContent='.task-timings{margin-top:12px;padding:14px 16px;border-left:2px solid var(--accent);background:var(--surface);color:var(--text)}.task-timings>strong{display:block;margin-bottom:7px;font-size:12px;font-weight:550}.task-timing-grid{display:grid;grid-template-columns:minmax(145px,auto) 1fr;gap:4px 16px;margin:0;font-size:12px;font-variant-numeric:tabular-nums}.task-timing-grid dt{color:var(--muted)}.task-timing-grid dd{margin:0;color:var(--text)}.status-panel .task-timing-grid{margin-top:12px}.task-timing-details{margin:14px 0}.task-timing-details .task-timing-grid{margin-top:12px}@media(max-width:600px){.task-timings{padding:12px}.task-timing-grid{grid-template-columns:minmax(120px,auto) 1fr;gap:5px 10px;font-size:11px}}';
      document.head.appendChild(style);
    }
    if(!$('cancel-analysis-task')){
      const button=document.createElement('button');
      button.id='cancel-analysis-task';button.type='button';button.className='btn compact';
      button.textContent='取消分析';button.hidden=true;button.style.marginTop='10px';
      progress.insertAdjacentElement('afterend',button);
      button.addEventListener('click',()=>void cancelActiveTask());
    }

    let clearNavigationIntentTimer=null;
    document.addEventListener('click',event=>{
      const link=event.target instanceof Element?event.target.closest('a[href]'):null;
      if(!link||link.target==='_blank'||event.defaultPrevented)return;
      try{
        const destination=new URL(link.href,location.href);
        if(destination.origin!==location.origin||
          (destination.pathname===location.pathname&&destination.search===location.search))return;
        window.sessionStorage.setItem(INTERNAL_PAGE_NAV_KEY,'1');
        clearTimeout(clearNavigationIntentTimer);
        clearNavigationIntentTimer=setTimeout(()=>{try{window.sessionStorage.removeItem(INTERNAL_PAGE_NAV_KEY);}catch{}},1500);
      }catch{}
    },true);
    window.addEventListener('pagehide',()=>{
      let internalNavigation=false;
      try{internalNavigation=window.sessionStorage.getItem(INTERNAL_PAGE_NAV_KEY)==='1';}catch{}
      if(!internalNavigation)void cancelActiveTask({unloading:true});
    });
  }
  function taskProof(data,selectedModel) {
    const calls=P.list(data?.model_calls);
    const completed=stage=>calls.find(call=>call.stage===stage&&call.requested_model===selectedModel&&call.returned_model===selectedModel&&call.status==='succeeded'&&call.parse_status==='ok');
    const planning=completed('retrieval'),synthesis=completed('synthesis'),errors=[];
    if(data?.analysis_mode!=='deepseek')errors.push('分析模式不是 DeepSeek');
    if(data?.model_used!==selectedModel)errors.push('实际模型与所选模型不一致');
    if(!planning)errors.push('缺少有效的 DeepSeek 规划记录');
    if(!synthesis)errors.push('缺少有效的 DeepSeek 合成记录');
    if(data?.embedding_provider!=='bge-m3')errors.push('语义模型不是 BGE-M3');
    if(!Number.isInteger(data?.semantic_query_count)||data.semantic_query_count<1)errors.push('缺少真实语义查询记录');
    return {ok:errors.length===0,errors,planning,synthesis};
  }
  function newIdempotencyKey() {
    return window.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }
  function storePendingSubmission(submission) {
    try{window.sessionStorage.setItem(PENDING_SUBMISSION_KEY,JSON.stringify(submission));return true;}catch{return false;}
  }
  function loadPendingSubmission() {
    try{
      const submission=JSON.parse(window.sessionStorage.getItem(PENDING_SUBMISSION_KEY)||'null');
      if(typeof submission?.idempotency_key!=='string'||submission.idempotency_key.length<8||typeof submission?.body?.issue_url!=='string'||!(submission.body.model===null||typeof submission.body.model==='string'))return null;
      return submission;
    }catch{return null;}
  }
  function clearPendingSubmission() {
    try{window.sessionStorage.removeItem(PENDING_SUBMISSION_KEY);}catch{}
  }
  function storeTaskId(taskId) {
    try{window.localStorage.setItem(TASK_STORAGE_KEY,taskId);}catch{}
  }
  function loadTaskId() {
    try{return window.localStorage.getItem(TASK_STORAGE_KEY);}catch{return null;}
  }
  function taskRequest(url,options={},timeoutMs=15000) {
    const requestController=new AbortController();
    const parentSignal=controller?.signal;
    const abortFromParent=()=>requestController.abort();
    if(parentSignal?.aborted)requestController.abort();
    else parentSignal?.addEventListener('abort',abortFromParent,{once:true});
    const timeout=setTimeout(()=>requestController.abort(),timeoutMs);
    return fetch(url,{...options,signal:requestController.signal}).finally(()=>{
      clearTimeout(timeout);parentSignal?.removeEventListener('abort',abortFromParent);
    });
  }
  const taskStageLabels={
    queued:'等待后台分析任务',preflight:'正在验证 DeepSeek 与 BGE-M3',bge_m3_preflight:'正在验证 BGE-M3',
    fetching_issue:'正在读取 GitHub Issue',semantic_query:'正在执行 BGE-M3 语义查询',deepseek_planning:'DeepSeek 正在规划检索',
    retrieval:'正在检索 GitHub 证据',deepseek_synthesis:'DeepSeek 正在合成分析结果',saving_result:'正在保存已核验的结果',
  };
  const taskTimingLabels={
    preflight:'DeepSeek 账号预检',bge_m3_preflight:'BGE-M3 冷启动',fetching_issue:'读取 GitHub Issue',
    semantic_query:'BGE-M3 语义查询',deepseek_planning:'DeepSeek 规划',retrieval:'GitHub 证据检索',
    retrieval_planning:'DeepSeek 检索规划',deepseek_synthesis:'DeepSeek 合成',saving_result:'保存分析结果',
  };
  function taskTimingMarkup(diagnostics={}, {stage=null,status='',heading=false,extraMs=0}={}) {
    const stages=diagnostics?.stage_durations_ms&&typeof diagnostics.stage_durations_ms==='object'?diagnostics.stage_durations_ms:{};
    const rows=[];
    const add=(label,ms,note='')=>{
      if(!Number.isFinite(ms)||ms<0)return;
      rows.push(`<dt>${esc(label)}${note?` · ${esc(note)}`:''}</dt><dd>${(ms/1000).toFixed(1)} 秒</dd>`);
    };
    add('排队等待',Number(diagnostics?.queue_wait_ms)+(status==='queued'?extraMs:0));
    for(const [key,label] of Object.entries(taskTimingLabels)){
      let elapsed=Number(stages[key]);
      if(key===stage&&status==='running'){
        elapsed=(Number.isFinite(elapsed)?elapsed:0)+Math.max(0,Number(diagnostics?.active_stage_elapsed_ms)||0)+extraMs;
        add(label,elapsed,'进行中');
      }else add(label,elapsed);
    }
    add('后台执行总时长',Number(diagnostics?.worker_elapsed_ms));
    if(!rows.length)return '';
    return `${heading?'<strong>阶段耗时</strong>':''}<dl class="task-timing-grid">${rows.join('')}</dl>`;
  }
  function refreshTaskTiming() {
    if(!activeTaskTiming)return;
    const {task,startedAt,receivedAt}=activeTaskTiming;
    const elapsedMs=Math.max(0,performance.now()-startedAt);
    const extraMs=Math.max(0,performance.now()-receivedAt);
    const timerNode=$('request-timer');
    const totalText=`本次分析耗时：${(elapsedMs/1000).toFixed(1)} 秒 · ${taskStageLabels[task.stage]||'后台任务正在运行'}`;
    if(timerNode)timerNode.textContent=totalText;
    const timingNode=$('analysis-task-timings');
    if(!timingNode)return;
    timingNode.innerHTML=`<p class="task-timing-total">${esc(totalText)}</p>${taskTimingMarkup(task.diagnostics,{stage:task.stage,status:task.status,extraMs})}`;
    const totalNode=timingNode.querySelector('.task-timing-total');
    if(totalNode){totalNode.style.margin='0 0 8px';totalNode.style.fontSize='12px';totalNode.style.fontVariantNumeric='tabular-nums';}
    timingNode.hidden=false;
  }
  function updateTaskStage(task,startedAt=performance.now()) {
    const stage=taskStageLabels[task?.stage]||'后台任务正在运行';
    $('explain-flow-footnote').hidden=false;
    $('explain-flow-footnote').textContent=`在线任务进度 · ${stage}`;
    activeTaskTiming={task,startedAt,receivedAt:performance.now()};
    refreshTaskTiming();
  }
  function sleep(ms) { return new Promise(resolve=>setTimeout(resolve,ms)); }
  async function pollAnalysisTask(taskId,id,startedAt,selectedModel,firstDelay=1000) {
    let delay=Math.min(5000,Math.max(500,Number(firstDelay)||1000));
    while(id===requestId&&mode==='live'){
      let response,task;
      try{
        response=await taskRequest(`${API}/api/analysis-tasks/${encodeURIComponent(taskId)}`,{headers:{Accept:'application/json'}});
        if(!response.ok){
          if(response.status===429||response.status>=500)throw new Error(`HTTP ${response.status}`);
          const body=await response.json().catch(()=>({}));
          throw Object.assign(new Error(typeof body.detail==='string'?body.detail:'无法读取后台任务状态。'),{terminal:true,responseStatus:response.status});
        }
        task=await response.json();
      }catch(error){
        if(id!==requestId||mode!=='live'||error.name==='AbortError')return;
        if(error.terminal){status('分析失败',`task_unavailable · ${error.message}`,true);return;}
        $('explain-flow-footnote').hidden=false;
        $('explain-flow-footnote').textContent='任务状态暂时无法读取，正在使用同一任务编号重试。';
        await sleep(delay);delay=Math.min(5000,Math.round(delay*2));continue;
      }
      if(id!==requestId||mode!=='live')return;
      if(task.status==='queued'||task.status==='running'){
        updateTaskStage(task,startedAt);
        await sleep(delay);delay=Math.min(5000,Math.round(delay*2));continue;
      }
      if(task.status==='failed'){
        activeIdempotencyKey=null;clearActiveTaskStorage();
        activeTaskTiming=null;$('analysis-task-timings').hidden=true;
        setRuntimeUnavailable('DeepSeek 在线分析未完成，未展示规则结果或未核验结果。');
        status('分析失败',`${task.error_code||'analysis_failed'} · ${task.error_summary||'在线分析未完成。'}`,true,'',task.diagnostics);
        return;
      }
      if(task.status==='succeeded'){
        activeIdempotencyKey=null;clearActiveTaskStorage();
        const expectedModel=selectedModel||task.model;
        const proof=taskProof(task.result,expectedModel);
        if(!task.result||!proof.ok){
          activeTaskTiming=null;$('analysis-task-timings').hidden=true;
          setRuntimeUnavailable('任务没有提供完整的 DeepSeek 与 BGE-M3 执行证明，未展示为成功。');
          status('分析失败',`analysis_proof_incomplete · ${proof.errors.join('；')||'服务器未返回完整分析结果'}；未显示为成功。`,true,'',task.diagnostics);
          return;
        }
        storeTaskId(taskId);
        activeTaskTiming=null;$('analysis-task-timings').hidden=true;
        render(task.result,{elapsed:(performance.now()-startedAt)/1000,taskDiagnostics:task.diagnostics});
        return;
      }
      if(task.status==='cancelled'){
        activeIdempotencyKey=null;clearActiveTaskStorage();
        activeTaskTiming=null;$('analysis-task-timings').hidden=true;
        $('explain-flow-footnote').hidden=false;$('explain-flow-footnote').textContent='在线任务进度 · 已取消';
        status('分析已取消',task.error_summary||'本次分析已取消，未保存为成功结果。');
        return;
      }
      status('分析失败','invalid_task_status · 服务器返回了无法识别的任务状态。',true);
      return;
    }
  }
  async function monitorAnalysisTask(taskId,id,startedAt,selectedModel,firstDelay=1000) {
    try{await pollAnalysisTask(taskId,id,startedAt,selectedModel,firstDelay);}
    catch(error){if(id===requestId&&mode==='live'&&error.name!=='AbortError')status('分析失败',error.message||'无法查询后台任务。',true);}
    finally{if(id===requestId){stopExplainFlowClock();busy=false;controller=null;updateControls();}}
  }
  function beginTaskSubmission(submission) {
    const id=++requestId;clearResults();attempted=true;$('url-input').value=submission.body.issue_url;
    if(submission.body.model&&[...$('model-select').options].some(option=>option.value===submission.body.model))$('model-select').value=submission.body.model;
    try{window.localStorage.removeItem(TASK_STORAGE_KEY);}catch{}
    if(!storePendingSubmission(submission)){
      status('分析失败','浏览器无法保存本次提交编号，因此没有发送任务。',true);updateControls();return;
    }
    activeIdempotencyKey=submission.idempotency_key;
    busy=true;updateControls();status('');setRuntimePending();$('reference-action-note').textContent='在线分析 · DeepSeek 与 BGE-M3 任务已提交';$('reference-action-note').dataset.state='live';
    renderExplainFlow('loading');$('explain-flow-footnote').hidden=false;$('explain-flow-footnote').textContent='在线任务进度 · 正在提交后台分析任务';
    const startedAt=performance.now();startExplainFlowClock(startedAt);controller=new AbortController();let monitoring=false;
    (async()=>{
      try{
        const response=await taskRequest(`${API}/api/analysis-tasks`,{
          method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':submission.idempotency_key},body:JSON.stringify(submission.body),
        },30000);
        if(!response.ok){
          const body=await response.json().catch(()=>({}));
          const detail=typeof body.error==='string'?body.error:typeof body.detail==='string'?body.detail:response.statusText||'请求失败';
          if(response.status>=400&&response.status<500)clearPendingSubmission();
          throw new Error(`HTTP ${response.status} · ${detail}`);
        }
        const accepted=await response.json();
        if(id!==requestId||mode!=='live')return;
        if(typeof accepted.task_id!=='string'||!accepted.task_id)throw new Error('服务没有返回有效的后台任务编号。');
        storeTaskId(accepted.task_id);updateTaskStage(accepted,startedAt);
        monitoring=true;
        void monitorAnalysisTask(accepted.task_id,id,startedAt,submission.body.model||accepted.model,accepted.poll_after_ms);
      }catch(error){
        if(id!==requestId||mode!=='live')return;
        const pending=loadPendingSubmission();
        setRuntimeUnavailable('本次在线任务没有取得完成证明；可安全重试并复用同一提交编号。');
        renderExplainFlow('error');
        status('分析失败',pending?`任务提交状态暂不可确认；点击重试会复用同一任务编号。${error.message?` ${error.message}`:''}`:error.message||'无法连接在线分析服务。',true);
      }finally{
        if(id===requestId&&!monitoring){stopExplainFlowClock();busy=false;controller=null;updateControls();}
      }
    })();
  }
  function resumePendingSubmission() {
    const submission=loadPendingSubmission();
    if(!submission)return false;
    if(!/^https:\/\/github\.com\/[^/\s?#]+\/[^/\s?#]+\/issues\/[1-9]\d*\/?$/.test(submission.body.issue_url)){
      clearPendingSubmission();return false;
    }
    beginTaskSubmission(submission);return true;
  }
  function resumeStoredTask() {
    const taskId=loadTaskId();if(!taskId)return;
    const id=++requestId,startedAt=performance.now();attempted=true;busy=true;controller=new AbortController();
    status('');setRuntimePending();renderExplainFlow('loading');updateTaskStage({stage:'queued',status:'queued',diagnostics:{}},startedAt);startExplainFlowClock(startedAt);updateControls();
    void monitorAnalysisTask(taskId,id,startedAt,null,1000);
  }
  function syncEvidenceMode() {
    $('online-evidence-list').hidden=mode!=='live';
    $('replay-evidence-content').hidden=mode!=='replay';
  }
  const evidenceCategories=[['all','全部'],['current','当前 Issue'],['comments','评论'],['code','源码'],['docs','文档'],['history','历史 Issue']];
  function evidenceIcon(type) {
    const imageKind={history:'history-link',docs:'evidence-document',current:'evidence-document',comments:'judgment-purpose',code:'evidence-document',other:'evidence-document'}[type];
    if(imageKind)return `<span class="ig-ev-icon ig-ev-icon--${imageKind}" aria-hidden="true"><img src="assets/evidence/${imageKind}.png" alt="" width="22" height="22" decoding="async"></span>`;
    return '';
  }
  function evidenceRelation(entry) {
    const relationships=[...P.list(result?.related_issues),...P.list(result?.possibly_related)].filter(item=>item.evidence_id===entry.id);
    return relationships.find(item=>item.relation==='confirmed_duplicate'||item.verified_duplicate===true)
      ||relationships.find(item=>item.relation==='possibly_related'||item.requires_human_review===true)
      ||relationships[0]
      ||null;
  }
  function evidenceRelationState(entry) {
    const relationship=evidenceRelation(entry);
    const verified=relationship&&Object.hasOwn(relationship,'verified_duplicate')?relationship.verified_duplicate:entry.verified_duplicate;
    if(relationship?.relation==='confirmed_duplicate'||verified===true)return {label:'已核实重复',detail:'已由返回的关系元数据标记为核实重复。',state:'confirmed'};
    if(relationship?.relation==='possibly_related'||relationship?.requires_human_review===true)return {label:'关系待确认',detail:'未确认重复，仍需人工核实关联关系。',state:'pending'};
    if(relationship?.relation==='no_clear_relation')return {label:'未发现明确关联',detail:'本次关系元数据未标记明确关联。',state:'unclear'};
    return {label:'本次未返回关系状态',detail:'本次未返回关系状态。',state:'unknown'};
  }
  function evidenceFields(entry) {
    const relationship=evidenceRelation(entry);
    const verified=relationship&&Object.hasOwn(relationship,'verified_duplicate')?relationship.verified_duplicate:entry.verified_duplicate;
    const showDuplicateField=Boolean(relationship)||['issue','historical','history'].includes(entry.kind)||entry.verified_duplicate===true;
    const fields=[
      ['verified_duplicate',verified,showDuplicateField&&(Object.hasOwn(entry,'verified_duplicate')||Boolean(relationship&&Object.hasOwn(relationship,'verified_duplicate')))],
      ['relation',relationship?.relation,Boolean(relationship&&Object.hasOwn(relationship,'relation'))],
      ['requires_human_review',relationship?.requires_human_review,Boolean(relationship&&Object.hasOwn(relationship,'requires_human_review'))],
      ['relation_score',relationship?.relation_score,Boolean(relationship&&Object.hasOwn(relationship,'relation_score'))],
      ['path',entry.path,Boolean(entry.path)],
      ['line_start',entry.line_start,entry.line_start!==undefined&&entry.line_start!==null],
      ['line_end',entry.line_end,entry.line_end!==undefined&&entry.line_end!==null],
      ['commit_sha',entry.commit_sha,Boolean(entry.commit_sha)],
      ['source',entry.source,Boolean(entry.source)],
      ['retrieval_method',entry.retrieval_method,Boolean(entry.retrieval_method)],
      ['retrieved_at',entry.retrieved_at,Boolean(entry.retrieved_at)]
    ];
    return fields.filter(([,value,present])=>present).map(([name,value])=>`${name}: ${value===null?'null':String(value)}`);
  }
  function evidenceSource(entry,type) {
    const safe=P.safeUrl(entry.url);
    const repository=entry.repository||result?.issue?.repository||'';
    let sourcePath=entry.path||'';
    if(!sourcePath&&safe){
      const parsed=new URL(safe),parts=parsed.pathname.split('/').filter(Boolean);
      sourcePath=parsed.hostname==='github.com'&&parts.length>2?parts.slice(2).join('/'):parsed.hostname;
    }
    const sourceText=[repository,sourcePath].filter(Boolean).join(' · ')||safe||'来源未返回';
    return safe?`<a class="ig-ev-link ig-ev-source-link" href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(sourceText)}<span class="ig-ev-icon ig-ev-icon--external-link" aria-hidden="true"><img src="assets/evidence/external-link.png" alt="" width="14" height="14" decoding="async"></span></a>`:`<span>${esc(sourceText)}</span>`;
  }
  function renderOnlineEvidence(entries) {
    const root=$('online-evidence-list'),filterRoot=$('online-evidence-filters'),listRoot=$('online-evidence-items');
    root.hidden=false;
    if(!evidenceInitialized){
      if(entries.length)evidenceOpenIds.add(entries[0].id);
      evidenceInitialized=true;
    }
    const countFor=type=>entries.filter(entry=>type==='all'||P.evidenceType(entry,result.issue)===type).length;
    const categories=[...evidenceCategories];
    if(countFor('other'))categories.push(['other','其他']);
    $('online-evidence-total').textContent=`检索到 ${entries.length} 条依据`;
    filterRoot.innerHTML=categories.map(([type,labelText])=>`<button class="ig-ev-filter" type="button" data-filter="${type}" aria-pressed="${String(evidenceTab===type)}">${labelText} <span class="ig-ev-filter-count">${countFor(type)}</span></button>`).join('');
    filterRoot.querySelectorAll('.ig-ev-filter').forEach(button=>button.addEventListener('click',()=>{
      evidenceTab=button.dataset.filter;evidenceVisibleLimit=4;renderOnlineEvidence(entries);
      filterRoot.querySelector(`[data-filter="${evidenceTab}"]`)?.focus();
    }));
    const matches=entries.filter(entry=>{
      const type=P.evidenceType(entry,result.issue),relationship=evidenceRelation(entry);
      const kindMatch=evidenceTab==='all'||type===evidenceTab;
      const searchText=JSON.stringify([entry,relationship]).toLowerCase();
      return kindMatch&&(!evidenceQuery||searchText.includes(evidenceQuery));
    });
    const visible=matches.slice(0,evidenceVisibleLimit);
    if(!matches.length){
      const message=evidenceQuery?'没有找到匹配依据':evidenceTab!=='all'?'暂无这类依据':'本次没有返回判断依据';
      listRoot.innerHTML=`<div class="ig-ev-empty" role="status">${message}${evidenceQuery?'<button class="ig-ev-clear-search" type="button">清空搜索</button>':''}</div>`;
      listRoot.querySelector('.ig-ev-clear-search')?.addEventListener('click',()=>{$('online-evidence-search').value='';evidenceQuery='';evidenceVisibleLimit=4;renderOnlineEvidence(entries);$('online-evidence-search').focus();});
    }else{
      listRoot.innerHTML=visible.map(entry=>{
        const index=entries.indexOf(entry),type=P.evidenceType(entry,result.issue),relationship=evidenceRelation(entry),relationState=evidenceRelationState(entry),expanded=evidenceOpenIds.has(entry.id);
        const kindLabel={current:'当前 Issue',comments:'评论',code:'源码',docs:'文档',history:'历史 Issue',other:'其他'}[type]||'其他';
        const summary=relationship?.reason||P.evidenceWhy(entry,result.issue),fields=evidenceFields(entry),detailId=`online-evidence-detail-${index}`;
        const statusIcon=relationState.state==='pending'?'<span class="ig-ev-icon ig-ev-icon--relation-pending" aria-hidden="true"><img src="assets/evidence/relation-pending.png" alt="" width="14" height="14" decoding="async"></span>':'';
        const statusMarkup=relationState.state==='unknown'?'':`<span class="ig-ev-status ig-ev-status--${relationState.state}">${statusIcon}${relationState.label}</span>`;
        const verificationText=relationship?.requires_human_review===true?'需要维护者进一步核实这条 Issue 的关联关系。':relationship?.reason||'本次未返回待核实说明。';
        return `<article class="ig-ev-item" data-evidence-index="${index}"><div class="ig-ev-kind">${evidenceIcon(type)}<span>${kindLabel}</span></div><div class="ig-ev-main"><h3 class="ig-ev-title">${esc(entry.title||'未命名证据')}</h3><div class="ig-ev-source">${evidenceSource(entry,type)}</div><p class="ig-ev-summary">${esc(summary)}</p></div>${statusMarkup}<button class="ig-ev-toggle" type="button" aria-expanded="${String(expanded)}" aria-controls="${detailId}">${expanded?'收起':'展开'}详情<span class="ig-ev-chevron" aria-hidden="true"></span></button><div class="ig-ev-detail" id="${detailId}"${expanded?'':' hidden'}><div class="ig-ev-detail-grid"><section class="ig-ev-fact"><span class="ig-ev-icon ig-ev-icon--judgment-purpose" aria-hidden="true"><img src="assets/evidence/judgment-purpose.png" alt="" width="20" height="20" decoding="async"></span><div><h4 class="ig-ev-fact-title">判断用途</h4><p class="ig-ev-fact-body">${esc(summary)}</p></div></section><section class="ig-ev-fact"><span class="ig-ev-icon ig-ev-icon--relation-branch" aria-hidden="true"><img src="assets/evidence/relation-branch.png" alt="" width="20" height="20" decoding="async"></span><div><h4 class="ig-ev-fact-title">关系状态</h4><p class="ig-ev-fact-body">${esc(relationState.detail)}</p></div></section><section class="ig-ev-fact"><span class="ig-ev-icon ig-ev-icon--evidence-document" aria-hidden="true"><img src="assets/evidence/evidence-document.png" alt="" width="20" height="20" decoding="async"></span><div><h4 class="ig-ev-fact-title">证据字段</h4><p class="ig-ev-fact-body ig-ev-code">${fields.length?fields.map(field=>`<span>${esc(field)}</span>`).join('<br>'):'本次未返回结构化证据字段。'}</p></div></section><section class="ig-ev-fact"><span class="ig-ev-icon ig-ev-icon--verification-help" aria-hidden="true"><img src="assets/evidence/verification-help.png" alt="" width="20" height="20" decoding="async"></span><div><h4 class="ig-ev-fact-title">待核实</h4><p class="ig-ev-fact-body">${esc(verificationText)}</p></div></section></div>${entry.excerpt?`<details class="ig-ev-source-content"><summary>查看来源内容</summary><pre>${esc(entry.excerpt)}</pre></details>`:''}<div class="ig-ev-original">${P.safeUrl(entry.url)?`<a class="ig-ev-link" href="${esc(P.safeUrl(entry.url))}" target="_blank" rel="noopener noreferrer">${type==='docs'?'打开原始文档':type==='history'?'打开原始 Issue':'打开原始来源'}<span class="ig-ev-icon ig-ev-icon--external-link" aria-hidden="true"><img src="assets/evidence/external-link.png" alt="" width="14" height="14" decoding="async"></span></a>`:'<span class="ig-ev-fact-body">原始来源链接未返回</span>'}</div></div></article>`;
      }).join('');
      listRoot.querySelectorAll('.ig-ev-toggle').forEach(button=>button.addEventListener('click',()=>{
        const expanded=button.getAttribute('aria-expanded')!=='true',row=button.closest('.ig-ev-item'),entry=entries[Number(row.dataset.evidenceIndex)];
        button.setAttribute('aria-expanded',String(expanded));button.firstChild.textContent=expanded?'收起':'展开';$(button.getAttribute('aria-controls')).hidden=!expanded;
        if(expanded)evidenceOpenIds.add(entry.id);else evidenceOpenIds.delete(entry.id);
      }));
    }
    const filtered=evidenceTab!=='all'||Boolean(evidenceQuery);
    $('online-evidence-footer-count').textContent=filtered?`已展示 ${visible.length} 条 · 匹配 ${matches.length} 条`:`已展示 ${visible.length} 条 · 共 ${entries.length} 条`;
    const more=$('online-evidence-more');more.hidden=matches.length<=evidenceVisibleLimit;
    $('online-evidence-search').oninput=event=>{evidenceQuery=event.target.value.trim().toLowerCase();evidenceVisibleLimit=4;renderOnlineEvidence(entries);};
    more.onclick=()=>{evidenceVisibleLimit+=4;renderOnlineEvidence(entries);};
  }
  function renderReplayStory(demo) {
    const story=P.replayStory(demo);
    $('replay-story').innerHTML=`<div class="story-head"><div><span class="eyebrow">案例背景 · ${esc(story.capability)}</span><h2>先了解这次案例，再看判断结果</h2><p class="story-situation">${esc(story.situation)}</p></div><button type="button" class="btn compact story-action">开始查看判断 <span class="icon-arrow" aria-hidden="true"></span></button></div><div class="story-grid"><div><span class="meta">发生了什么？</span><p>${esc(story.situation)}</p></div><div><span class="meta">这次要判断什么？</span><p>${esc(story.question)}</p></div><div><span class="meta">IssueGate 找到了什么？</span><p>${esc(story.found)}</p></div><div><span class="meta">最终要看什么？</span><p>${esc(story.finalDetail)}</p></div></div><div class="story-result"><span class="meta">冻结案例最终路线</span><strong>${esc(story.final)}</strong><span class="route-en">${esc(story.route)}</span></div>`;
    $('replay-story').querySelector('.story-action').addEventListener('click',()=>{$('analysis-results').scrollIntoView({behavior:'smooth',block:'start'});});
  }
  function syncModeQuery(next) {
    const url=new URL(location.href);
    if(next==='replay')url.searchParams.set('mode','replay');
    else url.searchParams.delete('mode');
    const target=`${url.pathname}${url.search}${url.hash}`;
    const current=`${location.pathname}${location.search}${location.hash}`;
    if(target!==current)history.replaceState(null,'',target);
  }
  function setMode(next) {
    syncModeQuery(next);
    if(next===mode){
      if(next==='replay' && cases.length) renderReplay(cases[replayIndex]);
      else if(next==='replay'){
        status('正在加载示例','正在读取冻结案例，请稍候。');
        ensureReplayCases().then(applyReplayCases).catch(error=>status('示例加载失败','请稍后重试。',true,error?.message||'示例数据请求失败'));
      }
      return;
    }
    requestId++; controller?.abort(); controller=null; stopExplainFlowClock(); busy=false;
    clearResults(); mode=next;
    if(mode==='replay')demo.classList.add('demo-reference-dismissed');
    else demo.classList.remove('demo-reference-dismissed');
    demo.classList.toggle('is-replay', mode==='replay');
    $('analysis-results').classList.toggle('ig-gate-reply',mode==='live');
    document.querySelector('.run-details')?.classList.toggle('ig-runtime-details',mode==='live');
    document.querySelector('.run-details')?.classList.toggle('ig-rt-disclosure',mode==='live');
    if(replayTemplate) replayTemplate.hidden=mode!=='replay';
    syncEvidenceMode();
    $('live-input').hidden=mode!=='live'; $('case-selector').hidden=mode!=='replay'; $('replay-banner').hidden=mode!=='replay'; $('explain-flow').hidden=mode!=='live'; $('replay-story').hidden=mode!=='replay';
    document.querySelectorAll('.mode-btn').forEach(b=>{b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode));});
    $('workspace-mode-label').querySelector('.page-kicker-title').textContent=mode==='live'?'在线分析':'示例回放';
    $('demo-sub').textContent=mode==='live'?'粘贴公开 GitHub Issue，IssueGate 会先查找真实依据，再告诉你是否适合直接交给 Coding Agent。':'先看一个真实冻结案例：了解它遇到了什么问题、找到了什么依据，以及为什么得到这个结果。';
    if(mode==='replay'){if(cases.length)renderReplay(cases[replayIndex]);else {status('正在加载示例','正在读取冻结案例，请稍候。');ensureReplayCases().then(applyReplayCases).catch(error=>status('示例加载失败','请稍后重试。',true,error?.message||'示例数据请求失败'));}}
    else {renderExplainFlow('idle');idleStatus();}
    updateControls();
    if(mode==='live'&&!busy&&!result){if(!resumePendingSubmission())resumeStoredTask();}
  }
  document.querySelectorAll('[data-mode]').forEach(el=>el.addEventListener('click',()=>setMode(el.dataset.mode)));
  $('replay-start')?.addEventListener('click',()=>{ if(mode==='replay') $('analysis-results')?.scrollIntoView({behavior:'smooth',block:'start'}); });
  function setReferenceBackendStatus(state) {
    const label=({checking:'检查中',connected:'已连接',disconnected:'未连接'})[state];
    const accessibleLabel=`服务状态：${label}`;
    const node=$('reference-backend-status');
    if (node) {
      node.textContent=accessibleLabel;
      node.setAttribute('aria-label',accessibleLabel);
      node.className='demo-reference-backend-status '+({checking:'checking',connected:'ok',disconnected:'off'})[state];
    }
    const runtime=$('backend-status');
    if (runtime && state==='checking') runtime.textContent='服务状态：检查中';
  }
  function updateBackendConnection(health) {
    connected=health?.status==='ok';
    $('backend-status').textContent=connected?'服务状态：已连接':'服务状态：未连接';
    $('backend-status').className='backend-status '+(connected?'ok':'off');
    setReferenceBackendStatus(connected?'connected':'disconnected');
  }
  async function refreshBackend({force=false}={}) {
    if(force||connected===null)setReferenceBackendStatus('checking');
    if(healthRefresh){
      const pending=healthRefresh,pendingForced=healthRefreshForced;
      await pending;
      if(!force||pendingForced)return;
    }
    if(healthRefresh)return healthRefresh;
    const id=++healthId; $('backend-status').textContent='服务状态：检查中';
    $('backend-status').className='backend-status';
    if(force||connected===null)setReferenceBackendStatus('checking');
    const refresh=(async()=>{
      const healthRequest=fetchWithTimeout(`${API}/api/health`,8000).then(r=>{if(!r.ok)throw Error();return r.json();});
      const currentHealth=healthRequest.then(health=>{
        if(id===healthId)updateBackendConnection(health);
        return health;
      },error=>{
        if(id===healthId)updateBackendConnection(null);
        throw error;
      });
      const results=await Promise.allSettled([
        currentHealth,
        fetchWithTimeout(`${API}/api/models`,10000).then(r=>{if(!r.ok)throw Error();return r.json();}),
        fetchWithTimeout(`${API}/api/embedding-status`,8000).then(r=>{if(!r.ok)throw Error();return r.json();}),
      ]);
      if(id!==healthId)return;
      const health=results[0].status==='fulfilled'?results[0].value:null;
      const embeddingHealth=typeof health?.embedding_status==='string'?health.embedding_status:null;
      const embeddingResponse=results[2].status==='fulfilled'&&typeof results[2].value?.status==='string'?results[2].value.status:null;
      const embeddingStatus=embeddingHealth||embeddingResponse;
      updateBackendConnection(health);
      const hasOfflineError=$('analysis-status').querySelector('strong')?.textContent==='IssueGate 服务未连接';
      $('reference-action-note').textContent=connected?'可以开始分析':hasOfflineError?'本地规则模式 · 可继续检查 Issue':'可使用本地规则模式';
      $('reference-action-note').dataset.state=connected?'connected':'rules';
      const embedding=embeddingStatus
        ? {status: embeddingStatus}
        : null;
      const embeddingNode=$('embedding-status');
      if (embeddingNode) {
        if (!connected) {
          embeddingNode.textContent='服务未连接 · 检索状态等待恢复';
        } else if (embedding?.status==='ready') {
          embeddingNode.textContent='语义检索已启用';
          clearInterval(embeddingTimer);
        } else if (embedding?.status==='failed') {
          embeddingNode.textContent='语义模型准备失败 · 当前使用快速关键词检索';
          clearInterval(embeddingTimer);
        } else if (embedding?.status==='disabled') {
          embeddingNode.textContent='当前使用快速关键词检索';
          clearInterval(embeddingTimer);
        } else if (!embedding) {
          embeddingNode.textContent='检索状态暂未返回 · 当前分析仍可使用关键词检索';
        } else if (connected) {
          embeddingNode.textContent='语义模型准备中 · 当前使用快速关键词检索';
        } else {
          embeddingNode.textContent='公开 Issue · 只读分析';
        }
      }
      const old=$('model-select').value;
      catalog=results[1].status==='fulfilled' && Array.isArray(results[1].value.models)?results[1].value:null;
      if(catalog?.models?.length){
        $('model-select').innerHTML=catalog.models.map(m=>`<option value="${esc(m.id)}">${esc(m.name||m.id)}${m.recommended?' · 推荐':''}${m.id===catalog.default_model?' · 默认':''}</option>`).join('');
        $('model-select').value=catalog.models.some(m=>m.id===old)?old:catalog.default_model||catalog.models[0].id;
        if(!$('model-select').value)$('model-select').selectedIndex=0;
        const sourceCopy={remote:'来自当前账号的模型目录',verified:'来自服务启动时验证的模型目录',fallback:'当前显示备用模型目录，账号可用性尚未验证'}[catalog.source]||'来自服务配置的模型目录';
        $('model-hint').textContent=!catalog.llm_enabled?'服务端尚未启用大语言模型 · 仍可使用规则模式分析；完成配置后可选择在线模型。':`${catalog.models.length===1?'服务端当前提供一个模型 · ':''}${sourceCopy}。实际使用模型以分析结果为准。`;
      } else {
        const llmAvailable=connected && health?.llm_enabled!==false;
        $('model-select').innerHTML=llmAvailable
          ? '<option value="">服务默认模型 · 目录暂不可用</option>'
          : '<option value="">默认模型不可用 · 规则模式</option>';
        $('model-hint').textContent=catalog
          ? '服务端尚未启用大语言模型 · 当前使用规则模式分析。'
          : llmAvailable
            ? '服务已连接 · 当前使用服务端默认模型；模型目录暂时不可用。'
            : '后端未连接 · 当前使用本地规则模式；连接服务后可检索仓库证据。';
      }
      updateModelDetails();
      if(connected&&$('analysis-status').querySelector('strong')?.textContent==='IssueGate 服务未连接')status('');
      updateControls();
      if(mode==='live'&&!busy&&!result){
        const currentTitle=$('analysis-status').querySelector('strong')?.textContent;
        if(connected===false&&attempted&&(!currentTitle||currentTitle==='等待分析'||currentTitle==='还没有启动 IssueGate'||currentTitle==='本地规则模式可用')){
          status('本地规则模式可用','后端未连接，将只检查公开 Issue 内容；连接服务后可继续检索仓库证据。');
          $('reference-action-note').textContent='本地规则模式 · 可继续检查 Issue';$('reference-action-note').dataset.state='rules';
          if(demo.classList.contains('active')&&window.matchMedia('(max-width: 900px)').matches)$('analysis-status').scrollIntoView({block:'nearest'});
        }else if(!attempted)idleStatus();
      }
    })();
    healthRefresh=refresh;healthRefreshForced=force;
    try{await refresh;}finally{if(healthRefresh===refresh){healthRefresh=null;healthRefreshForced=false;}}
  }
  $('refresh-backend').addEventListener('click',()=>refreshBackend({force:true}));
  embeddingTimer=setInterval(refreshBackend,3000);
  refreshBackend();
  $('example-url').addEventListener('click',()=>{$('url-input').value='https://github.com/langchain-ai/langgraph/issues/8786';updateIssueUrlState();$('url-input').focus();});
  $('url-input').addEventListener('input',updateIssueUrlState);
  $('model-select').addEventListener('change',()=>{demo.classList.add('demo-model-interacted');updateModelDetails();});
  function timeline(items,target=$('timeline')) {
    const runtime=target.id==='timeline'&&!demo.classList.contains('is-replay');
    if(runtime){
      target.innerHTML=items.map((t,i)=>{
        const state=['complete','waiting','running','blocked'].includes(t.state)?t.state:'waiting';
        const status={complete:'已完成',waiting:'等待结果',running:'进行中',blocked:'未通过'}[state];
        const icon=state==='complete'?'step-completed':'step-waiting';
        return `<div class="ig-rt-step ig-rt-step--${state}"><span class="ig-rt-step-number">${String(i+1).padStart(2,'0')}</span>${runtimeIcon(icon)}<strong class="ig-rt-step-title">${esc(t.title)}</strong><span class="ig-rt-step-status">${status}</span><p class="ig-rt-step-description">${esc(t.detail)}</p></div>`;
      }).join('');
      return;
    }
    target.innerHTML=items.map((t,i)=>`<div class="tl-item ${esc(t.state)}"><span class="tl-number">${String(i+1).padStart(2,'0')}</span><div><div class="tl-title">${esc(t.title)} <span class="stage-state">${esc(({complete:'已完成',waiting:'等待结果',running:'进行中',blocked:'未通过'})[t.state]||'等待结果')}</span></div><div class="tl-detail">${esc(t.detail)}</div></div></div>`).join('');
  }
  function renderEvidence() {
    const entries=P.list(result.evidence);
    if(mode==='live'){
      $('online-evidence-list').hidden=false;
      $('replay-evidence-content').hidden=true;
      renderOnlineEvidence(entries);
      return;
    }
    $('online-evidence-list').hidden=true;
    $('replay-evidence-content').hidden=false;
    const tabs=[['all','全部'],['current','当前 Issue'],['comments','评论'],['code','源码'],['docs','文档']];
    if(entries.some(e=>P.evidenceType(e,result.issue)==='history'))tabs.push(['history','历史 Issue']);
    if(entries.some(e=>P.evidenceType(e,result.issue)==='other'))tabs.push(['other','其他']);
    const count=key=>entries.filter(e=>key==='all'||P.evidenceType(e,result.issue)===key).length;
    $('evidence-count').textContent=`检索到 ${entries.length} 条依据`;
    $('evidence-tabs').innerHTML=tabs.map(([key,title])=>`<button type="button" role="tab" id="tab-${key}" aria-selected="${key===evidenceTab}" aria-controls="evidence-panel" tabindex="${key===evidenceTab?0:-1}" data-tab="${key}" class="ev-tab ${key===evidenceTab?'active':''}">${title} <span>${count(key)}</span></button>`).join('');
    $('evidence-panel').setAttribute('aria-labelledby','tab-'+evidenceTab);
    const filtered=entries.filter(e=>{
      const kindMatch=evidenceTab==='all'||P.evidenceType(e,result.issue)===evidenceTab;
      const haystack=[e.id,e.title,e.path,e.excerpt,e.repository,e.url].filter(Boolean).join(' ').toLowerCase();
      return kindMatch && (!evidenceQuery || haystack.includes(evidenceQuery));
    });
    $('evidence-panel').innerHTML=filtered.length?filtered.map(e=>`<article class="ev-item"><div class="ev-head"><span class="ev-kind">${esc(tabs.find(([k])=>k===P.evidenceType(e,result.issue))?.[1]||e.kind)}</span></div><h3 class="ev-title">${esc(e.title)}</h3><div class="ev-source">${link(e.url,e.path||e.url||'来源未返回')}</div><p class="evidence-why"><strong>为什么与当前判断有关？</strong>${esc(P.evidenceWhy(e,result.issue))}</p><details class="evidence-detail"><summary><span class="ev-excerpt">${esc(e.excerpt||'本次未返回摘要。')}</span><span class="expand-label"><span class="when-closed">展开详情</span><span class="when-open">收起详情</span></span></summary><span class="ev-id">证据编号：${esc(e.id)}</span><div class="ev-full">${esc(e.excerpt||'本次未返回摘要。')}</div>${e.retrieval_method?`<p class="meta">检索方式：${esc(e.retrieval_method)}</p>`:''}</details></article>`).join(''):'<p class="note empty-evidence">此分类没有返回判断依据。</p>';
    renderReplayEvidenceBrowser(filtered);
    $('evidence-panel').scrollTop=0;
    $('evidence-tabs').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{evidenceTab=b.dataset.tab;renderEvidence();$('tab-'+evidenceTab).focus();}));
  }
  function renderReplayEvidenceBrowser(entries) {
    const listNode=$('replay-evidence-list'),detailNode=$('replay-evidence-detail');
    if(!listNode||!detailNode||!demo.classList.contains('is-replay'))return;
    const visible=entries;
    const kindLabel=e=>({current:'当前 Issue',comments:'评论',code:'源码',docs:'文档',history:'历史 Issue',other:'其他'})[P.evidenceType(e,result.issue)]||e.kind||'证据';
    const icon=e=>iconSvg({current:'issue',comments:'comment',code:'code',docs:'book',history:'doc'}[P.evidenceType(e,result.issue)]||'doc');
    const normId=e=>String(e.id||'').replace(/-/g,'').toUpperCase();
    listNode.innerHTML=visible.length?visible.map((e,i)=>`<div class="replay-evidence-row ${i===0?'active':''}" data-replay-evidence-index="${i}" tabindex="0" role="button"><i>${icon(e)}</i><b>${esc(normId(e))}</b><span><strong>${esc(e.title||'未命名证据')}</strong><small>${esc(kindLabel(e))} · ${esc(P.evidenceWhy(e,result.issue))}</small></span><em>›</em></div>`).join(''):'<p class="note empty-evidence">此分类没有返回判断依据。</p>';
    const show=entry=>{
      if(!entry){detailNode.innerHTML='<p class="note">选择一条证据查看详情。</p>';return;}
      const source=entry.path||entry.url||'来源未返回';
      detailNode.innerHTML=`<span class="detail-meta">${esc(normId(entry))} / ${esc(kindLabel(entry))}</span><h3>${esc(entry.title||'未命名证据')}</h3><div class="detail-meta">${link(entry.url,source)}</div><div class="detail-tabs"><span class="active">来源内容</span><span>判断关联</span><span>基本信息</span></div><pre>${esc(entry.excerpt||'本次未返回摘要。')}</pre><div class="detail-relation"><strong>与当前判断的关系</strong><span>${esc(P.evidenceWhy(entry,result.issue))}</span></div><div class="detail-state-grid"><div class="detail-state can-confirm"><strong>✓ 可以确认</strong><small>问题来源与讨论上下文</small></div><div class="detail-state needs-fill"><strong>! 仍需补齐</strong><small>修改范围、测试方法与验收条件</small></div></div><div class="detail-actions"><a href="${esc(P.safeUrl(entry.url)||'#')}" target="_blank" rel="noopener noreferrer"><span>打开原始来源</span><svg aria-hidden="true" class="detail-action-icon detail-external-icon" viewBox="0 0 24 24"><path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></a><button type="button" aria-expanded="false" data-expand-replay-evidence><span>展开完整内容</span><svg aria-hidden="true" class="detail-action-icon detail-expand-icon" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg></button></div>`;
      detailNode.querySelector('[data-expand-replay-evidence]')?.addEventListener('click',event=>{const pre=detailNode.querySelector('pre');if(pre){const button=event.currentTarget,expanded=pre.dataset.expanded==='true',nextExpanded=!expanded;pre.dataset.expanded=String(nextExpanded);pre.style.maxHeight=nextExpanded?'none':'150px';pre.style.overflow=nextExpanded?'auto':'hidden';button.setAttribute('aria-expanded',String(nextExpanded));button.querySelector('span').textContent=nextExpanded?'收起完整内容':'展开完整内容';}});
    };
    show(visible[0]);
    listNode.querySelectorAll('.replay-evidence-row').forEach(row=>{
      const activate=()=>{const index=Number(row.dataset.replayEvidenceIndex);listNode.querySelectorAll('.replay-evidence-row').forEach(n=>n.classList.toggle('active',n===row));show(visible[index]);};
      row.addEventListener('click',activate);row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}});
    });
  }
  $('evidence-tabs').addEventListener('keydown',e=>{
    const buttons=[...$('evidence-tabs').querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
    if(i<0||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length].click();
  });
  document.querySelector('.replay-evidence-search input').addEventListener('input',event=>{evidenceQuery=event.target.value.trim().toLowerCase();renderEvidence();});
  // Enter replay mode immediately when the deep link is used.  The template
  // stays visible while demo_cases.json is loading, so the page never falls
  // back to a half-rendered live workspace.
  if(replayRequested && mode==='live')setMode('replay');
  function checkRow(name,value,yes='已具备',no='不充分') {
    return `<div class="check-item"><span>${esc(name)}</span><span class="${value===true?'ok':value===false?'warn':'unknown'}">${value===true?'✓ '+yes:value===false?'! '+no:'— 未返回'}</span></div>`;
  }
  function renderReplyPreview(text) {
    const preview=$('reply-preview');
    preview.replaceChildren();
    const blocks=String(text||'').split(/\n{2,}/).filter(Boolean);
    const issueLine=/^-\s+#(\d+):\s+(https:\/\/github\.com\/[^/\s?#]+\/[^/\s?#]+\/issues\/\d+(?:[?#]\S*)?)\s*$/i;
    const appendIssue=(container,line,match)=>{
      const safe=P.safeUrl(match[2]);
      if(!safe){container.textContent=line;return;}
      const url=new URL(safe),parts=url.pathname.split('/').filter(Boolean),item=document.createElement('li'),anchor=document.createElement('a'),repo=document.createElement('span'),icon=document.createElement('span'),iconImage=document.createElement('img');
      anchor.className='ig-gr-link';anchor.href=safe;anchor.target='_blank';anchor.rel='noopener noreferrer';anchor.textContent='#'+match[1];
      icon.className='ig-gr-icon ig-gr-icon--external-link';icon.setAttribute('aria-hidden','true');
      iconImage.src='assets/gate-reply/external-link.png';iconImage.alt='';iconImage.width=16;iconImage.height=16;icon.append(iconImage);
      repo.className='ig-gr-repo';repo.textContent=parts.length>=2?`${parts[0]}/${parts[1]}`:'';
      item.append(anchor,icon,repo);container.append(item);
    };
    const appendParagraph=lines=>{
      if(!lines.length)return;
      const paragraph=document.createElement('p');
      lines.forEach((line,index)=>{if(index)paragraph.append(document.createElement('br'));paragraph.append(document.createTextNode(line));});
      preview.append(paragraph);
    };
    const appendListItem=(list,line)=>{
      const match=line.match(issueLine);
      if(match)appendIssue(list,line,match);else{const item=document.createElement('li');item.textContent=line.replace(/^[-*]\s+/,'');list.append(item);}
    };
    blocks.forEach(block=>{
      const lines=block.split('\n'),paragraphLines=[];let list=null;
      lines.forEach(line=>{
        if(/^[-*]\s+/.test(line)){
          if(!list){appendParagraph(paragraphLines.splice(0));list=document.createElement('ul');preview.append(list);}
          appendListItem(list,line);
        }else if(list){preview.append(list);list=null;paragraphLines.push(line);}else paragraphLines.push(line);
      });
      if(list&&list.parentNode===preview){} else appendParagraph(paragraphLines);
    });
  }
  function renderReply() {
    clearTimeout(copyTimer); $('copy-reply').textContent='复制回复';
    const language=$('reply-language').value;
    const replayLegacy=mode==='replay';
    const replayReferenceReply=activeReplayCase?.case_id==='exp-f-pandas-50296'&&language==='zh'
      ? ['感谢你提交这个 Issue。','我们已经找到相关讨论与代码线索，但目前的信息还不足以确认可执行的开发方案。','请补充最小复现示例、预期行为与实际结果，并说明验证方法或验收条件。','补充后，我们会重新检查是否具备开发条件。'].join('\n\n')
      : P.reply(result,language);
    $('reply-text').value=replyDrafts[language]??replayReferenceReply;
    renderReplyPreview($('reply-text').value);
    $('reply-preview').hidden=replyMode!=='preview'; $('reply-text').hidden=replyMode!=='edit';
    document.querySelector('.replay-reply-tabs').hidden=false;
    document.querySelector('.replay-reply-supplement').hidden=false;
    document.querySelector('.reply-card .panel-heading h2').textContent='建议如何回复';
    document.querySelectorAll('[data-reply-mode]').forEach(button=>{const active=button.dataset.replyMode===replyMode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
    const gaps=P.texts(result?.missing_information);
    if(replayLegacy){
      $('reply-missing-summary').replaceChildren(...['最小复现','预期与实际','测试与验收'].map(text=>{const chip=document.createElement('span');chip.textContent=text;return chip;}));
      $('reply-note').innerHTML='<span>示例回复 · 使用前请人工核对</span><span>复制后由你发送</span>';
    }else{
      $('reply-missing-summary').textContent=gaps.length?gaps.join('、'):(language==='en'?'No required information is currently missing.':'暂无待补充信息。');
      $('reply-note').textContent=language==='en'?'English template · Source facts retain their original wording. Editable; copy only.':'根据当前判断生成，可编辑后复制，不会自动发送。';
    }
    const editAction=document.querySelector('.reply-actions [data-reply-mode="edit"]');
    if(editAction)editAction.innerHTML=`${gateReplyIcon('edit-draft')}${replayLegacy?'编辑内容':'编辑草稿'}`;
    $('copy-status').textContent='';
  }
  $('reply-text').addEventListener('input',()=>{replyDrafts[$('reply-language').value]=$('reply-text').value;clearTimeout(copyTimer);$('copy-reply').textContent='复制回复';$('copy-status').textContent='';});
  $('reply-language').addEventListener('change',renderReply);
  document.querySelectorAll('[data-reply-mode]').forEach(button=>button.addEventListener('click',()=>{replyMode=button.dataset.replyMode;renderReply();if(replyMode==='edit')$('reply-text').focus();}));
  $('copy-reply-inline').addEventListener('click',()=>$('copy-reply').click());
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
  function render(r,{replay=false,elapsed=null,original=null,cacheHit=false,taskDiagnostics=null}={}) {
    updateRuntimeLedger(r,{replay,cacheHit});
    result=r;$('result-panel').dataset.route=r.route;status('');$('analysis-results').hidden=false;
    const runDetails=document.querySelector('.run-details');
    if(runDetails){
      runDetails.classList.toggle('ig-runtime-details',!replay);
      runDetails.classList.toggle('ig-rt-disclosure',!replay);
      runDetails.open=!replay;
    }
    const ready=r.route==='ready_for_coding',known=Object.hasOwn(P.routes,r.route);
    const routeInfo=P.routeExplanation(r.route,{...r,evidence:r.evidence,guardrail:r.guardrail,possibly_related:r.possibly_related});
    const admission=String(original?.guardrail?.admission || r.guardrail?.admission || '未返回').toUpperCase();
    const admissionKnown=['APPROVED','BLOCKED'].includes(admission);
    const last=P.list(r.eval_trace).at(-1),assessment=P.sufficiency(r),next=routeInfo.next;
    const missing=P.texts(r.missing_information);
    const admissionCopy=admission==='APPROVED'?'允许继续准备方案':admission==='BLOCKED'?'暂不放行':'等待结果';
    const routeChip={needs_info:'需补充信息',ready_for_coding:'可进入开发',docs_help:'先看文档',duplicate_review:'关联待复核',decline:'暂不受理'}[r.route]||'分析结果';
    const whyLabel=ready?'为什么可以进入开发？':r.route==='docs_help'?'为什么先看文档？':r.route==='duplicate_review'?'为什么需要人工确认？':'为什么暂时不能进入开发？';
    const modeLabel=r.analysis_mode==='rule_fallback'?'在线分析 · DeepSeek 未完成，已使用规则结果':r.analysis_mode==='rules'?'本地规则模式 · 未连接后端':replay?'示例回放 · 冻结记录':'在线分析 · 分析完成';
     const missingClassification = (text, index) => {
       const value = String(text || '').toLowerCase();
       // Keep the visual vocabulary tied to the meaning of the returned gap.
       // Real providers vary their wording (for example, a function body or a
       // test path may be described without using the word “代码”), so classify
       // by the full semantic family instead of one exact keyword.
       const relation = /重复|关联|相似|重叠|合并|关闭|duplicate|related|overlap|merge|close|same issue|#\d+/.test(value);
       const documentation = /文档|政策|规范|指南|依据|说明|documentation|policy|guideline|reference|readme/.test(value);
       const implementation = /实现|入口|代码|源码|函数|方法|模块|测试|文件路径|路径|修改|仓库|function|method|module|source|test|file path|implementation|entry point|symbol/.test(value);
       if (relation && !implementation) return { kind: 'link', label: '重复关系', alt: '核实重复关系' };
       if (documentation && !implementation) return { kind: 'book', label: '文档依据', alt: '补充文档依据' };
       if (implementation) return { kind: 'document', label: '实现入口', alt: '明确实现入口' };
       return { kind: 'document', label: `待补信息 ${index + 1}`, alt: '待补信息' };
     };
    const replayEvidenceTags=['current','code','docs'].map(type=>P.list(r.evidence).find(e=>P.evidenceType(e,r.issue)===type)).filter(Boolean).map(e=>{
      const type=P.evidenceType(e,r.issue), labelText={current:'Issue',code:'源码',docs:'文档'}[type]||'证据';
      return `<span>${esc(String(e.id||'').replace(/-/g,'').toUpperCase())} · ${labelText}</span>`;
    }).join('');
    if(replay){
      const replayHeadline=r.route==='needs_info'?'暂不建议直接进入开发':r.route==='ready_for_coding'?'建议进入开发':routeInfo.headline;
      const replayDetail=r.route==='needs_info'?'已有相关证据，但实现范围、验证方式与验收条件仍未明确。':routeInfo.detail;
      $('result-panel').innerHTML=`<div class="summary-top"><span class="eyebrow">01 / 案例判断</span><span class="meta">示例回放 · 冻结记录</span></div><div class="summary-main"><div class="replay-verdict-copy"><h2 class="result-route ${esc(r.route)}">${esc(replayHeadline)}</h2><p>${esc(replayDetail)}</p><div class="replay-evidence-tags">${replayEvidenceTags}</div></div><div class="replay-summary-checks" aria-label="准入检查状态"><div><span>实现范围</span><b>待确认</b></div><div><span>验证方式</span><b>待补充</b></div><div><span>验收条件</span><b>待明确</b></div></div><span class="admission ${admission==='APPROVED'?'approved':admission==='BLOCKED'?'blocked':''}">${esc(admissionCopy)}</span></div><div class="replay-verdict-note"><strong>模型建议：${esc(r.route||'needs_info')}</strong><span>|</span><span>最终开发许可由准入条件决定。</span></div>`;
    } else {
      const issueReference = `${r.issue?.repository||[r.issue?.owner,r.issue?.repo].filter(Boolean).join('/')||'仓库未返回'} #${r.issue?.number||''}`;
       $('result-panel').innerHTML=`<div class="summary-top"><span class="eyebrow">${modeLabel}</span><span class="meta">${elapsed===null?'示例运行':'本次耗时：'+elapsed.toFixed(1)+' 秒'}</span></div><div class="summary-main"><div><div class="result-headline"><h2 class="result-route ${esc(r.route)}">${esc(routeInfo.headline)}</h2><span class="route-chip">${esc(routeChip)}</span></div><div class="result-issue-reference">${resultArtImg('github','GitHub')}${link(r.issue?.url,issueReference)}</div></div><span class="admission final-admission ${admission==='APPROVED'?'approved':''}">${esc(admissionCopy)}</span></div><div class="result-explanation"><div><span class="meta">发生了什么？</span><p>${esc(r.issue?.title||'Issue 标题未返回')} · ${esc(r.issue?.body?.split(/\n\s*\n/)[0]?.slice(0,260)||r.issue?.repository||'当前 Issue 尚未提供正文摘要。')}</p></div><div><span class="meta">${esc(whyLabel)}</span><p>${esc(routeInfo.detail||r.decision?.summary||'当前证据尚不足以确认实现范围、验证方式或验收条件。')}</p></div></div><div class="missing-info"><div class="missing-heading"><span class="meta">需要补充的信息</span><b>${missing.length} 项</b></div>${missing.length?`<div class="missing-list">${missing.map((item,index)=>{const classification=missingClassification(item,index); return `<div class="missing-row"><span class="missing-icon">${missingResultIcon(classification.kind)}</span><strong>${String(index+1).padStart(2,'0')}　${esc(classification.label)}</strong><span>${esc(item)}</span></div>`;}).join('')}</div>`:'<p class="missing-empty">当前没有待补充的必填信息。</p>'}</div><div class="result-next-action"><span class="meta"><span class="next-arrow" aria-hidden="true">→</span> 下一步</span><strong>${esc(next)}</strong></div><div class="summary-facts"><span>最终结果 <b>${esc(admissionCopy)}</b></span><span>判断依据 <b>${P.list(r.evidence).length} 条</b></span><span>分析方式 <b>${esc(r.analysis_mode||'未返回')}</b></span><span>问题类型 <b>${esc(label(r.category)||'未返回')}</b></span></div>`;
    }
    const repository=r.issue?.repository || [r.issue?.owner,r.issue?.repo].filter(Boolean).join('/');
    if(replay){
      $('issue-panel').innerHTML=`<p class="meta">${link(r.issue?.url,`${repository} #${r.issue?.number||''}`)}</p><h3 class="issue-title">${esc(r.issue?.title||'未返回标题')}</h3>${r.issue?.body?`<details class="issue-body"><summary>查看 Issue 正文</summary><p>${esc(r.issue.body)}</p></details>`:''}`;
    }else{
      const safeIssueUrl=P.safeUrl(r.issue?.url);
      const issueLink=safeIssueUrl?`<a class="ig-rt-link" href="${esc(safeIssueUrl)}" target="_blank" rel="noopener noreferrer">${esc(`${repository} #${r.issue?.number||''}`)}${runtimeIcon('external-link',14)}</a>`:esc(`${repository} #${r.issue?.number||''}`);
      $('issue-panel').innerHTML=`<h2 class="ig-rt-heading">本次运行记录</h2><div class="ig-rt-repository">${issueLink}</div><h3 class="ig-rt-issue-title">${esc(r.issue?.title||'未返回标题')}</h3>${r.issue?.body?`<details class="ig-rt-subdisclosure"><summary>查看 Issue 正文<span class="ig-rt-caret" aria-hidden="true"></span></summary><p class="ig-rt-issue-body">${esc(r.issue.body)}</p></details>`:''}`;
    }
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
        {title:'查找相关信息',detail:retrieved.length?`找到 ${P.list(r.evidence).length} 条判断依据；${[...new Set(tools.map(t=>({history:'检索历史问题',docs:'查找项目文档',code:'搜索源码',discussion:'查找讨论',search_issues:'搜索历史问题',search_docs:'查找项目文档',search_code:'搜索源码',search_discussion:'查找讨论'}[t]||'检索相关信息')))].join('、')}`:'未返回检索工具记录，暂无法确认检索情况',state:retrieved.length?'complete':'waiting'},
        {title:'判断信息是否足够',detail:last?'已返回信息充分性判断':'未返回充分性判断',state:last?'complete':'waiting'},
        {title:'执行开发准入检查',detail:admissionKnown?admissionCopy:'未返回最终结果',state:admissionKnown?(admission==='BLOCKED'?'blocked':'complete'):'waiting'},
        {title:'生成下一步',detail:next,state:known?'complete':'waiting'},
      ]);
    }
    renderExplainFlow(replay?'replay':'response',r,original);
    if(replay){
      const admissionSummary=document.querySelector('.admission-disclosure > summary');
      if(admissionSummary){
        const textNode=[...admissionSummary.childNodes].find(node=>node.nodeType===Node.TEXT_NODE);
        if(textNode)textNode.textContent='开发准入检查';
        const summaryMeta=admissionSummary.querySelector('.meta');
        if(summaryMeta)summaryMeta.textContent='已找到相关代码，仍需确认可执行的修改方案。';
      }
    }
    renderEvidence();
    $('sufficiency-panel').innerHTML=[checkRow('问题是否解释清楚',assessment.resolution,'已说明','还不清楚'),checkRow('证据是否足以支持开发',assessment.coding,'充分','还不足'),checkRow('是否知道如何测试',assessment.testable,'已说明','不明确'),checkRow('是否有验收标准',assessment.acceptance,'已说明','不清晰')].join('')+'<p class="note">只根据本次返回的评估和方案字段展示；没有返回不等于自动判定失败。</p>';
    const plan=r.maintenance_plan;
    const checks=original?original.guardrail?.checklist||[]:[['Code Evidence',P.list(r.evidence).some(e=>e.kind==='code')],['Affected Code Grounded',assessment.target],['Implementation Steps',plan?P.texts(plan.implementation_steps).length>0:null],['Test Plan',assessment.testable],['Acceptance Criteria',assessment.acceptance]];
    const checkLabels={'Code Evidence':'找到相关代码','Affected Code Grounded':'定位到受影响代码','Implementation Steps':'有明确实现步骤','Test Plan':'知道如何测试','Acceptance Criteria':'有验收标准'};
    const gateIcons={'Code Evidence':'code-entry','Affected Code Grounded':'locate-code','Implementation Steps':'implementation-steps','Test Plan':'test-plan','Acceptance Criteria':'acceptance-check'};
    const gateDescriptions={'Code Evidence':'相关源码已检索，准确修改位置尚未确认','Affected Code Grounded':'需说明涉及模块与影响范围','Implementation Steps':'需补充可执行的修复方案','Test Plan':'需提供复现步骤与验证方法','Acceptance Criteria':'需明确预期行为与通过条件'};
    const replaySourcePaths=[...new Set(P.list(original?.evidence)
      .filter(entry=>P.evidenceType(entry,r.issue)==='code')
      .map(entry=>{
        const source=String(entry.path||entry.title||'').replace(/\\/g,'/');
        const coreIndex=source.indexOf('/core/');
        return coreIndex>=0?source.slice(coreIndex+6):source.split('/').slice(-2).join('/');
      })
      .filter(Boolean))].slice(0,2);
    const gateFinalTitle=admissionKnown?'最终结果':'等待结果';
    const gateFinalDetail=admissionKnown?admissionCopy:'完成全部检查后，给出最终结果';
    const checklistMarkup=checks.map(([key,value])=>{
      const labelText=checkLabels[key]||'其他检查项';
      if(replay){
        const state=value===true?'ok':value===false?'warn':'unknown';
        const status=value===true?'已具备':value===false?'待补充':'待确认';
        const description=gateDescriptions[key]||'需要维护者进一步确认';
        const sourceChips=key==='Code Evidence'&&replaySourcePaths.length?`<span class="replay-source-files">${replaySourcePaths.map(path=>`<span class="replay-source-chip">${esc(path)}</span>`).join('')}</span>`:'';
        return `<div class="check-item"><span class="replay-check-icon">${iconSvg(replayGateIcons[key]||'doc')}</span><span class="check-copy"><strong>${esc(labelText)}</strong><small>${esc(description)}</small>${sourceChips}</span><span class="${state}">${status}</span></div>`;
      }
      const state=value===true?'ok':value===false?'ig-gr-status--insufficient':'unknown';
      const status=value===true?'已具备':value===false?'不充分':'未返回';
      const statusIcon=value===false?gateReplyIcon('insufficient-warning',16):'';
      return `<div class="check-item"><span class="ig-gr-check-icon">${gateReplyIcon(gateIcons[key]||'acceptance-check')}</span><span class="check-copy"><strong>${esc(labelText)}</strong></span><span class="ig-gr-status ${state}">${statusIcon}${value===null||value===undefined?'<span aria-hidden="true">—</span>':''}${status}</span></div>`;
    }).join('');
    const gateFlow=replay?'':`<div class="gate-flow"><div><strong>模型返回建议</strong><span class="meta">智能体生成对该 Issue 的初步判断与建议</span></div><span aria-hidden="true"></span><div><strong>逐项核对证据</strong><span class="meta">逐项核对问题所需的关键信息与证据条件</span></div><span aria-hidden="true"></span><div><strong>${gateFinalTitle}</strong><span class="meta">${esc(gateFinalDetail)}</span></div></div>`;
    const gateNote=replay?'<div class="note replay-admission-note"><span aria-hidden="true" class="replay-gate-note-icon"><svg viewBox="0 0 24 24"><path d="M12 1.8 22 5.4v6.1c0 5.1-3.5 9-10 11-6.5-2-10-5.9-10-11V5.4z"/><path d="M12 6.7v6.1m0 3v.1"/></svg></span><strong>模型建议与最终开发许可分开展示。</strong></div>':'<p class="note ig-gr-note">未返回表示尚无检查结果，并非检查失败。<br>只有最终开发准入检查通过，Issue 才能进入下一步。</p>';
    $('guardrail-panel').innerHTML=`${gateFlow}<div class="checklist">${checklistMarkup}</div>${gateNote}${P.texts(r.warnings).length?`<details class="gate-warnings"><summary>查看 ${r.warnings.length} 条核验提示</summary><ul>${r.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>`:''}`;
    const taskTimingDetails=taskDiagnostics?`<details class="technical-details task-timing-details"><summary>分析阶段耗时</summary>${taskTimingMarkup(taskDiagnostics,{stage:taskDiagnostics.last_execution_stage,status:'succeeded'})}</details>`:'';
    $('run-details').innerHTML=`<dl class="detail-grid"><dt>处理路线</dt><dd>${esc(label(r.route))} <span class="meta">(${esc(r.route||'未返回')})</span></dd><dt>运行方式</dt><dd>${esc(replay?'示例回放':r.analysis_mode||'未返回')}</dd><dt>实际使用模型</dt><dd>${esc(r.model_used||'未返回')}</dd><dt>工具调用次数</dt><dd>${esc(r.tool_calls??'未返回')}</dd><dt>重新规划次数</dt><dd>${esc(r.replan_count??'未返回')}</dd><dt>停止原因</dt><dd>${esc(r.stop_reason||'未返回')}</dd></dl>${taskTimingDetails}<details class="technical-details"><summary>查看原始工具与评估记录</summary><pre>${esc(JSON.stringify({tool_trace:r.tool_trace||[],eval_trace:r.eval_trace||[]},null,2))}</pre></details>`;
    if(!replay){
      const runtimeSummaryTags=document.querySelector('.run-details-tags');
      if(runtimeSummaryTags)runtimeSummaryTags.innerHTML=`<i>${elapsed===null?'未返回':`${elapsed.toFixed(1)} 秒`}</i><i>工具调用 ${esc(r.tool_calls??'未返回')} 次</i>`;
      const runtimeFields=[
        ['处理路线',`<strong>${esc(label(r.route))}</strong> <span class="ig-rt-code">(${esc(r.route||'未返回')})</span>`],
        ['运行方式',`<span class="ig-rt-code">${esc(r.analysis_mode||'未返回')}</span>`],
        ['实际使用模型',`<span class="ig-rt-code">${esc(r.model_used||'未返回')}</span>`],
        ['工具调用次数',esc(r.tool_calls??'未返回')],
        ['重新规划次数',esc(r.replan_count??'未返回')],
        ['停止原因',`<span class="ig-rt-code">${esc(r.stop_reason||'未返回')}</span>`],
      ];
      if(r.analysis_mode==='deepseek'){
        const calls=P.list(r.model_calls),call=stage=>calls.find(item=>item.stage===stage&&item.status==='succeeded');
        const callText=stage=>{const item=call(stage);return item?`成功 · ${esc(item.returned_model||item.requested_model||'DeepSeek')}${Number.isInteger(item.elapsed_ms)?` · ${item.elapsed_ms} ms`:''}`:'未返回成功记录';};
        runtimeFields.splice(3,0,
          ['DeepSeek 规划',callText('retrieval')],
          ['DeepSeek 合成',callText('synthesis')],
          ['BGE-M3 实际查询',esc(r.semantic_query_count??'未返回')],
          ['BGE-M3 向量命中',esc(r.vector_hit_count??'未返回')],
          ['BGE-M3 查询编码',`${esc(r.semantic_embedding_ms??0)} ms · 缓存命中 ${esc(r.semantic_query_cache_hits??0)} 次`],
          ['向量库查询',`${esc(r.vector_search_ms??0)} ms`],
          ['实际语义模型',`<span class="ig-rt-code">${esc(r.embedding_provider||'未返回')}</span>`],
        );
      }
      const runtimeRaw=esc(JSON.stringify({tool_trace:r.tool_trace||[],eval_trace:r.eval_trace||[],model_calls:r.model_calls||[],embedding_provider:r.embedding_provider||null,semantic_query_count:r.semantic_query_count??null,vector_hit_count:r.vector_hit_count??null,semantic_embedding_ms:r.semantic_embedding_ms??null,vector_search_ms:r.vector_search_ms??null,semantic_query_cache_hits:r.semantic_query_cache_hits??null,timing_breakdown_ms:r.timing_breakdown_ms||{}},null,2));
      $('run-details').innerHTML=`<dl class="ig-rt-fields">${runtimeFields.map(([name,value])=>`<div class="ig-rt-field"><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl><p class="ig-rt-note">${runtimeIcon('runtime-info',20)}<span>运行结束不代表开发准入通过。</span></p>${taskTimingDetails}<details class="ig-rt-subdisclosure ig-rt-raw"><summary>查看原始工具与评估记录<span class="ig-rt-caret" aria-hidden="true"></span></summary><pre class="ig-rt-log">${runtimeRaw}</pre></details>`;
    }
    if(original)$('run-details').innerHTML+=`<p class="note">人工标注基准路线：${esc(original.gold_route)}；智能体判断路线：${esc(original.agent_route)}。缺失字段不作推断。</p>`;
    renderReply();
  }
  function renderReplay(demo) {
    clearResults();activeReplayCase=demo;status('');renderReplayStory(demo);$('replay-story').hidden=false;
    const issue={repository:demo.repository,number:demo.issue_number,title:demo.title,url:`https://github.com/${demo.repository}/issues/${demo.issue_number}`};
    updateReplayTemplate(demo, issue);
    render({issue,route:demo.agent_route,evidence:demo.evidence,next_action:demo.result?.next_action,tool_calls:demo.result?.tool_calls,replan_count:demo.result?.replans,missing_information:demo.result?.missing_information||[],ready_for_coding_eligible:demo.result?.ready_for_coding_eligible,related_candidate_expected:demo.result?.related_candidate_expected,possibly_related:demo.possibly_related,guardrail:demo.guardrail},{replay:true,original:demo});
    $('case-selector').querySelectorAll('button').forEach((b,i)=>b.classList.toggle('active',i===replayIndex));
  }
  function updateReplayTemplate(demo, issue) {
    const repository=demo.repository||issue.repository||'未知仓库';
    const number=demo.issue_number||issue.number||'';
    const title=demo.title||issue.title||'未返回标题';
    const issueUrl=P.safeUrl(issue.url||`https://github.com/${repository}/issues/${number}`)||'#';
    const evidenceCount=P.list(demo.evidence).length;
    const counts={current:0,comments:0,code:0,docs:0,history:0};
    P.list(demo.evidence).forEach(entry=>{const type=P.evidenceType(entry,issue);if(Object.hasOwn(counts,type))counts[type]++;});
    const set=(id,value)=>{const node=$(id);if(node)node.textContent=value;};
    set('replay-evidence-total',evidenceCount);
    set('replay-art-case-number',`#${number}`);set('replay-art-case-repository',repository);
    set('replay-issue-repository',repository);set('replay-issue-number',`· #${number}`);set('replay-issue-title',title);
    const artCounts={issue:counts.current,comment:counts.comments,code:counts.code,doc:counts.docs};
    ['issue','code','comment','doc'].forEach(kind=>{const node=$(`replay-art-${kind}-count`);if(node)node.textContent=String(artCounts[kind]).padStart(2,'0');});
    ['replay-issue-link','replay-original-link'].forEach(id=>{const node=$(id);if(node){node.href=issueUrl;node.setAttribute('aria-label',`查看 ${repository} #${number}`);}});
    const badge=$('replay-template')?.querySelector('.replay-art-file em');
    if(badge){const route=demo.agent_route||'needs_info';badge.innerHTML=`<i>!</i> ${esc(route)}`;}
  }
  async function loadReplayCases() {
    let lastError = new Error('示例数据暂不可用');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const source = new URL('demo_cases.json', window.location.href);
        source.searchParams.set('v', '20261011-replay-data-v1');
        const response = await fetch(source.href, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!Array.isArray(data) || data.length === 0) throw new Error('示例数据为空');
        return data;
      } catch (error) {
        lastError = error;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
    throw lastError;
  }
  function ensureReplayCases() {
    if(!replayCasesPromise) replayCasesPromise=loadReplayCases();
    return replayCasesPromise;
  }
  function applyReplayCases(data) {
    cases=data;const names={ready_for_coding:['开发准入案例','能否进入开发'],needs_info:['信息不足','补齐关键上下文'],conflicting_evidence:['证据冲突','核对不同来源'],related_candidate:['可能相关','检查线索关联性'],overdevelopment_risk:['过早开发风险','避免跳过必要验证']};
    $('case-selector').innerHTML=cases.map((c,i)=>{const copy=names[c.capability]||['其他判断案例','查看冻结记录'];return `<button type="button" class="case-chip" data-index="${i}"><span class="case-chip-icon">${iconSvg(caseIcon(c.capability))}</span><span class="case-chip-title">${esc(copy[0])}</span><small>${esc(copy[1])}</small></button>`;}).join('');
    $('case-selector').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{replayIndex=Number(b.dataset.index);renderReplay(cases[replayIndex]);}));
    if(mode==='replay')renderReplay(cases[replayIndex]);
    else if(replayRequested)setMode('replay');
    return data;
  }
  ensureReplayCases().then(applyReplayCases).catch(error=>{if(replayRequested){setMode('replay');status('示例加载失败','请刷新页面后重试。',true,error?.message||'示例数据请求失败');}});
  $('live-input').addEventListener('submit',e=>{
    e.preventDefault();if(busy)return;
    const pending=loadPendingSubmission();
    if(pending){beginTaskSubmission(pending);return;}
    clearResults();attempted=true;
    const url=$('url-input').value.trim();
    if(!updateIssueUrlState()){
      status('');
      $('reference-action-note').textContent='请检查 Issue 链接格式';$('reference-action-note').dataset.state='invalid';
      updateControls();
      showIssueValidationDialog('Issue 链接格式不正确。请粘贴公开 GitHub Issue 链接，例如 https://github.com/组织/仓库/issues/123。');
      return;
    }
    if(connected===false){
      runLocalRules(url,++requestId);
      $('reference-action-note').textContent='本地规则模式 · 只检查公开 Issue 内容';$('reference-action-note').dataset.state='rules';
      return;
    }
    const submission={idempotency_key:newIdempotencyKey(),body:{issue_url:url,model:catalog?.llm_enabled?($('model-select').value||null):null,demo:false}};
    beginTaskSubmission(submission);
  });
  function initPricing() {
    const pricing = window.ISSUEGATE_PRICING;
    const rows = $('pricing-model-rows');
    const modelSelect = $('pricing-model-select');
    const periodSelect = $('pricing-period-select');
    if (!pricing || !rows || !modelSelect || !periodSelect) return;
    const hitInput = $('pricing-hit-input'), missInput = $('pricing-miss-input'), outputInput = $('pricing-output-input');
    const total = $('pricing-total'), meta = $('pricing-result-meta');
    const hitCost = $('pricing-hit-cost'), missCost = $('pricing-miss-cost'), outputCost = $('pricing-output-cost');
    const altCost = $('pricing-alt-cost'), altPeriod = $('pricing-alt-period'), inputTotal = $('pricing-input-total'), hitRate = $('pricing-hit-rate');
    const error = $('pricing-input-error');
    const money = value => `¥${value.toFixed(value > 0 && value < .01 ? 4 : 3)}`;
    const rate = value => `¥${value.toFixed(2)}`;
    const activeModel = () => pricing.models.find(model => model.id === modelSelect.value) || pricing.models[0];
    const activePeriod = () => pricing.periods[periodSelect.value] || pricing.periods.offpeak;
    const otherPeriodKey = () => periodSelect.value === 'peak' ? 'offpeak' : 'peak';
    const otherPeriod = () => pricing.periods[otherPeriodKey()];
    const values = () => ({
      hit:/^\d+$/.test(hitInput.value.trim()) ? Number(hitInput.value) : NaN,
      miss:/^\d+$/.test(missInput.value.trim()) ? Number(missInput.value) : NaN,
      output:/^\d+$/.test(outputInput.value.trim()) ? Number(outputInput.value) : NaN,
    });
    const valid = value => Number.isInteger(value) && value >= 0 && value <= 1000000000;
    const costFor = (usage, model, period) => (usage.hit * model.prices.hit + usage.miss * model.prices.miss + usage.output * model.prices.output) * period.multiplier / 1000000;
    function renderTable() {
      const period = activePeriod();
      rows.innerHTML = pricing.models.map(model => {
        const alternate = model.prices;
        const price = key => rate(alternate[key] * period.multiplier);
        const referenceKey = period.multiplier === 1 ? 'peak' : 'offpeak';
        const reference = key => rate(alternate[key] * pricing.periods[referenceKey].multiplier);
        const referenceLabel = pricing.periods[referenceKey].label;
        return `<tr><td><div class="pricing-model-name"><span class="pricing-model-mark">${esc(model.mark || '◇')}</span><span><strong>${esc(model.name)}</strong><small>${esc(model.apiId)}</small></span></div></td><td data-label="缓存命中输入"><span class="pricing-price">${price('hit')}<small>${referenceLabel} ${reference('hit')}</small></span></td><td data-label="未命中输入"><span class="pricing-price">${price('miss')}<small>${referenceLabel} ${reference('miss')}</small></span></td><td data-label="模型输出"><span class="pricing-price">${price('output')}<small>${referenceLabel} ${reference('output')}</small></span></td></tr>`;
      }).join('');
    }
    function renderResult() {
      const usage = values();
      const model = activeModel();
      const period = activePeriod();
      if (![usage.hit, usage.miss, usage.output].every(valid)) {
        error.hidden = false; total.textContent = '—'; hitCost.textContent = '—'; missCost.textContent = '—'; outputCost.textContent = '—'; altCost.textContent = '—'; return;
      }
      error.hidden = true;
      const hit = usage.hit * model.prices.hit * period.multiplier / 1000000;
      const miss = usage.miss * model.prices.miss * period.multiplier / 1000000;
      const output = usage.output * model.prices.output * period.multiplier / 1000000;
      total.textContent = money(hit + miss + output);
      hitCost.textContent = money(hit); missCost.textContent = money(miss); outputCost.textContent = money(output);
      meta.textContent = `${model.name} · ${pricing.currency} · ${period.label}`;
      altPeriod.textContent = otherPeriod().label;
      altCost.textContent = money(costFor(usage, model, otherPeriod()));
      $('pricing-alt-note').innerHTML = `${otherPeriod().label}价格为当前示例的 ${Math.max(period.multiplier, otherPeriod().multiplier) / Math.min(period.multiplier, otherPeriod().multiplier)} 倍。<br/>最终按实际用量及官方费率结算。`;
      inputTotal.textContent = (usage.hit + usage.miss).toLocaleString('en-US');
      hitRate.textContent = usage.hit + usage.miss ? `${Math.round(usage.hit / (usage.hit + usage.miss) * 100)}%` : '0%';
    }
    function syncPeriodButtons() {
      document.querySelectorAll('[data-pricing-period]').forEach(button => button.classList.toggle('active', button.dataset.pricingPeriod === periodSelect.value));
    }
    function clearPresetState() { document.querySelectorAll('[data-pricing-preset]').forEach(button => button.classList.remove('active')); }
    function applyPreset(key) {
      const preset = pricing.presets[key]; if (!preset) return;
      hitInput.value = preset.hit; missInput.value = preset.miss; outputInput.value = preset.output;
      document.querySelectorAll('[data-pricing-preset]').forEach(button => button.classList.toggle('active', button.dataset.pricingPreset === key));
      renderResult();
    }
    modelSelect.innerHTML = pricing.models.map(model => `<option value="${esc(model.id)}">${esc(model.name)}</option>`).join('');
    modelSelect.value = pricing.models[0]?.id || '';
    document.querySelectorAll('[data-pricing-preset]').forEach(button => button.addEventListener('click', () => applyPreset(button.dataset.pricingPreset)));
    document.querySelectorAll('[data-pricing-period]').forEach(button => button.addEventListener('click', () => { periodSelect.value = button.dataset.pricingPeriod; syncPeriodButtons(); renderTable(); renderResult(); }));
    [modelSelect, periodSelect].forEach(control => control.addEventListener('change', () => { if (control === periodSelect) syncPeriodButtons(); renderTable(); renderResult(); }));
    [hitInput, missInput, outputInput].forEach(control => control.addEventListener('input', () => { clearPresetState(); renderResult(); }));
    $('pricing-reset').addEventListener('click', () => { modelSelect.value = pricing.models[0]?.id || ''; periodSelect.value = 'offpeak'; applyPreset('empty'); syncPeriodButtons(); renderTable(); });
    const heroModel = pricing.models[0], heroPeriod = pricing.periods.offpeak, heroUsage = pricing.presets.empty;
    $('pricing-hero-total').textContent = money(costFor(heroUsage, heroModel, heroPeriod));
    $('pricing-hero-hit').textContent = money(heroUsage.hit * heroModel.prices.hit / 1000000);
    $('pricing-hero-miss').textContent = money(heroUsage.miss * heroModel.prices.miss / 1000000);
    $('pricing-hero-output').textContent = money(heroUsage.output * heroModel.prices.output / 1000000);
    syncPeriodButtons(); renderTable(); renderResult();
  }
  function initRuntimePricing() {
    const pricing = window.ISSUEGATE_PRICING;
    const runtime = window.IssueGateRuntimePricing;
    if (!pricing || !runtime) return;
    const key = 'issuegate.runtime-ledger.v1';
    const session = (() => {
      try { return JSON.parse(sessionStorage.getItem(key) || '{}'); } catch { return {}; }
    })();
    let runs = Array.isArray(session.runs) ? session.runs : [];
    let current = session.latest || null;
    const formatMoney = value => `¥${Number(value).toFixed(value > 0 && value < .01 ? 4 : 3)}`;
    const formatTokens = value => Number.isSafeInteger(value) ? value.toLocaleString('en-US') : '—';
    const formatRate = value => `¥${Number(value).toFixed(2)}`;
    const stageNames = {retrieval:'检索规划',synthesis:'方案生成'};
    const periodNames = {peak:'高峰时段',offpeak:'空闲时段'};
    const stateNode = $('pricing-runtime-state');

    function persist() {
      try { sessionStorage.setItem(key, JSON.stringify({runs, latest:current})); } catch {}
    }
    function renderHistory() {
      const pricedRuns = runs.filter(run => Number.isFinite(run.summary?.totals?.cost));
      const unresolvedRuns = runs.filter(run => !Number.isFinite(run.summary?.totals?.cost));
      const knownSessionTotal = runs.reduce((sum, run) => sum + (run.summary?.totals?.knownCost ?? run.summary?.totals?.cost ?? 0), 0);
      $('pricing-runtime-session-total').textContent = !runs.length
        ? formatMoney(0)
        : unresolvedRuns.length
          ? knownSessionTotal > 0 ? `≥ ${formatMoney(knownSessionTotal)}` : '待核对'
          : formatMoney(knownSessionTotal);
      $('pricing-runtime-session-count').textContent = `${pricedRuns.length} 笔完整 · ${unresolvedRuns.length} 笔待核对`;
      $('pricing-runtime-session-count-summary').textContent = String(runs.length);
      const container = $('pricing-runtime-session-list');
      if (!runs.length) {
        container.innerHTML = '<p class="pricing-runtime-history-empty">完成在线分析后，会在此会话内保留用量摘要。</p>';
        return;
      }
      container.innerHTML = runs.slice().reverse().slice(0, 8).map(run => {
        const totals = run.summary?.totals || {};
        const total = Number.isFinite(totals.cost) ? formatMoney(totals.cost)
          : Number.isFinite(totals.knownCost) && totals.knownCost > 0 ? `≥ ${formatMoney(totals.knownCost)}` : '待核对';
        const when = run.recordedAt ? new Date(run.recordedAt).toLocaleString('zh-CN',{hour12:false}) : '本次会话';
        return `<div class="pricing-runtime-history-row"><span><strong>${esc(when)}</strong><small>${run.summary?.calls?.length || 0} 次模型请求 · 输入 ${formatTokens(totals.inputTokens)} / 输出 ${formatTokens(totals.outputTokens)}</small></span><b>${esc(total)}</b></div>`;
      }).join('');
    }
    function renderCalls(summary) {
      const rows = $('pricing-runtime-rows');
      const empty = $('pricing-runtime-empty');
      const calls = summary?.calls || [];
      empty.hidden = calls.length > 0;
      rows.innerHTML = calls.map(call => {
        const split = call.cacheSplitKnown
          ? `命中 ${formatTokens(call.cacheHitTokens)} · 未命中 ${formatTokens(call.cacheMissTokens)}`
          : '缓存拆分未返回 · 输入按未命中费率估算';
        const reasoning = call.reasoningTokens === null ? '' : `推理 ${formatTokens(call.reasoningTokens)}（已含在输出）`;
        const rates = call.periodStatus === 'calendar-unknown'
          ? '该年份节假日日历未配置 · 费率待核对'
          : call.unitRates
          ? `命中 ${formatRate(call.unitRates.hit)} · 未命中 ${formatRate(call.unitRates.miss)} · 输出 ${formatRate(call.unitRates.output)} / 1M`
          : '费率或时段待核对';
        const cost = call.cost === null ? '待核对' : formatMoney(call.cost);
        const inputCost = call.inputCost === null ? '—' : formatMoney(call.inputCost);
        const outputCost = call.outputCost === null ? '—' : formatMoney(call.outputCost);
        const when = call.requestedAt ? new Date(call.requestedAt).toLocaleString('zh-CN',{hour12:false}) : '时间未返回';
        return `<tr role="row"><td role="cell" data-label="阶段 / 模型"><strong>${esc(stageNames[call.stage] || call.stage)}</strong><small>${esc(call.modelName)}</small><small>${esc(when)}</small></td><td role="cell" data-label="输入 Tokens"><strong>${formatTokens(call.inputTokens)}</strong><small>${esc(split)}</small></td><td role="cell" data-label="输出 Tokens"><strong>${formatTokens(call.outputTokens)}</strong><small>${esc(reasoning)}</small></td><td role="cell" data-label="计费时段"><span class="pricing-runtime-period ${esc(call.period || 'unknown')}">${esc(periodNames[call.period] || '时段待核对')}</span><small>${esc(rates)}</small></td><td role="cell" data-label="参考费用"><strong>${esc(cost)}</strong><small>输入 ${esc(inputCost)} · 输出 ${esc(outputCost)}</small></td></tr>`;
      }).join('');
    }
    function renderCurrent() {
      const state = current?.kind || 'waiting';
      stateNode.dataset.state = state;
      const labels = {
        waiting:'等待在线分析',pending:'正在读取本次用量',measured:'实际用量已返回',estimated:'用量已返回 · 费用为保守估算',partial:'部分用量待核对',unavailable:'未取得可核对用量',
        'no-model':'本地规则模式 · 未调用模型',replay:'示例回放 · 不计入账单','cache-reuse':'复用分析结果 · 本次无新调用',
      };
      $('pricing-runtime-state-label').textContent = labels[state] || labels.waiting;
      $('pricing-runtime-state-detail').textContent = current?.detail || '示例回放和手动试算不会计入此账单';
      $('pricing-runtime-copy').textContent = current?.copy || '完成一次在线分析后，系统会自动汇总每次模型请求返回的 Token 用量。';
      const summary = current?.summary || null;
      const totals = summary?.totals || {};
      let totalLabel = '本次参考费用';
      let total = '—';
      let input = '—', output = '—', callCount = '0';
      if (state === 'pending') total = '计算中';
      else if (state === 'unavailable') total = '待核对';
      else if (state === 'no-model') { total = formatMoney(0); input = '0'; output = '0'; }
      else if (state === 'replay') { total = '不计入'; totalLabel = '示例费用'; }
      else if (state === 'cache-reuse') {
        totalLabel = '本次新增费用'; total = formatMoney(0);
        if (summary) { input = formatTokens(totals.inputTokens); output = formatTokens(totals.outputTokens); callCount = String(summary.calls.length); }
      } else if (summary) {
        input = formatTokens(totals.inputTokens); output = formatTokens(totals.outputTokens); callCount = String(summary.calls.length);
        if (Number.isFinite(totals.cost)) total = formatMoney(totals.cost);
        else if (totals.knownCost > 0) { total = `≥ ${formatMoney(totals.knownCost)}`; totalLabel = '已核算部分'; }
        else total = '待核对';
      }
      $('pricing-runtime-total-label').textContent = totalLabel;
      $('pricing-runtime-total').textContent = total;
      $('pricing-runtime-input').textContent = input;
      $('pricing-runtime-output').textContent = output;
      $('pricing-runtime-calls').textContent = callCount;
      renderCalls(summary);
      renderHistory();
    }
    function saveCurrent() {
      persist();
      renderCurrent();
    }
    function setPending() {
      current = {kind:'pending',detail:'模型调用进行中，完成后将按每次 API 返回的用量更新。'};
      renderCurrent();
    }
    function setUnavailable(detail) {
      current = {kind:'unavailable',detail,copy:'本次请求未提供完整用量，不会把缺失数据当作零费用。'};
      renderCurrent();
    }
    function capture(resultData,{replay=false,cacheHit=false}={}) {
      if (replay) {
        current = {kind:'replay',detail:'冻结示例仅用于查看判断过程，不代表一次真实模型请求。',copy:'示例回放没有新增 API 用量或费用。'};
        renderCurrent();
        return;
      }
      const analysisId = resultData.analysis_id || null;
      if (cacheHit) {
        const original = analysisId ? runs.find(run => run.analysisId === analysisId) : null;
        current = original
          ? {...original,kind:'cache-reuse',detail:'服务端复用了已保存的分析结果；下方明细来自原运行，本次没有重复计费。',copy:'这是复用记录；本次新增费用为 ¥0.000。'}
          : {kind:'cache-reuse',detail:'服务端复用了已保存的分析结果；原运行用量不在当前会话中，本次不会重复计入。',copy:'本次没有发起新模型请求，因此不会新增会话费用。'};
        saveCurrent();
        return;
      }
      const modelCalls = Array.isArray(resultData.model_calls) ? resultData.model_calls : [];
      if (resultData.analysis_mode === 'rules' && !modelCalls.length) {
        current = {kind:'no-model',detail:'本次使用本地规则完成检查，没有调用 DeepSeek 模型。',copy:'本地规则分析没有 DeepSeek 模型费用。'};
        saveCurrent();
        return;
      }
      const summary = runtime.summarizeRuntimeCalls(modelCalls,pricing);
      if (summary.status === 'unknown') {
        current = {kind:'unavailable',analysisId,detail:'分析结果未包含模型 Token 用量；请以 DeepSeek 官方账单核对。',copy:'未拿到供应商 usage 字段，无法可靠计算本次费用。'};
        saveCurrent();
        return;
      }
      const id = analysisId || `session-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
      const run = {analysisId:id,recordedAt:new Date().toISOString(),summary};
      const existingIndex = runs.findIndex(item => item.analysisId === id);
      if (existingIndex >= 0) runs[existingIndex] = run;
      else runs.push(run);
      runs = runs.slice(-20);
      current = {kind:summary.status,analysisId:id,recordedAt:run.recordedAt,summary,
        detail:summary.status === 'partial'
          ? '存在缺失的 Token 或费率信息；金额仅包含可核对部分，不会把未知用量计作零。'
          : summary.status === 'estimated'
            ? '缓存命中拆分没有从 API 返回；缺失部分按未命中输入价格保守估算。'
            : '每条模型请求均有 usage 数据，按模型、请求时段和缓存用量逐笔汇总。',
        copy:'按 DeepSeek API 返回的运行用量与当前公开参考单价估算。'};
      saveCurrent();
    }

    $('pricing-runtime-clear').addEventListener('click', () => {
      runs = []; current = null;
      try { sessionStorage.removeItem(key); } catch {}
      renderCurrent();
    });
    renderCurrent();
    return {capture,setPending,setUnavailable};
  }
  let runtimeLedger = null;
  function updateRuntimeLedger(resultData,options) { runtimeLedger?.capture(resultData,options); }
  function setRuntimePending() { runtimeLedger?.setPending(); }
  function setRuntimeUnavailable(detail) { runtimeLedger?.setUnavailable(detail); }
  initPricing();
  runtimeLedger = initRuntimePricing();
  installTaskLifecycleHandlers();
  let preserveTaskForInternalNavigation=false;
  try{preserveTaskForInternalNavigation=window.sessionStorage.getItem(INTERNAL_PAGE_NAV_KEY)==='1';window.sessionStorage.removeItem(INTERNAL_PAGE_NAV_KEY);}catch{}
  if(!preserveTaskForInternalNavigation){
    const previousSubmission=loadPendingSubmission();
    const previousTaskId=loadTaskId();
    if(previousSubmission||previousTaskId)void sendTaskCancellation(previousSubmission?.idempotency_key,previousTaskId,true);
    clearActiveTaskStorage();
  }
  clearResults();idleStatus();updateControls();
  if(preserveTaskForInternalNavigation){if(!resumePendingSubmission())resumeStoredTask();}
})();
