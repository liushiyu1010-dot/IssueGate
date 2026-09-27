(function () {
  'use strict';

  const about = document.querySelector('#about');
  if (!about) return;

  const root = document.documentElement;
  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = reduceQuery.matches;
  const canObserve = 'IntersectionObserver' in window;
  const revealTargets = [
    about.querySelector('.story-header'),
    about.querySelector('.story-visual'),
    about.querySelector('.story-problem'),
    about.querySelector('.story-evolution'),
    about.querySelector('.story-learning'),
    about.querySelector('.story-calibration'),
    about.querySelector('.story-conclusion'),
  ].filter(Boolean);
  const steps = [...about.querySelectorAll('.story-step')];
  const timeline = about.querySelector('.story-timeline');
  const safetyBlock = about.querySelector('.story-evaluation');

  revealTargets.forEach(target => target.classList.add('motion-reveal'));
  root.classList.add('about-motion-supported');
  root.classList.toggle('motion-reduced', reduced);
  root.classList.toggle('motion-ready', !reduced);

  const reveal = element => element.classList.add('is-visible');

  if (reduced || !canObserve) {
    revealTargets.forEach(reveal);
    steps.forEach(step => step.classList.add('is-reading'));
    if (timeline) timeline.style.setProperty('--timeline-progress', '100%');
    if (safetyBlock) safetyBlock.classList.add('is-visible');
  } else {
    const revealObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        reveal(entry.target);
        revealObserver.unobserve(entry.target);
      });
    }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
    revealTargets.forEach(target => revealObserver.observe(target));

    let highestStep = -1;
    if (timeline && steps.length) {
      const stepObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const index = steps.indexOf(entry.target);
          if (index < 0) return;
          entry.target.classList.add('is-reading');
          if (index > highestStep) {
            highestStep = index;
            timeline.style.setProperty('--timeline-progress', `${((index + 1) / steps.length) * 100}%`);
          }
          stepObserver.unobserve(entry.target);
        });
      }, { threshold: 0.1, rootMargin: '-24% 0px -56% 0px' });
      steps.forEach(step => stepObserver.observe(step));
    }

    if (safetyBlock) {
      const safetyObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          safetyObserver.unobserve(entry.target);
        });
      }, { threshold: 0.24 });
      safetyObserver.observe(safetyBlock);
    }
  }

  const syncRoute = () => root.classList.toggle('about-motion-active', about.classList.contains('active'));
  window.addEventListener('hashchange', syncRoute, { passive: true });
  syncRoute();
})();
