# PURE integrated public website

This build integrates the original 312-page `PURE-Search-Pages.zip` with the current PURE application. The archive remains unchanged. Its SHA-256 is `e38b0609287f0ea811959889cd4c2b05c3ec8eece8e85f87338fdf2909641e28`.

## Build and verification

Run `npm run build` from the repository root. The existing application build runs first. The postbuild step then runs `redesign/build.cjs` and `redesign/verify.cjs`. The public output directory remains `public-build`.

The source package under `redesign/package/` contains all 312 original HTML pages, their route manifest, aliases and original web assets. Integration modules merge the current application records and content into those pages at build time. The old demo router and its embedded catalogue never load on the production website. Every public page contains its principal content, links and metadata in the delivered HTML.

`npm run build:design` can repeat the integration after a successful native build. Run a complete `npm run build` when any native source changes. Generated output and the release manifest are derived artifacts; do not edit them as the source of a fix.

The meaningful integration tests are `node --test tests/redesign-*.test.cjs`. For the original release's one-time protected-source comparison, use `node redesign/verify.cjs --check-baseline`. Ordinary future builds do not freeze business or backend changes to a historical revision.

Vercel Preview builds also include `/__pure_design/review.html`, a protected, noindex viewport for reviewing the actual same-origin pages at 320, 390, 768, 1024 and 1440 pixels. This viewer is generated only when `VERCEL_ENV=preview`; production and local builds remove it. The viewer does not submit orders or alter application settings.

## Responsibilities

- `integration/shell.cjs` and `client/site.css` provide the shared public navigation, footer, responsive layout and visual identity. Native account and cart DOM hooks remain present.
- `integration/commerce.cjs` reads the current server/browser catalogues and supplier records. It preserves current product reference blocks and creates static prices using the native currency code. `client/commerce.js` adds filters, size selection, accessible product panels and native cart operations.
- `integration/resources.cjs` preserves the current source-reviewed guides, calculator engine, glossary, educational FAQ and worksheets, and builds the complete resource directory. `client/resources.js` filters that directory locally.
- `integration/editorial.cjs` maintains current operational facts, research-only boundaries, delivery origin and concept-page scope. `client/editorial.js` enhances the retained service and editorial controls.
- `client/navigation.js` provides the shared search, menus, cart count and hero selector. Search uses the generated public index; it does not submit enquiries or place orders.
- `native-vercel.json` is the source for existing application routing and settings. `build.cjs` adds the public page rewrites, canonical redirects and asset headers to generate the root `vercel.json`. Update the native source here when adding or changing application routes; then rebuild and commit the generated root configuration before deployment.

## Native commerce and account boundary

Checkout, account authentication, payments, inventory, order handling, delivery quotes and backend APIs remain native. The integration does not calculate payable totals independently or submit an order. Current regular and bulk prices, CAD display references, location-selected currency and server quotes remain authoritative.

The shared footer retains the native `year` target. On `/cart`, the shared cart button retains the native `data-action="cart"` hook so the existing cart entry opens its original drawer. The account, checkout and account alias share the `/my-account` canonical and remain excluded from search indexing.

## Canonical pages and discovery

`release-manifest.json` records the actual result of every build: original route retention, native/integrated ownership, canonical destinations, indexability, hashed client assets and final totals. All original package routes remain addressable. Concept, private and duplicate content is not represented as a separate indexable destination.

Two former calculator URLs preserve their functionality while identifying the current calculator addresses as canonical. Three overlapping collection routes identify the corresponding primary catalogue collections as canonical. The sitemap contains only the resulting canonical pages. The RSS feed retains the original twelve research articles and adds the integrated guide collection without duplicate entries.

The public analytics allowlist expands to the published canonical pages. The existing consent decisions, opt-outs, parameter scrubbing and account exclusions stay intact. Calculator inputs remain local to the browser.

## Evidence and content

Supplier reports describe the supplier's submitted samples. They are not represented as confirmed matches to fulfilled PURE stock. The four WBS originals retain their separate publisher/client provenance and the limitation on independent laboratory confirmation. Product evidence and source links come from the current application, not the older archive snapshot.

Delivery pages describe carrier shipping from Waterloo. The /local route provides shipping information for Waterloo Region. Cosmetic formats and proposed assortments remain labelled as concepts or enquiries where appropriate. The build does not create local storefronts, customer reviews, laboratory attestations, fulfillment promises or scientific reviewers.

The original production deployment before integration is `dpl_5YNmeHSRUXUeDmi5QYA21BTGNPyZ` at commit `e23b64b444261c567ba161ddb8c20c52dc2d8161`; it remains the deployment-level rollback reference for this release. Git auto-deploy remains disabled, so production deployment is explicit.
