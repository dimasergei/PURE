'use client';
import { type ReactNode, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';

export default function SmoothScrollProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.pureScroll = 'native';
    if (!['/', '/index', '/index.html', '/storefront-v2', '/storefront-v2.html'].includes(location.pathname)) return;
    const preferences = matchMedia('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)');
    let generation = 0;
    let stop: (() => void) | undefined;
    async function configure() {
      const token = ++generation;
      stop?.();
      stop = undefined;
      root.dataset.pureScroll = 'native';
      if (!preferences.matches) return;
      const [lenisModule, gsapModule, plugin] = await Promise.all([
        import('lenis'), import('gsap'), import('gsap/ScrollTrigger'),
      ]);
      if (token !== generation || !preferences.matches) return;
      const { gsap } = gsapModule;
      const { ScrollTrigger } = plugin;
      gsap.registerPlugin(ScrollTrigger);
      const wheel = new lenisModule.default({
        lerp: 0.105, smoothWheel: true, syncTouch: false, autoRaf: false,
        prevent: (element) => !!element.closest('dialog, [data-lenis-prevent], input, select, textarea'),
      });
      const tick = (seconds: number) => wheel.raf(seconds * 1000);
      const refresh = () => { wheel.resize(); ScrollTrigger.refresh(); };
      wheel.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(tick);
      window.addEventListener('pageshow', refresh);
      document.addEventListener('pure:motion-layout', refresh);
      document.fonts?.addEventListener('loadingdone', refresh);
      root.dataset.pureScroll = 'wheel';
      stop = () => {
        gsap.ticker.remove(tick);
        wheel.destroy();
        window.removeEventListener('pageshow', refresh);
        document.removeEventListener('pure:motion-layout', refresh);
        document.fonts?.removeEventListener('loadingdone', refresh);
      };
    }
    void configure();
    preferences.addEventListener('change', configure);
    return () => {
      generation++;
      stop?.();
      preferences.removeEventListener('change', configure);
      delete root.dataset.pureScroll;
    };
  }, []);
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
