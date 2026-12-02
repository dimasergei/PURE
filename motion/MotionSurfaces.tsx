'use client';
import dynamic from 'next/dynamic';

const CinematicStory = dynamic(() => import('./CinematicStory'), { ssr: false });
const SpotlightCard = dynamic(() => import('./SpotlightCard'), { ssr: false });
const InterfaceMotion = dynamic(() => import('./InterfaceMotion'), { ssr: false });

export default function MotionSurfaces({ route }: { route: string }) {
  const home = route === '';
  return <>
    <InterfaceMotion />
    {home && <CinematicStory />}
    {(route === 'shop' || route === 'pure-query-template' || route.startsWith('product/')) && <SpotlightCard />}
  </>;
}
