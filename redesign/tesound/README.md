# PURE Labs homepage preview

Run `npm ci` and `npm run build` at the repository root, then `node tests/storefront-release/serve.cjs "$PWD" 43911`. Open [the local preview](http://127.0.0.1:43911/tesound/). The local test server simulates store services and never processes payment.

The default preview at `/tesound/` uses the original Framer homepage with the PURE navigation wordmark, the two-line “Pure Peptides. Nothing else.” hero and the “New” badge followed by “PURE RT3 — Now shipping”. It retains the 14 original sections, all 14 images, sample reviews, product selector and in-memory bag. Demo unit prices end in .99. The subtotal uses the selected quantity and exact unit price. The headphones and lifestyle photos are temporary. The ratings and customer quotes are template samples. This preview is isolated from PURE cart storage, payment and email services. Production builds omit the preview.

The compiled template uses the original Framer image URLs. To rebuild it, place the original 15 TSX files under `host/src` and the owner's component settings export in `host/props.json` (both ignored). Run `npm ci` and `node reference.cjs` in `host` after the store build. With `TESOUND_MEDIA` set to the original asset directory, the script also creates an offline preview with embedded fonts and images. Name these files with their TSCore image keys and the original extension.

## Saved PURE version

Set `PURE_TESOUND_PREVIEW=integrated` to reopen the earlier catalog integration locally. The following notes apply to that earlier version only.

The integrated homepage contains 14 sections from the owner's TESOUND project. The shop, product detail, library, account and order routes continue to use PURE's existing pages. The three featured swatches select the first size of each featured product. The full product page offers more sizes. The supplier report archive fills the space occupied by sample ratings, and the footer searches reports. Links in the portable preview open public PURE pages. The portable bag stays in memory. The integrated drawer shares the existing pp-cart storage format and hands off to the native cart.

## Preview controls

- A normal development build adds the isolated, non-indexed path `/tesound/`.
- `PURE_TESOUND_PREVIEW=home` also selects the new homepage on a Vercel preview build only. The original store remains at the root in a normal local build.
- Production builds and `PURE_TESOUND_PREVIEW=0` omit this path. The integrated version automatically drops out if the checked catalog, pricing, availability, image list or report data changes.
- The preview uses the December 9 inventory snapshot. Verify availability, prices, thresholds and geographic eligibility before release. Checkout remains authoritative for discounts and shipping. The separate pre-release work is recorded in [the candidate notes](../../docs/seo/pure-labs-candidate.md).

## Regeneration

The compiled browser files are in `dist`. The editable PURE adapter and content are in `host`. Keep the original Framer component sources private. To regenerate, copy those 15 TSX files, including TSCore, from the owner's project to the ignored `host/src/` directory, then run `npm ci` and `node build.cjs` from `host` after the store build. Run `node redesign/tesound/preview.cjs` from the repository root to verify the updated files. The adapter produces a portable HTML preview alongside the compiled files.

## Checks

Tested both the integrated and portable versions with Chromium and WebKit at widths of 320, 375, 390, 414, 810, 1024 and 1440 CSS pixels. All 14 sections loaded with no missing images or horizontal page overflow. Verified the mobile menu, FAQ, product selection, drawer, quantity changes, removal and US and Canadian cart handoff in local browser tests. The standalone preview prevents checkout. These tests did not submit live orders.
