import { notFound } from 'next/navigation';
import MotionSurfaces from '../../motion/MotionSurfaces';
import pages from '../../motion/motion-routes.cjs';

export const dynamicParams = false;
export function generateStaticParams() {
  return pages.routes.map((route: string) => ({ parts: route ? route.split('/') : [] }));
}
export default async function StorefrontPage({ params }: { params: Promise<{ parts?: string[] }> }) {
  const { parts = [] } = await params;
  const route = parts.join('/');
  if (!pages.routes.includes(route)) notFound();
  const { content } = pages.documentParts(route);
  // The existing commerce runtime owns its live prices, selections and forms.
  return <>
    <div id="pure-storefront-document" data-pure-route={route || 'home'} suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: content }} />
    <MotionSurfaces route={route} />
  </>;
}
