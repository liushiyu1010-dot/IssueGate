(() => {
  'use strict';

  const root = document.getElementById('download');
  if (!root) return;

  const screens = {
    records: {
      src: 'assets/download-v2/client-02-records.png',
      title: '分析记录',
      alt: 'IssueGate 分析记录客户端界面示意'
    },
    evidence: {
      src: 'assets/download-v2/client-03-evidence.png',
      title: '证据与备注',
      alt: 'IssueGate 证据与备注客户端界面示意'
    }
  };
  const tabs = Array.from(root.querySelectorAll('[data-screen]'));
  const panel = root.querySelector('#dl-records-panel');
  const screenImage = root.querySelector('#records-screen');
  const largeLink = root.querySelector('#records-large-link');
  const captionLink = root.querySelector('#records-caption-link');

  function selectScreen(tab, moveFocus = false) {
    const screen = screens[tab.dataset.screen];
    if (!screen || !screenImage) return;

    tabs.forEach(item => {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
    });
    if (moveFocus) tab.focus();

    screenImage.src = screen.src;
    screenImage.alt = screen.alt;
    for (const link of [largeLink, captionLink]) {
      if (!link) continue;
      link.href = screen.src;
      link.setAttribute('aria-label', `查看${screen.title}界面大图`);
    }
    if (panel) panel.setAttribute('aria-labelledby', tab.id);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectScreen(tab));
    tab.addEventListener('keydown', event => {
      let nextIndex;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;
      else return;
      event.preventDefault();
      selectScreen(tabs[nextIndex], true);
    });
  });

  document.addEventListener('click', event => {
    const link = event.target.closest('a[data-download-scroll]');
    if (!link || (!root.contains(link) && !link.classList.contains('download-nav-cta'))) return;
    const target = root.querySelector(`#${link.dataset.downloadScroll}`);
    if (!target) return;
    event.preventDefault();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  });

  const release = window.ISSUEGATE_DOWNLOAD_RELEASE || {};
  const actions = Array.from(document.querySelectorAll('[data-download-action]'));
  actions.forEach(link => {
    link.removeAttribute('href');
    link.removeAttribute('download');
    link.setAttribute('aria-disabled', 'true');
    link.setAttribute('tabindex', '-1');
  });

  let releaseUrl = '';
  const filenameIsValid = typeof release.filename === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*\.exe$/i.test(release.filename);
  const statusIsValid = release.status === 'verified';
  const sizeIsValid = Number.isSafeInteger(release.sizeBytes) && release.sizeBytes > 0;
  const sha256IsValid = typeof release.sha256 === 'string' && release.sha256.length === 64 && /^[a-f0-9]{64}$/i.test(release.sha256);
  if (typeof release.url === 'string' && release.url.startsWith('/downloads/') &&
      filenameIsValid && release.mimeType === 'application/octet-stream' && statusIsValid && sizeIsValid && sha256IsValid) {
    try {
      const candidate = new URL(release.url, window.location.href);
      const pathIsValid = /^\/downloads\/[A-Za-z0-9._-]+\.exe$/i.test(release.url) &&
        candidate.pathname === release.url &&
        candidate.pathname.split('/').pop() === release.filename;
      if (candidate.origin === window.location.origin &&
          candidate.protocol === window.location.protocol &&
          !candidate.search && !candidate.hash && pathIsValid) {
        releaseUrl = release.url;
      }
    } catch (_) {
      releaseUrl = '';
    }
  }

  if (releaseUrl) {
    actions.forEach(link => {
      link.setAttribute('href', releaseUrl);
      link.setAttribute('download', release.filename);
      link.setAttribute('aria-disabled', 'false');
      link.removeAttribute('tabindex');
    });
  }
})();
