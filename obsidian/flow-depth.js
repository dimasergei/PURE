(() => {
  'use strict';

  // One delegated interaction layer covers content rendered after sign-in and
  // quote refreshes. It never reads form values or changes purchase behavior.
  const root = document.documentElement;
  if (root.hasAttribute('data-pure-flow-ready')) return;
  root.setAttribute('data-pure-flow-ready', '');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const scope = '.ob-site,.ob-shell,.op-payment,[data-pure-account] #account-root,[data-pure-account] #monthly-main,[data-pure-finish] #account-root,#ap-cart-dialog';
  const surfaces = '.ap-detail-image,.ap-product-image,.rd-welcome,.rd-points,.mx-card,.nlx-summary,.confirm-summary,.native-status';
  const controls = 'button,a[href],[role="button"],.nlx-delivery-card,.nlx-payment-choice,.payment-option';
  let lit = null, point = null, frame = 0, pressed = null, pointerId = null;

  const element = target => target instanceof Element ? target : target?.parentElement;
  const eligible = node => node && node.closest(scope) && !node.closest('[inert],[aria-hidden="true"]');
  const find = (target, selector) => {
    const node = element(target)?.closest(selector);
    return eligible(node) ? node : null;
  };
  const control = target => {
    const node = find(target, controls);
    const disabledChoice = node?.matches('.nlx-delivery-card,.nlx-payment-choice,.payment-option') && node.querySelector('input:disabled');
    return node && !disabledChoice && !node.matches(':disabled,[aria-disabled="true"]') && !node.closest('fieldset:disabled') ? node : null;
  };
  const markControl = node => node?.setAttribute('data-of-control', '');

  function clearLight() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    point = null;
    if (lit) {
      lit.style.removeProperty('--of-light-x');
      lit.style.removeProperty('--of-light-y');
      lit.removeAttribute('data-of-lit');
    }
    lit = null;
  }

  function paintLight() {
    frame = 0;
    if (!lit?.isConnected || !point || reduced.matches || !fine.matches || document.hidden) {
      clearLight();
      return;
    }
    const box = lit.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const percent = (value, start, length) => Math.max(0, Math.min(100, (value - start) / length * 100)).toFixed(1) + '%';
    lit.style.setProperty('--of-light-x', percent(point.x, box.left, box.width));
    lit.style.setProperty('--of-light-y', percent(point.y, box.top, box.height));
  }

  function pointLight(event) {
    if (!lit || event.pointerType === 'touch' || reduced.matches || !fine.matches) return;
    point = {x:event.clientX, y:event.clientY};
    if (!frame) frame = requestAnimationFrame(paintLight);
  }

  function clearPress() {
    pressed?.removeAttribute('data-of-pressed');
    pressed = null;
    pointerId = null;
  }

  document.addEventListener('pointerover', event => {
    markControl(control(event.target));
    if (event.pointerType === 'touch' || reduced.matches || !fine.matches) return;
    const next = find(event.target, surfaces);
    if (next !== lit) {
      clearLight();
      lit = next;
      lit?.setAttribute('data-of-lit', '');
    }
    pointLight(event);
  }, {passive:true});
  document.addEventListener('pointermove', pointLight, {passive:true});
  document.addEventListener('pointerout', event => {
    const related = element(event.relatedTarget);
    if (lit && !lit.contains(related)) clearLight();
    if (pressed && !pressed.contains(related)) clearPress();
  }, {passive:true});
  document.addEventListener('pointerdown', event => {
    if (event.isPrimary === false || event.button !== 0) return;
    clearPress();
    pressed = control(event.target);
    if (!pressed) return;
    pointerId = event.pointerId;
    markControl(pressed);
    pressed.setAttribute('data-of-pressed', '');
  }, {passive:true});
  const endPress = event => {
    if (event.pointerId === pointerId) clearPress();
  };
  document.addEventListener('pointerup', endPress, {passive:true});
  document.addEventListener('pointercancel', endPress, {passive:true});
  document.addEventListener('focusin', event => markControl(control(event.target)), {passive:true});
  const reset = () => {clearPress(); clearLight();};
  document.addEventListener('visibilitychange', () => {if (document.hidden) reset();}, {passive:true});
  // Scrolling cancels touch press feedback instead of leaving a highlighted
  // button behind when a gesture becomes native page or dialog scrolling.
  document.addEventListener('scroll', reset, {passive:true, capture:true});
  window.addEventListener('blur', reset);
  window.addEventListener('pagehide', reset);
  reduced.addEventListener('change', reset);
  fine.addEventListener('change', reset);
})();
