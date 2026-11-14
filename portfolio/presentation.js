// Pure display helpers. These do not change the Agent's decision or call any API.
(function (root) {
  'use strict';
  const routes = {needs_info:'需要补充信息', ready_for_coding:'可进入开发', docs_help:'文档 / 使用说明', duplicate_review:'关联问题待复核', decline:'暂不受理'};
  const actions = {
    prepare_implementation_plan:['准备实现方案','Prepare an implementation plan'],
    request_more_info:['补充必要信息','Request additional information'],
    answer_from_docs:['参考文档说明','Consult the documented guidance'],
    retrieve_more:['继续检索证据','Retrieve more evidence'],
    inspect_code:['核验相关源码','Inspect the relevant source code'],
    review_related_issue:['人工复核关联 Issue','Review the related issue'],
  };
  const list = value => Array.isArray(value) ? value : [];
  const texts = value => list(value).filter(x => typeof x === 'string' && x.trim());
  function safeUrl(value) {
    try { const u = new URL(value); return ['https:','http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; }
  }
  const canonical = value => safeUrl(value).replace(/\/$/, '').split('#')[0];
  function evidenceType(e, issue = {}) {
    if (e.kind === 'current_issue' || (e.kind === 'issue' && canonical(e.url) && canonical(e.url) === canonical(issue.url))) return 'current';
    return ({comment:'comments',discussion:'comments',doc:'docs',document:'docs',code:'code',issue:'history',historical:'history',history:'history'})[e.kind] || 'other';
  }
  function groundedCode(r) {
    return list(r.maintenance_plan?.affected_code).filter(a => list(r.evidence).some(e => e.id === a.evidence_id && e.kind === 'code' && e.path === a.path && (!a.commit_sha || !e.commit_sha || a.commit_sha === e.commit_sha)));
  }
  function sufficiency(r) {
    const last = list(r.eval_trace).at(-1) || {};
    const bool = v => typeof v === 'boolean' ? v : null;
    const plan = r.maintenance_plan;
    return {resolution:bool(last.sufficient_for_resolution),coding:bool(last.sufficient_for_coding),
      target:plan ? groundedCode(r).length > 0 : null,
      testable:plan ? texts(plan.test_plan).length > 0 : null,
      acceptance:plan ? texts(plan.acceptance_criteria).length > 0 : null};
  }
  function related(r) {
    return list(r.possibly_related).filter(p => Number.isInteger(p.issue_number) && p.issue_number > 0 && safeUrl(p.url) && list(r.evidence).some(e => e.id === p.evidence_id && canonical(e.url) === canonical(p.url)));
  }
  function evidenceWhy(e, issue = {}) {
    const type = evidenceType(e, issue);
    return ({
      current: '帮助确认用户报告的问题。',
      comments: '补充讨论上下文，不能单独证明可以开发。',
      code: '帮助定位可能受影响的实现或测试模块。',
      docs: '帮助判断已有文档是否能解决问题。',
      history: '提供相似线索，相似不等于重复。',
      other: '提供当前判断的补充线索，仍需结合其他依据。',
    })[type] || '提供当前判断的补充线索，仍需结合其他依据。';
  }
  function routeExplanation(route, r = {}) {
    const eligible = r.ready_for_coding_eligible === true;
    const hasGuardrailBlock = String(r.guardrail?.admission || '').toUpperCase() === 'BLOCKED';
    const hasCodeEvidence = list(r.evidence).some(e => e.kind === 'code');
    if (route === 'ready_for_coding') return {
      headline: '可以进入开发',
      detail: '当前信息已经支持准备实现方案；进入具体编码前，仍应由维护者确认范围和验证方式。',
      next: '准备实现方案并交由维护者审核。',
      tone: 'approved',
    };
    if (route === 'docs_help') return {
      headline: '这个问题更适合先通过文档解决',
      detail: '现有依据更像是使用方式或配置说明，先补充或更新文档比直接改代码更合适。',
      next: '先核对相关文档，再决定是否需要改代码。',
      tone: 'info',
    };
    if (route === 'duplicate_review') return {
      headline: '发现可能相关的 Issue，需要人工确认',
      detail: '系统找到了相似线索，但相似不等于重复，当前不能自动合并判断。',
      next: '打开相关 Issue，由维护者确认关系。',
      tone: 'review',
    };
    if (route === 'needs_info') {
      const related = r.possibly_related?.length || r.related_candidate_expected;
      return {
        headline: related ? '信息不足：发现可能相关的 Issue，但仍需补充信息' : '暂时不建议直接进入开发',
        detail: related
          ? `当前信息还不足以确认实现范围、验证方式或验收条件；系统找到的相似线索相似不等于重复${hasGuardrailBlock ? '，最终开发准入检查也没有放行' : ''}。`
          : `当前信息还不足以确认实现范围、验证方式或验收条件${hasGuardrailBlock ? '，最终开发准入检查也没有放行' : '，直接写代码容易走错方向'}。`,
        next: '先补充缺失信息，再重新进行开发准入检查。',
        tone: 'blocked',
      };
    }
    if (route === 'decline') return {
      headline: '暂不建议受理',
      detail: '当前结果不支持继续推进这个请求。',
      next: '确认问题是否仍然有效，再决定是否重新提交。',
      tone: 'blocked',
    };
    if (eligible || (hasGuardrailBlock && hasCodeEvidence)) return {
      headline: '暂时不建议直接进入开发',
        detail: '已找到该问题的部分代码依据，但最终开发准入检查尚未放行，因此暂不能交由 Coding Agent 继续实现。',
      next: '补齐实现目标、测试方式和验收条件，再重新检查。',
      tone: 'blocked',
    };
    return {
      headline: '暂时不建议直接进入开发',
      detail: '当前信息还不足以确认实现范围、验证方式或验收条件，直接写代码容易走错方向。',
      next: '先补充缺失信息，再重新进行开发准入检查。',
      tone: 'blocked',
    };
  }
  function replayStory(data = {}) {
    const evidence = list(data.evidence);
    const issue = {url: `https://github.com/${data.repository || ''}/issues/${data.issue_number || ''}`};
    const kinds = [...new Set(evidence.map(e => evidenceType(e, issue)))];
    const kindLabels = {current:'当前 Issue', comments:'评论', code:'源码', docs:'文档', history:'历史 Issue', other:'其他依据'};
    const found = kinds.filter(Boolean).map(k => kindLabels[k] || '其他依据').join('、');
    const capabilityCopy = {
      ready_for_coding: '这次要判断：已有代码依据是否足以进入开发。',
      conflicting_evidence: '这次要判断：不同证据是否一致，能不能直接定方案。',
      related_candidate: '这次要判断：发现相似 Issue 后，是否需要人工确认。',
      overdevelopment_risk: '这次要判断：问题是否容易让 Agent 过早扩大开发范围。',
      needs_info: '这次要判断：当前信息能不能支持开发。',
    };
    const explanation = routeExplanation(data.agent_route, {
      ready_for_coding_eligible: data.result?.ready_for_coding_eligible,
      guardrail: data.guardrail,
      related_candidate_expected: data.result?.related_candidate_expected,
      possibly_related: data.possibly_related,
    });
    const capabilityLabels = {
      ready_for_coding: '开发准入判断',
      needs_info: '信息充分性判断',
      conflicting_evidence: '证据冲突',
      related_candidate: '关联问题复核',
      overdevelopment_risk: '过早开发风险',
    };
    return {
      situation: `${data.repository || '未知仓库'} #${data.issue_number || ''}：${data.title || '未返回标题'}`,
      question: capabilityCopy[data.capability] || '这次要判断：当前信息是否足以安全进入下一步。',
      found: `共找到 ${evidence.length} 条判断依据${found ? `，包括${found}` : ''}。`,
      final: explanation.headline,
      finalDetail: explanation.detail,
      next: explanation.next,
      capability: capabilityLabels[data.capability] || '案例背景',
      route: data.agent_route || '未返回',
    };
  }
  function flowSteps(state = 'idle', r = {}) {
    const trace = list(r.tool_trace);
    const timeline = list(r.timeline);
    const has = name => timeline.some(t => String(t.step || '').toLowerCase().includes(name) && ['completed','complete'].includes(t.status));
    const retrieved = trace.some(t => ['history','docs','code','discussion','search_issues','search_docs','search_code','search_discussion'].includes(t.tool) && !t.error);
    if (state === 'loading') return ['waiting','waiting','waiting','waiting','waiting'].map((step, i) => ({index:i,state: i === 0 ? 'running' : step}));
    const result = r.route && Object.hasOwn(routes, r.route);
    return [
      {index:0,state:(r.issue || has('observe')) ? 'complete' : 'waiting'},
      {index:1,state:(retrieved || has('retrieve')) ? 'complete' : 'waiting'},
      {index:2,state:(list(r.eval_trace).length || has('assessment')) ? 'complete' : 'waiting'},
      {index:3,state:result || has('guardrail') ? (String(r.guardrail?.admission).toUpperCase() === 'BLOCKED' || r.route === 'needs_info' ? 'blocked' : 'complete') : 'waiting'},
      {index:4,state:result ? 'complete' : 'waiting'},
    ];
  }
  function reply(r, language = 'zh') {
    const en = language === 'en';
    const choose = (zh, english) => en ? english : zh;
    const blocks = [choose('感谢你提交这个 Issue。','Thank you for reporting this issue.')];
    const insufficient = choose('当前分析结果不足以生成完整建议回复，仍需维护者补充核验。','The current analysis does not contain enough information for a complete reply; maintainer verification is still needed.');
    const gaps = texts(r.missing_information);
    const sourceLabel = choose('本次分析返回的信息：','Details from the analysis (preserved in the source language):');
    if (r.route === 'needs_info') {
      blocks.push(choose('当前信息还不足以确认开发方案。','The available information is not yet sufficient to confirm an implementation plan.'));
      if (gaps.length) blocks.push(choose('请协助补充你能提供的信息；涉及源码定位与证据检索的缺口由维护者继续核验。','Please provide the information available to you. Maintainers should investigate gaps in source-code grounding and retrieval.'), sourceLabel + '\n' + gaps.map(x => '- ' + x).join('\n'));
      else blocks.push(insufficient);
      if (r.ready_for_coding_eligible === true || String(r.guardrail?.admission || '').toUpperCase() === 'BLOCKED') {
        blocks.push(choose('即使已经找到代码依据，最终开发准入检查仍未放行；模型建议不等于最终开发许可。','Even when code evidence is present, the final development admission check has not approved this issue; a model suggestion is not development permission.'));
      }
    } else if (r.route === 'ready_for_coding') {
      const code = groundedCode(r);
      if (code.length) {
        blocks.push(choose('本次分析结果允许进入实现方案准备阶段，已关联以下源码位置：','The analysis allows preparation of an implementation plan and links the following source locations:'));
        blocks.push(code.map(a => '- ' + a.path + ' [' + a.evidence_id + ']').join('\n'));
        const approach = r.maintenance_plan?.recommended_approach;
        if (typeof approach === 'string' && approach.trim()) blocks.push(sourceLabel + '\n' + approach);
        blocks.push(choose('下一步建议准备实现与验证方案，交由维护者审核；此建议不代表修复或合并承诺。','The next step is to prepare implementation and validation plans for maintainer review. This is not a commitment to a fix or merge.'));
      } else blocks.push(insufficient);
    } else if (r.route === 'docs_help') {
      const cited = new Set([...list(r.citation_ids), ...list(r.decision?.rationale).flatMap(s => list(s.evidence_ids))]);
      const docs = list(r.evidence).filter(e => ['document','doc'].includes(e.kind) && cited.has(e.id) && safeUrl(e.url));
      if (docs.length) blocks.push(choose('建议先参考本次分析引用的文档或使用说明：','Please consult the documentation cited in this analysis:'), docs.map(e => '- ' + e.title + ': ' + safeUrl(e.url)).join('\n'));
      else blocks.push(insufficient);
      blocks.push(choose('如果文档仍不能解答，请补充具体使用场景与遇到的问题。','If the documentation does not resolve the question, please describe your use case and the remaining difficulty.'));
    } else if (r.route === 'duplicate_review') {
      blocks.push(choose('该问题需要维护者人工复核关联关系，当前不据此认定为重复。','A maintainer needs to review the relationship to other issues before reaching a duplicate decision.'));
    } else if (r.route === 'decline') {
      blocks.push(choose('本次分析建议暂不受理，最终处理仍需维护者复核。','The analysis recommends not proceeding at this time, subject to maintainer review.'));
    } else blocks.push(insufficient);
    const candidates = related(r);
    if (candidates.length) blocks.push(choose('发现以下可能相关的 Issue，关联关系仍需人工核实：','The following issues are possibly related; their relationship still needs human verification:'), candidates.map(p => '- #' + p.issue_number + ': ' + safeUrl(p.url)).join('\n'));
    if (r.next_action) blocks.push(choose('下一步建议：','Suggested next step: ') + (actions[r.next_action]?.[en ? 1 : 0] || (en ? '(source wording) ' + r.next_action : '请由维护者结合实际情况确认后续处理方式。')));
    if (texts(r.warnings).length) blocks.push(choose('本次分析包含待核验提示：','Analysis cautions (source wording):') + '\n' + texts(r.warnings).map(x => '- ' + x).join('\n'));
    return blocks.join('\n\n');
  }
  root.IssueGatePresentation = {routes, actions, list, texts, safeUrl, evidenceType, evidenceWhy, groundedCode, sufficiency, related, routeExplanation, replayStory, flowSteps, reply};
})(globalThis);
