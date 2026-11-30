import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

// The existing storefront remains static. Next owns only server API routing;
// no React hydration or application code is added to those HTML documents.
const routing = require('./config/site-routing.json');

/** @type {import('next').NextConfig} */
const config = {
  agentRules: false,
  poweredByHeader: false,
  reactStrictMode: true,
  outputFileTracingIncludes: {
    '/api/*': [
      './products.js', './lib/catalog.json', './lib/public-catalog-shell.html',
      './lib/public-site-facts.json', './README.md', './companion/README.md',
      './docs/*.md', './compliance/*.md',
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
      './node_modules/pdfjs-dist/cmaps/**/*',
      './node_modules/pdfjs-dist/standard_fonts/**/*',
      './node_modules/pdfjs-dist/wasm/**/*'
    ]
  },
  async headers() { return routing.headers; },
  async redirects() { return routing.redirects; },
  async rewrites() {
    return [{ source: '/', destination: '/index.html' }, ...routing.rewrites];
  }
};

export default (phase) => {
  // This value is process-local. It is never defined under next.config.env and
  // is not inlined into a browser bundle. Build workers must not contact billing.
  if (phase === 'phase-production-build') process.env.PURE_OPERATOR_BUILD = '1';
  return config;
};
