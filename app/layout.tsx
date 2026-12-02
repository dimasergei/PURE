import type { ReactNode } from 'react';
import SmoothScrollProvider from '../motion/SmoothScrollProvider';
import { motionStyle } from '../motion/motion-language';
import '../motion/surfaces.css';
import '../motion/story.css';
import '../motion/interface.css';
import '../motion/catalog.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" style={motionStyle} suppressHydrationWarning>
    <head><style>{'@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}'}</style></head>
    <body className="ap-site pure-motion-store" suppressHydrationWarning>
      <SmoothScrollProvider>{children}</SmoothScrollProvider>
    </body>
  </html>;
}
