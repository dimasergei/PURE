'use client';

import { useEffect } from 'react';
import { animate, useSpring } from 'framer-motion';
import { motionCssEase, motionDistance, motionSpring, motionTiming } from './motion-language';
import './interface.css';

const primaryActions = [
  'a.ap-button:not(.ap-button-secondary)',
  'button.ap-button:not(.ap-button-secondary)',
  '.pure-bogo-cta', '.nlc-proceed', '.nlx-primary', '.pgc-submit',
  '.mx-choose:not(.mx-choose-secondary)', '.cv-program-primary',
  '[data-pure-sale-cta]', 'button[data-action="add"]', 'button[data-action="catalog-options"]',
  '[data-action="detail-add"]', '[data-home-bulk-checkout]',
  '.pss-continue', '.pm-add-to-order', '.pure-floating-shop', '.pure-local-button:not(.pure-local-button--secondary)',
  'a.pill-dark', 'button.pill-dark',
].join(',');
const panelSelector = '#ap-cart-dialog, #ap-search-dialog, #ap-mobile-menu';
const rowSelector = '.nlc-line, .ap-cart-line';
const faqSelector = '#faq.pure-home-faq details, .ap-faq details, .nl-bulk-faq-list details, .mx-faq-list details, .pgc-faq details';
const isFaqPage = () => /^\/faq(?:\.html)?\/?$/.test(location.pathname);
function MagneticButton() {
  const x = useSpring(0, motionSpring.control);
  const y = useSpring(0, motionSpring.control);

  useEffect(() => {
    const enabled = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let active: HTMLElement | null = null;
    const radius = 24;
    const visible = new Set<HTMLElement>();
    const controls = new Set<HTMLElement>();
    let frame = 0;
    let pressed: HTMLElement | null = null;
    let point: {x: number; y: number; target: Element} | null = null;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        if (entry.isIntersecting) visible.add(element);
        else visible.delete(element);
      }
    }, {rootMargin: radius + 'px'});

    function track(root: Element) {
      function register(element: HTMLElement) {
        if (controls.has(element)) return;
        controls.add(element);
        element.dataset.purePressable = '';
        observer.observe(element);
      }
      if (root instanceof HTMLElement && root.matches(primaryActions)) register(root);
      root.querySelectorAll<HTMLElement>(primaryActions).forEach(register);
    }
    const mutations = new MutationObserver(records => {
      let removed = false;
      for (const record of records) {
        record.addedNodes.forEach(node => { if (node instanceof Element) track(node); });
        if ([...record.removedNodes].some(node => node instanceof Element)) removed = true;
      }
      if (removed) for (const control of controls) {
        if (!control.isConnected) {
          controls.delete(control); visible.delete(control); observer.unobserve(control);
        }
      }
    });
    const storefront = document.getElementById('pure-storefront-document') || document.body;
    function configureTracking() {
      mutations.disconnect();
      observer.disconnect();
      controls.forEach(control => control.removeAttribute('data-pure-pressable'));
      controls.clear();
      visible.clear();
      release();
      if (!enabled.matches) return;
      track(storefront);
      mutations.observe(storefront, {childList:true, subtree:true});
    }
    configureTracking();

    function release() {
      cancelAnimationFrame(frame); frame = 0; point = null;
      if (!active) return;
      active.removeAttribute('data-pure-magnetic');
      active.style.removeProperty('--pure-magnetic-x');
      active.style.removeProperty('--pure-magnetic-y');
      active = null;
      x.jump(0); y.jump(0);
    }

    const offX = x.on('change', value => active?.style.setProperty('--pure-magnetic-x', value.toFixed(2) + 'px'));
    const offY = y.on('change', value => active?.style.setProperty('--pure-magnetic-y', value.toFixed(2) + 'px'));
    function update() {
      frame = 0;
      if (!point || !enabled.matches) return;
      const {x:px, y:py, target} = point;
      const modal = document.querySelector<HTMLDialogElement>('dialog:modal');
      if (modal && !modal.contains(target)) { x.set(0); y.set(0); return; }
      // Use the unshifted edges for the 24px proximity zone. Only controls in the
      // active surface participate, including when the pointer is over its padding.
      const candidates = modal ? modal.querySelectorAll<HTMLElement>(primaryActions) : visible;
      let nearest: HTMLElement | null = null, nearestDistance = Infinity, centerX = 0, centerY = 0;
      for (const button of candidates) {
        if (!button.isConnected || button.matches(':disabled,[aria-disabled="true"],[aria-busy="true"]') || button.closest('[hidden],[inert]')) continue;
        const rect = button.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const left = rect.left - (button === active ? x.get() : 0);
        const top = rect.top - (button === active ? y.get() : 0);
        const dx = Math.max(left - px, px - left - rect.width, 0);
        const dy = Math.max(top - py, py - top - rect.height, 0);
        const distance = Math.hypot(dx, dy);
        if (distance > radius || distance >= nearestDistance) continue;
        const atEdge = document.elementFromPoint(
          Math.max(rect.left + 1, Math.min(px, rect.right - 1)),
          Math.max(rect.top + 1, Math.min(py, rect.bottom - 1))
        );
        if (!atEdge || !button.contains(atEdge)) continue;
        nearest = button; nearestDistance = distance;
        centerX = left + rect.width / 2; centerY = top + rect.height / 2;
      }
      if (!nearest) { x.set(0); y.set(0); return; }
      if (nearest !== active) {
        release();
        active = nearest;
        nearest.dataset.pureMagnetic = '';
      }
      const falloff = 1 - nearestDistance / radius;
      x.set(Math.max(-9, Math.min(9, (px - centerX) * .17)) * falloff);
      y.set(Math.max(-6, Math.min(6, (py - centerY) * .18)) * falloff);
    }
    function move(event: PointerEvent) {
      if (!enabled.matches || event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
      point = {x:event.clientX,y:event.clientY,target:event.target};
      if (!frame) frame = requestAnimationFrame(update);
    }
    const center = () => { cancelAnimationFrame(frame); frame = 0; point = null; x.set(0); y.set(0); };
    function endPress() { pressed?.removeAttribute('data-pure-pressed'); pressed = null; }
    function press(event: PointerEvent) {
      endPress();
      if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
      const control = event.target.closest<HTMLElement>(primaryActions);
      if (control && !control.matches(':disabled,[aria-disabled="true"]')) { pressed = control; control.dataset.purePressed = ''; }
    }
    document.addEventListener('pointerdown', press, {passive:true});
    window.addEventListener('pointerup', endPress, true);
    window.addEventListener('pointercancel', endPress, true);
    window.addEventListener('blur', endPress);
    window.addEventListener('pagehide', endPress);
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', center);
    window.addEventListener('scroll', release, { passive: true, capture: true });
    window.addEventListener('resize', release);
    window.addEventListener('blur', release);
    document.addEventListener('keydown', release);
    enabled.addEventListener('change', configureTracking);
    return () => {
      document.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', endPress, true);
      window.removeEventListener('pointercancel', endPress, true);
      window.removeEventListener('blur', endPress);
      window.removeEventListener('pagehide', endPress);
      endPress();
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', center);
      window.removeEventListener('scroll', release, true);
      window.removeEventListener('resize', release);
      window.removeEventListener('blur', release);
      document.removeEventListener('keydown', release);
      enabled.removeEventListener('change', configureTracking);
      mutations.disconnect(); observer.disconnect();
      controls.forEach(control => control.removeAttribute('data-pure-pressable'));
      offX(); offY(); release();
    };
  }, [x, y]);
  return null;
}

// Native dialogs retain the top layer, Escape, focus restoration and all checkout listeners.
function usePanelsAndFaq() {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const active = new Map<HTMLElement, () => void>();
    const cart = document.querySelector<HTMLDialogElement>('#ap-cart-dialog');
    const faqs = new Map<HTMLDetailsElement, boolean>();
    const quantities = new Map<string, string>();
    let confirmedSubtotal = '';
    function stop(element: HTMLElement) { active.get(element)?.(); }
    function setMotion(element: HTMLElement, run: (done: () => void) => () => void, finish: () => void) {
      stop(element);
      let stopPlayback = () => {};
      const done = () => {
        if (active.get(element) !== cancel) return;
        active.delete(element);
        finish();
      };
      const cancel = () => { stopPlayback(); done(); };
      active.set(element, cancel);
      stopPlayback = run(done);
    }

    function present(element: HTMLElement, dx: number, dy: number, delay = 0) {
      setMotion(element, done => {
        const playback = animate(0, 1, {
          ...motionSpring.panel, delay,
          onUpdate(progress) {
            element.style.setProperty('--pure-arrive-x', ((1 - progress) * dx).toFixed(2) + 'px');
            element.style.setProperty('--pure-arrive-y', ((1 - progress) * dy).toFixed(2) + 'px');
            element.style.setProperty('--pure-arrive-opacity', String(.82 + Math.min(1,Math.max(0,progress)) * .18));
          }, onComplete: done,
        });
        return () => playback.stop();
      }, () => {
        element.removeAttribute('data-pure-arriving');
        for (const property of ['--pure-arrive-x', '--pure-arrive-y', '--pure-arrive-opacity']) element.style.removeProperty(property);
      });
      element.style.setProperty('--pure-arrive-x', dx + 'px');
      element.style.setProperty('--pure-arrive-y', dy + 'px');
      element.style.setProperty('--pure-arrive-opacity', '.82');
      element.dataset.pureArriving = '';
    }

    function signalChange(element: HTMLElement) {
      if (reduced.matches) return;
      setMotion(element, done => {
        const animation = element.animate([
          {transform:`translateY(${motionDistance.lift}px)`}, {transform:'translateY(0)'},
        ], {duration:motionTiming.control*1000, easing:motionCssEase});
        animation.onfinish = done;
        return () => animation.cancel();
      }, () => {});
    }

    function rows() {
      if (!cart?.open) return;
      const latest = new Map<string, string>();
      let sequence = 0;
      for (const row of cart.querySelectorAll<HTMLElement>(rowSelector)) {
        const key = row.querySelector<HTMLElement>('[data-key]')?.dataset.key;
        if (!key) continue;
        const quantity = row.querySelector<HTMLInputElement>('.ap-quantity input')?.value ?? '';
        latest.set(key, quantity);
        if (reduced.matches) continue;
        if (!quantities.has(key)) {
          present(row, 0, motionDistance.item, Math.min(sequence++, 4) * motionTiming.stagger);
        } else if (quantities.get(key) !== quantity) {
          const price = row.querySelector<HTMLElement>('.nlc-price strong');
          if (price) signalChange(price);
        }
      }
      quantities.clear();
      latest.forEach((value, key) => quantities.set(key, value));
    }

    function panel(dialog: HTMLDialogElement) {
      if (dialog === cart) { quantities.clear(); confirmedSubtotal = ''; }
      stop(dialog);
      if (dialog === cart) {
        for (const element of active.keys()) if (element.matches(rowSelector)) stop(element);
      }
      if (!dialog.open || reduced.matches) return;
      const distance = Math.min(motionDistance.panel, dialog.clientWidth * .2);
      if (dialog === cart) { present(dialog, distance, 0); rows(); }
      else if (dialog.id === 'ap-mobile-menu') present(dialog, -distance, 0);
      else present(dialog, 0, -motionDistance.item * 2);
    }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        const target = record.target;
        if (target instanceof HTMLDialogElement && target.matches(panelSelector)) panel(target);
      }
    });
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['open'] });
    let quantityFocus: { control: HTMLButtonElement; index: number } | undefined;
    function quantityButtons(step: string | undefined) {
      return Array.from(cart?.querySelectorAll<HTMLButtonElement>(
        'button[data-action="cart-quantity"]'
      ) ?? []).filter(button => button.dataset.step === step);
    }

    // A native reprice replaces line controls. Restore keyboard focus as soon as
    // their replacements exist, without changing focus during pointer input.
    function retainQuantityFocus(event: MouseEvent) {
      const control = event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('button[data-action="cart-quantity"]')
        : null;
      quantityFocus = control && event.detail === 0 && document.activeElement === control
        ? { control, index: quantityButtons(control.dataset.step).indexOf(control) }
        : undefined;
    }
    cart?.addEventListener('click', retainQuantityFocus, true);
    function restoreQuantityFocus() {
      if (!quantityFocus || quantityFocus.control.isConnected) return;
      const {control, index} = quantityFocus;
      quantityFocus = undefined;
      if (!cart?.open || (document.activeElement !== document.body && document.activeElement !== cart)) return;
      const next = quantityButtons(control.dataset.step);
      const replacement = next.find(button => button.dataset.key === control.dataset.key) ??
        next[Math.min(index, next.length - 1)] ??
        cart.querySelector<HTMLElement>('[data-action="close-dialog"]');
      replacement?.focus({ preventScroll:true });
    }
    const rowObserver = new MutationObserver(records => {
      restoreQuantityFocus();
      // The native checkout renderer updates this CTA only after a verified quote.
      // Use the final amount already in the DOM, including any currency conversion.
      if (cart?.open && records.some(record => record.target instanceof Element && record.target.matches('.nlc-proceed'))) {
        const subtotal = cart.querySelector<HTMLElement>('.nlc-first-subtotal strong');
        const text = subtotal?.textContent?.trim();
        if (subtotal && text && text !== confirmedSubtotal) {
          confirmedSubtotal = text;
          signalChange(subtotal);
        }
      }
      if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
        node instanceof Element && (node.matches(rowSelector) || node.querySelector(rowSelector))))) rows();
    });
    if (cart) rowObserver.observe(cart, { childList: true, subtree: true });
    document.querySelectorAll<HTMLDialogElement>(panelSelector).forEach(dialog => {
      if (dialog.open) panel(dialog);
    });

    function toggleFaq(event: MouseEvent) {
      if (event.defaultPrevented || reduced.matches || !(event.target instanceof Element)) return;
      const summary = event.target.closest('summary');
      const details = summary?.parentElement;
      if (!(details instanceof HTMLDetailsElement) || !summary || event.target.closest('a,button,input,select,textarea')) return;
      if (!details.matches(faqSelector) && !(isFaqPage() && details.matches('#pure-policy-main details'))) return;

      event.preventDefault();
      const opening = !(faqs.get(details) ?? details.open);
      const height = details.getBoundingClientRect().height;
      stop(details);
      const originalHeight = details.style.height;
      // Measure both natural states before paint; the native content stays expanded throughout the spring.
      details.open = opening;
      const end = details.getBoundingClientRect().height;
      details.open = true;
      details.dataset.pureFaqMoving = '';
      details.style.height = height + 'px';
      faqs.set(details, opening);
      setMotion(details, done => {
        const playback = animate(height, end, {
          ...motionSpring.disclosure, onUpdate(value) { details.style.height = value.toFixed(2) + 'px'; }, onComplete: done,
        });
        return () => playback.stop();
      }, () => {
        details.open = opening;
        details.style.height = originalHeight;
        details.removeAttribute('data-pure-faq-moving');
        faqs.delete(details);
        document.dispatchEvent(new Event('pure:motion-layout'));
      });
    }

    const finishAll = () => { for (const cancel of [...active.values()]) cancel(); };
    const preferenceChange = () => { if (reduced.matches) finishAll(); };
    reduced.addEventListener('change', preferenceChange);
    document.addEventListener('click', toggleFaq);
    window.addEventListener('pagehide', finishAll);

    // Browsers without cross-document view transitions get a brief arrival on internal navigations.
    // The browser handles ordinary links, reload, scroll restoration, modifiers, and commerce redirects.
    const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (!reduced.matches && !('onpageswap' in window) && nav?.type === 'navigate' && document.referrer) {
      const main = document.querySelector<HTMLElement>('main');
      if (main && !main.closest('[data-pure-route="cart"]') && new URL(document.referrer).origin === location.origin) {
        const entry = main.animate([
          { transform:'translate3d(0, 26px, 0) scale(.987)', transformOrigin:'50% 0' },
          { transform:'translate3d(0, 0, 0) scale(1)', transformOrigin:'50% 0' }
        ], {duration:motionTiming.panel*1000,easing:motionCssEase});
        const done = () => active.delete(main);
        active.set(main, () => { entry.cancel(); done(); });
        entry.addEventListener('finish', done, {once:true});
      }
    }
    return () => {
      observer.disconnect(); rowObserver.disconnect();
      cart?.removeEventListener('click', retainQuantityFocus, true);
      document.removeEventListener('click', toggleFaq);
      window.removeEventListener('pagehide', finishAll);
      reduced.removeEventListener('change', preferenceChange);
      finishAll();
    };
  }, []);
}

export default function InterfaceMotion() {
  usePanelsAndFaq();
  return <MagneticButton />;
}
