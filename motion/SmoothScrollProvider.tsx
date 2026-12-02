'use client';

import { type ReactNode, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import type {} from 'gsap';

export default function SmoothScrollProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.pureScroll = 'native';
    const controller = new AbortController();
    const { signal } = controller;
    let frame = 0;

    // Only the home editorial scenes use ScrollTrigger. Other routes keep the
    // native scroller without loading a timeline or running an idle ticker.
    if (/^\/(?:index(?:\.html)?|storefront-v2(?:\.html)?)?\/?$/.test(location.pathname)) {
      const preference = matchMedia('(prefers-reduced-motion: reduce)');
      let connected = false;
      const connect = async () => {
        if (connected || preference.matches) return;
        connected = true;
        const plugin = await import('gsap/ScrollTrigger').catch(() => null);
        if (!plugin || signal.aborted) return;
        const { ScrollTrigger } = plugin;
        const refresh = () => {
          if (signal.aborted || preference.matches || frame) return;
          frame = requestAnimationFrame(() => {
            frame = 0;
            if (!signal.aborted && !preference.matches && ScrollTrigger.getAll().length) {
              ScrollTrigger.refresh();
            }
          });
        };
        // ScrollTrigger measures native wheel, touch, resize and keyboard scroll
        // itself. Refresh only after the application changes measured content.
        window.addEventListener('pageshow', refresh, { signal });
        window.addEventListener('pure:storefront-view', refresh, { signal });
        document.addEventListener('pure:motion-layout', refresh, { signal });
        document.fonts?.addEventListener('loadingdone', refresh, { signal });
        refresh();
      };
      void connect();
      preference.addEventListener('change', connect, { signal });
    }
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      delete root.dataset.pureScroll;
    };
  }, []);
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
