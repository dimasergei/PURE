/* The rail scrolls natively. Buttons are a second input for keyboard and mouse. */
(() => {
  'use strict';
  let rail;
  let dispose;

  function mount() {
    const current = document.querySelector('#pure-studio-home .rb-product-rail');
    if (current === rail) return;
    dispose?.();
    rail = current;
    if (!rail) return;

    const controls = current.parentElement.querySelector('[data-home-rail-controls]');
    const [previous, next] = controls.querySelectorAll('button');
    let frame = 0;
    function update() {
      frame = 0;
      const end = current.scrollWidth - current.clientWidth;
      controls.hidden = end < 3;
      previous.disabled = current.scrollLeft <= 2;
      next.disabled = current.scrollLeft >= end - 2;
      const progress = (current.clientWidth + current.scrollLeft) / Math.max(1, current.scrollWidth);
      controls.style.setProperty('--rb-progress', Math.min(100, progress * 100) + '%');
    }
    function requestUpdate() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function step(event) {
      const button = event.target.closest('[data-home-rail-step]');
      if (!button || button.disabled || !current.firstElementChild) return;
      const width = current.firstElementChild.getBoundingClientRect().width;
      const gap = parseFloat(getComputedStyle(current).columnGap) || 0;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      current.scrollBy({ left: (width + gap) * Number(button.dataset.homeRailStep), behavior: reduced ? 'auto' : 'smooth' });
    }
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(requestUpdate) : null;
    resize?.observe(current);
    window.addEventListener('resize', requestUpdate, { passive: true });
    current.addEventListener('scroll', requestUpdate, { passive: true });
    controls.addEventListener('click', step);
    dispose = () => {
      resize?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', requestUpdate);
      current.removeEventListener('scroll', requestUpdate);
      controls.removeEventListener('click', step);
      dispose = null;
    };
    update();
  }
  window.addEventListener('pure:storefront-view', mount);
  window.addEventListener('pageshow', mount);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
