(function () {
  'use strict';

  const root = document.getElementById('about');
  if (!root) return;

  const labels = {
    routes: {
      needs_info: '需要补充信息',
      ready_for_coding: '建议进入开发',
      related_candidate: '可能相关',
      conflicting_evidence: '证据存在冲突',
    },
    admissions: {
      BLOCKED: '暂不放行',
      APPROVED: '可以进入开发',
    },
  };

  const normalizeId = value => String(value || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
  const setText = (selector, value) => root.querySelectorAll(selector).forEach(node => { node.textContent = value; });

  fetch('demo_cases.json')
    .then(response => {
      if (!response.ok) throw new Error('Frozen case data unavailable');
      return response.json();
    })
    .then(cases => {
      const sample = cases.find(item => Number(item.issue_number) === 50296 && item.repository === 'pandas-dev/pandas');
      if (!sample) return;

      const evidence = Array.isArray(sample.evidence) ? sample.evidence : [];
      const kinds = { issue: 'issue', comment: 'comment', code: 'code', doc: 'doc' };
      for (const [label, kind] of Object.entries(kinds)) {
        const count = evidence.filter(item => item.kind === kind).length;
        root.querySelectorAll(`[data-about-count="${label}"]`).forEach(node => { node.textContent = String(count); });
      }
      setText('[data-about-total]', String(evidence.length));
      setText('[data-about-repository]', sample.repository.replace('/', ' / '));
      setText('[data-about-issue]', `#${sample.issue_number}`);
      setText('[data-about-issue-number]', String(sample.issue_number));
      setText('[data-about-title]', sample.title);

      const route = labels.routes[sample.agent_route] || '需要人工确认';
      const admission = labels.admissions[sample.guardrail?.admission] || '等待准入复核';
      setText('[data-about-model]', route);
      setText('[data-about-admission]', admission);

      const checks = new Map(sample.guardrail?.checklist || []);
      root.querySelectorAll('[data-about-check]').forEach(row => {
        const state = row.querySelector('[data-about-check-state]');
        if (!state || !checks.has(row.dataset.aboutCheck)) return;
        const passed = checks.get(row.dataset.aboutCheck) === true;
        state.textContent = passed ? '已确认' : '待补充';
        state.classList.toggle('is-ready', passed);
        state.classList.toggle('is-pending', !passed);
        state.setAttribute('aria-label', state.textContent);
      });

      const byId = new Map(evidence.map(item => [normalizeId(item.id), item]));
      root.querySelectorAll('[data-about-evidence]').forEach(card => {
        const item = byId.get(normalizeId(card.dataset.aboutEvidence));
        const link = card.querySelector('a');
        if (item && link && /^https:\/\/github\.com\//.test(item.url || '')) link.href = item.url;
      });
    })
    .catch(() => {});
})();
