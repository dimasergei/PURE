# PURE storefront

The production homepage is built from `storefront.html`, `storefront.css`, `storefront-ui.js`, `storefront-commerce.js` and the images in `media/`. Run `npm ci` and `npm run build` from the repository root. The build publishes the same HTML to both Vercel homepage entry points. The native catalog, location, cart and checkout clients own prices and payment processing.

For local QA, run `node tests/storefront-release/serve.cjs "$PWD" 43911` and open [the homepage](http://127.0.0.1:43911/). This server simulates store services. Run `node --test tests/tesound-storefront.test.cjs` after building.

## Archived design references

The original Framer export is in `reference/`. The earlier three-product shopping experiment is in `dist/`, with its adapter under `host/`. The standalone file `research-editorial-preview.html` records the subsequent five-product editorial draft. To render the archived reference locally, run `node redesign/tesound/preview.cjs`; the resulting files are under `build/tesound-preview/tesound/`. The original template includes demonstration photos, reviews and prices.
