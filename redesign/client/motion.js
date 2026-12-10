(() => {
  'use strict';

  // All content starts visible. Motion is added only to offscreen supporting
  // content, and is removed permanently when that content becomes relevant.
  const preference = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = Boolean(preference?.matches);
  const pending = new Set();
  const controllers = [];
  let observer;
  let mutations;

  function reveal(element, immediate = false) {
    if (!pending.delete(element)) return;
    if (immediate) element.style.setProperty('--pure-reveal-delay', '0ms');
    element.classList.remove('pure-reveal-pending');
    element.classList.add('pure-reveal-visible');
    observer?.unobserve(element);
    if (!pending.size) {
      observer?.disconnect();
      mutations?.disconnect();
    }
  }
  function revealAll() { for (const element of [...pending]) reveal(element, true); }
  function refreshController(control) {
    const paused = reduced || control.paused;
    control.hero.classList.toggle('pure-motion-paused', paused);
    control.button.setAttribute('aria-pressed', String(paused));
    control.button.setAttribute('aria-label', reduced ? 'Background animation paused for reduced motion' : paused ? 'Resume background animation' : 'Pause background animation');
    control.button.disabled = reduced;
    const label = control.button.querySelector('[data-pure-motion-label]');
    if (label) label.textContent = reduced ? 'Motion off' : paused ? 'Resume motion' : 'Pause motion';
  }
  for (const button of document.querySelectorAll('[data-pure-motion-toggle]')) {
    const hero = button.closest('.hero');
    if (!hero) continue;
    const control = {button, hero, paused: hero.classList.contains('pure-motion-paused')};
    controllers.push(control);
    button.addEventListener('click', () => {
      if (reduced) return;
      control.paused = !control.paused;
      refreshController(control);
    });
    refreshController(control);
  }
  function preferenceChanged(event) {
    reduced = Boolean(event.matches);
    if (reduced) revealAll();
    controllers.forEach(refreshController);
  }
  if (typeof preference?.addEventListener === 'function') preference.addEventListener('change', preferenceChanged);
  else if (typeof preference?.addListener === 'function') preference.addListener(preferenceChanged);
  function initializeReveals() {
    if (reduced || typeof window.IntersectionObserver !== 'function') return;

    const selectors = '.home-section > .section-title, .collection-tile, .shop-card, .report-card, .process-steps > div, .guide-links > a, .ed-box, .ed-article-card, .pr-library-card, .resource-card, .svc-card';
    const viewport = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 0);
    const groups = new Map();
    try {
      observer = new window.IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting) reveal(entry.target);
      }, {rootMargin: '0px 0px 40px 0px', threshold: 0.01});
      for (const element of document.querySelectorAll(selectors)) {
        if (element.closest('.hero, .pure-reveal-pending, [hidden], [inert], [aria-hidden="true"]') || element.matches('h1') || element.querySelector('h1') || element.contains(document.activeElement)) continue;
        const bounds = element.getBoundingClientRect();
        if (bounds.top < viewport || bounds.width <= 0 || bounds.height <= 0) continue;
        const position = groups.get(element.parentElement) || 0;
        groups.set(element.parentElement, position + 1);
        element.style.setProperty('--pure-reveal-delay', (position % 4) * 55 + 'ms');
        element.classList.add('pure-reveal-pending');
        pending.add(element);
        observer.observe(element);
      }
      if (!pending.size) { observer.disconnect(); return; }

      document.addEventListener('focusin', event => {
        for (const element of [...pending]) if (element.contains(event.target)) reveal(element, true);
      }, true);
      const filters = '.home-filter, .shop-toolbar, .report-filters, [data-pr-controls], [data-ed-filter], [data-reset-catalog], [data-reset-reports], [data-pure-card-size], [data-pure-featured-toggle]';
      for (const type of ['click', 'input', 'change', 'reset']) document.addEventListener(type, event => {
        if (event.target.closest?.(filters)) revealAll();
      }, true);
      // Hidden cards can become results through URL filters, reset controls or
      // another client. Once a filter touches a pending card, it stays readable.
      if (typeof window.MutationObserver === 'function') {
        mutations = new window.MutationObserver(records => {
          for (const record of records) for (const element of [...pending]) if (record.target === element || record.target.contains(element)) reveal(element, true);
        });
        mutations.observe(document.querySelector('main') || document.body, {subtree: true, attributes: true, attributeFilter: ['hidden']});
      }
      window.addEventListener('pageshow', event => { if (event.persisted) revealAll(); });
      window.addEventListener('beforeprint', revealAll);
    } catch {
      // Unsupported or failing observers must leave the entire page readable.
      revealAll();
      observer?.disconnect();
      mutations?.disconnect();
    }
  }
  initializeReveals();
  // Perpetual CSS animation is progressive: start only after pause controls and
  // preference handling are ready, even when optional scroll APIs fall back.
  document.documentElement.classList.add('pure-motion-ready');
})();
