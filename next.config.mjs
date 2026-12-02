import { existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const config = {
  output: 'export',
  poweredByHeader: false,
  devIndicators: false,
  typescript: { tsconfigPath: 'tsconfig.storefront.json' },
  images: { unoptimized: true },
  experimental: { cpus: 2 },
  outputFileTracingRoot: root,
  env: {
    NEXT_PUBLIC_STUDIO_POSTERS: ['studio-mobile.webp','studio-wide.webp'].every(file => existsSync(path.join(root,'public','motion-media',file))) ? '1' : '0',
    NEXT_PUBLIC_STUDIO_DETAIL: ['studio-detail.mp4','studio-detail.webp'].every(file => existsSync(path.join(root,'public','motion-media',file))) ? '1' : '0',
    NEXT_PUBLIC_HERO_VIDEO: existsSync(path.join(root, 'public/videos/hero-vials.mp4')) ? '1' : '0',
  },
};
export default config;
