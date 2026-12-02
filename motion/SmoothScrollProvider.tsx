'use client';

import { type ReactNode, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import 'lenis/dist/lenis.css';

export default function SmoothScrollProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let release: (() => void) | undefined;
    const configure = () => {
      release?.();
      release = undefined;
      if (preference.matches) return;
      const lenis = new Lenis({
        autoRaf: false, lerp: 0.085, smoothWheel: true, syncTouch: false, anchors: false,
        prevent: (node) => node instanceof HTMLElement && (
          node.hasAttribute('data-lenis-prevent') ||
          node.matches('dialog,[role="dialog"],textarea,select,iframe,.nl-carousel,.pc-table-scroll,[contenteditable="true"]')
        ),
      });
      const advance = (seconds: number) => lenis.raf(seconds * 1000);
      const refresh = () => { lenis.resize(); ScrollTrigger.refresh(); };
      const update = () => ScrollTrigger.update();
      lenis.on('scroll', update);
      gsap.ticker.add(advance);
      let frame = 0;
      const queueRefresh = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(refresh);
      };
      window.addEventListener('pageshow', queueRefresh);
      window.addEventListener('load', queueRefresh);
      window.addEventListener('pure:storefront-view', queueRefresh);
      document.addEventListener('pure:motion-layout', queueRefresh);
      document.documentElement.dataset.pureScroll = 'lenis';
      queueRefresh();
      release = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('pageshow', queueRefresh);
        window.removeEventListener('load', queueRefresh);
        window.removeEventListener('pure:storefront-view', queueRefresh);
        document.removeEventListener('pure:motion-layout', queueRefresh);
        gsap.ticker.remove(advance);
        lenis.off('scroll', update);
        lenis.destroy();
        delete document.documentElement.dataset.pureScroll;
      };
    };
    const context = gsap.context(configure);
    preference.addEventListener('change', configure);
    return () => {
      preference.removeEventListener('change', configure);
      release?.();
      context.revert();
    };
  }, []);
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
