(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const stage = document.querySelector('.ob-showcase');
  let instance = null, loading = false, near = false, version = 0, suspended = false;
  let mountController = null;

  async function enhanceStage() {
    if (!stage || !near || suspended || document.hidden || reduce.matches || navigator.connection?.saveData || instance || loading) return;
    const attempt = ++version;
    const controller = new AbortController();
    mountController = controller;
    loading = true;
    try {
      const { mountDepthStage } = await import('/obsidian/depth-stage.js');
      if (attempt !== version || controller.signal.aborted || reduce.matches || navigator.connection?.saveData) return;
      const result = await mountDepthStage(stage, {signal:controller.signal});
      if (attempt !== version || controller.signal.aborted || reduce.matches || navigator.connection?.saveData) result?.destroy();
      else instance = result;
    } catch {
      // The photograph carousel is already complete and interactive. A missing
      // WebGL context or unavailable module must never hide it or block buying.
      stage.classList.remove('ob-depth-ready');
      stage.querySelector('.ob-depth-canvas')?.remove();
    } finally {
      if (mountController === controller) mountController = null;
      loading = false;
      if (attempt !== version && !instance && !reduce.matches && !navigator.connection?.saveData) queueMicrotask(enhanceStage);
    }
  }
  if (stage && 'IntersectionObserver' in window) {
    const prepare = new IntersectionObserver(entries => {
      near = entries[0].isIntersecting;
      if (near) enhanceStage();
    }, {rootMargin:'450px 0px'});
    prepare.observe(stage);
  }
  function motionChanged() {
    if (reduce.matches || navigator.connection?.saveData) {
      version++;
      mountController?.abort();
      instance?.destroy();
      instance = null;
    } else enhanceStage();
    if (reduce.matches || !fine.matches) resetSurfaces();
  }
  reduce.addEventListener('change', motionChanged);
  navigator.connection?.addEventListener?.('change', motionChanged);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) enhanceStage(); });

  // Small reflected-light and perspective changes on image surfaces share the
  // same restrained material language. Text, prices and forms stay stationary.
  const surfaces = [...document.querySelectorAll('.oc-photo, .obc-card-stage')];
  let pending = 0;
  const changes = new Map();
  function paint() {
    pending = 0;
    for (const [surface, point] of changes) {
      surface.style.setProperty('--ob-light-x', (50+point.x*30).toFixed(2)+'%');
      surface.style.setProperty('--ob-light-y', (50+point.y*30).toFixed(2)+'%');
      surface.style.setProperty('--ob-tilt-x', (-point.y*3.0).toFixed(2)+'deg');
      surface.style.setProperty('--ob-tilt-y', (point.x*4.0).toFixed(2)+'deg');
    }
    changes.clear();
  }
  function queue(surface, x, y) {
    changes.set(surface, {x,y});
    if (!pending) pending = requestAnimationFrame(paint);
  }
  function resetSurfaces() { surfaces.forEach(surface => queue(surface, 0, 0)); }
  for (const surface of surfaces) {
    // The decorative card stage sits behind its caption. Its visible parent
    // owns pointer input, while only the artwork receives the transform.
    const target = surface.matches('.obc-card-stage') ? surface.closest('.obc-card') || surface : surface;
    let box;
    target.addEventListener('pointerenter', () => { box = target.getBoundingClientRect(); });
    target.addEventListener('pointermove', event => {
      if (reduce.matches || !fine.matches || event.pointerType === 'touch') return;
      box ||= target.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, (event.clientX-box.left)/Math.max(1, box.width)*2-1));
      const y = Math.max(-1, Math.min(1, (event.clientY-box.top)/Math.max(1, box.height)*2-1));
      queue(surface, x, y);
    }, {passive:true});
    target.addEventListener('pointerleave', () => { box = null; queue(surface, 0, 0); });
  }
  fine.addEventListener('change', motionChanged);
  addEventListener('pagehide', () => {
    suspended = true;
    version++;
    mountController?.abort();
    instance?.destroy();
    instance = null;
    if (pending) cancelAnimationFrame(pending);
    pending = 0;
    changes.clear();
  });
  addEventListener('pageshow', () => {
    suspended = false;
    resetSurfaces();
    enhanceStage();
  });
})();
