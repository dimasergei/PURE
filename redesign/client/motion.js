(() => {
  'use strict';

  // All content starts visible. Motion is added only to offscreen supporting
  // content, and is removed permanently when that content becomes relevant.
  const preference = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = Boolean(preference?.matches);
  const pending = new Set();
  const hero = document.querySelector('.hero');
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
  const title = hero?.querySelector('h1');
  const finish = () => title?.setAttribute('data-hero-settled','');
  const finalWord = title?.querySelector('.hero-line:last-child .hero-word:last-child');
  finalWord?.addEventListener('animationend',finish,{once:true});
  finalWord?.addEventListener('animationcancel',finish,{once:true});
  function syncHero() {
    if (reduced) finish();
    hero?.classList.toggle('pure-motion-paused', reduced);
  }
  syncHero();
  function preferenceChanged(event) {
    reduced = Boolean(event.matches);
    if (reduced) revealAll();
    syncHero();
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
      // Read rectangles together so adding a reveal class never forces layout
      // for the next card during the first catalogue interaction.
      const measured = [...document.querySelectorAll(selectors)].map(element => [element, element.getBoundingClientRect()]);
      for (const [element, bounds] of measured) {
        // ambient-motion owns these headings. Never slide a second layer
        // behind the individual word reveal.
        if (element.matches('.section-title') && element.querySelector('h2')) continue;
        if (element.closest('.hero, .pure-reveal-pending, [hidden], [inert], [aria-hidden="true"]') || element.matches('h1') || element.querySelector('h1') || element.contains(document.activeElement)) continue;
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
  // Perpetual CSS animation is progressive: start only after
  // preference handling is ready, even when optional scroll APIs fall back.
  document.documentElement.classList.add('pure-motion-ready');
})();

// Keep the glass and vial in one composited layer each. Stop decoding when
// offscreen, and keep each poster visible until a real frame is playing.
(() => {
  const films = Array.from(document.querySelectorAll('video[data-film]'));
  if (!films.length) return;
  const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const active = new Set();
  const synchronize = video => {
    if (preference?.matches || document.hidden || !active.has(video)) {
      video.pause();
      return;
    }
    video.muted = true;
    video.playsInline = true;
    if (!video.hasAttribute('src')) video.src = video.dataset.film;
    if (video.paused) video.play()?.catch(() => video.classList.remove('is-playing'));
  };
  const syncAll = () => films.forEach(synchronize);
  const observer = typeof IntersectionObserver === 'function' && new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (isIntersecting) active.add(target);
      else active.delete(target);
      synchronize(target);
    }
  }, {rootMargin:'120px 0px'});
  for (const video of films) {
    video.addEventListener('playing', () => video.classList.add('is-playing'));
    video.addEventListener('error', () => video.classList.remove('is-playing'));
    if (observer) observer.observe(video);
    else active.add(video);
  }
  if (preference?.addEventListener) preference.addEventListener('change', syncAll);
  else preference?.addListener?.(syncAll);
  document.addEventListener('visibilitychange',syncAll);
  window.addEventListener('pageshow',syncAll);
  // iOS Low Power Mode can require a real interaction before muted playback.
  document.addEventListener('pointerup', syncAll, {passive:true,once:true});
  syncAll();
})();

// Pause the hero as soon as its pixels are off screen. Animate the sample only
// on first entry and retain the verified static number for assistive technology.
(() => {
  const hero = document.querySelector('.hero:has(#hero-plate)');
  const result = document.querySelector('[data-sample-result]');
  if (!hero || !result || typeof IntersectionObserver !== 'function') return;
  const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const finalText = result.textContent;
  const value = Number.parseFloat(finalText);
  let heroVisible = true, resultVisible = false, shown = false, frame = 0;
  function finish() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    result.textContent = finalText;
    result.classList.remove('sample-enter');
  }
  function sync() {
    hero.classList.toggle('hero-resting', !heroVisible || document.hidden || Boolean(preference?.matches));
    if (!resultVisible || document.hidden || preference?.matches) {
      finish();
      return;
    }
    if (shown || !Number.isFinite(value) || typeof requestAnimationFrame !== 'function') return;
    shown = true;
    const start = performance.now();
    result.classList.add('sample-enter');
    function tick(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / 850));
      if (progress === 1) return finish();
      result.textContent = (value * (1 - (1 - progress) ** 3)).toFixed(2) + '%';
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  const loops = document.querySelectorAll('.pure-site-announcement,.pure-ticker,.process-band,.location-slab,.close-cta');
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === hero) heroVisible = entry.isIntersecting;
      else if (entry.target === result) resultVisible = entry.isIntersecting;
      else entry.target.toggleAttribute('data-pure-loop-offscreen', !entry.isIntersecting);
    }
    sync();
  });
  observer.observe(hero);
  observer.observe(result);
  for (const loop of loops) observer.observe(loop);
  document.addEventListener('visibilitychange', sync);
  preference?.addEventListener?.('change', sync);
  window.addEventListener('pagehide', finish);
})();
