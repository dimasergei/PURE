(() => {
  'use strict';

  const intro = document.querySelector('#bulk-orders .pg-bulk-intro');
  if (!intro) return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const connection = navigator.connection;
  const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
  const passive = { passive: true };
  let visible = true;
  let frame = 0;
  let pointer = null;
  let press = null;

  function paint() {
    frame = 0;
    const bounds = intro.getBoundingClientRect();
    const x = pointer ? clamp((pointer.x - bounds.left) / Math.max(1, bounds.width) * 2 - 1, 1) : 0;
    const y = pointer ? clamp((pointer.y - bounds.top) / Math.max(1, bounds.height) * 2 - 1, 1) : 0;
    const position = clamp((innerHeight / 2 - bounds.top - bounds.height / 2) / Math.max(1, innerHeight / 2), 1);
    intro.style.setProperty('--ob-bulk-x', `${x * 15}px`);
    intro.style.setProperty('--ob-bulk-y', `${position * 21 + y * 10}px`);
    intro.style.setProperty('--ob-bulk-turn', `${position * 6 + x * 4}deg`);
    intro.style.setProperty('--ob-bulk-scale', press ? '1.065' : '1');
  }

  function schedule() {
    if (!frame && visible && !document.hidden && intro.hasAttribute('data-bulk-motion')) {
      frame = requestAnimationFrame(paint);
    }
  }

  function resetPointer() {
    pointer = null;
    press = null;
    schedule();
  }

  function reconcile() {
    intro.toggleAttribute('data-bulk-motion', !reducedMotion.matches && !connection?.saveData);
    if (!intro.hasAttribute('data-bulk-motion') || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      resetPointer();
    }
    schedule();
  }

  intro.addEventListener('pointermove', event => {
    if (press?.id === event.pointerId && event.pointerType === 'touch') {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 9) resetPointer();
      return;
    }
    if (!finePointer.matches || event.pointerType === 'touch') return;
    pointer = { x: event.clientX, y: event.clientY };
    schedule();
  }, passive);
  intro.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { x: event.clientX, y: event.clientY };
    press = { ...pointer, id: event.pointerId };
    schedule();
  }, passive);
  intro.addEventListener('pointerleave', resetPointer, passive);
  function releasePointer(event) {
    if (press?.id === event.pointerId) resetPointer();
  }
  addEventListener('pointerup', releasePointer, passive);
  addEventListener('pointercancel', releasePointer, passive);

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    }, { rootMargin: '180px 0px' }).observe(intro);
  }
  addEventListener('scroll', () => {
    if (press) resetPointer();
    schedule();
  }, passive);
  addEventListener('resize', resetPointer, passive);
  reducedMotion.addEventListener('change', reconcile);
  connection?.addEventListener?.('change', reconcile);
  document.addEventListener('visibilitychange', reconcile);
  reconcile();
})();
