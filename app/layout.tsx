import type { ReactNode } from 'react';
import SmoothScrollProvider from '../motion/SmoothScrollProvider';
import '../motion/surfaces.css';
import '../motion/hero.css';
import '../motion/interface.css';
import '../motion/catalog.css';
import '../motion/programs.css';
import '../motion/testing.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <body className="ap-site pure-motion-store" suppressHydrationWarning>
      <SmoothScrollProvider>{children}</SmoothScrollProvider>
    </body>
  </html>;
}
