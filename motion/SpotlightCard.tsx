'use client';

import {useEffect} from 'react';
import {animate} from 'framer-motion';
import {productRail} from './product-rail';
import { motionCssEase, motionDistance, motionSpring, motionTiming } from './motion-language';
import './catalog.css';

const cards = '.ap-product-card,.pc-card,.ap-detail-image';
const media = '.ap-product-image img,.pc-card-image img';

function tileOf(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLElement>(cards) : null;
}

/** The original store owns the card, selected SKU, inventory, and all checkout events. */
export default function SpotlightCard() {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const events = new AbortController();
    const signal = events.signal;
    const active = new Map<HTMLElement,{stop:() => void}>();
    const rails = new Map<HTMLElement,() => void>();
    let hovered: HTMLElement | null = null, focused: HTMLElement | null = null, touched: HTMLElement | null = null;
    let frame = 0, touchTimer = 0, railFrame = 0, choiceFrame = 0;
    let selectionMovement: Animation | undefined;
    let point: {tile: HTMLElement, x: number, y: number} | null = null;

    // Name the exact product image in the outgoing native navigation snapshot.
    // The destination image is already named in CSS before React hydrates.
    let handoff: { image: HTMLImageElement; href: string } | undefined;
    const clearHandoff = () => {
      handoff?.image.removeAttribute('data-pure-product-source');
      document.documentElement.removeAttribute('data-pure-navigating');
      handoff = undefined;
    };
    if ('onpageswap' in window) {
      document.addEventListener('click', event => {
        clearHandoff();
        if (reduced.matches || event.defaultPrevented || event.button !== 0 ||
            event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
        if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
        const url = new URL(link.href);
        if (url.origin !== location.origin || !/^\/product\/[\w-]+\/?$/.test(url.pathname)) return;
        const card = link.closest('.ap-product-card,.pc-card');
        const image = card?.querySelector<HTMLImageElement>(media);
        if (image) handoff = {image, href:url.href};
      }, {capture:true, signal});
      window.addEventListener('pageswap', (event: Event) => {
        const swap = event as Event & {viewTransition?: {ready: Promise<void>}; activation?: {entry?: {url?: string}}};
        if (!swap.viewTransition || reduced.matches) return;
        // Browsers can skip the snapshot when the next document is not ready.
        void swap.viewTransition.ready.catch(() => {});
        document.documentElement.dataset.pureNavigating = '';
        if (handoff?.image.isConnected && swap.activation?.entry?.url === handoff.href) {
          handoff.image.dataset.pureProductSource = '';
        }
      }, {signal});
      window.addEventListener('pageshow', clearHandoff, {signal});
    }

    function repaint(tile: HTMLElement | null) {
      if (!tile) return;
      const on = [hovered,focused,touched].includes(tile);
      if (on === tile.hasAttribute('data-spot-active')) return;
      tile.toggleAttribute('data-spot-active',on);
      const image = tile.matches('.ap-detail-image') ? tile.querySelector('img') : tile.querySelector(media);
      if (!(image instanceof HTMLImageElement)) return;
      active.get(tile)?.stop();
      if (reduced.matches || !tile.isConnected) {
        active.delete(tile); image.style.removeProperty('transform'); return;
      }
      const playback = animate(image,{y:on ? -motionDistance.lift : 0, scale:on ? 1.04 : 1},motionSpring.product);
      active.set(tile,playback);
      playback.then(() => {
        if (active.get(tile) !== playback) return;
        active.delete(tile);
        if (!on) image.style.removeProperty('transform');
      });
    }
    function pointer(tile: HTMLElement | null) {
      const old = hovered; hovered = tile; repaint(old); repaint(tile);
    }
    function renderPoint() {
      frame = 0;
      if (!point || !point.tile.isConnected) return;
      const {tile,x,y} = point;
      const box = tile.getBoundingClientRect(); // One layout read per frame on the active tile.
      tile.style.setProperty('--mouse-x', (x - box.left) + 'px');
      tile.style.setProperty('--mouse-y', (y - box.top) + 'px');
    }
    function position(tile: HTMLElement, event: PointerEvent) {
      if (reduced.matches) return;
      point = {tile,x:event.clientX,y:event.clientY};
      if (!frame) frame = requestAnimationFrame(renderPoint);
    }
    document.addEventListener('pointerover',e => {
      if (e.pointerType === 'touch') return;
      const tile = tileOf(e.target);
      if (tile === hovered) return;
      pointer(tile);
      if (tile) position(tile,e);
    }, {passive:true,signal});
    document.addEventListener('pointermove',e => {
      const tile = e.pointerType === 'touch' ? touched : hovered;
      if (tile) position(tile,e);
    }, {passive:true,signal});
    document.addEventListener('pointerout',e => {
      if (!hovered || hovered.contains(e.relatedTarget as Node | null) || e.pointerType === 'touch') return;
      pointer(tileOf(e.relatedTarget));
    }, {passive:true,signal});
    document.addEventListener('focusin',e => {
      const old = focused;
      focused = e.target instanceof Element && e.target.matches(':focus-visible') ? tileOf(e.target) : null;
      if (focused && !hovered && !touched) {
        focused.style.setProperty('--mouse-x','50%'); focused.style.setProperty('--mouse-y','50%');
      }
      repaint(old); repaint(focused);
    }, {signal});
    document.addEventListener('focusout',e => {
      if (!focused || focused.contains(e.relatedTarget as Node | null)) return;
      const old = focused; focused = null; repaint(old);
    }, {signal});
    function clearTouch() {const old = touched; touched = null; repaint(old);}
    document.addEventListener('pointerdown',e => {
      if (e.pointerType !== 'touch') return;
      clearTimeout(touchTimer); clearTouch();
      touched = tileOf(e.target);
      if (touched) {position(touched,e); repaint(touched);}
    }, {passive:true,signal});
    document.addEventListener('pointerup',() => {
      if (touched) touchTimer = window.setTimeout(clearTouch,motionTiming.control*1000);
    }, {passive:true,signal});
    document.addEventListener('pointercancel',clearTouch,{passive:true,signal});
    document.addEventListener('click',e => {
      const button = e.target instanceof Element ? e.target.closest('button[data-action="detail-size"]') : null;
      if (!button || button.getAttribute('aria-pressed') === 'true' || reduced.matches) return;
      cancelAnimationFrame(choiceFrame);
      choiceFrame = requestAnimationFrame(() => {
        const art = document.querySelector<HTMLImageElement>('.nl-detail .ap-detail-image img');
        if (!art || reduced.matches) return;
        selectionMovement?.cancel();
        // Individual transform properties compose with the pointer spring's transform.
        selectionMovement = art.animate([
          {translate:'3px 0',scale:'1.025'},
          {translate:'0px 0',scale:'1'}
        ],{duration:motionTiming.control*1000,easing:motionCssEase});
      });
    },{capture:true,signal});
    function reset() {
      cancelAnimationFrame(choiceFrame); selectionMovement?.cancel();
      hovered = null; focused = null; touched = null; point = null;
      cancelAnimationFrame(frame); frame = 0; clearTimeout(touchTimer);
      for (const [tile,playback] of active) {
        playback.stop();
        tile.querySelector<HTMLImageElement>('img')?.style.removeProperty('transform');
      }
      active.clear();
      for (const tile of document.querySelectorAll<HTMLElement>('[data-spot-active]')) {
        tile.removeAttribute('data-spot-active');
        tile.style.removeProperty('--mouse-x'); tile.style.removeProperty('--mouse-y');
        tile.querySelector<HTMLImageElement>('img')?.style.removeProperty('transform');
      }
    }
    reduced.addEventListener('change',reset,{signal});
    function registerRails() {
      railFrame = 0;
      for (const [rail,cleanup] of rails) if (!rail.isConnected) {cleanup();rails.delete(rail);}
      document.querySelectorAll<HTMLElement>('.nl-featured .nl-carousel').forEach(rail => {
        if (!rails.has(rail)) rails.set(rail,productRail(rail,() => reduced.matches));
      });
      if (hovered && !hovered.isConnected) pointer(null);
      if (focused && !focused.isConnected) {const old = focused;focused = null;repaint(old);}
    }
    registerRails();
    // PDP size changes replace the entire product view. The home campaign also replaces cards.
    const tree = new MutationObserver(changes => {
      if (railFrame) return;
      const relevant = changes.some(change => [...change.addedNodes,...change.removedNodes].some(el =>
        el instanceof Element && (el.matches('.nl-carousel,.ap-product-card,.nl-detail') || el.querySelector('.nl-carousel,.nl-detail'))));
      if (relevant) railFrame = requestAnimationFrame(registerRails);
    });
    tree.observe(document.getElementById('ap-main') || document.body,{subtree:true,childList:true});
    return () => {
      tree.disconnect(); events.abort(); clearHandoff(); cancelAnimationFrame(railFrame); reset();
      for (const cleanup of rails.values()) cleanup();
    };
  },[]);
  return null;
}
