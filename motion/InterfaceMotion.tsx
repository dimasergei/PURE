'use client';

import { useEffect } from 'react';
import { animate, useSpring } from 'framer-motion';
import './interface.css';

const primaryActions = [
  'a.ap-button:not(.ap-button-secondary)',
  'button.ap-button:not(.ap-button-secondary)',
  '.pure-bogo-cta', '.nlc-proceed', '.nlx-primary', '.pgc-submit',
  '.mx-choose:not(.mx-choose-secondary)', '.cv-program-primary',
  'a.pill-dark', 'button.pill-dark',
].join(',');
const panelSelector = '#ap-cart-dialog, #ap-search-dialog, #ap-mobile-menu';
const rowSelector = '.nlc-line, .ap-cart-line';
const faqSelector = '.ap-faq details, .nl-bulk-faq-list details, .mx-faq-list details, .pgc-faq details';
const isFaqPage = () => /^\/faq(?:\.html)?\/?$/.test(location.pathname);
const panelSpring = { type: 'spring' as const, stiffness: 350, damping: 35, mass: .82 };
const faqSpring = { type: 'spring' as const, stiffness: 350, damping: 33, mass: .83 };
const magneticSpring = { stiffness: 390, damping: 27, mass: .53 };

function MagneticButton() {
  const x = useSpring(0, magneticSpring);
  const y = useSpring(0, magneticSpring);

  useEffect(() => {
    const enabled = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let active: HTMLElement | null = null;
    let bounds: DOMRect | null = null;

    function release() {
      if (!active) return;
      active.removeAttribute('data-pure-magnetic');
      active.style.removeProperty('--pure-magnetic-x');
      active.style.removeProperty('--pure-magnetic-y');
      active = null;
      bounds = null;
      x.jump(0);
      y.jump(0);
    }

    const offX = x.on('change', value => active?.style.setProperty('--pure-magnetic-x', value.toFixed(2) + 'px'));
    const offY = y.on('change', value => active?.style.setProperty('--pure-magnetic-y', value.toFixed(2) + 'px'));
    function move(event: PointerEvent) {
      if (!enabled.matches || event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLElement>(primaryActions);
      if (!button || button.matches(':disabled, [aria-disabled="true"], [aria-busy="true"]')) {
        if (active) { x.set(0); y.set(0); }
        return;
      }
      if (button !== active || !bounds) {
        release();
        active = button;
        bounds = button.getBoundingClientRect();
        button.dataset.pureMagnetic = '';
      }
      if (!bounds.width || !bounds.height) return;
      const relativeX = 2 * (event.clientX - bounds.left) / bounds.width - 1;
      const relativeY = 2 * (event.clientY - bounds.top) / bounds.height - 1;
      x.set(Math.max(-1, Math.min(1, relativeX)) * Math.min(6, bounds.width * .045));
      y.set(Math.max(-1, Math.min(1, relativeY)) * Math.min(4, bounds.height * .08));
    }
    const center = () => { x.set(0); y.set(0); };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', center);
    window.addEventListener('scroll', release, { passive: true, capture: true });
    window.addEventListener('resize', release);
    window.addEventListener('blur', release);
    document.addEventListener('keydown', release);
    enabled.addEventListener('change', release);
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', center);
      window.removeEventListener('scroll', release, true);
      window.removeEventListener('resize', release);
      window.removeEventListener('blur', release);
      document.removeEventListener('keydown', release);
      enabled.removeEventListener('change', release);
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
    const enteringRows = new Set<string>();
    const managedPanels = new Set<HTMLDialogElement>();
    function containScroll(dialog: HTMLDialogElement) {
      if (!dialog.hasAttribute('data-lenis-prevent')) {
        dialog.setAttribute('data-lenis-prevent', '');
        managedPanels.add(dialog);
      }
    }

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
          ...panelSpring, delay,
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

    function rows() {
      if (!cart?.open || reduced.matches) return;
      const visible = new Set<string>();
      let sequence = 0;
      cart.querySelectorAll<HTMLElement>(rowSelector).forEach(row => {
        const key = row.querySelector<HTMLElement>('[data-key]')?.dataset.key;
        if (!key) return;
        visible.add(key);
        if (!enteringRows.has(key)) present(row, 0, 13, Math.min(sequence++, 5) * .034);
      });
      enteringRows.clear();
      visible.forEach(key => enteringRows.add(key));
    }

    function panel(dialog: HTMLDialogElement) {
      containScroll(dialog);
      if (dialog === cart) enteringRows.clear();
      stop(dialog);
      if (dialog === cart) {
        for (const element of active.keys()) if (element.matches(rowSelector)) stop(element);
      }
      if (!dialog.open || reduced.matches) return;
      const distance = Math.min(105, Math.max(58, dialog.clientWidth * .23));
      if (dialog === cart) { present(dialog, distance, 0); rows(); }
      else if (dialog.id === 'ap-mobile-menu') present(dialog, -distance, 0);
      else present(dialog, 0, -26);
    }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        const target = record.target;
        if (target instanceof HTMLDialogElement && target.matches(panelSelector)) panel(target);
      }
    });
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['open'] });
    const rowObserver = new MutationObserver(records => {
      if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
        node instanceof Element && (node.matches(rowSelector) || node.querySelector(rowSelector))))) rows();
    });
    if (cart) rowObserver.observe(cart, { childList: true, subtree: true });
    document.querySelectorAll<HTMLDialogElement>(panelSelector).forEach(dialog => {
      containScroll(dialog);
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
          ...faqSpring, onUpdate(value) { details.style.height = value.toFixed(2) + 'px'; }, onComplete: done,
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
      if (main && new URL(document.referrer).origin === location.origin) present(main, 0, 8);
    }
    return () => {
      observer.disconnect(); rowObserver.disconnect();
      managedPanels.forEach(dialog => dialog.removeAttribute('data-lenis-prevent'));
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
