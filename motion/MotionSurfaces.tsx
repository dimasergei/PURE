'use client';
import dynamic from 'next/dynamic';

const HeroVideoScrub = dynamic(() => import('./HeroVideoScrub'), { ssr: false });
const CinematicStory = dynamic(() => import('./CinematicStory'), { ssr: false });
const SpotlightCard = dynamic(() => import('./SpotlightCard'), { ssr: false });
const ProgramMotion = dynamic(() => import('./ProgramMotion'), { ssr: false });
const TestingMotion = dynamic(() => import('./TestingMotion'), { ssr: false });
const InterfaceMotion = dynamic(() => import('./InterfaceMotion'), { ssr: false });

export default function MotionSurfaces({ route }: { route: string }) {
  const home = route === '';
  return <>
    <InterfaceMotion />
    {home && <><CinematicStory /><HeroVideoScrub /></>}
    {(home || route === 'shop' || route === 'pure-query-template' || route.startsWith('product/')) && <SpotlightCard />}
    {(home || ['bulk-orders','subscribe-and-save','memberships'].includes(route)) && <ProgramMotion />}
    {(home || route === 'coas' || route === 'pure-query-template') && <TestingMotion />}
  </>;
}
