import type { CSSProperties } from 'react';

/** Seconds for Framer/GSAP. CSS controls and native keyframes use the same curve. */
export const motionTiming = { control: .18, panel: .34, scene: .72, stagger: .045 } as const;
export const motionEase: [number, number, number, number] = [.18, .78, .22, 1];
export const motionCssEase = `cubic-bezier(${motionEase.join(',')})`;
export const motionDistance = { lift: 6, item: 12, panel: 84 } as const;

export const motionSpring = {
  control: { type: 'spring', stiffness: 490, damping: 41, mass: .75 },
  product: { type: 'spring', stiffness: 300, damping: 25, mass: 1 },
  panel: { type: 'spring', stiffness: 350, damping: 35, mass: .82 },
  disclosure: { type: 'spring', stiffness: 320, damping: 32, mass: .7 },
} as const;

export const motionStyle: CSSProperties & Record<`--pure-motion-${string}`, string> = {
  '--pure-motion-control': `${motionTiming.control}s`,
  '--pure-motion-panel': `${motionTiming.panel}s`,
  '--pure-motion-scene': `${motionTiming.scene}s`,
  '--pure-motion-stagger': `${motionTiming.stagger}s`,
  '--pure-motion-ease': motionCssEase,
};
