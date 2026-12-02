'use client';

import { useEffect } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CustomEase } from 'gsap/CustomEase';

const hasHeroFilm = process.env.NEXT_PUBLIC_HERO_VIDEO === '1';
const revealCurve = 'pure-title-reveal';
type Cleanup = () => void;

function bindFilm(stage: HTMLElement) {
  if (!hasHeroFilm) return null;
  const video = document.createElement('video');
  video.className = 'pure-motion-hero-film';
  video.muted = video.defaultMuted = true;
  video.playsInline = true;
  video.preload = 'none';
  video.tabIndex = -1;
  video.setAttribute('aria-hidden', 'true');
  video.disableRemotePlayback = true;
  stage.append(video);

  let progress = 0;
  let failed = false;
  let live = true;
  const seek = () => {
    if (!live || failed || video.readyState < 1 || video.seeking || !Number.isFinite(video.duration)) return;
    const end = Math.max(0, video.duration - 0.045);
    const target = Math.round(progress * end * 24) / 24;
    if (Math.abs(video.currentTime - target) < 0.035) return;
    try { video.currentTime = Math.min(end, target); } catch { /* Metadata may still be settling on Safari. */ }
  };
  const decoded = () => {
    if (!live || failed) return;
    stage.dataset.pureMotionFilm = 'ready';
    seek();
  };
  const fallback = () => { failed = true; delete stage.dataset.pureMotionFilm; };
  video.addEventListener('loadedmetadata', seek);
  video.addEventListener('loadeddata', decoded);
  video.addEventListener('seeked', seek);
  video.addEventListener('error', fallback);

  const load = () => {
    if (!live || failed || video.hasAttribute('src')) return;
    video.preload = 'auto';
    video.src = '/videos/hero-vials.mp4';
    video.load();
  };
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); load(); }
  }, {rootMargin:'180px 0px'}) : null;
  if (observer) observer.observe(stage); else load();

  return {
    video,
    update(value: number) { progress = Math.max(0, Math.min(1, value)); seek(); },
    destroy() {
      live = false;
      observer?.disconnect();
      video.removeEventListener('loadedmetadata', seek);
      video.removeEventListener('loadeddata', decoded);
      video.removeEventListener('seeked', seek);
      video.removeEventListener('error', fallback);
      delete stage.dataset.pureMotionFilm;
      if (video.hasAttribute('src')) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
      video.remove();
    }
  };
}

// GSAP may leave its fromTo start values behind if an active ScrollTrigger
// is removed while a reveal is still playing. Restore only what this scene owns.
function preserveInlineStyles(nodes: (HTMLElement | null)[], properties: string[]): Cleanup {
  const snapshots = nodes.flatMap(node => {
    if (!node) return [];
    const hadStyle = node.hasAttribute('style');
    const initial = properties.map(name => ({
      name,
      value: node.style.getPropertyValue(name),
      priority: node.style.getPropertyPriority(name)
    }));
    return [() => {
      for (const { name, value, priority } of initial) {
        if (value) node.style.setProperty(name, value, priority);
        else node.style.removeProperty(name);
      }
      if (!hadStyle && !node.style.length && node.getAttribute('style') !== null) {
        node.removeAttribute('style');
      }
    }];
  });
  return () => snapshots.forEach(restore => restore());
}

// Move the original nodes so semantics, translations and listeners survive the reveal.
function maskNodes(nodes: ChildNode[], maskClass: string, inkClass: string) {
  if (!nodes.some(node => node.textContent?.trim())) return null;
  const carrier = document.createElement('span');
  const ink = document.createElement('span');
  carrier.className = maskClass;
  ink.className = inkClass;
  nodes[0].before(carrier);
  carrier.append(ink);
  ink.append(...nodes);
  return {
    ink,
    restore() {
      if (ink.parentNode === carrier) carrier.replaceWith(...ink.childNodes);
    }
  };
}

function maskHeadline(hero: HTMLElement) {
  const ink: HTMLElement[] = [];
  const cleanups: Cleanup[] = [];
  function mask(nodes: ChildNode[]) {
    const result = maskNodes(nodes, 'pure-motion-line-mask', 'pure-motion-line-ink');
    if (result) {
      ink.push(result.ink);
      cleanups.push(result.restore);
    }
  }
  const offer = hero.querySelectorAll('.pure-bogo-buy, .pure-bogo-get, #pure-bogo-title > strong');
  offer.forEach(piece => mask(Array.from(piece.childNodes)));
  const title = hero.querySelector('.nl-hero-copy h1');
  if (title) {
    let line: ChildNode[] = [];
    for (const node of Array.from(title.childNodes)) {
      if (node instanceof HTMLBRElement) {
        mask(line);
        line = [];
      } else {
        line.push(node);
      }
    }
    mask(line);
  }
  return { ink, restore: () => cleanups.splice(0).forEach(cleanup => cleanup()) };
}

function packagingCallouts(section: HTMLElement) {
  const paragraph = section.querySelector('.pure-home-packaging-copy p');
  const original = paragraph?.firstChild;
  if (!paragraph || !(original instanceof Text) || paragraph.childNodes.length !== 1) {
    const items = Array.from(section.querySelectorAll('.pure-home-packaging-copy li'));
    const masked = items.flatMap(item => {
      const result = maskNodes(Array.from(item.childNodes), 'pure-motion-package-mask', 'pure-motion-package-ink');
      return result ? [result] : [];
    });
    return { groups: masked.map(result => [result.ink]), restore: () => masked.forEach(result => result.restore()) };
  }
  const phrases = original.data.match(/[^,.!?]+(?:[,.!?]+|$)\s*/gu);
  if (!phrases || phrases.join('') !== original.data) return { groups: [], restore() {} };
  // Keep whitespace outside the word masks, so every phrase can still wrap
  // through an ordinary line break at the same width as the original copy.
  const groups: HTMLElement[][] = [];
  const spans = phrases.map(phrase => {
    const span = document.createElement('span');
    span.className = 'pure-motion-package-spec';
    const words: HTMLElement[] = [];
    for (const token of phrase.split(/(\s+)/u).filter(Boolean)) {
      const text = document.createTextNode(token);
      span.append(text);
      if (!token.trim()) continue;
      const masked = maskNodes([text], 'pure-motion-spec-mask', 'pure-motion-package-ink');
      if (masked) words.push(masked.ink);
    }
    groups.push(words);
    return span;
  });
  paragraph.replaceChildren(...spans);
  return {
    groups,
    restore() {
      if (!spans.every(span => span.parentNode === paragraph)) return;
      original.data = paragraph.textContent || '';
      paragraph.replaceChildren(original);
    }
  };
}

function heroMotion(hero: HTMLElement): Cleanup {
  const stage = hero.querySelector<HTMLElement>('.pure-bogo-art');
  const film = stage ? bindFilm(stage) : null;
  const light = stage ? document.createElement('span') : null;
  if (light && stage) {
    light.className = 'pure-motion-stage-light';
    light.setAttribute('aria-hidden','true');
    stage.prepend(light);
  }
  const title = maskHeadline(hero);
  const eyebrow = hero.querySelectorAll<HTMLElement>('.pure-sale-eyebrow > .pure-bogo-badge, .pure-sale-eyebrow > .pure-sale-proof');
  const restoreStyles = preserveInlineStyles(
    [...eyebrow, ...hero.querySelectorAll<HTMLElement>('.nl-trust > div, .pure-bogo-vial')],
    ['transform', 'opacity', '--pm-rise', '--pm-scale', '--pm-turn']
  );
  hero.dataset.pureMotionHero = 'on';
  const context = gsap.context(() => {
    if (title.ink.length) {
      gsap.fromTo(title.ink, { yPercent: 110 }, {
        yPercent: 0,
        duration: 0.74,
        stagger: 0.085,
        ease: revealCurve,
        immediateRender: false,
        onComplete: title.restore,
        scrollTrigger: { trigger: hero, start: 'top 95%', once: true }
      });
    }
    if (eyebrow.length) gsap.fromTo(eyebrow, { y: 6 }, {
      y: 0, duration: .44, stagger: .08, ease: revealCurve,
      immediateRender: false, clearProps: 'transform',
      scrollTrigger: { trigger: eyebrow[0], start: 'top 95%', once: true }
    });
    const trust = hero.querySelectorAll<HTMLElement>('.nl-trust > div');
    if (trust.length) {
      gsap.fromTo(trust, {opacity:0.38,y:10}, {opacity:1,y:0,duration:0.5,stagger:0.075,ease:revealCurve,
        immediateRender:false,clearProps:'opacity,transform',scrollTrigger:{trigger:trust[0],start:'top 94%',once:true}});
    }
    if (!stage || !light) return;
    const vials = stage.querySelectorAll<HTMLElement>('.pure-bogo-vial');
    const scrub = gsap.timeline({
      defaults:{duration:1,ease:'none'},
      scrollTrigger:{trigger:hero,start:'top top',end:'bottom top',scrub:1.2,invalidateOnRefresh:true}
    });
    // The carrier already centers and angles each vial. Independent CSS
    // transforms keep those percentages valid when a phone rotates.
    if (vials[0]) scrub.to(vials[0],{'--pm-rise':'-13px','--pm-turn':'-3deg','--pm-scale':1.055},0);
    if (vials[1]) scrub.to(vials[1],{'--pm-rise':'-25px','--pm-turn':'4deg','--pm-scale':1.085},0);
    scrub.fromTo(light,{xPercent:-10,yPercent:8,scale:.9,opacity:.44},{xPercent:14,yPercent:-5,scale:1.14,opacity:.78},0);
    if (film) {
      scrub.fromTo(film.video, { scale: 1 }, { scale: 1.08 }, 0);
      const head = {progress:0};
      scrub.to(head,{progress:1,onUpdate:() => film.update(head.progress)},0);
    }
  },hero);
  return () => {
    context.revert();
    title.restore();
    restoreStyles();
    film?.destroy();
    light?.remove();
    delete hero.dataset.pureMotionHero;
  };
}

function packageMotion(section: HTMLElement): Cleanup {
  const photo = section.querySelector<HTMLElement>('.pure-home-packaging-media');
  const title = section.querySelector<HTMLElement>('#pure-packaging-title');
  const headline = title ? maskNodes(Array.from(title.childNodes), 'pure-motion-package-mask', 'pure-motion-package-ink') : null;
  const callouts = packagingCallouts(section);
  const restoreStyles = preserveInlineStyles([photo], ['transform', 'transform-origin']);
  section.dataset.pureMotionPackage = 'on';
  const context = gsap.context(() => {
    if (headline) gsap.fromTo(headline.ink, { yPercent: 110 }, {
      yPercent: 0, ease: revealCurve, duration: .72,
      immediateRender: false, onComplete: headline.restore,
      scrollTrigger: { trigger: title, start: 'top 90%', once: true }
    });
    if (callouts.groups.length) {
      const reveal = gsap.timeline({
        defaults: { duration: .56, ease: revealCurve, immediateRender: false },
        onComplete: callouts.restore,
        scrollTrigger: { trigger: section.querySelector('.pure-home-packaging-copy p, .pure-home-packaging-copy li'), start: 'top 90%', once: true }
      });
      callouts.groups.forEach((words, index) => {
        reveal.fromTo(words, { yPercent: 110 }, { yPercent: 0 }, index * .11);
      });
    }
    if (photo) gsap.fromTo(photo, {
      transformPerspective: 1100, rotationX: 3, rotationY: -3,
      scale: .94, yPercent: 3, transformOrigin: '50% 60%'
    }, {
      rotationX: 0, rotationY: 1, scale: 1, yPercent: -1.75, ease: 'none', immediateRender: false,
      scrollTrigger: { trigger: photo, start: 'top 94%', end: 'bottom 20%', scrub: 1.2, invalidateOnRefresh: true }
    });
  }, section);
  return () => {
    context.revert();
    headline?.restore();
    callouts.restore();
    restoreStyles();
    delete section.dataset.pureMotionPackage;
  };
}

export default function HeroVideoScrub() {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & {connection?: EventTarget & {saveData?: boolean}}).connection;
    if (!/^\/(?:index(?:\.html)?)?\/?$/.test(location.pathname)) return;
    let pluginsReady = false;
    let hero: HTMLElement | null = null, box: HTMLElement | null = null;
    let stopHero: Cleanup | undefined, stopBox: Cleanup | undefined;
    let main: HTMLElement | null = null, frame = 0;
    const observer = new MutationObserver(queue);

    function sync() {
      frame = 0;
      const nextMain = document.getElementById('ap-main');
      if (!nextMain) return;
      if (nextMain !== main) {
        main = nextMain;
        observer.disconnect();
        // Campaign resolution replaces only the direct hero child; a full
        // storefront render replaces all main children at once.
        observer.observe(main,{childList:true});
      }
      const enabled = !reduced.matches && !connection?.saveData;
      const nextHero = enabled && !main.querySelector('[data-cinematic-story]') ? main.querySelector<HTMLElement>('[data-pure-home-hero]:not([data-pure-home-pending])') : null;
      const nextBox = enabled ? main.querySelector<HTMLElement>('.pure-home-packaging') : null;
      if ((nextHero || nextBox) && !pluginsReady) {
        gsap.registerPlugin(ScrollTrigger,CustomEase);
        CustomEase.create(revealCurve,'0.16,1,0.3,1');
        pluginsReady = true;
      }
      if (hero !== nextHero) {
        stopHero?.(); hero = nextHero; stopHero = hero ? heroMotion(hero) : undefined;
      }
      if (box !== nextBox) {
        stopBox?.(); box = nextBox; stopBox = box ? packageMotion(box) : undefined;
      }
    }
    function queue() { if (!frame) frame = requestAnimationFrame(sync); }
    observer.observe(document.body,{childList:true,subtree:true});
    reduced.addEventListener('change',queue);
    connection?.addEventListener('change',queue);
    window.addEventListener('pageshow',queue);
    window.addEventListener('pure:storefront-view',queue);
    sync();
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      window.removeEventListener('pageshow',queue);
      window.removeEventListener('pure:storefront-view',queue);
      reduced.removeEventListener('change',queue);
      connection?.removeEventListener('change',queue);
      stopBox?.(); stopHero?.();
    };
  },[]);
  return null;
}
