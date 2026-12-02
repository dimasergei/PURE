import type { ReactNode } from 'react';
import SmoothScrollProvider from '../motion/SmoothScrollProvider';
import { motionStyle } from '../motion/motion-language';
import '../motion/surfaces.css';
import '../motion/first-paint.css';
import '../motion/story.css';
import '../motion/featured-stage.css';
import '../motion/hero.css';
import '../motion/interface.css';
import '../motion/catalog.css';
import '../motion/programs.css';
import '../motion/testing.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" style={motionStyle} suppressHydrationWarning>
    <head><style>{'@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}'}</style></head>
    <body className="ap-site pure-motion-store" suppressHydrationWarning>
      <SmoothScrollProvider>{children}</SmoothScrollProvider>
    </body>
  </html>;
}
