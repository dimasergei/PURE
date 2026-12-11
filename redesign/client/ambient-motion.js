(() => {
  'use strict';

  const root = document.body;
  if (!root || !root.matches('.pure-integrated-design,.pure-integrated-native') || root.hasAttribute('data-pure-ambient-motion')) return;
  root.setAttribute('data-pure-ambient-motion', '');

  const media = query => typeof window.matchMedia === 'function' ? window.matchMedia(query) : null;
  const preference = media('(prefers-reduced-motion: reduce)');
  const pointer = media('(hover: hover) and (pointer: fine)');
  let reduced = Boolean(preference?.matches);
  let observer;
  let activeCard;
  let frame = 0;
  let pointerX = 0;
  let pointerY = 0;

  const headings = '.home-section .section-title h2,.process-band h2,.lookup-block h2,.location-slab h2,.faq-home h2,.close-cta h2,.pr-section-heading h2';
  const cards = '.collection-tile,.shop-card,.report-card,.ed-article-card,.resource-card,.svc-card,.pure-site-mega-feature';
  const paused = () => reduced || Boolean(document.querySelector('.hero.pure-motion-paused'));

  function stopSpotlight() {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    activeCard?.classList.remove('pure-spotlight-active');
    activeCard = null;
  }

  function showHeadings() {
    observer?.disconnect();
    for (const heading of document.querySelectorAll('.pure-heading-enter,.pure-heading-waiting')) {
      heading.classList.remove('pure-heading-enter','pure-heading-waiting');
    }
  }

  function revealHeading(heading) {
    // Only supporting headings enter this path. Their original text remains in
    // the document until they intersect; H1 and first-screen content never hide.
    if (paused() || heading.hasAttribute('data-pure-words') || heading.closest('[hidden],[inert],[aria-hidden="true"]')) return;
    const words = heading.textContent.match(/\S+/g) || [];
    if (words.length < 2 || words.length > 24 || heading.querySelector('a,button,input,select,textarea,svg,code,kbd,abbr,[aria-hidden]')) return;
    // Keep a single copy of each text node. On touch screens the spans stay
    // inline and the heading moves as one, preserving the original line breaks.
    if (heading.closest('.pure-reveal-pending,.pure-reveal-visible')) return;
    const walker = document.createTreeWalker(heading, window.NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let index = 0;
    for (const node of nodes) {
      const fragment = document.createDocumentFragment();
      for (const token of node.textContent.split(/(\s+)/)) {
        if (!token || /^\s+$/.test(token)) {
          fragment.append(document.createTextNode(token));
          continue;
        }
        const word = document.createElement('span');
        word.className = 'pure-heading-word';
        word.style.setProperty('--pure-word-delay', Math.min(index++, 9) * 55 + 'ms');
        if (token.length <= 12 && token.includes('-')) word.setAttribute('data-keep-word', '');
        word.textContent = token;
        fragment.append(word);
      }
      node.replaceWith(fragment);
    }
    heading.setAttribute('data-pure-words', '');
    const last = heading.querySelectorAll('.pure-heading-word')[index - 1];
    const finish = () => {
      heading.classList.remove('pure-heading-enter');
      last.removeEventListener('animationend', finish);
      last.removeEventListener('animationcancel', finish);
    };
    last.addEventListener('animationend', finish);
    last.addEventListener('animationcancel', finish);
    heading.classList.add('pure-heading-enter');
  }

  function prepareHeadings() {
    if (root.dataset.purePage === '/' || paused() || typeof window.IntersectionObserver !== 'function') return;
    try {
      observer = new window.IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.remove('pure-heading-waiting');
          observer.unobserve(entry.target);
          try { revealHeading(entry.target); } catch { entry.target.classList.remove('pure-heading-enter'); }
        }
      }, {rootMargin: '0px 0px 2px 0px', threshold: 0.01});
      const viewport = window.innerHeight || document.documentElement.clientHeight || 0;
      for (const heading of document.querySelectorAll(headings)) {
        if (heading.closest('.hero,[hidden],[inert],[aria-hidden="true"]')) continue;
        const bounds = heading.getBoundingClientRect();
        if (bounds.top < viewport || bounds.width <= 0 || bounds.height <= 0) continue;
        observer.observe(heading);
        // WebKit may paint a scrolled frame before delivering the callback.
        // Only hold offscreen, non-interactive titles after registration succeeds.
        if (!heading.querySelector('a,button,input,select,textarea,[tabindex]')) heading.classList.add('pure-heading-waiting');
      }
    } catch { showHeadings(); }
  }

  if (typeof window.requestIdleCallback === 'function') {
    const schedule = () => window.requestIdleCallback(() => {
      if (!window.scrollY && !location.hash && document.activeElement === document.body) prepareHeadings();
    });
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, {once:true});
  } else prepareHeadings();

  function updateSpotlight() {
    frame = 0;
    if (!activeCard || paused() || !pointer?.matches) { stopSpotlight(); return; }
    const bounds = activeCard.getBoundingClientRect();
    activeCard.style.setProperty('--pure-spotlight-x', pointerX - bounds.left + 'px');
    activeCard.style.setProperty('--pure-spotlight-y', pointerY - bounds.top + 'px');
  }

  if (pointer && typeof window.requestAnimationFrame === 'function' && typeof window.cancelAnimationFrame === 'function') {
    document.addEventListener('pointerover', event => {
      if (paused() || !pointer.matches || event.pointerType === 'touch') return;
      const card = event.target.closest?.(cards);
      if (!card || card.closest('[hidden],[inert],[aria-hidden="true"]')) return;
      if (activeCard === card) return;
      if (activeCard !== card) {
        stopSpotlight();
        activeCard = card;
        if (!card.classList.contains('pure-spotlight-card')) {
          const surface = document.createElement('span');
          surface.className = 'pure-spotlight-surface';
          surface.setAttribute('aria-hidden', 'true');
          card.append(surface);
          card.classList.add('pure-spotlight-card');
        }
      }
      pointerX = event.clientX;
      pointerY = event.clientY;
      updateSpotlight();
      card.classList.add('pure-spotlight-active');
    }, {passive: true});
    document.addEventListener('pointermove', event => {
      if (!activeCard) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!frame) frame = window.requestAnimationFrame(updateSpotlight);
    }, {passive: true});
    document.addEventListener('pointerout', event => {
      if (activeCard && !activeCard.contains(event.relatedTarget)) stopSpotlight();
    }, {passive: true});
    window.addEventListener('blur', stopSpotlight);
  }

  function preferenceChanged(event) {
    reduced = Boolean(event.matches);
    if (reduced) { showHeadings(); stopSpotlight(); }
  }
  function listen(query, callback) {
    if (typeof query?.addEventListener === 'function') query.addEventListener('change', callback);
    else if (typeof query?.addListener === 'function') query.addListener(callback);
  }
  listen(preference, preferenceChanged);
  listen(pointer, () => { if (!pointer.matches) stopSpotlight(); });
  window.addEventListener('beforeprint', () => { showHeadings(); stopSpotlight(); });
  window.addEventListener('pageshow', event => { if (event.persisted) { showHeadings(); stopSpotlight(); } });
})();
